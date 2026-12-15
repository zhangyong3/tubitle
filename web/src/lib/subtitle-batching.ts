import type { AiSubtitleInput } from './subtitle-ai';

export interface SubtitleBatchTuning {
  budget: number;
  outputRatio: number;
  retry?: { start: number; end: number; maxTokens: number };
}

export interface SubtitleBatch {
  start: number;
  end: number;
  estimatedTokens: number;
  maxTokens: number;
}

interface SubtitleBatchLimits {
  initialBudget: number;
  maxBudget: number;
  maxTokens: number;
  maxCues: number;
}

export function subtitleBatchLimits(baseUrl: string): SubtitleBatchLimits {
  return new URL(baseUrl).hostname === 'api.deepseek.com'
    ? { initialBudget: 3600, maxBudget: 12000, maxTokens: 32768, maxCues: 300 }
    : { initialBudget: 2000, maxBudget: 5000, maxTokens: 8192, maxCues: 160 };
}

const TARGET_BATCH_MS = 60_000;
const SLOW_BATCH_MS = 75_000;
const MIN_BUDGET = 128;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

function initialTuning(limits: SubtitleBatchLimits): SubtitleBatchTuning {
  return { budget: limits.initialBudget, outputRatio: 1 };
}

function estimateCueTokens(text: string, target: string) {
  let ascii = 0;
  let nonAscii = 0;
  for (const char of text) {
    if (char.charCodeAt(0) < 128) ascii++;
    else nonAscii++;
  }
  const sourceTokens = ascii / 3.8 + nonAscii * 1.25;
  const expansion = /^(zh|ja|ko|th)(-|$)/i.test(target) ? 1.25 : 1.15;
  return Math.ceil(sourceTokens * expansion) + 12; // Numbered JSON row.
}

export function planSubtitleBatch(
  input: AiSubtitleInput,
  start: number,
  limits: SubtitleBatchLimits,
  tuning = initialTuning(limits)
): SubtitleBatch {
  const retry = tuning.retry?.start === start ? tuning.retry : undefined;
  const bound = Math.min(
    input.cues.length,
    retry?.end ?? start + limits.maxCues
  );
  let end = start;
  let estimatedTokens = 0;
  while (end < bound) {
    const next =
      estimatedTokens + estimateCueTokens(input.cues[end]!.text, input.target);
    if (!retry && end > start && next * tuning.outputRatio > tuning.budget)
      break;
    estimatedTokens = next;
    end++;
  }
  const maxTokens =
    retry?.maxTokens ??
    clamp(
      Math.ceil(estimatedTokens * tuning.outputRatio * 1.5 + 128),
      256,
      limits.maxTokens
    );
  return { start, end, estimatedTokens, maxTokens };
}

export function adjustSubtitleBatch(
  limits: SubtitleBatchLimits,
  batch: SubtitleBatch,
  feedback: { elapsedMs: number; outputTokens?: number | null; error?: string },
  previous = initialTuning(limits)
): SubtitleBatchTuning {
  const { elapsedMs, outputTokens, error } = feedback;
  const { budget, outputRatio } = previous;
  const expectedTokens = batch.estimatedTokens * outputRatio;
  if (
    error === 'AI_OUTPUT_TRUNCATED' &&
    elapsedMs < SLOW_BATCH_MS &&
    batch.maxTokens < limits.maxTokens &&
    !previous.retry
  ) {
    return {
      budget,
      outputRatio,
      retry: {
        start: batch.start,
        end: batch.end,
        maxTokens: Math.min(limits.maxTokens, batch.maxTokens * 2),
      },
    };
  }
  if (
    error === 'AI_OUTPUT_TRUNCATED' ||
    error === 'AI_ALIGNMENT_FAILED' ||
    error === 'AI_TARGET_LANGUAGE_MISMATCH' ||
    error === 'AI_RESPONSE_TOO_LARGE' ||
    error === 'AI_TIMEOUT'
  ) {
    const observedRatio =
      outputTokens && error === 'AI_OUTPUT_TRUNCATED'
        ? outputTokens / batch.estimatedTokens
        : outputRatio;
    return {
      budget: Math.max(
        MIN_BUDGET,
        Math.floor(Math.min(budget, expectedTokens) * 0.5)
      ),
      outputRatio: clamp(Math.max(outputRatio, observedRatio), 0.45, 5),
    };
  }
  // Rate limiting and transient provider errors do not say anything about batch size.
  if (error) return previous;

  const observedRatio =
    outputTokens && batch.estimatedTokens
      ? clamp(outputTokens / batch.estimatedTokens, 0.45, 5)
      : outputRatio;
  const nextRatio = outputRatio * 0.6 + observedRatio * 0.4;
  const work = outputTokens || expectedTokens;
  // Grow only after a validated result. Smooth out the fixed cost of fast, small responses.
  const nextBudget =
    elapsedMs >= SLOW_BATCH_MS
      ? Math.min(budget * 0.85, (work * TARGET_BATCH_MS) / elapsedMs)
      : elapsedMs > 0 && expectedTokens >= budget * 0.75
        ? Math.min(budget * 1.35, (work * TARGET_BATCH_MS) / elapsedMs)
        : budget;
  return {
    budget: clamp(Math.floor(nextBudget), MIN_BUDGET, limits.maxBudget),
    outputRatio: nextRatio,
  };
}
