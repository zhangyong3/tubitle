import { loadEnvFiles } from '../src/lib/env';

// Use exactly the same env-file order as Vite, before database/config imports.
loadEnvFiles();
const { getAllConfigs } = await import('../src/modules/config/service');
const { cleanup, tick } = await import('../src/server/podcasts/runner');

const mode = process.argv[2] || 'worker';
if (mode === 'cleanup') {
  const result = await cleanup(await getAllConfigs());
  console.info('Podcast cleanup', result);
  if (result.failed) process.exitCode = 1;
} else if (mode === 'tick') await tick();
else await import('./background-worker');
