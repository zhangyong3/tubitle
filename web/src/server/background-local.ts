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
      console.error(`[background] ${loop.name} failed`, {
        type: error instanceof Error ? error.name : 'unknown',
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
