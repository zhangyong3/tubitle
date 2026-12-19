import type { BackgroundEnv, QueueBatch } from './background-types';

const STALE_QUEUED_MS = 2 * 60_000;

export async function scheduleSubtitles(env: BackgroundEnv) {
  const { pendingIds, settlePending } =
    await import('../modules/subtitle-ai/service');
  await settlePending();
  for (const id of await pendingIds(100, { staleMs: STALE_QUEUED_MS }))
    await env.SUBTITLE_QUEUE.send({ id });
}
export async function processSubtitles(batch: QueueBatch, env: BackgroundEnv) {
  const { runChunk } = await import('../server/subtitle-ai/runner');
  const { readJob } = await import('../modules/subtitle-ai/service');
  for (const message of batch.messages) {
    if (!/^[a-f0-9]{64}$/.test(message.body?.id || '')) {
      message.ack();
      continue;
    }
    try {
      const processed = await runChunk(message.body.id);
      if (processed) {
        const job = await readJob(message.body.id);
        if (job?.status === 'queued')
          await env.SUBTITLE_QUEUE.send(message.body, {
            delaySeconds: Math.max(
              1,
              Math.min(900, Math.ceil((+job.retryAt - Date.now()) / 1000))
            ),
          });
      }
      message.ack();
    } catch {
      message.retry({ delaySeconds: 30 });
    }
  }
}
