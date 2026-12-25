import type { BackgroundEnv, QueueBatch } from './background-types';

export const SUBTITLE_CRON = '* * * * *';
export const PODCAST_CRON = '0 * * * *';

async function withEnvironment(env: BackgroundEnv, work: () => Promise<void>) {
  (globalThis as any).__CF_ENV__ = env;
  process.env.DATABASE_PROVIDER = 'd1';
  if (env.CONFIG_ENCRYPTION_KEY)
    process.env.CONFIG_ENCRYPTION_KEY = env.CONFIG_ENCRYPTION_KEY;
  const { runWithDbScope } = await import('../core/db/request-scope');
  await runWithDbScope(work);
}
const handlers = {
  scope: withEnvironment,
  async scheduleSubtitles(env: BackgroundEnv) {
    const { scheduleSubtitles } = await import('./subtitle-handlers');
    await scheduleSubtitles(env);
  },
  async schedulePodcasts(env: BackgroundEnv) {
    const { schedulePodcasts } = await import('./podcast-handlers');
    await schedulePodcasts(env);
    try {
      const { matureEligibleCommissions } = await import(
        '../modules/affiliate/service'
      );
      await matureEligibleCommissions();
    } catch (error) {
      console.error('[affiliate] matureEligibleCommissions failed:', error);
    }
  },
  async subtitles(batch: QueueBatch, env: BackgroundEnv) {
    const { processSubtitles } = await import('./subtitle-handlers');
    await processSubtitles(batch, env);
  },
  async podcasts(batch: QueueBatch, env: BackgroundEnv) {
    const { processPodcasts } = await import('./podcast-handlers');
    await processPodcasts(batch, env);
  },
};
// Separate cron events and queue invocations keep failures and retries independent.
export function createBackgroundWorker(
  overrides: Partial<typeof handlers> = {}
) {
  const deps = { ...handlers, ...overrides };
  return {
    async scheduled(event: { cron: string }, env: BackgroundEnv) {
      await deps.scope(env, async () => {
        if (event.cron === SUBTITLE_CRON) await deps.scheduleSubtitles(env);
        else if (event.cron === PODCAST_CRON) await deps.schedulePodcasts(env);
        else throw new Error('Unknown background cron');
      });
    },
    async queue(batch: QueueBatch, env: BackgroundEnv) {
      await deps.scope(env, async () => {
        if (batch.queue === 'tubitle-subtitles')
          await deps.subtitles(batch, env);
        else if (batch.queue === 'tubitle-podcasts')
          await deps.podcasts(batch, env);
        // Fail closed: do not acknowledge messages from a misconfigured queue.
        else throw new Error('Unknown background queue');
      });
    },
  };
}
export default createBackgroundWorker();
