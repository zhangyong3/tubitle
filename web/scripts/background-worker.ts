import { loadEnvFiles } from '../src/lib/env';

loadEnvFiles();
const { backgroundLoops, runBackgroundLoop } =
  await import('../src/server/background-local');
const controller = new AbortController();
process.on('SIGINT', () => controller.abort());
process.on('SIGTERM', () => controller.abort());
const once = process.argv.includes('--once');
const loops = await backgroundLoops();
console.info(
  'Tubitle background worker started (subtitles + podcasts); Ctrl+C to stop.'
);
const results = await Promise.allSettled(
  loops.map((loop) => runBackgroundLoop(loop, controller.signal, once))
);
if (results.some((result) => result.status === 'rejected'))
  process.exitCode = 1;
