import {
  subtitleModel,
  translateSubtitleChunk,
} from '@/core/ai/subtitle-translation';
import {
  adjustSubtitleBatch,
  planSubtitleBatch,
  subtitleBatchLimits,
} from '@/lib/subtitle-batching';
import type { SubtitleUsage, SubtitleWorkInput } from '@/lib/subtitle-context';

export async function runAdaptiveSubtitleBatch(
  input: SubtitleWorkInput,
  start: number,
  config: Record<string, string>,
  record: (usage: SubtitleUsage) => void
) {
  const [base] = JSON.parse(subtitleModel(config)) as [string, string];
  const limits = subtitleBatchLimits(base);
  const batch = planSubtitleBatch(input, start, limits, input.batchTuning);
  const started = performance.now();
  let outputTokens: number | null = null;
  let failure: string | undefined;
  try {
    const output = await translateSubtitleChunk(
      input,
      start,
      batch.end,
      config,
      input.translationContext,
      (usage) => {
        outputTokens = usage.output;
        record(usage);
      },
      batch.maxTokens
    );
    return { ...batch, output };
  } catch (error) {
    failure = error instanceof Error ? error.message : 'AI_REQUEST_FAILED';
    throw error;
  } finally {
    input.batchTuning = adjustSubtitleBatch(
      limits,
      batch,
      { elapsedMs: performance.now() - started, outputTokens, error: failure },
      input.batchTuning
    );
  }
}
