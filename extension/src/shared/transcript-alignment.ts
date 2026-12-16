import { normalizeCaptionWhitespace, type TranscriptCue } from "./youtube-transcript";

const TIMESTAMP_TOLERANCE_MS = 1500;

function inlineText(text: string): string {
  return normalizeCaptionWhitespace(text).replace(/\n+/g, " ");
}

interface TextSpan {
  from: number;
  to: number;
  cue: TranscriptCue;
}

export function hasSimultaneousCues(cues: TranscriptCue[]): boolean {
  return cues.some((cue, index) => {
    const next = cues[index + 1];
    return next?.startMs === cue.startMs && next.endMs === cue.endMs && next.text !== cue.text;
  });
}

/** Recover cue boundaries only where two consecutive timed source lines delimit the transcript text. */
export function alignBilingualTranscript(transcript: TranscriptCue[], reference: TranscriptCue[]): TranscriptCue[] {
  if (!hasSimultaneousCues(reference)) return transcript;
  let text = "";
  const rows = transcript.map((cue) => {
    if (text) text += " ";
    const from = text.length;
    text += inlineText(cue.text);
    return { from, to: text.length, cue };
  });
  const matches: TextSpan[] = [];
  let previous: { index: number; offset: number; source: string; cue: TranscriptCue } | undefined;
  let firstRow = 0;
  let lastRow = 0;
  let cursor = 0;
  for (let index = 0; index + 1 < reference.length; index++) {
    const cue = reference[index]!;
    const companion = reference[index + 1]!;
    if (cue.startMs !== companion.startMs || cue.endMs !== companion.endMs ||
        reference[index - 1]?.startMs === cue.startMs || reference[index + 2]?.startMs === cue.startMs) continue;
    const source = inlineText(cue.text);
    if (source.length < 2 || source === inlineText(companion.text)) continue;
    while (firstRow < rows.length && rows[firstRow]!.cue.endMs < cue.startMs - TIMESTAMP_TOLERANCE_MS) firstRow++;
    lastRow = Math.max(lastRow, firstRow);
    while (lastRow < rows.length && rows[lastRow]!.cue.startMs <= cue.startMs + TIMESTAMP_TOLERANCE_MS) lastRow++;
    if (firstRow === lastRow) continue;

    const offset = text.indexOf(source, Math.max(cursor, rows[firstRow]!.from));
    const end = offset + source.length;
    if (offset < 0 || end > rows[lastRow - 1]!.to ||
        (offset > 0 && text[offset - 1] !== " ") || (end < text.length && text[end] !== " ")) continue;
    if (previous && previous.index + 2 === index) {
      const translation = text.slice(previous.offset + previous.source.length, offset).trim();
      if (translation) {
        matches.push({
          from: previous.offset, to: offset,
          cue: { ...previous.cue, text: previous.source + "\n" + translation, preserveLines: true }
        });
      }
    }
    previous = { index, offset, source, cue };
    cursor = end;
  }
  if (matches.length < 2) return transcript;

  const result: TranscriptCue[] = [];
  let rowIndex = 0;
  let position = 0;
  let previousEnd = -Infinity;
  const appendUnmatched = (end: number, nextStart: number) => {
    while (rowIndex < rows.length && rows[rowIndex]!.from < end) {
      const row = rows[rowIndex]!;
      const remainder = text.slice(Math.max(position, row.from), Math.min(end, row.to)).trim();
      if (remainder) {
        const startMs = Math.max(previousEnd, row.cue.startMs);
        const endMs = Math.min(nextStart, row.cue.endMs);
        result.push(endMs > startMs ? { text: remainder, startMs, endMs } : { ...row.cue, text: remainder });
      }
      if (row.to > end) break;
      rowIndex++;
    }
  };
  for (const match of matches) {
    appendUnmatched(match.from, match.cue.startMs);
    result.push(match.cue);
    position = match.to;
    previousEnd = match.cue.endMs;
  }
  appendUnmatched(text.length, Infinity);
  return result.sort((a, b) => a.startMs - b.startMs);
}
