import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  sql,
} from 'drizzle-orm';

import { affectedRows, db } from '@/core/db';
import { atomic, AtomicGuardError, guard } from '@/core/db/atomic';
import {
  podcastEpisode as episode,
  learningRecord,
  podcastPreference as pref,
  podcastSource as source,
  user,
} from '@/config/db/schema';
import { MEMBERSHIP_CREDIT_COSTS } from '@/config/learning-plans';
import { getUuid } from '@/lib/hash';
import { planFor } from '@/lib/learning-plan';
import { VOICE_LEARNING_RECORD_PREFIX } from '@/lib/voice-learning';
import {
  getMembershipCredits,
  getPodcastQuota,
  MembershipCreditsError,
  PodcastMonthlyLimitError,
  withMembershipCharge,
} from '@/lib/membership-credits';
import {
  MAX_PODCAST_SOURCES,
  MIN_AUTO_PODCAST_SOURCES,
  normalizePodcastLanguage,
  PODCAST_INTERVAL_MS,
  PodcastError,
  podcastLanguages,
  RETENTION_MS,
  type AudioSegment,
  type PodcastScript,
} from '@/lib/podcast';
import { podcastFingerprint, sqlTime } from '@/lib/podcast-db';

function defaultPodcastLanguage(...candidates: (string | null | undefined)[]) {
  for (const candidate of candidates) {
    const code = candidate?.trim().toLowerCase();
    if (!code) continue;
    if (code === 'zh-tw' || code.startsWith('zh-hant')) return 'zh-TW';
    const language = podcastLanguages.find(
      (item) => item === code.split('-')[0]
    );
    if (language) return language;
  }
  return 'en';
}

export async function preference(userId: string) {
  const [existing] = await db()
    .select()
    .from(pref)
    .where(eq(pref.userId, userId));
  if (existing?.language) return existing;
  const [account] = await db()
    .select({ language: user.podcastLanguage, locale: user.locale })
    .from(user)
    .where(eq(user.id, userId));
  const language = defaultPodcastLanguage(account?.language, account?.locale);
  const values = { userId, language, enabled: 0 };
  const insert = db().insert(pref).values(values);
  if (typeof insert.onConflictDoNothing === 'function')
    await insert.onConflictDoNothing();
  else
    await insert.onDuplicateKeyUpdate({ set: { userId: sql`${pref.userId}` } });
  // Repair older empty preferences without overwriting a concurrent language choice.
  await db()
    .update(pref)
    .set({ language })
    .where(and(eq(pref.userId, userId), eq(pref.language, '')));
  return (await db().select().from(pref).where(eq(pref.userId, userId)))[0];
}
export async function needsPodcastLanguage(userId: string) {
  const [account] = await db()
    .select({ notice: user.podcastLanguageNotice })
    .from(user)
    .where(eq(user.id, userId));
  return !!account?.notice;
}

export async function setPreference(
  userId: string,
  input: { language?: string; enabled?: boolean; dismissNotice?: boolean }
) {
  await preference(userId);
  const language = input.language
    ? normalizePodcastLanguage(input.language)
    : undefined;
  if (input.enabled && !language && (await needsPodcastLanguage(userId)))
    throw new PodcastError('CONFIRM_PODCAST_LANGUAGE');
  await atomic((q) => [
    (language || input.enabled !== undefined) &&
      q
        .update(pref)
        .set({
          ...(language ? { language } : {}),
          ...(input.enabled !== undefined
            ? { enabled: input.enabled ? 1 : 0 }
            : {}),
        })
        .where(eq(pref.userId, userId)),
    language &&
      q
        .update(user)
        .set({ podcastLanguage: language, podcastLanguageNotice: 0 })
        .where(eq(user.id, userId)),
  ]);
  return preference(userId);
}
const sourceOwned = (userId: string) =>
  and(
    eq(learningRecord.userId, userId),
    isNull(learningRecord.deletedAt),
    isNotNull(learningRecord.sourceLanguage),
    sql`${learningRecord.clientRecordId} not like ${VOICE_LEARNING_RECORD_PREFIX + '%'}`
  );

const supportedLanguage = (language: string) =>
  podcastLanguages.some(
    (item) =>
      item.toLowerCase().split('-')[0] === language.toLowerCase().split('-')[0]
  );

const manualSourceLanguage = (language: string | null) =>
  language && supportedLanguage(language)
    ? defaultPodcastLanguage(language)
    : null;

export async function manualMaterials(
  userId: string,
  page: number,
  kind?: 'word' | 'sentence'
) {
  const pageSize = 20;
  const batchSize = 100;
  const maxIterations = 10;
  const safePage = Math.max(1, Math.min(25, Math.floor(page) || 1));
  const first = (safePage - 1) * pageSize;
  const latestFirst = [desc(learningRecord.createdAt), desc(learningRecord.id)];
  // Interleave the two kinds in All so a long run of lookups doesn't bury sentences.
  const order = kind
    ? latestFirst
    : [
        sql`row_number() over (partition by ${learningRecord.kind} order by ${sql.join(latestFirst, sql`, `)})`,
        ...latestFirst,
      ];
  const filters = and(
    sourceOwned(userId),
    kind
      ? eq(learningRecord.kind, kind)
      : inArray(learningRecord.kind, ['word', 'sentence']),
    sql`(${learningRecord.kind} = 'word' or length(trim(${learningRecord.analysis})) > 0)`
  );
  const rows: {
    id: string;
    kind: string;
    text: string;
    sourceLanguage: string;
    fingerprint: string;
  }[] = [];
  const seen = new Set<string>();
  for (
    let iter = 0, offset = 0;
    iter < maxIterations;
    iter++, offset += batchSize
  ) {
    const batch: Pick<
      typeof learningRecord.$inferSelect,
      'id' | 'kind' | 'text' | 'sourceLanguage'
    >[] = await db()
      .select({
        id: learningRecord.id,
        kind: learningRecord.kind,
        text: learningRecord.text,
        sourceLanguage: learningRecord.sourceLanguage,
      })
      .from(learningRecord)
      .where(filters)
      .orderBy(...order)
      .limit(batchSize)
      .offset(offset);
    for (const row of batch) {
      const sourceLanguage = manualSourceLanguage(row.sourceLanguage);
      if (!sourceLanguage) continue;
      const fingerprint = podcastFingerprint(row);
      if (seen.has(fingerprint)) continue;
      seen.add(fingerprint);
      if (seen.size <= first) continue;
      if (rows.length === pageSize) return { rows, hasMore: true };
      rows.push({ ...row, sourceLanguage, fingerprint });
    }
    if (batch.length < batchSize) return { rows, hasMore: false };
  }
  return { rows, hasMore: false };
}

async function selectedMaterials(userId: string, ids: string[]) {
  const records: (typeof learningRecord.$inferSelect)[] = await db()
    .select()
    .from(learningRecord)
    .where(and(sourceOwned(userId), inArray(learningRecord.id, ids)));
  const ordered = new Map(records.map((row) => [row.id, row]));
  const language = manualSourceLanguage(records[0]?.sourceLanguage ?? null);
  if (
    !ids.length ||
    ids.length > MAX_PODCAST_SOURCES ||
    new Set(ids).size !== ids.length ||
    records.length !== ids.length ||
    !language ||
    records.some(
      (row) =>
        manualSourceLanguage(row.sourceLanguage) !== language ||
        !['word', 'sentence'].includes(row.kind)
    ) ||
    new Set(records.map(podcastFingerprint)).size !== records.length
  ) {
    throw new PodcastError('INVALID_PODCAST_SELECTION', 400);
  }
  return { language, rows: ids.map((id) => ordered.get(id)!) };
}

export async function selectSources(
  userId: string,
  now = new Date(),
  minSources = MIN_AUTO_PODCAST_SOURCES
) {
  const [records, used] = await Promise.all([
    db()
      .select()
      .from(learningRecord)
      .where(
        and(
          sourceOwned(userId),
          isNull(learningRecord.lastPodcastAt),
          inArray(learningRecord.status, ['new', 'learning']),
          gt(learningRecord.createdAt, new Date(now.getTime() - RETENTION_MS))
        )
      )
      .orderBy(desc(learningRecord.createdAt))
      .limit(500),
    db()
      .select({
        fingerprint: learningRecord.podcastFingerprint,
        text: learningRecord.text,
        sourceLanguage: learningRecord.sourceLanguage,
      })
      .from(learningRecord)
      .where(
        and(
          eq(learningRecord.userId, userId),
          isNotNull(learningRecord.lastPodcastAt)
        )
      )
      .orderBy(desc(learningRecord.lastPodcastAt))
      .limit(500),
  ]);
  const seen = new Set<string>(
    used
      .filter(
        (row: { fingerprint: string | null; text: string }) =>
          row.fingerprint || row.text.trim()
      )
      .map(
        (row: {
          fingerprint: string | null;
          text: string;
          sourceLanguage: string | null;
        }) => row.fingerprint || podcastFingerprint(row)
      )
  );
  const groups = new Map<string, (typeof learningRecord.$inferSelect)[]>();
  for (const row of records) {
    if (!row.sourceLanguage || !supportedLanguage(row.sourceLanguage)) continue;
    const key = podcastFingerprint(row);
    if (seen.has(key)) continue;
    seen.add(key);
    const list = groups.get(row.sourceLanguage) ?? [];
    list.push(row);
    groups.set(row.sourceLanguage, list);
  }
  const selected = [...groups.entries()]
    .filter(([, rows]) => rows.length >= minSources)
    .sort(([, a], [, b]) => b.length - a.length)[0];
  if (!selected) throw new PodcastError('NOT_ENOUGH_MATERIAL');
  return {
    language: selected[0],
    rows: selected[1].slice(0, MAX_PODCAST_SOURCES),
  };
}

async function countInFlightEpisodes(userId: string, now = new Date()) {
  const rows = await db()
    .select({ id: episode.id })
    .from(episode)
    .where(
      and(
        eq(episode.userId, userId),
        inArray(episode.status, ['queued', 'working', 'retry']),
        gt(episode.expiresAt, now)
      )
    );
  return rows.length;
}

async function checkPodcastQuota(
  userId: string,
  now = new Date(),
  inFlightCount = 0
) {
  const membership = await getMembershipCredits(userId, now);
  const quota = await getPodcastQuota(userId, membership);
  if (quota.remaining <= inFlightCount)
    throw new PodcastError('PODCAST_MONTHLY_LIMIT', 403);
  if (
    membership.balance <
    (inFlightCount + 1) * MEMBERSHIP_CREDIT_COSTS.podcast
  )
    throw new PodcastError('INSUFFICIENT_CREDITS', 403);
  return membership;
}

export async function createEpisode(
  userId: string,
  now = new Date(),
  selection?: { recordIds: string[] } | { automatic: true }
) {
  const manual = Boolean(selection && 'recordIds' in selection);
  if (manual && (await needsPodcastLanguage(userId)))
    throw new PodcastError('CONFIRM_PODCAST_LANGUAGE');
  const p = await preference(userId);
  if (!manual && p.activeEpisodeId) {
    const prior = await ownedEpisode(userId, p.activeEpisodeId, now);
    if (prior) return prior;
  }
  if (selection && 'automatic' in selection && !p.enabled)
    throw new PodcastError('PODCAST_AUTO_DISABLED');
  const inFlightCount = manual ? await countInFlightEpisodes(userId, now) : 0;
  const { plan } = await checkPodcastQuota(userId, now, inFlightCount);
  if (!manual && p.nextDueAt && p.nextDueAt > now)
    throw new PodcastError('PODCAST_NOT_DUE');
  const selected = manual
    ? await selectedMaterials(userId, (selection as { recordIds: string[] }).recordIds)
    : await selectSources(userId, now);
  if (![p.language, selected.language].every(supportedLanguage))
    throw new PodcastError('TTS_LANGUAGE_UNSUPPORTED');
  const id = getUuid();
  await atomic((q) => [
    guard({
      table: pref,
      column: 'userId',
      where: eq(pref.userId, userId),
      require: sql`${manual ? sql`1 = 1` : sql`${pref.activeEpisodeId} is null`} and ${pref.language} = ${p.language}
        ${manual ? sql`` : sql`and (${pref.nextDueAt} is null or ${pref.nextDueAt} <= ${sqlTime(now)})`}
        ${selection && 'automatic' in selection ? sql`and ${pref.enabled} = 1` : sql``}`,
      message: 'PODCAST_ALREADY_RESERVED',
    }),
    ...selected.rows.map((row) =>
      guard({
        table: learningRecord,
        column: 'id',
        where: eq(learningRecord.id, row.id),
        require: and(
          sourceOwned(userId),
          eq(learningRecord.sourceLanguage, row.sourceLanguage!),
          manual ? undefined : isNull(learningRecord.lastPodcastAt)
        )!,
        message: 'INVALID_PODCAST_SELECTION',
      })
    ),
    q.insert(episode).values({
      id,
      userId,
      kind: plan,
      sourceLanguage: selected.language,
      translationLanguage: p.language,
      title: '',
      status: 'queued',
      createdAt: now,
      expiresAt: new Date(now.getTime() + RETENTION_MS),
    }),
    ...selected.rows.map((row) =>
      q
        .insert(source)
        .values({ id: getUuid(), episodeId: id, recordId: row.id })
    ),
    ...(!manual || !p.activeEpisodeId
      ? [
          q
            .update(pref)
            .set({
              activeEpisodeId: id,
              ...(!manual
                ? { nextDueAt: new Date(now.getTime() + PODCAST_INTERVAL_MS) }
                : {}),
            })
            .where(eq(pref.userId, userId)),
        ]
      : []),
  ]);
  return ownedEpisode(userId, id, now);
}
export async function ownedEpisode(
  userId: string,
  id: string,
  now = new Date()
) {
  const [row] = await db()
    .select()
    .from(episode)
    .where(
      and(
        eq(episode.id, id),
        eq(episode.userId, userId),
        gt(episode.expiresAt, now),
        sql`${episode.status} <> 'deleting'`
      )
    );
  return row || null;
}
export async function listEpisodes(userId: string, page = 1) {
  return db()
    .select()
    .from(episode)
    .where(
      and(
        eq(episode.userId, userId),
        gt(episode.expiresAt, new Date()),
        sql`${episode.status} <> 'deleting'`
      )
    )
    .orderBy(desc(episode.createdAt))
    .limit(10)
    .offset((page - 1) * 10);
}
export async function sourcesFor(id: string) {
  return db()
    .select({ record: learningRecord })
    .from(source)
    .innerJoin(learningRecord, eq(source.recordId, learningRecord.id))
    .where(eq(source.episodeId, id));
}
export function planInvalidateForRecords(q: Pick<ReturnType<typeof db>, 'select' | 'update'>, userId: string, recordIds: string[]) {
  return markDeletingQuery(q, userId, inArray(
    episode.id,
    q.select({ id: source.episodeId }).from(source).where(inArray(source.recordId, recordIds))
  ));
}
export async function invalidateForRecord(userId: string, recordId: string) {
  await planInvalidateForRecords(db(), userId, [recordId]);
}
function markDeletingQuery(q: Pick<ReturnType<typeof db>, 'update'>, userId: string, filter: ReturnType<typeof eq>) {
  return q
    .update(episode)
    .set({
      status: 'deleting',
      script: null,
      title: '',
      leaseToken: null,
      leaseUntil: null,
    })
    .where(and(eq(episode.userId, userId), filter));
}
export async function markDeleting(userId: string, id: string) {
  await markDeletingQuery(db(), userId, eq(episode.id, id));
}
export async function updateProgress(
  userId: string,
  id: string,
  input: {
    client: string;
    sequence: number;
    segment: number;
    offset: number;
    deltaMs: number;
  },
  now = new Date()
) {
  const row = await ownedEpisode(userId, id, now);
  if (!row || row.status !== 'ready') throw new PodcastError('NOT_FOUND', 404);
  const manifest: AudioSegment[] = JSON.parse(row.manifest || '[]');
  if (
    !manifest[input.segment] ||
    input.offset > manifest[input.segment].durationMs + 1000
  )
    throw new PodcastError('INVALID_PROGRESS', 400);
  if (
    row.playbackClient === input.client &&
    row.playbackSequence >= input.sequence
  )
    return;
  const maxElapsed = row.lastListenedAt
    ? Math.max(0, now.getTime() - row.lastListenedAt.getTime())
    : 0;
  const delta = Math.min(input.deltaMs, 30000, maxElapsed);
  const coverage = new Set<number>(JSON.parse(row.coverage || '[]'));
  const advance = input.offset - row.progressOffset;
  if (
    row.playbackClient === input.client &&
    row.progress === input.segment &&
    delta > 0 &&
    advance > 0 &&
    advance <= delta * 2 + 1000
  ) {
    const prefix = manifest
      .slice(0, input.segment)
      .reduce((n, s) => n + s.durationMs, 0);
    for (
      let second = Math.ceil((prefix + row.progressOffset) / 1000);
      second < Math.floor((prefix + input.offset) / 1000);
      second++
    )
      if (second >= 0 && second < 360) coverage.add(second);
  }
  const complete = coverage.size >= Math.floor(row.durationMs / 1000) * 0.95;
  await db()
    .update(episode)
    .set({
      coverage: JSON.stringify([...coverage].sort((a, b) => a - b)),
      completedAt: row.completedAt || (complete ? now : null),
      progress: input.segment,
      progressOffset: input.offset,
      lastListenedAt: now,
      playbackSequence: input.sequence,
      playbackClient: input.client,
      listenedMs: sql`${episode.listenedMs}+${delta}`,
    })
    .where(
      and(
        eq(episode.id, id),
        eq(episode.userId, userId),
        eq(episode.status, 'ready'),
        gt(episode.expiresAt, now),
        sql`${episode.playbackSequence} = ${row.playbackSequence}`,
        row.lastListenedAt
          ? eq(episode.lastListenedAt, row.lastListenedAt)
          : isNull(episode.lastListenedAt)
      )
    );
}
export const MAX_PODCAST_ATTEMPTS = 3;

export async function failExhausted(now = new Date()) {
  const where = and(
    inArray(episode.status, ['queued', 'working', 'retry']),
    gte(episode.attempts, MAX_PODCAST_ATTEMPTS),
    gt(episode.expiresAt, now),
    sql`(${episode.leaseUntil} is null or ${episode.leaseUntil} < ${sqlTime(now)})`
  );
  // Skip acquiring a SQLite write lock every 1s when there are no exhausted rows.
  const [candidate] = await db()
    .select({ id: episode.id })
    .from(episode)
    .where(where)
    .limit(1);
  if (!candidate) return;
  await db()
    .update(episode)
    .set({
      status: 'failed',
      errorCode: 'GENERATION_FAILED',
      leaseToken: null,
      leaseUntil: null,
      retryAt: null,
    })
    .where(where);
}

export async function claim(id: string, now = new Date()) {
  const token = getUuid();
  const result = await db()
    .update(episode)
    .set({
      leaseToken: token,
      leaseUntil: new Date(now.getTime() + 150000),
      status: 'working',
      attempts: sql`${episode.attempts} + 1`,
      errorCode: null,
      retryAt: null,
    })
    .where(
      and(
        eq(episode.id, id),
        inArray(episode.status, ['queued', 'working', 'retry']),
        lt(episode.attempts, MAX_PODCAST_ATTEMPTS),
        gt(episode.expiresAt, now),
        sql`(${episode.leaseUntil} is null or ${episode.leaseUntil} < ${sqlTime(now)})`,
        sql`(${episode.retryAt} is null or ${episode.retryAt} <= ${sqlTime(now)})`
      )
    );
  if (affectedRows(result) === 0) {
    await db()
      .update(episode)
      .set({
        status: 'failed',
        errorCode: 'GENERATION_FAILED',
        leaseToken: null,
        leaseUntil: null,
        retryAt: null,
      })
      .where(
        and(
          eq(episode.id, id),
          inArray(episode.status, ['queued', 'working', 'retry']),
          gte(episode.attempts, MAX_PODCAST_ATTEMPTS),
          gt(episode.expiresAt, now),
          sql`(${episode.leaseUntil} is null or ${episode.leaseUntil} < ${sqlTime(now)})`
        )
      );
    return null;
  }
  const [row] = await db()
    .select()
    .from(episode)
    .where(and(eq(episode.id, id), eq(episode.leaseToken, token)));
  return row || null;
}
export async function checkpoint(
  id: string,
  token: string,
  values: Record<string, unknown>
) {
  const result = await db()
    .update(episode)
    .set({ ...values, leaseToken: null, leaseUntil: null })
    .where(
      and(
        eq(episode.id, id),
        eq(episode.leaseToken, token),
        eq(episode.status, 'working'),
        gt(episode.expiresAt, new Date())
      )
    );
  if (affectedRows(result) !== 1) throw new PodcastError('LEASE_LOST');
}
export async function publish(
  row: any,
  script: PodcastScript,
  manifest: AudioSegment[],
  now = new Date()
) {
  const records = await sourcesFor(row.id);
  if (
    !records.length ||
    records.some(
      (s: any) => s.record.deletedAt || s.record.userId !== row.userId
    )
  )
    throw new PodcastError('SOURCE_DELETED');
  if (row.kind === 'pro' && (await planFor(row.userId, now)) !== 'pro')
    throw new PodcastError('PRO_EXPIRED');
  try {
    await withMembershipCharge({
      userId: row.userId,
      action: 'podcast',
      videos: records.map((entry: any) => ({
        videoId: entry.record.videoId,
        videoTitle: entry.record.videoTitle,
      })),
      requestId: row.id,
      now,
      steps: (q) => [
        guard({
          table: episode,
          column: 'id',
          where: eq(episode.id, row.id),
          require: sql`${episode.leaseToken} = ${row.leaseToken} and ${episode.status} = 'working' and ${episode.expiresAt} > ${sqlTime(now)}`,
          message: 'LEASE_LOST',
        }),
        ...records.map((s: any) =>
          guard({
            table: learningRecord,
            column: 'id',
            where: eq(learningRecord.id, s.record.id),
            require: sql`${learningRecord.deletedAt} is null`,
            message: 'SOURCE_DELETED',
          })
        ),
        q
          .update(episode)
          .set({
            status: 'ready',
            title: script.title,
            manifest: JSON.stringify(manifest),
            durationMs: manifest.reduce((s, r) => s + r.durationMs, 0),
            publishedAt: now,
            leaseToken: null,
            leaseUntil: null,
            errorCode: null,
          })
          .where(eq(episode.id, row.id)),
        q
          .update(pref)
          .set({
            activeEpisodeId: null,
            nextDueAt: new Date(now.getTime() + PODCAST_INTERVAL_MS),
            ...(row.kind === 'trial' ? { trialConsumedAt: now } : {}),
          })
          .where(eq(pref.userId, row.userId)),
        ...records.map((s: any) =>
          q
            .update(learningRecord)
            .set({
              lastPodcastAt: now,
              podcastFingerprint: podcastFingerprint(s.record),
            })
            .where(eq(learningRecord.id, s.record.id))
        ),
      ],
    });
  } catch (error) {
    if (error instanceof PodcastMonthlyLimitError)
      throw new PodcastError(error.message, 403);
    if (error instanceof MembershipCreditsError)
      throw new PodcastError('INSUFFICIENT_CREDITS', 403);
    if (error instanceof AtomicGuardError && error.message === 'LEASE_LOST')
      throw new PodcastError('LEASE_LOST');
    throw error;
  }
}
export async function pendingIds(limit = 25, now = new Date()) {
  await failExhausted(now);
  return db()
    .select({ id: episode.id })
    .from(episode)
    .where(
      and(
        inArray(episode.status, ['queued', 'working', 'retry']),
        lt(episode.attempts, MAX_PODCAST_ATTEMPTS),
        gt(episode.expiresAt, now),
        sql`(${episode.retryAt} is null or ${episode.retryAt} <= ${sqlTime(now)})`,
        sql`(${episode.leaseUntil} is null or ${episode.leaseUntil} < ${sqlTime(now)})`
      )
    )
    .orderBy(asc(episode.createdAt))
    .limit(limit);
}
export async function schedule(limit = 25) {
  const due = await db()
    .select()
    .from(pref)
    .where(
      and(
        eq(pref.enabled, 1),
        isNull(pref.activeEpisodeId),
        sql`(${pref.scanAfter} is null or ${pref.scanAfter} <= ${sqlTime(new Date())})`,
        sql`(${pref.nextDueAt} is null or ${pref.nextDueAt} <= ${sqlTime(new Date())})`
      )
    )
    .orderBy(asc(pref.scanAfter))
    .limit(limit);
  for (const p of due) {
    try {
      if ((await planFor(p.userId)) === 'pro')
        await createEpisode(p.userId, new Date(), { automatic: true });
    } catch (error) {
      if (
        !(error instanceof PodcastError) &&
        !String(error).includes('PODCAST_ALREADY_RESERVED')
      )
        throw error;
    } finally {
      await db()
        .update(pref)
        .set({ scanAfter: new Date(Date.now() + 3600000) })
        .where(and(eq(pref.userId, p.userId), isNull(pref.activeEpisodeId)));
    }
  }
}
export async function retryEpisode(userId: string, id: string) {
  const row = await ownedEpisode(userId, id);
  if (
    !row ||
    row.manualRetries >= 3 ||
    !['failed', 'blocked'].includes(row.status)
  )
    throw new PodcastError('NOT_RETRYABLE');
  await checkPodcastQuota(userId);
  await db()
    .update(episode)
    .set({
      status: 'queued',
      attempts: 0,
      manualRetries: row.manualRetries + 1,
      retryAt: null,
      errorCode: null,
      ...(['AUDIO_TOO_LONG', 'AUDIO_DURATION_OUT_OF_RANGE'].includes(
        row.errorCode || ''
      )
        ? { script: null, manifest: null }
        : {}),
    })
    .where(
      and(
        eq(episode.id, id),
        eq(episode.status, row.status),
        eq(episode.manualRetries, row.manualRetries)
      )
    );
  return row;
}
