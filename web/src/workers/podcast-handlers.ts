import type { BackgroundEnv, QueueBatch } from './background-types';

export async function schedulePodcasts(env: BackgroundEnv) {
  const { purgeOldGuestAnalyses } = await import('../server/learning/guest-analysis');
  await purgeOldGuestAnalyses().catch(() => console.warn('[ai-analysis] guest cleanup failed'));
  const { getAllConfigs } = await import('../modules/config/service');
  const config = await getAllConfigs();
  const { cleanup } = await import('../server/podcasts/runner');
  const result = await cleanup(config, undefined, new Date(), (id) =>
    env.PODCAST_QUEUE.send({ id, action: 'cleanup' })
  );
  if (result.failed)
    console.error('Podcast cleanup has failed objects', result.failed);
  if (config.podcast_enabled !== 'true') return;
  const { schedule, pendingIds } = await import('../modules/podcasts/service');
  await schedule(100);
  // DB-first enqueue: pending tasks are re-discovered after a send failure or process crash.
  for (const row of await pendingIds(100))
    await env.PODCAST_QUEUE.send({ id: row.id });
}

export async function processPodcasts(batch: QueueBatch, env: BackgroundEnv) {
  const { getAllConfigs } = await import('../modules/config/service');
  const config = await getAllConfigs();
  const { runEpisode, cleanupEpisode } =
    await import('../server/podcasts/runner');
  const { db } = await import('../core/db');
  const { eq } = await import('drizzle-orm');
  const { podcastEpisode } = await import('../config/db/schema');
  for (const message of batch.messages) {
    if (!message.body || !/^[-a-f0-9]{36}$/.test(message.body.id)) {
      message.ack();
      continue;
    }
    if (message.body.action === 'cleanup') {
      try {
        await cleanupEpisode(message.body.id, config);
        message.ack();
      } catch {
        message.retry({ delaySeconds: 60 });
      }
      continue;
    }
    if (config.podcast_enabled !== 'true') {
      message.ack();
      continue;
    }
    try {
      const progressed = await runEpisode(message.body.id, config);
      if (progressed) {
        const now = new Date();
        const [row] = await db()
          .select({
            status: podcastEpisode.status,
            retryAt: podcastEpisode.retryAt,
            expiresAt: podcastEpisode.expiresAt,
          })
          .from(podcastEpisode)
          .where(eq(podcastEpisode.id, message.body.id));
        if (
          row &&
          row.expiresAt > now &&
          (row.status === 'queued' || row.status === 'retry')
        )
          await env.PODCAST_QUEUE.send(message.body, {
            delaySeconds: row.retryAt
              ? Math.max(
                  1,
                  Math.min(
                    900,
                    Math.ceil((row.retryAt.getTime() - now.getTime()) / 1000)
                  )
                )
              : 1,
          });
      }
      message.ack();
    } catch {
      message.retry({ delaySeconds: 60 });
    }
  }
}
