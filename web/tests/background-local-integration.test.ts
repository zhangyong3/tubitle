import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { createClient } from '@libsql/client';

const directory = await mkdtemp(join(tmpdir(), 'tubitle-background-local-'));
Object.assign(process.env, {
  DATABASE_PROVIDER: 'sqlite',
  DATABASE_URL: `file:${directory}/test.db`,
  NODE_ENV: 'test',
  AUTH_SECRET: 'local-background-test-only',
  VITE_APP_URL: 'http://localhost:3000',
});
execFileSync(
  process.execPath,
  [
    'node_modules/drizzle-kit/bin.cjs',
    'push',
    '--dialect=sqlite',
    '--schema=./src/config/db/schema.sqlite.ts',
    `--url=${process.env.DATABASE_URL}`,
    '--force',
  ],
  { stdio: 'pipe', env: process.env }
);
const { db } = await import('../src/core/db');
const { user } = await import('../src/config/db/schema');
const { saveConfigs } = await import('../src/modules/config/service');
const { start, result, readJob } =
  await import('../src/modules/subtitle-ai/service');
const { subtitleModel } = await import('../src/core/ai/subtitle-translation');
const { getMembershipCredits } = await import('../src/lib/membership-credits');
const { createBackgroundWorker } = await import('../src/workers/background');
const realFetch = globalThis.fetch;
after(async () => {
  globalThis.fetch = realFetch;
  await rm(directory, { recursive: true, force: true });
});

test('real local worker entry and merged queue handler resume a paid task in a disposable database', async () => {
  const config = {
    openai_base_url: 'https://local-background-smoke.invalid/v1',
    openai_api_key: 'test-only-key',
    openai_model: 'local-smoke-model',
    podcast_enabled: 'false',
  };
  await saveConfigs(config);
  await db()
    .insert(user)
    .values(
      ['smoke-a', 'smoke-b'].map((id) => ({
        id,
        name: id,
        email: `${id}@example.test`,
      }))
    );
  const input = {
    videoId: 'abcdefghijk',
    source: 'en',
    target: 'zh',
    cues: Array.from({ length: 45 }, (_, i) => ({
      text: `Line ${i}`,
      startMs: i * 1000 + 0.125,
      endMs: i * 1000 + 999.875,
    })),
  };
  const task = await start('smoke-a', input, subtitleModel(config));
  const fixture = join(directory, 'provider-fixture.mjs'),
    callsFile = join(directory, 'calls.jsonl');
  // Only model transport is simulated; the child runs the actual local worker and ledger.
  await writeFile(
    fixture,
    `import {appendFileSync} from 'node:fs';
    globalThis.fetch = async (url,init) => {
      if(String(url)!=='https://local-background-smoke.invalid/v1/chat/completions') throw new Error('Unexpected endpoint');
      const body=JSON.parse(init.body);
      const [start,end]=body.messages[2].content.match(/cue IDs (\\d+) through (\\d+)/).slice(1).map(Number);
      appendFileSync(${JSON.stringify(callsFile)},JSON.stringify({model:body.model,context:JSON.parse(body.messages[2].content.split('\\n')[1]).length,start,end})+'\\n');
      return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(Array.from({length:end-start+1},(_,i)=>({id:start+i,translation:'Translation '+(start+i)})))}}]});
    };`
  );
  const child = spawn(
    process.execPath,
    [
      '--import',
      'tsx',
      '--import',
      fixture,
      'scripts/background-worker.ts',
      '--once',
    ],
    { cwd: process.cwd(), env: process.env, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  let output = '';
  child.stdout.on('data', (value) => {
    output += value.toString();
  });
  child.stderr.on('data', (value) => {
    output += value.toString();
  });
  const timeout = setTimeout(() => child.kill('SIGKILL'), 20000);
  try {
    const [code] = await once(child, 'exit');
    assert.equal(code, 0, output);
  } finally {
    clearTimeout(timeout);
  }
  assert.match(output, /background worker started/);
  const first = await result('smoke-a', task.id);
  assert.equal(first?.status, 'queued');
  assert.equal(first?.progress, 40);
  const calls = (await readFile(callsFile, 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  assert.deepEqual(calls, [
    { model: 'local-smoke-model', context: 45, start: 0, end: 39 },
  ]);

  let acknowledged = 0,
    retried = 0,
    providerCalls = 0;
  globalThis.fetch = async (_url, init) => {
    providerCalls++;
    assert.equal(
      JSON.parse(JSON.parse(String(init?.body)).messages[2].content.split('\n')[1]).length,
      45
    );
    return Response.json({
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: JSON.stringify(
              Array.from({ length: 5 }, (_, i) => ({
                id: 40 + i,
                translation: `Translation ${40 + i}`,
              }))
            ),
          },
        },
      ],
    });
  };
  const worker = createBackgroundWorker({
    scope: async (_env, work) => work(),
  });
  await worker.queue(
    {
      queue: 'tubitle-subtitles',
      messages: [
        {
          body: { id: task.id },
          ack() {
            acknowledged++;
          },
          retry() {
            retried++;
          },
        },
      ],
    },
    {
      DB: undefined,
      PODCAST_BUCKET: undefined,
      DATABASE_PROVIDER: 'sqlite',
      PODCAST_QUEUE: { send: async () => {} },
      SUBTITLE_QUEUE: {
        send: async () => {
          assert.fail('Completed task must not requeue');
        },
      },
    }
  );
  assert.equal(acknowledged, 1);
  assert.equal(retried, 0);
  const completed = await result('smoke-a', task.id);
  assert.equal(completed?.status, 'completed');
  assert.equal(completed?.translations?.length, 45);
  assert.equal(completed?.translations?.[44], 'Translation 44');
  assert.equal(
    JSON.parse((await readJob(task.id))!.input).cues[0].startMs,
    0.125
  );
  assert.equal((await getMembershipCredits('smoke-a')).balance, 98);
  await start('smoke-a', input, subtitleModel(config));
  await start('smoke-b', input, subtitleModel(config));
  assert.equal((await getMembershipCredits('smoke-a')).balance, 98);
  assert.equal((await getMembershipCredits('smoke-b')).balance, 98);
  assert.equal(providerCalls, 1);
});

test('local worker tolerates a short write lock from another SQLite connection', async () => {
  const client = createClient({ url: process.env.DATABASE_URL! });
  const transaction = await client.transaction('write');
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', 'scripts/background-worker.ts', '--once'],
    { cwd: process.cwd(), env: process.env, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  let errors = '';
  child.stderr.on('data', (chunk) => {
    errors += chunk.toString();
  });
  const closed = once(child, 'close');
  const timeout = setTimeout(() => child.kill('SIGKILL'), 10_000);
  try {
    await once(child.stdout, 'data', { signal: AbortSignal.timeout(5000) });
    await sleep(350);
    await transaction.rollback();
    const [code] = await closed;
    assert.equal(code, 0, errors);
    assert.doesNotMatch(errors, /maintenance failed/);
  } finally {
    clearTimeout(timeout);
    child.kill();
    transaction.close();
    client.close();
  }
});
