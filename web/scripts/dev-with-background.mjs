// Start the web app and the single shared background worker.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const processes = [
  [
    'node_modules/vite/bin/vite.js',
    'dev',
    '--strictPort',
    '--host',
    '127.0.0.1',
    '--port',
    '3100',
    ...process.argv.slice(2),
  ],
  ['--import', 'tsx', 'scripts/background-worker.ts'],
].map((args) =>
  spawn(process.execPath, args, {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
  })
);
let stopping = false;
function stop(signal = 'SIGTERM') {
  if (stopping) return;
  stopping = true;
  for (const child of processes)
    if (child.exitCode === null) child.kill(signal);
}
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => stop(signal));
for (const child of processes) {
  child.on('error', (error) => {
    console.error('Development process failed to start:', error.message);
    process.exitCode = 1;
    stop();
  });
  child.on('exit', (code, signal) => {
    if (!stopping) {
      process.exitCode = code ?? (signal ? 1 : 0);
      stop();
    }
  });
}
