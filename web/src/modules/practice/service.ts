import { and, desc, eq, gte, isNull, lt, ne, or, sql } from 'drizzle-orm';

import { db } from '@/core/db';
import { atomic, AtomicGuardError, guard } from '@/core/db/atomic';
import { learningRecord, practiceAttempt } from '@/config/db/schema';
import { readDictionarySnapshots } from '@/lib/dictionary-snapshots';
import {
  isPracticeRating,
  matchingRound,
  nextReviewAt,
  practiceKey,
  toPracticeCard,
  type PracticeCard,
  type PracticeOverview,
  type PracticeSubmission,
} from '@/lib/practice';
import { canListenToCard, choiceRound, toClozeQuestion, type ClozeQuestion } from '@/lib/practice-exercises';
import { quotaDateKey, quotaDayWindow } from '@/lib/quota-timezone';
import { userQuotaTimeZone } from '@/lib/user-quota-timezone';

function owned(userId: string) {
  return and(
    eq(learningRecord.userId, userId),
    isNull(learningRecord.deletedAt)
  );
}

const practiceColumns = {
  id: learningRecord.id,
  clientRecordId: learningRecord.clientRecordId,
  kind: learningRecord.kind,
  text: learningRecord.text,
  context: learningRecord.context,
  translation: learningRecord.translation,
  note: learningRecord.note,
  analysis: learningRecord.analysis,
  sourceLanguage: learningRecord.sourceLanguage,
  targetLanguage: learningRecord.targetLanguage,
  videoId: learningRecord.videoId,
  videoTitle: learningRecord.videoTitle,
  startSeconds: learningRecord.startSeconds,
  endSeconds: learningRecord.endSeconds,
  sourceType: learningRecord.sourceType,
  status: learningRecord.status,
  reviewedAt: learningRecord.reviewedAt,
  reviewDueAt: learningRecord.reviewDueAt,
};

export async function loadPractice(
  userId: string,
  now = new Date()
): Promise<PracticeOverview> {
  const timeZone = await userQuotaTimeZone(userId);
  const today = quotaDayWindow(now, timeZone);
  const date = (day: string, offset: number) =>
    new Date(Date.parse(day + 'T00:00:00Z') + offset * 86_400_000);
  const { start } = quotaDayWindow(now, timeZone, -6);
  const [records, attempts] = await Promise.all([
    db()
      .select(practiceColumns)
      .from(learningRecord)
      .where(
        and(
          owned(userId),
          or(
            ne(learningRecord.translation, ''),
            ne(learningRecord.analysis, '')
          )
        )
      )
      .orderBy(desc(learningRecord.createdAt), desc(learningRecord.id))
      .limit(500),
    db()
      .select({
        recordId: practiceAttempt.recordId,
        result: practiceAttempt.result,
        createdAt: practiceAttempt.createdAt,
      })
      .from(practiceAttempt)
      .where(
        and(
          eq(practiceAttempt.userId, userId),
          gte(practiceAttempt.createdAt, start)
        )
      )
      .orderBy(desc(practiceAttempt.createdAt), desc(practiceAttempt.id)),
  ]);

  const groups = new Map<
    string,
    {
      card: PracticeCard;
      review: Date | null;
      due: Date | null;
      mastered: boolean;
    }
  >();
  const keysById = new Map<string, string>();
  const listening = new Map<string, PracticeCard>();
  const cloze = new Map<string, ClozeQuestion>();
  for (const record of records) {
    const card = toPracticeCard(record);
    if (!card) continue;
    const key = practiceKey(card);
    keysById.set(record.id, key);
    if (!listening.has(key) && canListenToCard(card)) listening.set(key, card);
    if (!cloze.has(key)) {
      const question = toClozeQuestion(card);
      if (question) cloze.set(key, question);
    }
    const group = groups.get(key);
    if (!group) {
      groups.set(key, {
        card,
        review: record.reviewedAt,
        due: record.reviewDueAt,
        mastered: record.status === 'mastered',
      });
    } else {
      const sentenceAnalysis = group.card.sentenceAnalysis ?? card.sentenceAnalysis;
      if (
        record.reviewedAt &&
        (!group.review || record.reviewedAt > group.review)
      ) {
        group.card = card;
        group.review = record.reviewedAt;
        group.due = record.reviewDueAt;
      }
      if (sentenceAnalysis) group.card.sentenceAnalysis = sentenceAnalysis;
      group.mastered &&= record.status === 'mastered';
    }
  }

  const dayKeys = Array.from({ length: 7 }, (_, index) =>
    date(today.day, index - 6)
      .toISOString()
      .slice(0, 10)
  );
  const practiced = new Set<string>();
  const byDay = new Map(dayKeys.map((day) => [day, new Set<string>()]));
  const completed = new Set<string>();
  const recent = new Map<string, string[]>();
  let recallAttempts = 0;
  let remembered = 0;
  for (const attempt of attempts) {
    const key = keysById.get(attempt.recordId);
    if (!key) continue;
    const day = quotaDateKey(attempt.createdAt, timeZone);
    const dayItems = byDay.get(day);
    if (!dayItems) continue;
    practiced.add(key);
    dayItems.add(key);
    if (!isPracticeRating(attempt.result)) continue;
    if (day === today.day) completed.add(key);
    recallAttempts++;
    if (attempt.result === 'remembered') remembered++;
    const results = recent.get(key) ?? [];
    if (results.length < 5) results.push(attempt.result);
    recent.set(key, results);
  }

  const cards = [...groups.values()];
  const due = cards
    .filter((group) => !group.mastered && (!group.due || group.due <= now))
    .sort(
      (a, b) =>
        (a.due?.getTime() ?? Number.MAX_SAFE_INTEGER) -
        (b.due?.getTime() ?? Number.MAX_SAFE_INTEGER)
    );
  const difficult = [...recent.entries()]
    .flatMap(([key, results]) => {
      const forgotten = results.filter((result) => result === 'again').length;
      return forgotten >= 2
        ? [{ card: groups.get(key)!.card, attempts: results.length, forgotten }]
        : [];
    })
    .sort((a, b) => b.forgotten - a.forgotten)
    .slice(0, 3);
  const practiceOrder = new Set([...due.map(({ card }) => practiceKey(card)), ...groups.keys()]);
  const selectRound = <T,>(pool: Map<string, T>) =>
    [...practiceOrder].flatMap((key) => {
      const item = pool.get(key);
      return item === undefined ? [] : [item];
    }).slice(0, 10);
  const choice = choiceRound(cards.map(({ card }) => card));
  const clozeRound = selectRound(cloze);
  const lookupById = new Map(choice.map(({ recordId, lookup }) => [recordId, lookup]));
  const clozeById = new Map(clozeRound.filter(({ card }) => card.kind === 'word').map((question) => [question.card.id, question]));
  for (const record of records) {
    const lookup = lookupById.get(record.id);
    const clozeQuestion = clozeById.get(record.id);
    if (!lookup && !clozeQuestion) continue;
    const sources = readDictionarySnapshots(record.analysis);
    if (lookup) {
      lookup.sources = sources;
      if (!/^语境译文[：:]/u.test(record.note)) lookup.note = record.note.trim() || undefined;
    }
    if (clozeQuestion && sources.length) clozeQuestion.sources = sources;
  }

  return {
    due: due.length,
    completed: completed.size,
    practiced: practiced.size,
    recall: recallAttempts
      ? Math.round((remembered * 100) / recallAttempts)
      : null,
    days: dayKeys.map((day) => ({ day, count: byDay.get(day)!.size })),
    queue: due.slice(0, 10).map((group) => group.card),
    extra: due.length ? [] : cards.slice(0, 10).map((group) => group.card),
    difficult,
    match: matchingRound(cards.map((group) => group.card)),
    choice,
    listening: selectRound(listening),
    cloze: clozeRound,
  };
}

export async function submitPractice(
  userId: string,
  input: PracticeSubmission,
  now = new Date()
) {
  const recordFilter = and(
    owned(userId),
    eq(learningRecord.id, input.recordId)
  );
  const [record] = await db()
    .select(practiceColumns)
    .from(learningRecord)
    .where(recordFilter)
    .limit(1);
  const card = record && toPracticeCard(record);
  if (!card || ((input.result === 'matched' || input.result === 'choice') && card.kind !== 'word') ||
      (input.result === 'cloze' && !toClozeQuestion(card)))
    return false;

  const saved = async () => {
    const [attempt] = await db()
      .select({
        recordId: practiceAttempt.recordId,
        result: practiceAttempt.result,
      })
      .from(practiceAttempt)
      .where(
        and(
          eq(practiceAttempt.id, input.id),
          eq(practiceAttempt.userId, userId)
        )
      )
      .limit(1);
    return (
      attempt?.recordId === input.recordId && attempt.result === input.result
    );
  };
  if (await saved()) return true;

  // The Android endpoint uses whole seconds when resolving concurrent reviews.
  const reviewedAt = new Date(Math.floor(now.getTime() / 1000) * 1000);
  const reviewDueAt =
    isPracticeRating(input.result)
      ? nextReviewAt(
          input.result,
          reviewedAt,
          record.reviewedAt,
          record.reviewDueAt
        )
      : null;
  try {
    await atomic((q) => [
      guard({
        table: learningRecord,
        column: 'id',
        where: and(
          eq(learningRecord.id, input.recordId),
          eq(learningRecord.userId, userId)
        ),
        require: isNull(learningRecord.deletedAt),
        message: 'Practice record deleted',
      }),
      q.insert(practiceAttempt).values({ ...input, userId, createdAt: now }),
      reviewDueAt &&
        q
          .update(learningRecord)
          .set({
            reviewedAt,
            reviewDueAt,
            status: sql`case when ${learningRecord.status} = 'new' then 'learning' else ${learningRecord.status} end`,
          })
          .where(
            and(
              recordFilter,
              or(
                isNull(learningRecord.reviewedAt),
                lt(learningRecord.reviewedAt, reviewedAt)
              )
            )
          ),
    ]);
  } catch (error) {
    if (await saved()) return true;
    if (error instanceof AtomicGuardError) return false;
    throw error;
  }
  return true;
}
