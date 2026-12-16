import { decodeTextEntities } from "../shared/text-entities";
import { normalizeCaptionWhitespace, type TranscriptCue } from "../shared/youtube-transcript";
import { selectSourceTrack } from "../shared/caption-tracks";
export { selectSourceTrack } from "../shared/caption-tracks";
import { languageFamily, shouldSkipTranslation } from "../shared/languages";
import { DEFAULT_SETTINGS } from "../shared/settings";
import type { ExtensionSettings } from "../shared/types";
import type { CaptionSentence, CaptionTrack } from "../shared/types";

interface Json3Segment {
  utf8?: string;
  tOffsetMs?: number;
}

interface Json3Event {
  tStartMs?: number;
  dDurationMs?: number;
  segs?: Json3Segment[];
}

interface Json3Payload {
  events?: Json3Event[];
}

interface CaptionCue extends TranscriptCue {
  timedOffsets?: Map<number, number>;
}

export interface BilingualCaptions {
  sourceLanguage?: string;
  sentences: CaptionSentence[];
  officialTranslations: Map<string, string>;
}

const captionOffsets = new WeakMap<CaptionSentence, (offset: number) => number>();

export function captionWordStart(sentence: CaptionSentence, offset: number): number {
  return captionOffsets.get(sentence)?.(offset) ?? sentence.startMs;
}

function normalizeText(text: string): string {
  return normalizeCaptionWhitespace(decodeTextEntities(text));
}

function removeOverlap(previous: string, next: string): string {
  const words = next.match(/\S+\s*/g) ?? [];
  let length = 0;
  let overlap = 0;
  for (const word of words) {
    length += word.length;
    if (length > 80) break;
    const prefix = next.slice(0, length).trimEnd().toLowerCase();
    const start = previous.length - prefix.length;
    if (prefix.length >= 4 && start >= 0 && (start === 0 || previous[start - 1] === " ") &&
      previous.slice(start).toLowerCase() === prefix) overlap = length;
  }
  return next.slice(overlap);
}

interface PositionedCue extends CaptionCue {
  offset: number;
}

const MAX_CAPTION_DURATION_MS = 10_000;
const MAX_CAPTION_WORDS = 20;
const MIN_SPLIT_WORDS = 3;
// Reading budget approximates display width. Dense CJK text gets a shorter cap.
const MAX_READING_UNITS = 200;
const WIDE_CAPTION_CHARACTER = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}，。！？；：、]/u;
const JOIN_GAP_MS = 1400;
const CAPTION_SCRIPTS = [
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu,
  /\p{Script=Latin}/gu,
  /\p{Script=Arabic}/gu,
  /\p{Script=Cyrillic}/gu,
  /\p{Script=Thai}/gu
];

function dominantScript(text: string): RegExp | undefined {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  return CAPTION_SCRIPTS.find((script) => (text.match(script)?.length ?? 0) > letters / 2);
}

function hasBilingualLines(text: string): boolean {
  const scripts = new Set(text.split("\n").map(dominantScript).filter(Boolean));
  return scripts.size > 1;
}

function unwrapMonolingualCue(cue: CaptionCue): CaptionCue {
  if (!cue.text.includes("\n") || cue.preserveLines || hasBilingualLines(cue.text)) return cue;
  const text = cue.text.replace(/\n+/g, " ");
  const timedOffsets = cue.timedOffsets && new Map(
    [...cue.timedOffsets].map(([position, time]) => [cue.text.slice(0, position).replace(/\n+/g, " ").length, time])
  );
  return { ...cue, text, timedOffsets };
}

function isRollingPrefix(prefix: string, text: string): boolean {
  return text === prefix || (text.startsWith(prefix) && /^[\s.,!?;:。，！？；：]/u.test(text.slice(prefix.length)));
}

function collapseRollingCues(cues: CaptionCue[]): CaptionCue[] {
  const result: CaptionCue[] = [];
  for (const cue of cues) {
    const previous = result.at(-1);
    const current = cue.text.toLowerCase();
    const prior = previous?.text.toLowerCase();
    // Consecutive nonoverlapping cues can be genuine repetition.
    if (previous && prior && cue.startMs < previous.endMs && isRollingPrefix(prior, current)) {
      previous.text = cue.text;
      previous.timedOffsets = new Map([...previous.timedOffsets ?? [], ...cue.timedOffsets ?? []]);
      previous.endMs = Math.max(previous.endMs, cue.endMs);
    } else if (previous && prior && cue.startMs < previous.endMs && isRollingPrefix(current, prior)) {
      previous.endMs = Math.max(previous.endMs, cue.endMs);
    } else if (previous && cue.startMs === previous.startMs && hasBilingualLines(previous.text + "\n" + cue.text)) {
      // YouTube can send simultaneous source and translation lines as separate cues.
      const offset = previous.text.length + 1;
      previous.text += "\n" + cue.text;
      previous.endMs = Math.max(previous.endMs, cue.endMs);
      if (cue.timedOffsets?.size) {
        previous.timedOffsets ??= new Map();
        for (const [position, time] of cue.timedOffsets) {
          previous.timedOffsets.set(offset + position, time);
        }
      }
    } else {
      result.push({ ...cue });
    }
  }
  return result;
}

function isAbbreviation(text: string, period: number): boolean {
  const left = text.slice(Math.max(0, period - 14), period + 1);
  const right = text.slice(period + 1, period + 20);
  return /\b(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|e\.g|i\.e)\.$/i.test(left) ||
    (/\b(?:[A-Za-z]\.){2,}$/.test(left) && /^\s+[a-z]/.test(right)) ||
    (/\b\p{Lu}\.$/u.test(left) && /^\s+\p{Lu}\p{Ll}/u.test(right));
}

function splitOversizedSentence(
  text: string, start: number, end: number, breaks: Map<number, number>,
  fitsReadingBudget: (start: number, end: number) => boolean,
  wordCount: (start: number, end: number) => number,
  emit: (start: number, end: number) => void
) {
  const fits = (from: number, to: number) =>
    fitsReadingBudget(from, to) && wordCount(from, to) <= MAX_CAPTION_WORDS;
  while (!fits(start, end)) {
    let limit = start;
    while (limit < end) {
      const next = limit + (text.codePointAt(limit)! > 0xffff ? 2 : 1);
      if (limit > start && !fits(start, next)) break;
      limit = next;
    }
    const window = text.slice(start, limit + 1);
    const remainingWords = wordCount(start, end);
    const candidates = [...window.matchAll(/ +|(?<=[，；：、—])(?=\S)/gu)].flatMap((match) => {
      const cut = start + match.index;
      const next = cut + match[0].length;
      if (cut === start || cut > limit || next >= end) return [];
      const leftWords = wordCount(start, cut);
      const rightWords = wordCount(next, end);
      const left = text.slice(start, cut);
      const right = text.slice(next, Math.min(end, next + 40));
      const pause = breaks.get(next);
      const score = /[,;:，；：、—]["”’')\]]*$/u.test(left) ? 4 :
        (pause ?? 0) >= 400 ? 3 :
        /^(?:and|but|so|yet|because|although|while|whereas|however|then|which|when|for example)\b/i.test(right) ? 2 :
        pause !== undefined ? 1 : 0;
      return [{ cut, next, score, leftWords, rightWords }];
    });
    const usable = candidates.filter(({ leftWords, rightWords }) =>
      remainingWords < 2 * MIN_SPLIT_WORDS || Math.min(leftWords, rightWords) >= MIN_SPLIT_WORDS);
    const natural = usable
      .filter(({ cut, score, leftWords }) => score > 0 &&
        (leftWords >= MAX_CAPTION_WORDS / 2 || cut - start >= Math.min(80, Math.floor((limit - start) / 2))))
      .sort((a, b) => b.score - a.score || b.cut - a.cut)[0];
    // Keep up to two extra words when there is no good clause boundary.
    if (!natural && remainingWords < MAX_CAPTION_WORDS + MIN_SPLIT_WORDS && fitsReadingBudget(start, end)) break;
    const boundary = natural ?? usable.at(-1) ?? candidates.at(-1);
    // Fall back to character boundaries only for text without usable spaces or
    // clause punctuation (e.g. unpunctuated CJK), preserving surrogate pairs.
    const cut = boundary?.cut ?? limit;
    emit(start, cut);
    start = boundary?.next ?? cut;
    if (text[start] === " ") start++;
  }
  if (start < end) emit(start, end);
}

function normalizeCues(input: CaptionCue[]): CaptionCue[] {
  return input
    .map((cue) => ({ ...cue, text: normalizeText(cue.text), endMs: Math.max(cue.endMs, cue.startMs + 1) }))
    .filter((cue) => Number.isFinite(cue.startMs) && Number.isFinite(cue.endMs) && Boolean(cue.text))
    .sort((left, right) => left.startMs - right.startMs);
}

function groupCaptionCues(
  ordered: CaptionCue[], preserveCueBoundaries = false, sourceCueIndexes?: Map<string, number>
): CaptionSentence[] {
  const sentences: CaptionSentence[] = [];
  let block: PositionedCue[] = [];
  let text = "";

  function flushBlock(sourceCueIndex?: number) {
    if (!block.length) return;
    const cues = block;
    const breaks = new Map(block.map((cue, index) => [cue.offset, cue.startMs - (block[index - 1]?.endMs ?? cue.startMs)]));
    const wordStarts = new Set([...text.matchAll(/[\p{L}\p{N}][^\s，；：、—。！？]*/gu)]
      .map((match) => match.index));
    const wordCounts = [0];
    const readingUnits = [0];
    for (let i = 0; i < text.length; i++) {
      wordCounts.push(wordCounts[i]! + Number(wordStarts.has(i)));
      readingUnits.push(readingUnits[i]! + (WIDE_CAPTION_CHARACTER.test(text[i]!) ? 4 : 1));
    }
    const timeAt = (offset: number) => {
      let cueIndex = 0;
      let high = cues.length;
      while (cueIndex + 1 < high) {
        const middle = (cueIndex + high) >>> 1;
        if (cues[middle]!.offset <= offset) cueIndex = middle;
        else high = middle;
      }
      const cue = cues[cueIndex]!;
      const fraction = Math.min(1, (offset - cue.offset) / cue.text.length);
      const end = cues[cueIndex + 1]
        ? Math.min(cue.endMs, cues[cueIndex + 1]!.startMs)
        : cue.endMs;
      return cue.startMs + fraction * Math.max(0, end - cue.startMs);
    };
    const timedOffsets = new Map(cues.flatMap((cue) =>
      [...cue.timedOffsets ?? []].map(([offset, time]) => [cue.offset + offset, time] as const)
    ));
    const wordCount = (start: number, end: number) => wordCounts[end]! - wordCounts[start]!;
    const endTimeAt = (end: number) => timeAt(end + (text[end] === " " && !breaks.has(end + 1) ? 1 : 0));
    const fitsReadingBudget = (start: number, end: number) =>
      readingUnits[end]! - readingUnits[start]! <= MAX_READING_UNITS &&
      (preserveCueBoundaries || endTimeAt(end) - timeAt(start) <= MAX_CAPTION_DURATION_MS);
    const emit = (start: number, end: number) => {
      const startMs = timeAt(start);
      const endMs = endTimeAt(end);
      const sentence = { id: `${Math.round(startMs)}-${sentences.length}`, text: text.slice(start, end), startMs, endMs: Math.max(startMs + 1, endMs) };
      captionOffsets.set(sentence, (offset) => timedOffsets.get(start + offset) ?? timeAt(start + offset));
      sentences.push(sentence);
      if (sourceCueIndex !== undefined) sourceCueIndexes?.set(sentence.id, sourceCueIndex);
    };
    const appendSentence = (start: number, end: number) => {
      if (start >= end) return;
      splitOversizedSentence(text, start, end, breaks, fitsReadingBudget, wordCount, emit);
    };
    if (text.includes("\n")) {
      // A multiline cue can contain both the original and its translation.
      emit(0, text.length);
    } else {
      let start = 0;
      for (const match of text.matchAll(/[.!?。！？]+["”’')\]）】」』》]*/gu)) {
        const end = match.index + match[0].length;
        if (match[0] === "." && isAbbreviation(text, match.index)) continue;
        if (/^[.!?]/.test(match[0]) && end < text.length && text[end] !== " ") continue;
        appendSentence(start, end);
        start = end + (text[end] === " " ? 1 : 0);
      }
      appendSentence(start, text.length);
    }
    block = [];
    text = "";
  }

  const unwrapped = ordered.map(unwrapMonolingualCue);
  for (const [index, cue] of (preserveCueBoundaries ? unwrapped : collapseRollingCues(unwrapped)).entries()) {
    const multiline = cue.text.includes("\n");
    if (multiline) flushBlock();
    const previous = block.at(-1);
    const addition = previous && block.length && cue.startMs < previous.endMs
      ? removeOverlap(previous.text, cue.text)
      : cue.text;
    if (!addition) continue;
    if (previous && cue.startMs - previous.endMs > JOIN_GAP_MS) flushBlock();
    const offset = text.length + (text ? 1 : 0);
    const removed = cue.text.length - addition.length;
    const timedOffsets = cue.timedOffsets && new Map([...cue.timedOffsets]
      .filter(([offset]) => offset >= removed)
      .map(([offset, time]) => [offset - removed, time]));
    block.push({ ...cue, text: addition, offset, timedOffsets });
    text += (text ? " " : "") + addition;
    if (preserveCueBoundaries || multiline) flushBlock(index);
  }
  flushBlock();
  return sentences;
}

export function cuesToSentences(input: CaptionCue[], { preserveCueBoundaries = false } = {}): CaptionSentence[] {
  return groupCaptionCues(normalizeCues(input), preserveCueBoundaries);
}

function matchOfficialTranslations(source: CaptionCue[], target: CaptionCue[]): Array<string | undefined> {
  const candidates = source.map((cue) => target.flatMap((candidate, index) => {
    const overlap = Math.min(cue.endMs, candidate.endMs) - Math.max(cue.startMs, candidate.startMs);
    // Allow small timestamp rounding differences and reject partial matches.
    return Math.abs(cue.startMs - candidate.startMs) <= 100 && Math.abs(cue.endMs - candidate.endMs) <= 100 &&
      overlap >= 0.9 * Math.max(cue.endMs - cue.startMs, candidate.endMs - candidate.startMs) ? [index] : [];
  }));
  const uses = new Map<number, number>();
  for (const matches of candidates) {
    for (const index of matches) uses.set(index, (uses.get(index) ?? 0) + 1);
  }
  return candidates.map((matches) => {
    const index = matches[0];
    return matches.length === 1 && index !== undefined && uses.get(index) === 1 ? target[index]?.text : undefined;
  });
}

function json3Cues(body: string): CaptionCue[] | undefined {
  let json: Json3Payload;
  try {
    json = JSON.parse(body) as Json3Payload;
  } catch {
    return undefined;
  }
  return (json.events ?? []).flatMap((event) => {
    const startMs = event.tStartMs;
    if (startMs === undefined) return [];
    const timedOffsets = new Map<number, number>();
    let rawText = "";
    const duration = event.dDurationMs ?? 2000;
    for (const segment of event.segs ?? []) {
      const fragment = segment.utf8 ?? "";
      const relative = segment.tOffsetMs;
      if (relative !== undefined && Number.isFinite(relative) && relative >= 0 && relative < duration && fragment.trim()) {
        const leadingWhitespace = fragment.match(/^\s*/u)?.[0] ?? "";
        // Keep the whitespace before this word when measuring its normalized offset.
        const offset = normalizeText(rawText + leadingWhitespace + "\0").length - 1;
        timedOffsets.set(offset, startMs + relative);
      }
      rawText += fragment;
    }
    const text = normalizeText(rawText);
    return text ? [{ text, startMs, endMs: startMs + duration, timedOffsets }] : [];
  });
}

function decodeXmlText(value: string): string {
  return decodeTextEntities(value.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""));
}

function attribute(value: string, name: string): string | undefined {
  return new RegExp(`\\b${name}=["']([^"']+)["']`, "i").exec(value)?.[1];
}

function xmlCues(body: string): CaptionCue[] | undefined {
  if (!/^\s*</.test(body)) return undefined;
  const result: CaptionCue[] = [];
  for (const match of body.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi)) {
    const start = Number(attribute(match[1] ?? "", "t"));
    const duration = Number(attribute(match[1] ?? "", "d") ?? 2000);
    const text = normalizeText(decodeXmlText(match[2] ?? ""));
    if (Number.isFinite(start) && text) result.push({ text, startMs: start, endMs: start + Math.max(1, duration) });
  }
  if (result.length > 0) return result;
  for (const match of body.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi)) {
    const start = Number(attribute(match[1] ?? "", "start")) * 1000;
    const duration = Number(attribute(match[1] ?? "", "dur") ?? 2) * 1000;
    const text = normalizeText(decodeXmlText(match[2] ?? ""));
    if (Number.isFinite(start) && text) result.push({ text, startMs: start, endMs: start + Math.max(1, duration) });
  }
  return result;
}

export function parseCaptionTrack(body: string): CaptionCue[] {
  return json3Cues(body) ?? xmlCues(body) ?? [];
}

async function fetchTrackCues(track: CaptionTrack): Promise<CaptionCue[]> {
  const jsonUrl = new URL(track.baseUrl);
  jsonUrl.searchParams.set("fmt", "json3");
  const candidates = [track.baseUrl];
  if (jsonUrl.toString() !== track.baseUrl) candidates.push(jsonUrl.toString());
  let lastStatus: number | undefined;
  let receivedBody = false;
  for (const candidate of candidates) {
    const response = await fetch(candidate, { credentials: "include" });
    lastStatus = response.status;
    if (!response.ok) continue;
    const body = await response.text();
    if (!body.trim()) continue;
    receivedBody = true;
    const cues = parseCaptionTrack(body);
    if (cues.length > 0) return cues;
  }
  if (lastStatus !== undefined && (lastStatus < 200 || lastStatus >= 300)) {
    throw new Error(`读取字幕失败 (${lastStatus})`);
  }
  if (!receivedBody) throw new Error("字幕服务返回了空响应，请刷新视频页面后重试");
  throw new Error("字幕数据格式异常，请刷新视频页面后重试");
}

export async function fetchEnglishSentences(
  tracks: CaptionTrack[]
): Promise<CaptionSentence[]> {
  const englishTracks = tracks.filter((track) => /^en(?:-|$)/i.test(track.languageCode));
  const track = englishTracks.find((item) => item.kind !== "asr") ?? englishTracks[0];
  if (!track) throw new Error("这个视频没有可用的英文字幕");
  const sentences = cuesToSentences(await fetchTrackCues(track));
  if (sentences.length === 0) throw new Error("字幕轨道为空");
  return sentences;
}

export async function fetchBilingualCaptions(
  tracks: CaptionTrack[], settings: ExtensionSettings = DEFAULT_SETTINGS,
  transcriptFallback?: (languageCode: string) => Promise<CaptionCue[]>
): Promise<BilingualCaptions> {
  const loadCues = async (track: CaptionTrack): Promise<CaptionCue[]> => {
    try {
      return await fetchTrackCues(track);
    } catch (error) {
      if (!transcriptFallback) throw error;
      return transcriptFallback(track.languageCode);
    }
  };
  const source = selectSourceTrack(tracks, settings.learningLanguage, settings.targetLanguage);
  if (!source) throw new Error("这个视频没有可用的字幕");
  const sourceCues = normalizeCues(await loadCues(source));
  if (!sourceCues.length) throw new Error("字幕轨道为空");
  const targets = tracks.filter((track) => languageFamily(track.languageCode) === languageFamily(settings.targetLanguage));
  const traditional = /(?:tw|hant|hk)/i.test(settings.targetLanguage);
  const matching = targets.filter((track) => languageFamily(settings.targetLanguage) !== "zh" || /(?:tw|hant|hk)/i.test(track.languageCode) === traditional);
  const target = settings.hideSubtitles || !settings.showChinese || shouldSkipTranslation(source.languageCode, settings) ? undefined :
    matching.find((track) => track.kind !== "asr") ?? matching[0];
  // Keep cue boundaries for alignment with the official target track, while
  // applying the same word and sentence rules within each source cue.
  const sourceCueIndexes = target ? new Map<string, number>() : undefined;
  const sentences = groupCaptionCues(sourceCues, Boolean(target), sourceCueIndexes);
  const officialTranslations = new Map<string, string>();
  const result: BilingualCaptions = { sentences, officialTranslations, sourceLanguage: source.languageCode };
  if (!target || !sourceCueIndexes) return result;
  try {
    const translated = normalizeCues(await loadCues(target)).map((cue) => ({ ...cue, text: cue.text.replace(/\n+/g, " ") }));
    const bySentence = matchOfficialTranslations(sentences, translated);
    const bySourceCue = matchOfficialTranslations(sourceCues, translated);
    for (const [index, sentence] of sentences.entries()) {
      const sourceCueIndex = sourceCueIndexes.get(sentence.id);
      // An authored translation can stay visible across the split source cue.
      const translation = bySentence[index] ?? (sourceCueIndex === undefined ? undefined : bySourceCue[sourceCueIndex]);
      if (translation) officialTranslations.set(sentence.id, translation);
    }
  } catch {
    // Missing/unreadable official translations fall through to the configured service.
  }
  return result;
}
