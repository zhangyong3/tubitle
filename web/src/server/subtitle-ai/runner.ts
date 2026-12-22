import { and, eq } from 'drizzle-orm';

import { runAdaptiveSubtitleBatch } from '@/core/ai/subtitle-batch';
import {
  subtitleModel,
  summarizeSubtitleContext,
} from '@/core/ai/subtitle-translation';
import { db } from '@/core/db';
import { subtitleTranslation as jobs } from '@/config/db/schema';
import { getAllConfigs } from '@/modules/config/service';
import {
  claim,
  MAX_SUBTITLE_REPAIR_ATTEMPTS,
  pendingIds,
  reconcile,
  settlePending,
} from '@/modules/subtitle-ai/service';
import { budgetScope } from '@/lib/ai-budget';
import { activeAiProTrial, activeProSubscription } from '@/lib/learning-plan';
import { subtitleTargetMismatch } from '@/lib/subtitle-ai';
import {
  addSubtitleUsage,
  needsSubtitleContext,
  type SubtitleUsage,
  type SubtitleWorkInput,
} from '@/lib/subtitle-context';
import { recordSystemError } from '../monitoring/system-health';

export async function runChunk(id: string): Promise<boolean> {
  const job = await claim(id);
  if (!job) return false;
  const fence = and(
    eq(jobs.id, id),
    eq(jobs.status, 'running'),
    eq(jobs.leaseToken, job.leaseToken!)
  );
  const input = JSON.parse(job.input) as SubtitleWorkInput & {
    repairAttempts?: number;
  };
  const record = (usage: SubtitleUsage) => {
    addSubtitleUsage(input, usage);
    console.info('[subtitle-ai] task usage', { id, ...usage });
  };
  try {
    if (job.attempts > 3) throw new Error('AI_RETRY_EXHAUSTED');
    const config = await getAllConfigs();
    const sponsor = input.trialUserId;
    const paid = sponsor ? await activeProSubscription(sponsor) : null;
    if (sponsor && !paid && !(await activeAiProTrial(sponsor, new Date())))
      throw new Error('AI_TRIAL_EXPIRED');
    const call = <T>(fn: () => Promise<T>) =>
      sponsor && !paid ? budgetScope.run('ai_trial_budget', fn) : fn();
    if (subtitleModel(config) !== job.model)
      throw new Error('AI_MODEL_CHANGED');
    if (needsSubtitleContext(input) && !input.translationContext) {
      input.translationContext = await call(() =>
        summarizeSubtitleContext(input, config, record)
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
      return true;
    }
    const previous = JSON.parse(job.result) as string[];
    const repair = subtitleTargetMismatch(previous, input.target);
    if (repair) {
      const repairAttempts = input.repairAttempts ?? 0;
      if (repairAttempts >= MAX_SUBTITLE_REPAIR_ATTEMPTS)
        throw new Error('AI_REPAIR_EXHAUSTED');
      input.repairAttempts = repairAttempts + 1;
    }
    const start = repair ? 0 : job.progress;
    const { end, output } = await call(() =>
      runAdaptiveSubtitleBatch(input, start, config, record)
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
    const code =
      error instanceof Error && /^AI_[A-Z_0-9]+$/.test(error.message)
        ? error.message
        : 'AI_REQUEST_FAILED';
    const terminal =
      job.attempts >= 3 ||
      [
        'AI_NOT_CONFIGURED',
        'AI_MODEL_CHANGED',
        'AI_TRIAL_EXPIRED',
        'AI_BUDGET_EXHAUSTED',
        'AI_REPAIR_EXHAUSTED',
      ].includes(code);
    const retryDelay =
      code === 'AI_HTTP_429' ? 30_000 * 2 ** (job.attempts - 1) : 30_000;
    console.warn('[subtitle-ai] chunk failed', {
      id,
      progress: job.progress,
      terminal,
      code,
    });
    if (code !== 'AI_TRIAL_EXPIRED') {
      await recordSystemError({
        source: 'subtitle',
        severity: terminal ? 'error' : 'warning',
        code,
        title: `AI 字幕翻译分片失败 (${code})`,
        error,
        context: {
          jobId: id,
          progress: job.progress,
          attempts: job.attempts,
          terminal,
        },
      });
    }
    await db()
      .update(jobs)
      .set({
        input: JSON.stringify(input),
        status: terminal ? 'failed' : 'queued',
        attempts: job.attempts,
        retryAt: new Date(Date.now() + retryDelay),
        updatedAt: new Date(),
        leaseToken: null,
        leaseUntil: null,
      })
      .where(fence);
  }
  await reconcile(id);
  return true;
}
export async function tick() {
  await settlePending();
  await processPending();
}
export async function processPending() {
  for (const id of await pendingIds()) await runChunk(id);
}
