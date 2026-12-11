import { and, eq } from 'drizzle-orm';

import {
  subtitleModel,
  summarizeSubtitleContext,
  translateSubtitleChunk,
} from '@/core/ai/subtitle-translation';
import { db } from '@/core/db';
import { subtitleTranslation as jobs } from '@/config/db/schema';
import { getAllConfigs } from '@/modules/config/service';
import {
  claim,
  pendingIds,
  reconcile,
  settlePending,
} from '@/modules/subtitle-ai/service';
import { subtitleChunk, subtitleTargetMismatch } from '@/lib/subtitle-ai';
import {
  addSubtitleUsage,
  needsSubtitleContext,
  type SubtitleUsage,
  type SubtitleWorkInput,
} from '@/lib/subtitle-context';

export async function runChunk(id: string) {
  const job = await claim(id);
  if (!job) return;
  const fence = and(
    eq(jobs.id, id),
    eq(jobs.status, 'running'),
    eq(jobs.leaseToken, job.leaseToken!)
  );
  const input = JSON.parse(job.input) as SubtitleWorkInput;
  const record = (usage: SubtitleUsage) => {
    addSubtitleUsage(input, usage);
    console.info('[subtitle-ai] task usage', { id, ...usage });
  };
  try {
    if (job.attempts > 3) throw new Error('AI_RETRY_EXHAUSTED');
    const config = await getAllConfigs();
    if (subtitleModel(config) !== job.model)
      throw new Error('AI_MODEL_CHANGED');
    if (needsSubtitleContext(input) && !input.translationContext) {
      input.translationContext = await summarizeSubtitleContext(
        input,
        config,
        record
      );
      // One model call per lease/queue message. Persist the brief before the
      // first translation so crashes and other workers do not read the full
      // transcript again on every batch.
      await db()
        .update(jobs)
        .set({
          input: JSON.stringify(input),
          status: 'queued',
          attempts: 0,
          leaseToken: null,
          leaseUntil: null,
          retryAt: new Date(),
          updatedAt: new Date(),
        })
        .where(fence);
      return;
    }
    const previous = JSON.parse(job.result) as string[];
    const repair = subtitleTargetMismatch(previous, input.target);
    const start = repair ? 0 : job.progress;
    const normalEnd = subtitleChunk(input.cues, start);
    // Retrying the identical large group can reproduce omissions indefinitely.
    // Shrink the requested output while retaining full transcript context and
    // the already validated checkpoint. Each attempt still makes one model call.
    const end =
      start +
      Math.max(1, Math.ceil((normalEnd - start) / 2 ** (job.attempts - 1)));
    const output = await translateSubtitleChunk(
      input,
      start,
      end,
      config,
      input.translationContext,
      record
    );
    const combined = [...(repair ? [] : previous), ...output];
    if (
      combined.length !== end ||
      Buffer.byteLength(JSON.stringify(combined), 'utf8') > 700_000
    )
      throw new Error('AI_ALIGNMENT_FAILED');
    await db()
      .update(jobs)
      .set({
        input: JSON.stringify(input),
        result: JSON.stringify(combined),
        progress: end,
        status: end === input.cues.length ? 'completed' : 'queued',
        attempts: 0,
        leaseToken: null,
        leaseUntil: null,
        retryAt: new Date(),
        updatedAt: new Date(),
      })
      .where(fence);
  } catch (error) {
    const terminal =
      job.attempts >= 3 ||
      (error instanceof Error &&
        ['AI_NOT_CONFIGURED', 'AI_MODEL_CHANGED'].includes(error.message));
    console.warn('[subtitle-ai] chunk failed', {
      id,
      progress: job.progress,
      terminal,
      code:
        error instanceof Error && /^AI_[A-Z_0-9]+$/.test(error.message)
          ? error.message
          : 'AI_REQUEST_FAILED',
    });
    await db()
      .update(jobs)
      .set({
        input: JSON.stringify(input),
        status: terminal ? 'failed' : 'queued',
        attempts: job.attempts,
        retryAt: new Date(Date.now() + 30_000),
        updatedAt: new Date(),
        leaseToken: null,
        leaseUntil: null,
      })
      .where(fence);
  }
  await reconcile(id);
}
export async function tick() {
  await settlePending();
  await processPending();
}
export async function processPending() {
  for (const id of await pendingIds()) await runChunk(id);
}
