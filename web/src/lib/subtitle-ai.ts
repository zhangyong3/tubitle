// Shared by the extension and server: one billing/alignment contract.
export const SUBTITLE_AI_VERSION = '1';
export const MAX_SUBTITLE_CHARACTERS = 100_000;
export interface AiSubtitleCue {
  text: string;
  startMs: number;
  endMs: number;
}
export interface AiSubtitleInput {
  videoId: string;
  videoTitle?: string;
  source: string;
  target: string;
  cues: AiSubtitleCue[];
}
export interface AiSubtitleResult {
  id: string;
  target?: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  progress: number;
  total: number;
  credits: number;
  translations?: string[];
}

// Conservative script check: Japanese may legitimately contain only kanji
// (titles/names). Reject clear Mandarin prose, not arbitrary kana-free text.
export function subtitleTargetMismatch(
  translations: readonly string[],
  target: string
): boolean {
  if (target !== 'ja') return false;
  const text = translations.join('\n');
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return false;
  if ((text.match(/\p{Script=Han}/gu) ?? []).length < 16) return false;
  const simplified = new Set(
    text.match(/[这们说吗么为从对让时过还该经实应样现开关见听话]/gu) ?? []
  );
  const mandarin =
    text.match(/我們|你們|他們|這個|這是|為什麼|什麼|怎麼/g) ?? [];
  return simplified.size >= 2 || mandarin.length >= 2;
}
export function subtitleCharacters(
  cues: Pick<AiSubtitleCue, 'text'>[]
): number {
  return cues.reduce(
    (sum, cue) => sum + Array.from(cue.text.replace(/\s/gu, '')).length,
    0
  );
}
export function subtitleCredits(cues: Pick<AiSubtitleCue, 'text'>[]): number {
  return Math.ceil(subtitleCharacters(cues) / 1000) * 2;
}
// Small output groups, with the full source supplied as context in every request.
export function subtitleChunk(cues: AiSubtitleCue[], start: number): number {
  let end = start,
    chars = 0;
  while (
    end < cues.length &&
    end - start < 40 &&
    (chars < 2500 || end === start)
  ) {
    chars += cues[end++]!.text.length;
  }
  return end;
}
export function parseSubtitleOutput(
  text: string,
  start: number,
  end: number
): string[] {
  const rows = JSON.parse(
    text
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
  );
  if (!Array.isArray(rows) || rows.length !== end - start)
    throw new Error('Incomplete subtitles');
  const translations = new Map<number, string>();
  for (const row of rows) {
    if (
      !Number.isInteger(row?.id) ||
      row.id < start ||
      row.id >= end ||
      translations.has(row.id) ||
      typeof row.translation !== 'string' ||
      !row.translation.trim() ||
      row.translation.length > 12000
    )
      throw new Error('Invalid subtitle alignment');
    translations.set(row.id, row.translation.trim());
  }
  return Array.from({ length: end - start }, (_, i) =>
    translations.get(start + i)!
  );
}
