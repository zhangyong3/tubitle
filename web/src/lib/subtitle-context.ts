import type { AiSubtitleInput } from './subtitle-ai';
import type { SubtitleBatchTuning } from './subtitle-batching';

export const SUBTITLE_CONTEXT_THRESHOLD = 12_000;
export interface SubtitleUsage {
  phase: 'context' | 'translation';
  input: number | null;
  output: number | null;
  reasoning: number | null;
  cacheHit: number | null;
  cacheMiss: number | null;
}
// Internal metadata lives in the existing task input JSON, never in the public
// request schema or cache identity. Old jobs/results remain readable.
export type SubtitleWorkInput = AiSubtitleInput & {
  trialUserId?: string | null;
  translationContext?: string;
  batchTuning?: SubtitleBatchTuning;
  tokenUsage?: {
    calls: number;
    missing: number;
    input: number;
    output: number;
    reasoning: number;
    cacheHit: number;
    cacheMiss: number;
    unreported?: Partial<
      Record<
        'input' | 'output' | 'reasoning' | 'cacheHit' | 'cacheMiss',
        number
      >
    >;
  };
};
export function needsSubtitleContext(input: AiSubtitleInput) {
  return (
    input.cues.reduce((n, cue) => n + cue.text.length, 0) >
    SUBTITLE_CONTEXT_THRESHOLD
  );
}
export function subtitleLocalContext(
  input: AiSubtitleInput,
  start: number,
  end: number
) {
  const rows = input.cues.map((cue, id) => ({ id, text: cue.text }));
  if (!needsSubtitleContext(input)) return rows;
  // Bound both sides independently; even a single unusually long neighbor
  // cannot inflate every request. Requested cues themselves are never trimmed.
  const before: typeof rows = [],
    after: typeof rows = [];
  let budget = 1200;
  for (let i = start - 1; i >= Math.max(0, start - 8) && budget > 0; i--) {
    const text = rows[i].text.slice(-budget);
    before.unshift({ id: i, text });
    budget -= text.length;
  }
  budget = 1200;
  for (let i = end; i < Math.min(rows.length, end + 8) && budget > 0; i++) {
    const text = rows[i].text.slice(0, budget);
    after.push({ id: i, text });
    budget -= text.length;
  }
  return [...before, ...after];
}
export function addSubtitleUsage(
  input: SubtitleWorkInput,
  usage: SubtitleUsage
) {
  const total = (input.tokenUsage ??= {
    calls: 0,
    missing: 0,
    input: 0,
    output: 0,
    reasoning: 0,
    cacheHit: 0,
    cacheMiss: 0,
  });
  total.calls++;
  if (usage.input === null || usage.output === null) total.missing++;
  for (const key of [
    'input',
    'output',
    'reasoning',
    'cacheHit',
    'cacheMiss',
  ] as const) {
    total[key] += usage[key] ?? 0;
    if (usage[key] === null) {
      const unreported = (total.unreported ??= {});
      unreported[key] = (unreported[key] ?? 0) + 1;
    }
  }
}
