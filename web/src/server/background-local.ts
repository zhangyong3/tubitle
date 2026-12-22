import { sql } from 'drizzle-orm';

import { recordSystemError } from './monitoring/system-health';

// Independent loops: a slow model/TTS call cannot block the other task type.
export type BackgroundLoop = {
  name: string;
  intervalMs: number;
  run: () => Promise<void>;
};
export async function backgroundLoops(): Promise<BackgroundLoop[]> {
  const podcasts = await import('./podcasts/runner');
  const subtitles = await import('./subtitle-ai/runner');
  const { settlePending } = await import('../modules/subtitle-ai/service');
  const { envConfigs } = await import('../config');
  if (
    ['sqlite', 'turso'].includes(envConfigs.database_provider) &&
    (!envConfigs.database_url || envConfigs.database_url.startsWith('file:'))
  ) {
    const { db } = await import('../core/db');
    // Match sqlite.ts's 5s busy_timeout so the background worker never lowers
    // the connection wait budget while the web server is writing concurrently.
    await db().run(sql`PRAGMA busy_timeout = 5000`);
  }
  return [
    {
      name: 'podcast maintenance',
      intervalMs: 3600_000,
      run: podcasts.maintain,
    },
    { name: 'podcast jobs', intervalMs: 1000, run: podcasts.processPending },
    { name: 'subtitle maintenance', intervalMs: 60_000, run: settlePending },
    { name: 'subtitle jobs', intervalMs: 1000, run: subtitles.processPending },
  ];
}

function sqliteErrorCode(error: unknown): string | undefined {
  for (let depth = 0; depth < 5 && error instanceof Error; depth++) {
    const code = 'code' in error ? error.code : undefined;
    if (typeof code === 'string' && /^SQLITE_[A-Z_]+$/.test(code)) return code;
    error = error.cause;
  }
}

export async function runBackgroundLoop(
  loop: BackgroundLoop,
  signal: AbortSignal,
  once = false
) {
  while (!signal.aborted) {
    const started = Date.now();
    try {
      await loop.run();
    } catch (error) {
      const code = sqliteErrorCode(error);
      console.error(`[background] ${loop.name} failed`, {
        type: error instanceof Error ? error.name : 'unknown',
        ...(code ? { code } : {}),
      });
      await recordSystemError({
        source: code ? 'database' : 'background',
        severity: code ? 'critical' : 'error',
        code: code || 'BACKGROUND_LOOP_FAILED',
        title: `后台任务失败: ${loop.name}`,
        error,
        context: { loop: loop.name },
      });
      if (once) throw error;
    }
    if (once || signal.aborted) return;
    const delay = Math.max(100, loop.intervalMs - (Date.now() - started));
    await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', finish);
        resolve();
      };
      const timer = setTimeout(finish, delay);
      signal.addEventListener('abort', finish, { once: true });
      if (signal.aborted) finish();
    });
  }
}
