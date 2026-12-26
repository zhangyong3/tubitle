import { z } from 'zod';

import { readDictionarySnapshots, type DictionarySnapshot } from './dictionary-snapshots';
import type { LearningSourceType } from './learning';
import type { ChoiceQuestion, ClozeQuestion } from './practice-exercises';
import { isVoiceLearningRecord } from './voice-learning';

export const practiceRatings = ['again', 'hard', 'remembered'] as const;
const analysisTranslationLine =
  /^[ \t]*(?:#{1,6}[ \t]+)?(?:\*\*)?翻译(?:\*\*)?[：:](?:\*\*)?[ \t]*(?:\r?\n[ \t]*)?([^\r\n]+)/mu;
export const practiceSubmission = z
  .object({
    id: z.string().uuid(),
    recordId: z
      .string()
      .min(1)
      .max(100)
      .regex(/^[\w-]+$/),
    result: z.enum([...practiceRatings, 'matched', 'choice', 'cloze']),
  })
  .strict();

export type PracticeSubmission = z.infer<typeof practiceSubmission>;
export type PracticeRating = (typeof practiceRatings)[number];

export function isPracticeRating(result: string): result is PracticeRating {
  return result === 'again' || result === 'hard' || result === 'remembered';
}

export interface PracticeCard {
  id: string;
  kind: 'word' | 'sentence';
  text: string;
  context: string;
  meaning: string;
  sentenceAnalysis?: string;
  contextTranslation?: string;
  partOfSpeech?: string;
  sourceLanguage: string | null;
  answerLanguage: string | null;
  videoId: string;
  videoTitle: string;
  startSeconds: number;
  endSeconds?: number | null;
  sourceType?: LearningSourceType;
  wordnet?: boolean;
  dictionaryEntry?: DictionarySnapshot;
}

export interface PracticeOverview {
  due: number;
  completed: number;
  practiced: number;
  recall: number | null;
  days: { day: string; count: number }[];
  queue: PracticeCard[];
  difficult: { card: PracticeCard; forgotten: number; attempts: number }[];
  match: PracticeCard[];
  choice: ChoiceQuestion[];
  listening: PracticeCard[];
  cloze: ClozeQuestion[];
  extra: PracticeCard[];
}

type SavedPracticeRecord = Pick<
  PracticeCard,
  | 'id'
  | 'text'
  | 'context'
  | 'videoId'
  | 'videoTitle'
  | 'startSeconds'
  | 'endSeconds'
  | 'sourceLanguage'
> & {
  sourceType?: string | null;
  kind: string;
  clientRecordId?: string;
  targetLanguage: string | null;
  translation: string;
  note: string;
  analysis: string | null;
};

export function languageTag(value: string | null | undefined) {
  if (!value) return null;
  try {
    return new Intl.Locale(value.replaceAll('_', '-')).baseName;
  } catch {
    return null;
  }
}

export function normalizePracticeText(text: string, language?: string | null) {
  const normalized = text.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  return language
    ? normalized.toLocaleLowerCase(language)
    : normalized.toLowerCase();
}

export function toPracticeCard(
  record: SavedPracticeRecord
): PracticeCard | null {
  const { id, kind, text, context, videoId, videoTitle, startSeconds } = record;
  if (kind !== 'word' && kind !== 'sentence') return null;

  const sourceLanguage = languageTag(record.sourceLanguage);
  const targetLanguage = languageTag(record.targetLanguage);
  const translation = record.translation.trim();
  const hasSentenceContext = context.trim() && context.trim() !== text.trim();
  // Mobile word saves store the translated subtitle in translation.
  const contextTranslation =
    kind === 'word'
      ? record.note.match(/^语境译文[：:]\s*([\s\S]+)$/u)?.[1]?.trim() ||
        (hasSentenceContext ? translation || undefined : undefined)
      : undefined;
  const base: Omit<PracticeCard, 'meaning' | 'answerLanguage'> = {
    id,
    kind,
    text,
    context,
    videoId,
    videoTitle,
    startSeconds,
    endSeconds: record.endSeconds ?? null,
    sourceType: (record.sourceType as LearningSourceType | undefined) ?? undefined,
    sourceLanguage,
    contextTranslation,
  };
  if (kind === 'sentence') {
    const analysis = isVoiceLearningRecord(record.clientRecordId) ? undefined : record.analysis?.trim();
    // Older records may only have a translation embedded in the analysis.
    const embeddedTranslation = analysis?.match(analysisTranslationLine)?.[1].trim();
    const meaning = translation || embeddedTranslation;
    if (!meaning) return null;
    const sentenceAnalysis = analysis && embeddedTranslation === meaning
      ? analysis.replace(analysisTranslationLine, '').trim()
      : analysis;
    return { ...base, meaning, sentenceAnalysis: sentenceAnalysis || undefined, answerLanguage: targetLanguage };
  }
  const dictionaries = readDictionarySnapshots(record.analysis);
  const dictionaryEntry = dictionaries.find(
    (entry) => (entry.provider === 'free-dictionary' || entry.provider === 'wordnet') && entry.senses.some(
      (sense) => sense.definitions.some((definition) => definition.trim())
    )
  );
  if (dictionaryEntry) base.dictionaryEntry = dictionaryEntry;
  const ordered = targetLanguage
    ? [
        ...dictionaries.filter(
          (entry) => languageTag(entry.language) === targetLanguage
        ),
        ...dictionaries,
      ]
    : dictionaries;
  const dictionary = ordered.find((entry) =>
    entry.senses.some((sense) =>
      sense.definitions.some((definition) => definition.trim())
    )
  );
  const sense = dictionary?.senses.find((entry) =>
    entry.definitions.some((definition) => definition.trim())
  );

  if (translation)
    return { ...base, meaning: translation, answerLanguage: targetLanguage };
  const definition = sense?.definitions.find((value) => value.trim())?.trim();
  if (definition) {
    return {
      ...base,
      meaning: definition,
      partOfSpeech: sense?.partOfSpeech,
      answerLanguage: languageTag(dictionary?.language),
      wordnet: dictionary?.provider === 'wordnet',
    };
  }
  return null;
}

export function practiceKey(card: PracticeCard) {
  return JSON.stringify([
    card.kind,
    card.sourceLanguage,
    card.answerLanguage,
    normalizePracticeText(card.text, card.sourceLanguage),
    normalizePracticeText(card.meaning, card.answerLanguage),
  ]);
}

export function nextReviewAt(
  rating: PracticeRating,
  now: Date,
  previousAt: Date | null,
  previousDue: Date | null
) {
  const dayMs = 86_400_000;
  if (rating === 'again') return new Date(now.getTime() + 600_000);
  const previousDays =
    previousAt && previousDue
      ? Math.round((previousDue.getTime() - previousAt.getTime()) / dayMs)
      : 1;
  const days =
    rating === 'hard' ? 1 : Math.min(365, Math.max(3, previousDays * 2));
  return new Date(now.getTime() + days * dayMs);
}

export function shuffled<T>(values: readonly T[], random = Math.random) {
  const copy = [...values];
  for (let index = copy.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [copy[swap], copy[index]] = [copy[index], copy[swap]];
  }
  return copy;
}

export function matchingRound(cards: PracticeCard[], random = Math.random) {
  const groups = new Map<string, PracticeCard[]>();
  for (const card of shuffled(cards, random)) {
    if (card.kind !== 'word' || !card.dictionaryEntry || card.text.length > 60)
      continue;
    const key = JSON.stringify([
      card.sourceLanguage,
      card.dictionaryEntry.language,
    ]);
    const group = groups.get(key) ?? [];
    group.push(card);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    const byExpression = new Map<string, PracticeCard[]>();
    for (const card of group) {
      const word = normalizePracticeText(card.text, card.sourceLanguage);
      const options = byExpression.get(word) ?? [];
      options.push(card);
      byExpression.set(word, options);
    }
    const clues = new Map(
      group.map((card) => {
        const entry = card.dictionaryEntry!;
        const normalize = (text: string) =>
          normalizePracticeText(text, entry.language);
        return [
          card.id,
          JSON.stringify([
            entry.phonetics?.map(normalize) ?? [],
            entry.senses.map(({ partOfSpeech, definitions, examples }) => [
              normalize(partOfSpeech),
              definitions.map(normalize),
              examples.map(normalize),
            ]),
          ]),
        ];
      })
    );
    const paired = new Map<string, PracticeCard>();
    function findMatch(word: string, tried: Set<string>): boolean {
      for (const card of byExpression.get(word) ?? []) {
        const meaning = clues.get(card.id)!;
        if (tried.has(meaning)) continue;
        tried.add(meaning);
        const previous = paired.get(meaning);
        if (
          !previous ||
          findMatch(
            normalizePracticeText(previous.text, previous.sourceLanguage),
            tried
          )
        ) {
          paired.set(meaning, card);
          return true;
        }
      }
      return false;
    }
    for (const word of byExpression.keys()) {
      findMatch(word, new Set());
      if (paired.size === 4) return [...paired.values()];
    }
  }
  return [];
}
