import { analysisSections } from '../../../extension/src/shared/analysis-layout';
import type { DictionarySnapshot } from './dictionary-snapshots';
import { languageTag, normalizePracticeText, shuffled, type PracticeCard } from './practice';
import { inflectionCandidates } from './wordnet';

export interface ChoiceQuestion {
  kind: 'choice';
  recordId: string;
  definition: string;
  definitionLanguage: string | null;
  sourceLanguage: string | null;
  options: string[];
  answer: string;
  video?: Pick<PracticeCard, 'videoId' | 'startSeconds' | 'endSeconds'>;
  credit?: Pick<DictionarySnapshot, 'provider' | 'sourceUrl'>;
  lookup: {
    context: string;
    contextTranslation?: string;
    meaning: string;
    answerLanguage: string | null;
    sources: DictionarySnapshot[];
    note?: string;
  };
}

export interface ClozeQuestion {
  kind: 'cloze';
  card: PracticeCard;
  before: string;
  answer: string;
  after: string;
  sources?: DictionarySnapshot[];
}

const languageOf = (tag: string | null | undefined) =>
  tag ? languageTag(tag)?.split('-')[0] ?? null : null;

export function practiceClipEnd(card: Pick<PracticeCard, 'startSeconds' | 'endSeconds'>) {
  return card.endSeconds != null && card.endSeconds > card.startSeconds
    ? card.endSeconds
    : undefined;
}

export function hasPracticeVideo(card: Pick<PracticeCard, 'videoId'>) {
  return /^[\w-]{11}$/.test(card.videoId);
}

export function canListenToCard(card: PracticeCard) {
  if (
    hasPracticeVideo(card) &&
    practiceClipEnd(card) !== undefined &&
    (card.kind === 'sentence' ||
      Boolean(card.context.trim() && card.contextTranslation))
  ) {
    return true;
  }
  if (!hasPracticeVideo(card) && card.sourceType && card.sourceType !== 'youtube') {
    return card.kind === 'sentence'
      ? Boolean(card.text.trim())
      : Boolean(card.context.trim() && (card.contextTranslation || card.meaning));
  }
  return false;
}

export function normalizeClozeAnswer(value: string, language: string | null) {
  return normalizePracticeText(value.replace(/[‘’]/g, "'"), language);
}

function sentenceSpan(sentence: string, label: string, language: string | null, earliest = false) {
  const words = label.trim().split(/\s+/u);
  const escape = (word: string) =>
    word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['‘’]/g, "['‘’]");
  // Scripts without inter-word spaces need literal matching inside the line.
  const bounded = !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u.test(label);
  const pattern = (body: string) => new RegExp(
    bounded ? `(?<![\\p{L}\\p{M}\\p{N}])${body}(?![\\p{L}\\p{M}\\p{N}])` : body,
    'giu'
  );
  const literal = pattern(words.map(escape).join('\\s+')).exec(sentence);
  if ((literal && !earliest) || languageOf(language) !== 'en' || !/^[a-z]+$/i.test(words[0]))
    return literal;

  const [first, ...rest] = words;
  const inflected = pattern(['([a-z]+)', ...rest.map(escape)].join('\\s+'));
  const match = [...sentence.matchAll(inflected)].find((match) =>
    inflectionCandidates(match[1].toLowerCase()).some(({ lemma }) => lemma === first.toLowerCase())
  );
  return match && (!literal || match.index! < literal.index) ? match : literal;
}

export function toClozeQuestion(card: PracticeCard): ClozeQuestion | undefined {
  const sentence = card.kind === 'sentence' ? card.text : card.context;
  if (!sentence.trim()) return;
  const phrases = card.kind === 'word' ? [card.text] : phraseEntries(card).map(({ phrase }) => phrase);
  for (const phrase of phrases) {
    if (!phrase || phrase.length > 80) continue;
    const match = sentenceSpan(sentence, phrase, card.sourceLanguage);
    if (match?.index === undefined || match[0].trim() === sentence.trim()) continue;
    const before = sentence.slice(0, match.index);
    const after = sentence.slice(match.index + match[0].length);
    if (!/[\p{L}\p{N}]/u.test(before + after)) continue;
    return { kind: 'cloze', card, before, answer: match[0], after };
  }
}

function phraseEntries(card: PracticeCard) {
  const lines = analysisSections(card.sentenceAnalysis ?? '')
    .find(({ heading }) => heading === '短语')?.lines ?? [];
  return lines.flatMap((line) => {
    if (/^(?:例句|例|example)\s*[:：]/iu.test(line)) return [];
    const [label] = line.split(/[:：]|\s+[–—-]\s+|[（(]/u, 1);
    const phrase = label.replace(/^[\s*`"'“‘「『]+|[\s*`"'”’」』.。…]+$/gu, '');
    const definition = line.slice(label.length)
      .split(/\s*(?:例句|例|example)\s*[:：]|\s*e\.g\./iu, 1)[0]
      .replace(/^[\s*`：:–—（(]+|[\s*`：:）)]+$/gu, '');
    return phrase ? [{ phrase, definition }] : [];
  });
}

export function clozeMeaningHint({ card, answer }: ClozeQuestion) {
  const dictionary = card.kind === 'word' ? definitionsFor(card) : undefined;
  const phrases = card.kind === 'sentence' ? phraseEntries(card).filter(({ phrase }) =>
    sentenceSpan(answer, phrase, card.sourceLanguage)?.[0] === answer
  ) : [];
  const phraseDefinitions = [...new Set(phrases.map(({ definition }) => definition).filter(Boolean))];
  const definition = dictionary?.definition || phraseDefinitions.join('\n') || card.contextTranslation || card.meaning;
  // A saved definition can repeat the headword or an inflected form.
  const labels = new Set([...(card.kind === 'word' ? [card.text] : phrases.map(({ phrase }) => phrase)), answer]);
  return {
    text: [...labels].reduce((text, label) => maskPracticeExpression(text, label, card.sourceLanguage), definition),
    language: dictionary ? dictionary.language : card.answerLanguage,
  };
}

export function maskPracticeExpression(text: string, label: string, language: string | null) {
  if (!label.trim()) return text;
  let masked = '';
  let match = sentenceSpan(text, label, language, true);
  while (match?.index !== undefined && match[0]) {
    masked += text.slice(0, match.index) + '…';
    text = text.slice(match.index + match[0].length);
    match = sentenceSpan(text, label, language, true);
  }
  return masked + text;
}

function definitionsFor(card: PracticeCard) {
  const entry = card.dictionaryEntry;
  const definitions = entry?.senses.flatMap((sense) => sense.definitions.map((definition, index) => ({
    definition: definition.trim(),
    translated: sense.definitionTranslations?.[index]?.trim(),
  }))) ?? [];
  const preferred = definitions.find(({ translated }) => translated);
  const direct = card.meaning !== card.contextTranslation ? card.meaning.trim() : '';
  const definition = preferred?.translated || definitions.find((item) => item.definition)?.definition || direct;
  if (!definition) return;
  const language = preferred?.translated
    ? languageTag(entry?.translationLanguage)
    : definitions.some((item) => item.definition === definition)
      ? languageTag(entry?.language)
      : card.answerLanguage;
  const known = [direct, ...definitions.flatMap(({ definition, translated }) => [definition, translated ?? ''])]
    .map((text) => normalizePracticeText(text, language).replace(/[\p{P}\p{Z}\s]+$/gu, ''))
    .filter(Boolean);
  return {
    definition,
    language,
    known: new Set(known),
    credit: entry && { provider: entry.provider, sourceUrl: entry.sourceUrl },
  };
}

export function choiceRound(cards: PracticeCard[], random = Math.random): ChoiceQuestion[] {
  const groups = new Map<string | null, Map<string, { card: PracticeCard; clue: NonNullable<ReturnType<typeof definitionsFor>> }>>();
  for (const card of shuffled(cards, random)) {
    if (card.kind !== 'word' || card.text.length > 60 || !card.text.trim()) continue;
    const clue = definitionsFor(card);
    if (!clue) continue;
    const language = languageOf(card.sourceLanguage);
    const group = groups.get(language) ?? new Map();
    const expression = normalizePracticeText(card.text, card.sourceLanguage);
    const existing = group.get(expression);
    if (existing) {
      clue.known.forEach((definition) => existing.clue.known.add(definition));
    } else {
      group.set(expression, { card, clue });
    }
    groups.set(language, group);
  }

  const questions: ChoiceQuestion[] = [];
  for (const group of groups.values()) {
    if (group.size < 4) continue;
    const candidates = [...group.values()];
    for (const { card, clue } of candidates) {
      const distractors = [];
      for (const other of candidates) {
        if (other.card.id === card.id || [...other.clue.known].some((definition) => clue.known.has(definition)))
          continue;
        distractors.push(other.card.text);
        if (distractors.length === 3) break;
      }
      if (distractors.length !== 3) continue;
      questions.push({
        kind: 'choice',
        recordId: card.id,
        definition: clue.definition,
        definitionLanguage: clue.language,
        sourceLanguage: card.sourceLanguage,
        options: shuffled([card.text, ...distractors], random),
        answer: card.text,
        video: hasPracticeVideo(card) ? {
          videoId: card.videoId,
          startSeconds: card.startSeconds,
          endSeconds: card.endSeconds,
        } : undefined,
        credit: clue.credit,
        lookup: {
          context: card.context,
          contextTranslation: card.contextTranslation,
          meaning: card.meaning,
          answerLanguage: card.answerLanguage,
          sources: card.dictionaryEntry ? [card.dictionaryEntry] : [],
        },
      });
      if (questions.length === 10) return questions;
    }
  }
  return questions;
}
