import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { eq } from 'drizzle-orm';

const dir = await mkdtemp(join(tmpdir(), 'tubitle-subtitle-ai-'));
Object.assign(process.env, {
  DATABASE_PROVIDER: 'sqlite',
  DATABASE_URL: `file:${dir}/test.db`,
  AUTH_SECRET: 'isolated-subtitle-test-not-real',
  NODE_ENV: 'test',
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
const {
  user,
  subscription,
  subtitleTranslation: jobs,
} = await import('../src/config/db/schema');
const service = await import('../src/modules/subtitle-ai/service');
const { runChunk } = await import('../src/server/subtitle-ai/runner');
const {
  getMembershipCredits,
  withMembershipCharge,
  planMembershipRevoke,
  SubtitleDailyLimitError,
} = await import('../src/lib/membership-credits');
const { atomic } = await import('../src/core/db/atomic');
const { saveConfigs } = await import('../src/modules/config/service');
const { subtitleCredits, subtitleCharacters, parseSubtitleOutput } =
  await import('../src/lib/subtitle-ai');
const { subtitleModel } = await import('../src/core/ai/subtitle-translation');
const config = {
  openai_base_url: 'https://ai.example.test/v1',
  openai_api_key: 'test-only',
  openai_model: 'analysis-model',
};
const model = subtitleModel(config);
await saveConfigs(config);
await db()
  .insert(user)
  .values(
    ['a', 'b', 'failure', 'limit', 'lease', 'recovery'].map((id) => ({
      id,
      name: id,
      email: `${id}@example.test`,
    }))
  );
const input = (count = 3, videoId = 'abcdefghijk') => ({
  videoId,
  source: 'en',
  target: 'zh',
  cues: Array.from({ length: count }, (_, i) => ({
    text: `This is subtitle ${i}.`,
    startMs: i * 2000,
    endMs: i * 2000 + 1900,
  })),
});
const realFetch = globalThis.fetch;
after(async () => {
  globalThis.fetch = realFetch;
  await rm(dir, { recursive: true, force: true });
});
function mockProvider(onRequest?: (body: any) => void) {
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    onRequest?.(body);
    const [start, end] = body.messages[2].content
      .match(/cue IDs (\d+) through (\d+)/)
      .slice(1)
      .map(Number);
    const rows = Array.from({ length: end - start + 1 }, (_, i) => ({
      id: start + i,
      translation: `字幕 ${start + i}`,
    })).reverse();
    return Response.json({
      choices: [
        { finish_reason: 'stop', message: { content: JSON.stringify(rows) } },
      ],
    });
  };
}
test('omitted cues shrink the retry group and preserve completed progress on a long video', async () => {
  await db().insert(user).values({
    id: 'adaptive',
    name: 'Adaptive',
    email: 'adaptive@example.test',
  });
  const source = input(645, 'adaptive001');
  const task = await service.start('adaptive', source, model);
  const previous = Array.from({ length: 153 }, (_, i) => `已完成 ${i}`);
  await db()
    .update(jobs)
    .set({
      progress: 153,
      result: JSON.stringify(previous),
      input: JSON.stringify({
        ...source,
        translationContext: 'Test translation brief',
      }),
    })
    .where(eq(jobs.id, task.id));
  const sizes: number[] = [];
  mockProvider((body) => {
    const [start, end] = body.messages[2].content
      .match(/cue IDs (\d+) through (\d+)/)
      .slice(1)
      .map(Number);
    sizes.push(end - start + 1);
    assert.equal(
      JSON.parse(body.messages[2].content.split('\n')[1]).length < 645,
      true
    );
    assert.match(
      body.messages[2].content,
      new RegExp(`Return exactly ${end - start + 1} objects`)
    );
  });
  const success = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const response = await success(url, init);
    const body = await response.json();
    const rows = JSON.parse(body.choices[0].message.content);
    if (sizes.length === 1) rows.pop();
    body.choices[0].message.content = JSON.stringify(rows);
    return Response.json(body);
  };
  await runChunk(task.id);
  let job = await service.readJob(task.id);
  assert.equal(job?.progress, 153);
  assert.equal(job?.status, 'queued');
  await db()
    .update(jobs)
    .set({ retryAt: new Date(0) })
    .where(eq(jobs.id, task.id));
  await runChunk(task.id);
  job = await service.readJob(task.id);
  assert.equal(sizes.length, 2);
  assert.ok(sizes[1]! < sizes[0]!);
  const progress = 153 + sizes[1]!;
  assert.equal(job?.progress, progress);
  const tuning = JSON.parse(job!.input).batchTuning;
  assert.ok(tuning.budget < 2000);
  assert.equal(job?.attempts, 0);
  assert.deepEqual(JSON.parse(job!.result).slice(0, 153), previous);
  // Settle the fixture so later pending-job tests remain isolated.
  await db().update(jobs).set({ status: 'failed' }).where(eq(jobs.id, task.id));
  await service.reconcile(task.id);
  const resumed = await service.start('adaptive', source, model);
  assert.equal(resumed.progress, progress);
  assert.deepEqual(
    JSON.parse((await service.readJob(task.id))!.result).slice(0, 153),
    previous
  );
  await db().update(jobs).set({ status: 'failed' }).where(eq(jobs.id, task.id));
  await service.reconcile(task.id);
});

test('long-video brief is persisted once and reused across workers, including failed-response usage', async () => {
  await db()
    .insert(user)
    .values({
      id: 'context-worker',
      name: 'Context',
      email: 'context-worker@example.test',
    });
  const source = {
    ...input(200, 'context0001'),
    cues: input(200).cues.map((c) => ({
      ...c,
      text: c.text + ' extra context'.repeat(10),
    })),
  };
  const task = await service.start('context-worker', source, model);
  let summaries = 0,
    translations = 0;
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    let content: string;
    if (body.messages.length === 2) {
      summaries++;
      content = 'A compact glossary and whole-video background.';
    } else {
      translations++;
      const [start, end] = body.messages[2].content
        .match(/cue IDs (\d+) through (\d+)/)
        .slice(1)
        .map(Number);
      content = JSON.stringify(
        Array.from({ length: end - start + 1 }, (_, i) => ({
          id: start + i,
          translation: '译文',
        }))
      );
      if (translations === 1) content = '[]';
    }
    return Response.json({
      usage: { prompt_tokens: 100, completion_tokens: 20 },
      choices: [{ finish_reason: 'stop', message: { content } }],
    });
  };
  await runChunk(task.id);
  let saved = await service.readJob(task.id);
  assert.equal(saved?.progress, 0);
  assert.equal(
    JSON.parse(saved!.input).translationContext,
    'A compact glossary and whole-video background.'
  );
  await runChunk(task.id);
  saved = await service.readJob(task.id);
  assert.equal(JSON.parse(saved!.input).tokenUsage.calls, 2);
  await db()
    .update(jobs)
    .set({ retryAt: new Date(0) })
    .where(eq(jobs.id, task.id));
  await runChunk(task.id);
  saved = await service.readJob(task.id);
  assert.ok(saved!.progress > 0);
  assert.equal(summaries, 1);
  assert.equal(translations, 2);
  assert.equal(JSON.parse(saved!.input).tokenUsage.input, 300);
  await db().update(jobs).set({ status: 'failed' }).where(eq(jobs.id, task.id));
  await service.reconcile(task.id);
});

test('billing uses Unicode characters without whitespace and rounds each 1000 up', () => {
  assert.equal(subtitleCharacters([{ text: ' A\n中 😀\t' }]), 3);
  assert.equal(subtitleCredits([{ text: 'a'.repeat(1000) }]), 2);
  assert.equal(subtitleCredits([{ text: 'a'.repeat(1001) }]), 4);
});
test('alignment rejects omissions, duplicate IDs, blank translations and out-of-range IDs', () => {
  const encode = (rows: unknown) => JSON.stringify(rows);
  assert.deepEqual(
    parseSubtitleOutput(
      encode([
        { id: 1, translation: '乙' },
        { id: 0, translation: '甲' },
      ]),
      0,
      2
    ),
    ['甲', '乙']
  );
  for (const rows of [
    [{ id: 0, translation: '甲' }],
    [
      { id: 0, translation: '甲' },
      { id: 0, translation: '乙' },
    ],
    [
      { id: 0, translation: '' },
      { id: 1, translation: '乙' },
    ],
    [
      { id: 0, translation: '甲' },
      { id: 2, translation: '乙' },
    ],
  ])
    assert.throws(() => parseSubtitleOutput(encode(rows), 0, 2));
});
test('shared identity includes language, timestamps and model but excludes credentials', () => {
  const original = input();
  const id = service.translationIdentity(original, model);
  assert.equal(
    id,
    service.translationIdentity(
      input(),
      subtitleModel({ ...config, openai_api_key: 'another-key' })
    )
  );
  assert.notEqual(
    id,
    service.translationIdentity({ ...original, target: 'ja' }, model)
  );
  assert.notEqual(
    id,
    service.translationIdentity(
      {
        ...original,
        cues: original.cues.map((c) => ({ ...c, startMs: c.startMs + 1 })),
      },
      model
    )
  );
  assert.notEqual(
    id,
    service.translationIdentity(
      original,
      subtitleModel({ ...config, openai_model: 'another-model' })
    )
  );
});
test('concurrent clicks charge once per account; different users share a single generation with full context', async () => {
  let calls = 0;
  mockProvider((body) => {
    calls++;
    assert.equal(
      JSON.parse(body.messages[2].content.split('\n')[1]).length,
      85
    );
    assert.equal(body.model, config.openai_model);
  });
  const source = input(85);
  const results = await Promise.all(
    Array.from({ length: 8 }, () => service.start('a', source, model))
  );
  const id = results[0].id;
  assert.ok(results.every((row) => row.id === id));
  assert.equal((await getMembershipCredits('a')).balance, 96);
  assert.equal(await service.result('b', id), null);
  await service.start('b', source, model);
  assert.equal((await getMembershipCredits('b')).balance, 96);
  assert.deepEqual(await service.pendingIds(), [id]);
  for (let i = 0; i < 3; i++) await runChunk(id);
  assert.equal(calls, 1);
  const result = await service.result('a', id);
  assert.equal(result?.status, 'completed');
  assert.equal(result?.translations?.length, 85);
  assert.equal(result?.translations?.[84], '字幕 84');
  await service.start('a', source, model);
  assert.equal((await getMembershipCredits('a')).balance, 96);
  assert.equal((await service.result('b', id))?.status, 'completed');
  assert.equal(calls, 1);
});
test('malformed output retries and refunds everyone exactly once on final failure; retry can succeed', async () => {
  const source = input(2, 'failure0001');
  const task = await service.start('failure', source, model);
  assert.equal((await getMembershipCredits('failure')).balance, 98);
  globalThis.fetch = async () =>
    Response.json({
      choices: [{ finish_reason: 'length', message: { content: '[{"id":0' } }],
    });
  for (let i = 0; i < 3; i++) {
    await db()
      .update(jobs)
      .set({ retryAt: new Date(0) })
      .where(eq(jobs.id, task.id));
    await runChunk(task.id);
  }
  await Promise.all(
    Array.from({ length: 4 }, () => service.reconcile(task.id))
  );
  assert.equal((await service.result('failure', task.id))?.status, 'failed');
  assert.equal((await getMembershipCredits('failure')).balance, 100);
  mockProvider();
  await service.start('failure', source, model);
  await runChunk(task.id);
  assert.equal((await service.result('failure', task.id))?.status, 'completed');
  assert.equal((await getMembershipCredits('failure')).balance, 98);
});
test('up to three pending tasks and automatic recovery/refund of abandoned tasks', async () => {
  await db()
    .insert(subscription)
    .values({
      id: 'limit-pro',
      userId: 'limit',
      subscriptionNo: 'limit-pro',
      subscriptionId: 'limit-pro',
      paymentProvider: 'test',
      status: 'active',
      productId: 'tubitle-pro-monthly',
      currentPeriodEnd: new Date(Date.now() + 86400000),
    });
  for (let i = 0; i < 3; i++)
    await service.start('limit', input(2, `pending000${i}a`), model);
  await assert.rejects(
    service.start('limit', input(2, 'pending999a'), model),
    /最多同时翻译/
  );
  assert.equal((await getMembershipCredits('limit')).balance, 1494);
  const task = await service.start('recovery', input(2, 'recovery001'), model);
  await db()
    .update(jobs)
    .set({ createdAt: new Date(Date.now() - 3 * 3600_000) })
    .where(eq(jobs.id, task.id));
  assert.equal((await service.result('recovery', task.id))?.status, 'failed');
  assert.equal((await getMembershipCredits('recovery')).balance, 100);
});
test('lease fencing prevents a slow old worker overwriting a recovered generation', async () => {
  const task = await service.start('lease', input(1, 'lease000001'), model);
  let release!: () => void, entered!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  mockProvider();
  const provider = globalThis.fetch;
  globalThis.fetch = async (...args) => {
    entered();
    await gate;
    return provider(...args);
  };
  const oldWorker = runChunk(task.id);
  await started;
  assert.equal(await service.claim(task.id), null);
  await db()
    .update(jobs)
    .set({ leaseUntil: new Date(0) })
    .where(eq(jobs.id, task.id));
  mockProvider();
  await runChunk(task.id);
  release();
  await oldWorker;
  assert.equal((await service.result('lease', task.id))?.status, 'completed');
  assert.deepEqual((await service.result('lease', task.id))?.translations, [
    '字幕 0',
  ]);
});
test('API requires login, prevents unpaid cache access and client-supplied prices, and validates cue timing', async () => {
  const { handleSubtitleAi } = await import('../src/server/subtitle-ai/api');
  const { testLogin } = await import('./helpers/login');
  const login = await testLogin('subtitle-api');
  const send = (body: unknown, signedIn = true) => {
    globalThis.__minIntervalRateLimitStore?.clear();
    return handleSubtitleAi(
      new Request('http://localhost:3000/api/extension/subtitle-ai', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'chrome-extension://' + 'a'.repeat(32),
          'x-tubitle-extension': '1',
          ...(signedIn
            ? { cookie: login.cookie, 'x-tubitle-account': login.userId }
            : {}),
        },
        body: JSON.stringify(body),
      })
    );
  };
  assert.equal(
    (await send({ action: 'start', input: input() }, false)).status,
    401
  );
  assert.equal(
    (await send({ action: 'start', input: input(), credits: 0 })).status,
    400
  );
  assert.equal(
    (await send({ action: 'start', input: { ...input(), target: 'invalid' } }))
      .status,
    400
  );
  assert.equal(
    (
      await send({
        action: 'start',
        input: {
          ...input(),
          cues: [{ text: 'test', startMs: 1000, endMs: 0 }],
        },
      })
    ).status,
    400
  );
  const fractional = await send({
    action: 'lookup',
    input: {
      ...input(),
      cues: [{ text: 'Hello.', startMs: 0.125, endMs: 1000.875 }],
    },
  });
  assert.equal(fractional.status, 200);
  const tooExpensive = await send({
    action: 'start',
    input: {
      ...input(),
      cues: Array.from({ length: 20 }, (_, i) => ({
        text: 'a'.repeat(5000),
        startMs: i * 1000,
        endMs: i * 1000 + 999,
      })),
    },
  });
  assert.equal(tooExpensive.status, 403);
  assert.equal((await getMembershipCredits(login.userId)).balance, 100);
  const lookup = await send({ action: 'lookup', input: input(85) });
  assert.equal((await lookup.json()).data.task, null);
  const start = await send({ action: 'start', input: input(85) });
  assert.equal(start.status, 200);
  assert.equal((await start.json()).data.status, 'completed');
  assert.equal((await getMembershipCredits(login.userId)).balance, 96);
  const savedVideo = async (viewer: typeof login, target: string) => {
    globalThis.__minIntervalRateLimitStore?.clear();
    const query = new URLSearchParams({ videoId: input(85).videoId, target });
    const response = await handleSubtitleAi(
      new Request('http://localhost:3000/api/extension/subtitle-ai?' + query, {
        headers: {
          origin: 'chrome-extension://' + 'a'.repeat(32),
          'x-tubitle-extension': '1',
          cookie: viewer.cookie,
          'x-tubitle-account': viewer.userId,
        },
      })
    );
    assert.equal(response.status, 200);
    return (await response.json()).data.transcript;
  };
  const saved = await savedVideo(login, input(85).target);
  assert.deepEqual(saved.cues, input(85).cues);
  assert.equal(saved.translations[84], '字幕 84');
  assert.equal(await savedVideo(login, 'ja'), null);
  assert.equal(await savedVideo(await testLogin('subtitle-other-account'), input(85).target), null);
  assert.equal((await getMembershipCredits(login.userId)).balance, 96);
  const blocked = await send({
    action: 'start',
    input: input(2, 'dailyblock1'),
  });
  assert.equal(blocked.status, 403);
  assert.equal((await blocked.json()).data.reason, 'SUBTITLE_DAILY_LIMIT');
  assert.equal((await getMembershipCredits(login.userId)).balance, 96);
  assert.equal((await send({ action: 'start', input: input(85) })).status, 200);
});
test('generated SQLite migration creates only new tables and can be applied to an existing database', async () => {
  const { createClient } = await import('@libsql/client');
  const client = createClient({ url: `file:${dir}/migration.db` });
  await client.execute('CREATE TABLE user (id text primary key)');
  const migration = await readFile(
    'migrations/sqlite/20261210_subtitle_ai.sql',
    'utf8'
  );
  await client.executeMultiple(migration);
  const rows = await client.execute(
    "select name from sqlite_master where type='table'"
  );
  assert.deepEqual(rows.rows.map((row) => row.name).sort(), [
    'subtitle_translation',
    'subtitle_translation_access',
    'user',
  ]);
  client.close();
});

test('concurrent identical submissions reserve exactly one charge and one dispatch permission', async () => {
  await db().insert(user).values({
    id: 'repeat-submit',
    name: 'Repeat',
    email: 'repeat-submit@example.test',
  });
  const results = await Promise.all(
    Array.from({ length: 12 }, () =>
      service.submit('repeat-submit', input(2, 'duplicate01'), model)
    )
  );
  assert.equal(results.filter((value) => value.accepted).length, 1);
  assert.equal(new Set(results.map((value) => value.task.id)).size, 1);
  assert.equal((await getMembershipCredits('repeat-submit')).balance, 98);
});
test('database rate counters enforce a shared limit despite concurrent calls and isolate-local resets', async () => {
  const { consumeSubtitleApiRate, SubtitleAiRateError } =
    await import('../src/lib/subtitle-ai-rate-limit');
  const now = Date.parse('2030-01-01T00:00:10Z');
  const requests = await Promise.allSettled(
    Array.from({ length: 18 }, () =>
      consumeSubtitleApiRate('rate-test', 'start', now)
    )
  );
  assert.equal(
    requests.filter((value) => value.status === 'fulfilled').length,
    6
  );
  assert.ok(
    requests
      .filter((value) => value.status === 'rejected')
      .every(
        (value) =>
          value.status === 'rejected' &&
          value.reason instanceof SubtitleAiRateError
      )
  );
  globalThis.__minIntervalRateLimitStore?.clear();
  await assert.rejects(
    consumeSubtitleApiRate('rate-test', 'start', now + 1000),
    SubtitleAiRateError
  );
  await consumeSubtitleApiRate('rate-test', 'all', now + 1000);
  await consumeSubtitleApiRate('rate-test', 'start', now + 60_000);
});
test('API duplicate requests do not re-enqueue; throttled submissions leave status polling available', async () => {
  const { handleSubtitleAi } = await import('../src/server/subtitle-ai/api');
  const { testLogin } = await import('./helpers/login');
  const login = await testLogin('subtitle-duplicate-api');
  const previous = (globalThis as any).__CF_ENV__;
  let sends = 0;
  (globalThis as any).__CF_ENV__ = {
    SUBTITLE_QUEUE: {
      send: async () => {
        sends++;
      },
    },
  };
  const send = (id?: string) => {
    globalThis.__minIntervalRateLimitStore?.clear();
    return handleSubtitleAi(
      new Request(
        `http://localhost:3000/api/extension/subtitle-ai${id ? `?id=${id}` : ''}`,
        {
          method: id ? 'GET' : 'POST',
          headers: {
            'content-type': 'application/json',
            origin: 'chrome-extension://' + 'a'.repeat(32),
            'x-tubitle-extension': '1',
            cookie: login.cookie,
            'x-tubitle-account': login.userId,
          },
          ...(id
            ? {}
            : {
                body: JSON.stringify({
                  action: 'start',
                  input: input(2, 'queueonce01'),
                }),
              }),
        }
      )
    );
  };
  try {
    let id = '';
    for (let i = 0; i < 6; i++) {
      const response = await send();
      assert.equal(response.status, 200);
      const data = (await response.json()).data;
      if (id) assert.equal(data.id, id);
      id = data.id;
    }
    assert.equal(sends, 1);
    assert.equal((await getMembershipCredits(login.userId)).balance, 98);
    const limited = await send();
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) >= 1);
    assert.equal((await limited.json()).data.reason, 'RATE_LIMITED');
    assert.equal((await send(id)).status, 200);
    assert.equal(sends, 1);
  } finally {
    (globalThis as any).__CF_ENV__ = previous;
  }
});

test('legacy translation cleanup cannot erase an active AI rate bucket after Beijing midnight', async () => {
  const { consumeSubtitleApiRate, SubtitleAiRateError } =
    await import('../src/lib/subtitle-ai-rate-limit');
  const { translationQuota } = await import('../src/config/db/schema');
  const { analysisDay } = await import('../src/config/learning-plans');
  const { lt } = await import('drizzle-orm');
  const now = Date.parse('2030-01-01T18:00:10Z');
  for (let i = 0; i < 6; i++)
    await consumeSubtitleApiRate('late-rate', 'start', now);
  await db()
    .delete(translationQuota)
    .where(lt(translationQuota.day, analysisDay(new Date(now))));
  await assert.rejects(
    consumeSubtitleApiRate('late-rate', 'start', now),
    SubtitleAiRateError
  );
});

test('a paid Japanese task cached with Chinese output is requeued without charging again', async () => {
  await db().insert(user).values({
    id: 'language-cache',
    name: 'Language',
    email: 'language-cache@example.test',
  });
  const source = { ...input(1, 'japanesec01'), target: 'ja' };
  const task = await service.start('language-cache', source, model);
  const { subtitleTranslationAccess } = await import('../src/config/db/schema');
  await db()
    .update(subtitleTranslationAccess)
    .set({ status: 'completed' })
    .where(eq(subtitleTranslationAccess.translationId, task.id));
  const wrong =
    '我们谈论了天气，并决定在下雨之前回家。这就是为什么他们说应该早点出发。';
  await db()
    .update(jobs)
    .set({ status: 'completed', progress: 1, result: JSON.stringify([wrong]) })
    .where(eq(jobs.id, task.id));
  const attempts = await Promise.all(
    Array.from({ length: 8 }, () => service.result('language-cache', task.id))
  );
  const repaired = attempts[0];
  assert.ok(attempts.every((value) => value?.status === 'queued'));
  assert.equal(repaired?.status, 'queued');
  assert.equal(repaired?.translations, undefined);
  assert.equal((await getMembershipCredits('language-cache')).balance, 98);
  globalThis.fetch = async () =>
    Response.json({
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: JSON.stringify([
              { id: 0, translation: '雨が降る前に帰ることにしました。' },
            ]),
          },
        },
      ],
    });
  await runChunk(task.id);
  const completed = await service.result('language-cache', task.id);
  assert.equal(completed?.target, 'ja');
  assert.equal(completed?.status, 'completed');
  assert.deepEqual(completed?.translations, [
    '雨が降る前に帰ることにしました。',
  ]);
  await service.start('language-cache', source, model);
  assert.equal((await getMembershipCredits('language-cache')).balance, 98);
});

test('Japanese jobs discard wrong-language partial checkpoints before resuming', async () => {
  await db().insert(user).values({
    id: 'language-partial',
    name: 'Partial',
    email: 'language-partial@example.test',
  });
  const source = { ...input(160, 'japartial01'), target: 'ja' };
  const task = await service.start('language-partial', source, model);
  const wrong =
    '我们谈论了天气，并决定在下雨之前回家。这就是为什么他们说应该早点出发。';
  await db()
    .update(jobs)
    .set({ progress: 40, result: JSON.stringify(Array(40).fill(wrong)) })
    .where(eq(jobs.id, task.id));
  const starts: number[] = [];
  globalThis.fetch = async (_url, init) => {
    const prompt = JSON.parse(String(init?.body)).messages[2].content;
    const [start, end] = prompt
      .match(/cue IDs (\d+) through (\d+)/)
      .slice(1)
      .map(Number);
    starts.push(start);
    return Response.json({
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: JSON.stringify(
              Array.from({ length: end - start + 1 }, (_, i) => ({
                id: start + i,
                translation: '日本語の字幕です。',
              }))
            ),
          },
        },
      ],
    });
  };
  await runChunk(task.id);
  await runChunk(task.id);
  assert.equal(starts.length, 2);
  assert.equal(starts[0], 0);
  assert.ok(starts[1]! > 40);
  const completed = await service.result('language-partial', task.id);
  assert.equal(completed?.status, 'completed');
  assert.ok(
    completed?.translations?.every((value) => value === '日本語の字幕です。')
  );
  assert.equal(
    (await getMembershipCredits('language-partial')).balance,
    100 - subtitleCredits(source.cues)
  );
});

test('free accounts accept one new subtitle per day even under concurrent requests; reopening is free', async () => {
  await db()
    .insert(user)
    .values({ id: 'daily-free', name: 'Daily', email: 'daily@example.test' });
  const results = await Promise.allSettled(
    Array.from({ length: 6 }, (_, i) =>
      service.submit('daily-free', input(2, `daily00000${i}`), model)
    )
  );
  const accepted = results.filter((r) => r.status === 'fulfilled');
  assert.equal(accepted.length, 1);
  for (const r of results)
    if (r.status === 'rejected')
      assert.ok(r.reason instanceof SubtitleDailyLimitError);
  const winner = results.findIndex((r) => r.status === 'fulfilled');
  const repeat = await service.submit(
    'daily-free',
    input(2, `daily00000${winner}`),
    model
  );
  assert.equal(repeat.accepted, false);
  assert.equal((await getMembershipCredits('daily-free')).balance, 98);
});

test('subtitle daily allowance resets at registration-timezone midnight and refunds release it', async () => {
  await db()
    .insert(user)
    .values({
      id: 'daily-zone',
      name: 'Zone',
      email: 'zone@example.test',
      registrationTimeZone: 'Asia/Tokyo',
      createdAt: new Date('2026-12-01T00:00:00Z'),
    });
  const charge = (requestId: string, iso: string) =>
    withMembershipCharge({
      userId: 'daily-zone',
      action: 'subtitle',
      requestId,
      credits: 2,
      now: new Date(iso),
    });
  await charge('first', '2026-12-10T14:59:59Z');
  await assert.rejects(
    charge('blocked', '2026-12-10T14:59:59Z'),
    SubtitleDailyLimitError
  );
  await charge('next-day', '2026-12-10T15:00:00Z');
  const revoke = await planMembershipRevoke(
    'daily-zone',
    'subtitle',
    'next-day'
  );
  await atomic(revoke);
  await charge('retry', '2026-12-10T15:00:01Z');
  await assert.rejects(
    charge('blocked-again', '2026-12-10T15:00:02Z'),
    SubtitleDailyLimitError
  );
});

test('reconcile bounds target-language repairs to 1, preserves createdAt, and fails + refunds on repeated mismatch', async () => {
  await db().insert(user).values({
    id: 'repair-cap',
    name: 'RepairCap',
    email: 'repair-cap@example.test',
  });
  const source = { ...input(1, 'repaircap01'), target: 'ja' };
  const task = await service.start('repair-cap', source, model);
  const originalCreatedAt = new Date(Date.now() - 30 * 60_000);
  const wrong =
    '我们谈论了天气，并决定在下雨之前回家。这就是为什么他们说应该早点出发。';
  await db()
    .update(jobs)
    .set({
      status: 'completed',
      progress: 1,
      result: JSON.stringify([wrong]),
      createdAt: originalCreatedAt,
    })
    .where(eq(jobs.id, task.id));

  // First mismatch: allowed 1 repair, preserves createdAt, increments repairAttempts.
  const first = await service.result('repair-cap', task.id);
  assert.equal(first?.status, 'queued');
  let job = await service.readJob(task.id);
  assert.equal(job?.createdAt.getTime(), originalCreatedAt.getTime());
  assert.equal(JSON.parse(job!.input).repairAttempts, 1);

  // Simulate the single repair run completing with mismatched Chinese output again.
  await db()
    .update(jobs)
    .set({
      status: 'completed',
      progress: 1,
      result: JSON.stringify([wrong]),
    })
    .where(eq(jobs.id, task.id));

  // Second mismatch must mark the job failed (no infinite loop) and refund pending access once.
  assert.equal((await service.result('repair-cap', task.id))?.status, 'failed');
  job = await service.readJob(task.id);
  assert.equal(job?.status, 'failed');
  assert.equal(job?.createdAt.getTime(), originalCreatedAt.getTime());
  assert.equal((await getMembershipCredits('repair-cap')).balance, 100);
  // Repeated reconcile must not double-refund.
  await service.reconcile(task.id);
  assert.equal((await getMembershipCredits('repair-cap')).balance, 100);
});

test('runner mid-job mismatch stops after 1 repair without calling LLM again and refunds pending access', async () => {
  await db().insert(user).values({
    id: 'runner-cap',
    name: 'RunnerCap',
    email: 'runner-cap@example.test',
  });
  const source = { ...input(10, 'runnercap01'), target: 'ja' };
  const task = await service.start('runner-cap', source, model);
  const wrong =
    '我们谈论了天气，并决定在下雨之前回家。这就是为什么他们说应该早点出发。';
  const existingInput = JSON.parse((await service.readJob(task.id))!.input);
  await db()
    .update(jobs)
    .set({
      progress: 5,
      result: JSON.stringify(Array(5).fill(wrong)),
      input: JSON.stringify({ ...existingInput, repairAttempts: 1 }),
    })
    .where(eq(jobs.id, task.id));

  let providerCalls = 0;
  globalThis.fetch = async () => {
    providerCalls++;
    throw new Error('should not call LLM when repair budget is exhausted');
  };
  assert.equal(await runChunk(task.id), true);
  assert.equal(providerCalls, 0);
  const job = await service.readJob(task.id);
  assert.equal(job?.status, 'failed');
  assert.equal((await getMembershipCredits('runner-cap')).balance, 100);
});

test('processSubtitles does not re-enqueue when claim fails, and scheduleSubtitles skips freshly queued jobs', async () => {
  const { processSubtitles, scheduleSubtitles } =
    await import('../src/workers/subtitle-handlers');
  await db().insert(user).values({
    id: 'queue-spin',
    name: 'QueueSpin',
    email: 'queue-spin@example.test',
  });
  const source = input(120, 'queuespin01');
  const task = await service.start('queue-spin', source, model);

  // Put job in future backoff so claim() returns null (runChunk returns false).
  await db()
    .update(jobs)
    .set({ retryAt: new Date(Date.now() + 60_000), updatedAt: new Date() })
    .where(eq(jobs.id, task.id));

  const sent: Array<{ body: unknown; options?: unknown }> = [];
  const fakeEnv = {
    DB: undefined,
    PODCAST_BUCKET: undefined,
    DATABASE_PROVIDER: 'sqlite',
    PODCAST_QUEUE: { send: async () => {} },
    SUBTITLE_QUEUE: {
      send: async (body: unknown, options?: unknown) => {
        sent.push({ body, options });
      },
    },
  };

  let acks = 0;
  let retries = 0;
  await processSubtitles(
    {
      queue: 'tubitle-subtitles',
      messages: [
        {
          body: { id: task.id },
          ack() {
            acks++;
          },
          retry() {
            retries++;
          },
        },
      ],
    },
    fakeEnv
  );
  assert.equal(acks, 1);
  assert.equal(retries, 0);
  assert.equal(sent.length, 0);

  // Freshly queued job (retryAt <= now, updatedAt = now) must not be duplicated by scheduleSubtitles.
  await db()
    .update(jobs)
    .set({ retryAt: new Date(), updatedAt: new Date() })
    .where(eq(jobs.id, task.id));
  await scheduleSubtitles(fakeEnv);
  assert.equal(
    sent.some((item: any) => item.body?.id === task.id),
    false
  );

  // Stale queued job (> 2 minutes old) is picked up by scheduleSubtitles.
  const staleAt = new Date(Date.now() - 3 * 60_000);
  await db()
    .update(jobs)
    .set({ retryAt: staleAt, updatedAt: staleAt })
    .where(eq(jobs.id, task.id));
  await scheduleSubtitles(fakeEnv);
  assert.equal(
    sent.some((item: any) => item.body?.id === task.id),
    true
  );

  // Clean up fixture so it does not affect anything else.
  await db().update(jobs).set({ status: 'failed' }).where(eq(jobs.id, task.id));
  await service.reconcile(task.id);
});

test('pruneSubtitleApiRates throttles to at most once per hour in the same isolate', async () => {
  const { pruneSubtitleApiRates } =
    await import('../src/lib/subtitle-ai-rate-limit');
  const base = Date.parse('2035-01-02T00:00:00Z');
  assert.equal(await pruneSubtitleApiRates(new Date(base)), true);
  assert.equal(await pruneSubtitleApiRates(new Date(base + 60_000)), false);
  assert.equal(await pruneSubtitleApiRates(new Date(base + 3599_000)), false);
  assert.equal(await pruneSubtitleApiRates(new Date(base + 3600_000)), true);
});

test('SQLite P0 index migration adds subtitle_translation_access indexes idempotently', async () => {
  const { createClient } = await import('@libsql/client');
  const client = createClient({ url: `file:${dir}/migration-p0.db` });
  await client.execute('CREATE TABLE user (id text primary key)');
  await client.executeMultiple(
    await readFile('migrations/sqlite/20261210_subtitle_ai.sql', 'utf8')
  );
  const p0 = await readFile('migrations/sqlite/20261220_p0_indexes.sql', 'utf8');
  await client.executeMultiple(p0);
  await client.executeMultiple(p0);
  const rows = await client.execute(
    "select name from sqlite_master where type='index' and tbl_name='subtitle_translation_access'"
  );
  const names = rows.rows.map((row) => String(row.name));
  assert.ok(names.includes('idx_subtitle_access_status_job'));
  assert.ok(names.includes('idx_subtitle_access_user_status'));
  client.close();
});
