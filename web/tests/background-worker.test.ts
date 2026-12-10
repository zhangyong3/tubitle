import assert from 'node:assert/strict';
import { test } from 'node:test';

import { runBackgroundLoop } from '../src/server/background-local';
import {
  createBackgroundWorker,
  PODCAST_CRON,
  SUBTITLE_CRON,
} from '../src/workers/background';
import type {
  BackgroundEnv,
  QueueBatch,
} from '../src/workers/background-types';

const env = {} as BackgroundEnv;
function setup() {
  const calls: string[] = [];
  const worker = createBackgroundWorker({
    scope: async (_env, work) => {
      calls.push('scope');
      await work();
    },
    scheduleSubtitles: async () => {
      calls.push('subtitle-scan');
    },
    schedulePodcasts: async () => {
      calls.push('podcast-maintenance');
    },
    subtitles: async () => {
      calls.push('subtitle-queue');
    },
    podcasts: async () => {
      calls.push('podcast-queue');
    },
  });
  return { worker, calls };
}
test('per-minute subtitle scans never trigger hourly podcast maintenance, including at the hour', async () => {
  const { worker, calls } = setup();
  for (let minute = 0; minute < 60; minute++)
    await worker.scheduled({ cron: SUBTITLE_CRON }, env);
  await worker.scheduled({ cron: PODCAST_CRON }, env);
  assert.equal(calls.filter((call) => call === 'subtitle-scan').length, 60);
  assert.equal(
    calls.filter((call) => call === 'podcast-maintenance').length,
    1
  );
});
test('queue name routes each batch to exactly its own processor and rejects unknown queues', async () => {
  const { worker, calls } = setup();
  await worker.queue({ queue: 'tubitle-subtitles', messages: [] }, env);
  await worker.queue({ queue: 'tubitle-podcasts', messages: [] }, env);
  assert.deepEqual(
    calls.filter((call) => call !== 'scope'),
    ['subtitle-queue', 'podcast-queue']
  );
  let acknowledged = false;
  const batch: QueueBatch = {
    queue: 'unexpected',
    messages: [
      {
        body: { id: 'abc' },
        ack() {
          acknowledged = true;
        },
        retry() {},
      },
    ],
  };
  await assert.rejects(worker.queue(batch, env), /Unknown background queue/);
  assert.equal(acknowledged, false);
});
test('a slow podcast invocation cannot block subtitle queue processing', async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let subtitleFinished = false;
  const worker = createBackgroundWorker({
    scope: async (_env, work) => work(),
    podcasts: async () => gate,
    subtitles: async () => {
      subtitleFinished = true;
    },
  });
  const podcast = worker.queue(
    { queue: 'tubitle-podcasts', messages: [] },
    env
  );
  await worker.queue({ queue: 'tubitle-subtitles', messages: [] }, env);
  assert.equal(subtitleFinished, true);
  release();
  await podcast;
});
test('one failing handler does not acknowledge or fail messages in the other queue', async () => {
  let subtitleFinished = false;
  const worker = createBackgroundWorker({
    scope: async (_env, work) => work(),
    podcasts: async () => {
      throw new Error('provider failed');
    },
    subtitles: async () => {
      subtitleFinished = true;
    },
  });
  const result = await Promise.allSettled([
    worker.queue({ queue: 'tubitle-podcasts', messages: [] }, env),
    worker.queue({ queue: 'tubitle-subtitles', messages: [] }, env),
  ]);
  assert.equal(result[0].status, 'rejected');
  assert.equal(result[1].status, 'fulfilled');
  assert.equal(subtitleFinished, true);
});
test('local jobs run independently even when another loop is waiting for a model', async () => {
  const controller = new AbortController();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let completed = false;
  const slow = runBackgroundLoop(
    { name: 'podcast', intervalMs: 1000, run: () => gate },
    controller.signal,
    true
  );
  await runBackgroundLoop(
    {
      name: 'subtitle',
      intervalMs: 1000,
      run: async () => {
        completed = true;
      },
    },
    controller.signal,
    true
  );
  assert.equal(completed, true);
  release();
  await slow;
});
test('stopping the local worker interrupts its idle timers immediately', async () => {
  const controller = new AbortController();
  const loop = runBackgroundLoop(
    {
      name: 'maintenance',
      intervalMs: 3600_000,
      run: async () => {
        controller.abort();
      },
    },
    controller.signal
  );
  await loop;
  assert.equal(controller.signal.aborted, true);
});
