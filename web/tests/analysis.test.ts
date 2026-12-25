import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const dir = await mkdtemp(join(tmpdir(), 'tubitle-learning-'));
Object.assign(process.env, {
  DATABASE_PROVIDER: 'sqlite',
  DATABASE_URL: `file:${dir}/test.db`,
  AUTH_SECRET: 'isolated-learning-test-secret-not-a-real-credential',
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
const { user, subscription } = await import('../src/config/db/schema');
const analysis = await import('../src/modules/analysis/service');
const { analysisDay, analysisResetAt } = await import('../src/config/learning-plans');
await db().insert(user).values(['free', 'pro', 'expired', 'refund', 'reset'].map(id => ({ id, name: id, email: `${id}@example.test`, createdAt: new Date('2026-01-01T00:00:00Z') })));
after(async () => { await rm(dir, { recursive: true, force: true }); });

test('Beijing midnight defines the daily boundary', () => {
  assert.equal(analysisDay(new Date('2026-11-16T15:59:59Z')), '2026-11-16');
  assert.equal(analysisDay(new Date('2026-11-16T16:00:00Z')), '2026-11-17');
  assert.equal(analysisResetAt(new Date('2026-11-16T15:59:59Z')), '2026-11-16T16:00:00.000Z');
});
test('concurrent requests cannot exceed five free uses', async () => {
  const results = await Promise.allSettled(Array.from({length: 12}, (_, i) => analysis.reserve('free', `req-${i}`, 'Hello.')));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 5);
  assert.equal((await analysis.quota('free')).creditBalance, 95);
  assert.equal((await analysis.quota('free')).remaining, 0);
  assert.ok(results.filter(r => r.status === 'rejected').every(r => r.status === 'rejected' && r.reason.code === 'QUOTA_EXHAUSTED'));
});
test('completed retries are cached and failures release their slot once', async () => {
  const first = await analysis.reserve('refund', 'first', 'Hello.');
  await analysis.complete('refund', first.id, '翻译：你好');
  assert.equal((await analysis.reserve('refund', 'first', 'Hello.')).result, '翻译：你好');
  await assert.rejects(analysis.reserve('refund', 'first', 'Other.'), { code: 'REQUEST_MISMATCH' });
  const second = await analysis.reserve('refund', 'second', 'Hi.');
  await assert.rejects(analysis.reserve('refund', 'second', 'Hi.'), { code: 'ANALYSIS_IN_PROGRESS' });
  await Promise.all([analysis.refund('refund', second.id), analysis.refund('refund', second.id)]);
  assert.equal((await analysis.quota('refund')).used, 1);
  assert.equal((await analysis.quota('refund')).creditBalance, 99);
  await analysis.refund('refund', first.id);
  assert.equal((await analysis.quota('refund')).used, 1);
});
test('only an active recognized Pro subscription grants 1500 credits with no daily cap', async () => {
  const now = new Date();
  await db().insert(subscription).values(['pro', 'expired'].map(id => ({ id, userId: id, subscriptionNo: id, subscriptionId: id, paymentProvider: 'test', status: 'active', productId: 'tubitle-pro-monthly', currentPeriodEnd: new Date(now.getTime() + (id === 'pro' ? 86400000 : -86400000)) })));
  assert.equal((await analysis.quota('pro')).limit, null);
  assert.equal((await analysis.quota('expired')).limit, 5);
  const results = await Promise.allSettled(Array.from({length: 31}, (_, i) => analysis.reserve('pro', `pro-${i}`, 'Hello.')));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 31);
  assert.equal((await analysis.quota('pro')).creditBalance, 1469);
});
test('previous day usage does not reduce the next day quota', async () => {
  await analysis.reserve('reset', 'old', 'Hello.', new Date('2026-11-16T15:59:59Z'));
  assert.equal((await analysis.quota('reset', new Date('2026-11-16T16:00:00Z'))).remaining, 5);
});

test('API requires a login or a visitor credential, blocks exhausted accounts, refunds provider failures and caches success', async () => {
  const { handleExtensionAnalysis } = await import('../src/routes/api/extension/analysis');
  const { testLogin } = await import('./helpers/login');
  const { saveConfigs } = await import('../src/modules/config/service');
  await db().insert(user).values({ id: 'api', name: 'API QA', email: 'api@example.test' });
  const credential = await testLogin('analysis');
  const exhausted = await testLogin('exhausted');
  await Promise.all(Array.from({length:5}, (_,i) => analysis.reserve(exhausted.userId, `exhausted-${i}`, 'Hello.')));
  const realFetch = globalThis.fetch;
  let calls = 0;
  let fail = false;
  let prompt = '';
  let source = '';
  globalThis.fetch = async (_url, init) => {
    calls++;
    const { messages } = JSON.parse(String(init?.body));
    prompt = messages[0].content;
    source = messages[1].content;
    return fail ? new Response('Unavailable', { status: 503 }) : Response.json({ choices: [{ finish_reason: 'stop', message: { content: '翻译：你好\n结构：问候语' } }] });
  };
  const send = (login?: {cookie: string; userId: string}, requestId = crypto.randomUUID(), extra = {}) => {
    globalThis.__minIntervalRateLimitStore?.clear();
    return handleExtensionAnalysis(new Request('http://localhost:3000/api/extension/analysis', {
      method: 'POST', headers: { 'content-type': 'application/json', origin: 'chrome-extension://' + 'a'.repeat(32), 'x-tubitle-extension': '1', ...(login ? { cookie: login.cookie, 'x-tubitle-account': login.userId } : {}) },
      body: JSON.stringify({ sentence: 'Hello.', requestId, ...extra }),
    }));
  };
  try {
    assert.equal((await send()).status, 401);
    assert.equal(calls, 0);
    const denied = await send(exhausted);
    assert.equal(denied.status, 403);
    assert.equal((await denied.json()).data.reason, 'ANALYSIS_TRIAL_OFFER');
    assert.equal(calls, 0);
    assert.equal((await send(credential, crypto.randomUUID(), { plan: 'pro' })).status, 400);
    assert.equal((await send(credential, crypto.randomUUID(), { targetLanguage: 'invalid language' })).status, 400);
    await saveConfigs({ openai_base_url: 'https://ai.example.test/v1', openai_api_key: 'test-only-key', openai_model: 'test-model' });
    fail = true;
    const failed = await send(credential);
    assert.match(await failed.text(), /未完整完成/);
    assert.equal((await analysis.quota(credential.userId)).used, 0);
    fail = false;
    const requestId = crypto.randomUUID();
    const response = await send(credential, requestId);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /你好/);
    assert.match(prompt, /Simplified Chinese \(zh\)/);
    const before = calls;
    const cached = await send(credential, requestId);
    assert.equal(cached.status, 200);
    assert.match(await cached.text(), /你好/);
    assert.equal(calls, before);
    assert.equal((await analysis.quota(credential.userId)).used, 1);
    const mismatch = await send(credential, requestId, { targetLanguage: 'ja' });
    assert.equal(mismatch.status, 409);
    assert.equal((await mismatch.json()).data.reason, 'REQUEST_MISMATCH');
    assert.equal(calls, before);
    const comment = '这是用来验证长评论分析的文字。'.repeat(650);
    const japanese = await send(credential, crypto.randomUUID(), { targetLanguage: 'ja', sentence: comment });
    assert.equal(japanese.status, 200);
    await japanese.text();
    assert.match(prompt, /Japanese \(ja\)/);
    assert.match(prompt, /语境背景：.*people, cultural references, historical background, or slang/);
    assert.match(prompt, /omit this entire section, including its label/);
    assert.equal(source, comment);
    const { getAuth } = await import('../src/core/auth');
    await getAuth().api.signOut({ headers: new Headers({cookie: credential.cookie}) });
    assert.equal((await send(credential)).status, 401);
    assert.equal(calls, before + 1);
  } finally { globalThis.fetch = realFetch; }
});

test('API streams the first delta before generation finishes', async () => {
  const { handleExtensionAnalysis } = await import('../src/routes/api/extension/analysis');
  const { testLogin } = await import('./helpers/login');
  const { saveConfigs } = await import('../src/modules/config/service');
  const credential = await testLogin('streaming');
  await saveConfigs({ openai_base_url: 'https://ai.example.test/v1', openai_api_key: 'test-only-key', openai_model: 'test-model' });
  const realFetch = globalThis.fetch;
  let release!: () => void;
  const gate = new Promise<void>(resolve => release = resolve);
  let started!: () => void;
  const upstreamStarted = new Promise<void>(resolve => started = resolve);
  let streaming: unknown;
  globalThis.fetch = async (_url, init) => {
    streaming = JSON.parse(String(init?.body)).stream;
    return new Response(new ReadableStream({ async start(controller) {
      const encoder = new TextEncoder();
      controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"翻译：你好"}}]}\r\n\r\n'));
      started();
      await gate;
      const completion = {
        choices: [{ delta: { content: '。\n结构：问候语。\n词汇：无。\n短语：无。' }, finish_reason: 'stop' }],
      };
      controller.enqueue(encoder.encode('data: ' + JSON.stringify(completion) + '\n\ndata: [DONE]\n\n'));
      controller.close();
    } }), { headers: { 'content-type': 'text/event-stream' } });
  };
  globalThis.__minIntervalRateLimitStore?.clear();
  const pending = handleExtensionAnalysis(new Request('http://localhost:3000/api/extension/analysis', {
    method: 'POST', headers: { 'content-type': 'application/json', origin: 'chrome-extension://' + 'a'.repeat(32), 'x-tubitle-extension': '1', cookie: credential.cookie, 'x-tubitle-account': credential.userId },
    body: JSON.stringify({ sentence: 'Hello.', requestId: crypto.randomUUID() }),
  }));
  try {
    await upstreamStarted;
    const earlyResponse = await Promise.race([pending, new Promise<undefined>(resolve => setTimeout(resolve, 150))]);
    assert.ok(earlyResponse, 'gateway must respond before the provider finishes');
    assert.equal(streaming, true);
    assert.match(earlyResponse.headers.get('content-type')!, /text\/event-stream/);
    const reader = earlyResponse.body!.getReader();
    const first = await Promise.race([reader.read(), new Promise<undefined>(resolve => setTimeout(resolve, 150))]);
    assert.ok(first, 'first delta must arrive before completion');
    assert.match(new TextDecoder().decode(first.value), /你好/);
    release();
    let rest = '';
    while (true) { const chunk = await reader.read(); if (chunk.done) break; rest += new TextDecoder().decode(chunk.value); }
    assert.match(rest, /\[DONE\]/);
    assert.match(rest, /短语：无/);
    assert.doesNotMatch(rest, /语境背景|"error"/);
    assert.equal((await analysis.quota(credential.userId)).used, 1);
  } finally { release(); await pending; globalThis.fetch = realFetch; }
});

test('admin OpenAI test exercises sentence analysis and reports the upstream HTTP status', async () => {
  const { runTest } = await import('../src/modules/config/settings-test');
  const savedFetch = globalThis.fetch;
  const config = { openai_base_url: 'https://ai.example.test/v1', openai_api_key: 'test-only-key' };
  const inputs = { model: 'test-model', prompt: 'A leopard stays hidden.' };
  const requests: Array<{ url: string; body: Record<string, unknown>; redirect?: RequestRedirect }> = [];
  let status = 307;
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), body: JSON.parse(String(init?.body)), redirect: init?.redirect });
    return status === 200
      ? new Response('data: {"choices":[{"delta":{"content":"翻译：豹子躲了起来。"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } })
      : status === 307
      ? new Response(null, { status, headers: { location: 'https://other.example.test/' } })
      : Response.json({ error: { message: 'private upstream response' } }, { status });
  };
  try {
    const redirect = await runTest('openai', inputs, config);
    assert.equal(redirect.success, false);
    assert.match(redirect.message, /HTTP 307/);
    assert.equal(requests.length, 1);
    assert.equal(requests[0]?.redirect, 'manual');
    status = 400;
    const rejected = await runTest('openai', inputs, config);
    assert.equal(requests[0]?.url, 'https://ai.example.test/v1/chat/completions');
    assert.equal(requests[0]?.body.stream, true);
    assert.equal(requests[0]?.body.max_tokens, 4096);
    assert.equal(requests[0]?.body.thinking, undefined);
    assert.match(JSON.stringify(requests[0]?.body.messages), /Simplified Chinese/);
    assert.equal(rejected.success, false);
    assert.match(rejected.message, /HTTP 400/);
    assert.doesNotMatch(rejected.message, /private upstream response/);
    status = 200;
    const accepted = await runTest('openai', { ...inputs, model: 'deepseek-flash' }, { ...config, openai_base_url: 'https://api.deepseek.com/v1' });
    assert.deepEqual(requests.at(-1)?.body.thinking, { type: 'disabled' });
    assert.equal(accepted.success, true);
    assert.match(accepted.details?.Reply ?? '', /豹子/);
  } finally { globalThis.fetch = savedFetch; }
});

test('sentence analysis retries a broken stream before output and keeps partial output from being replayed', async () => {
  const { generateAnalysis } = await import('../src/core/ai/openai-analysis');
  const { handleExtensionAnalysis } = await import('../src/routes/api/extension/analysis');
  const { testLogin } = await import('./helpers/login');
  const { saveConfigs } = await import('../src/modules/config/service');
  const credential = await testLogin('stream-recovery');
  const savedFetch = globalThis.fetch;
  const config = { openai_base_url: 'https://ai.example.test/v1', openai_api_key: 'test-only-key', openai_model: 'test-model' };
  await saveConfigs(config);
  const encoder = new TextEncoder();
  const requests: boolean[] = [];
  const output: string[] = [];
  let fault: 'connect' | 'read' | 'partial' = 'connect';
  globalThis.fetch = async (_url, init) => {
    const { stream } = JSON.parse(String(init?.body));
    requests.push(stream);
    if (!stream) return Response.json({ choices: [{ finish_reason: 'stop', message: { content: '翻译：豹子躲了起来。' } }] });
    if (fault === 'connect') throw new TypeError('simulated upstream connection failure');
    let first = true;
    return new Response(new ReadableStream({
      pull(controller) {
        if (first && fault === 'partial') {
          first = false;
          controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n'));
          return;
        }
        controller.error(new TypeError('simulated upstream read failure'));
      },
    }), { headers: { 'content-type': 'text/event-stream' } });
  };
  const run = () => generateAnalysis('A leopard stays hidden.', 'zh', config, undefined, delta => output.push(delta));
  try {
    for (const mode of ['connect', 'read'] as const) {
      fault = mode;
      const result = await run();
      assert.equal(result.text, '翻译：豹子躲了起来。');
      assert.equal(result.streamFailure, mode === 'connect' ? 'REQUEST_FAILED' : 'STREAM_READ_FAILED');
      assert.deepEqual(requests.splice(0), [true, false]);
      assert.deepEqual(output.splice(0), ['翻译：豹子躲了起来。']);
    }
    fault = 'partial';
    await assert.rejects(run, { code: 'STREAM_READ_FAILED' });
    assert.deepEqual(requests.splice(0), [true]);
    assert.deepEqual(output, ['partial']);
    fault = 'connect';
    globalThis.__minIntervalRateLimitStore?.clear();
    const response = await handleExtensionAnalysis(new Request('http://localhost:3000/api/extension/analysis', {
      method: 'POST', headers: { 'content-type': 'application/json', origin: 'chrome-extension://' + 'a'.repeat(32), 'x-tubitle-extension': '1', cookie: credential.cookie, 'x-tubitle-account': credential.userId },
      body: JSON.stringify({ sentence: 'A leopard stays hidden.', requestId: crypto.randomUUID() }),
    }));
    const body = await response.text();
    assert.match(body, /豹子.*\[DONE\]/s);
    assert.deepEqual(requests, [true, false]);
    assert.equal((await analysis.quota(credential.userId)).used, 1);
  } finally { globalThis.fetch = savedFetch; }
});

test('stream failures, truncation and client cancellation refund once and never cache partial analysis', async () => {
  const { handleExtensionAnalysis } = await import('../src/routes/api/extension/analysis');
  const { testLogin } = await import('./helpers/login');
  const { saveConfigs } = await import('../src/modules/config/service');
  await saveConfigs({ openai_base_url: 'https://ai.example.test/v1', openai_api_key: 'test-only-key', openai_model: 'test-model' });
  const credential = await testLogin('stream-failure');
  const realFetch = globalThis.fetch;
  const encoder = new TextEncoder();
  try {
    for (const mode of ['truncated', 'provider-error', 'cancel']) {
      let cancelled = false;
      globalThis.fetch = async () => new Response(new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n'));
          if (mode === 'truncated') { controller.enqueue(encoder.encode('data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\n')); controller.close(); }
          if (mode === 'provider-error') { controller.enqueue(encoder.encode('data: {"error":{"message":"private vendor detail"}}\n\n')); controller.close(); }
        },
        cancel() { cancelled = true; },
      }), { headers: { 'content-type': 'text/event-stream' } });
      globalThis.__minIntervalRateLimitStore?.clear();
      const requestId = crypto.randomUUID();
      const response = await handleExtensionAnalysis(new Request('http://localhost:3000/api/extension/analysis', {
        method: 'POST', headers: { 'content-type': 'application/json', origin: 'chrome-extension://' + 'a'.repeat(32), 'x-tubitle-extension': '1', cookie: credential.cookie, 'x-tubitle-account': credential.userId },
        body: JSON.stringify({ sentence: 'Hello.', requestId }),
      }));
      if (mode === 'cancel') {
        const reader = response.body!.getReader();
        assert.match(new TextDecoder().decode((await reader.read()).value), /partial/);
        await reader.cancel();
        for (let attempt = 0; attempt < 50 && (await analysis.quota(credential.userId)).used; attempt++) await new Promise(resolve => setTimeout(resolve, 10));
        assert.equal(cancelled, true);
      } else {
        const text = await response.text();
        assert.match(text, /partial/);
        assert.match(text, /未扣除积分/);
        if (mode === 'truncated') assert.match(text, /达到输出长度上限/);
        assert.doesNotMatch(text, /\[DONE\]|private vendor detail/);
      }
      assert.equal((await analysis.quota(credential.userId)).used, 0);
      await assert.rejects(analysis.reserve(credential.userId, requestId, 'Hello.'), { code: 'REQUEST_FAILED' });
    }
  } finally { globalThis.fetch = realFetch; }
});

test('quota windows use registration time zone and handle daylight-saving transitions', async () => {
  const { quotaDayWindow, normalizeQuotaTimeZone } = await import('../src/lib/quota-timezone');
  for (const [now, start, end, hours] of [
    ['2026-03-08T20:00:00Z', '2026-03-08T08:00:00.000Z', '2026-03-09T07:00:00.000Z', 23],
    ['2026-11-01T20:00:00Z', '2026-11-01T07:00:00.000Z', '2026-11-02T08:00:00.000Z', 25],
  ] as const) {
    const window = quotaDayWindow(new Date(now), 'America/Los_Angeles');
    assert.equal(window.start.toISOString(), start);
    assert.equal(window.end.toISOString(), end);
    assert.equal((window.end.getTime() - window.start.getTime()) / 3600000, hours);
  }
  assert.equal(normalizeQuotaTimeZone('invalid/zone'), 'Asia/Shanghai');
  await db().insert(user).values({id:'timezone-la',name:'LA',email:'timezone-la@example.test',registrationTimeZone:'America/Los_Angeles'});
  const before = new Date('2026-11-17T07:59:59Z');
  await analysis.reserve('timezone-la', 'local-1', 'Hello.', before);
  await analysis.reserve('timezone-la', 'local-2', 'Hi.', before);
  await analysis.reserve('timezone-la', 'local-3', 'Hey.', before);
  await analysis.reserve('timezone-la', 'local-4', 'Morning.', before);
  await analysis.reserve('timezone-la', 'local-5', 'Evening.', before);
  const exhausted = await analysis.quota('timezone-la', before);
  assert.equal(exhausted.remaining, 0);
  assert.equal(exhausted.resetsAt, '2026-11-17T08:00:00.000Z');
  assert.equal((await analysis.quota('timezone-la', new Date('2026-11-17T08:00:00Z'))).remaining, 5);
});

test('monthly membership grants reset at clamped anniversaries and never accumulate', async () => {
  const { acknowledgeMembershipReset, getMembershipCredits, withMembershipCharge } = await import('../src/lib/membership-credits');
  const anchor = new Date('2026-01-31T08:30:00Z');
  await db().insert(user).values({ id: 'cycle', name: 'Cycle', email: 'cycle@example.test', createdAt: anchor });
  const initial = await Promise.all(Array.from({ length: 6 }, () => getMembershipCredits('cycle', anchor)));
  assert.equal(new Set(initial.map(grant => grant.grantId)).size, 1);
  assert.ok(initial.every(grant => grant.balance === 100 && !grant.renewalNotice && grant.resetsAt === '2026-02-28T08:30:00.000Z'));
  await Promise.all(Array.from({ length: 6 }, () => withMembershipCharge({
    userId: 'cycle', action: 'pdf', requestId: 'one-download', now: anchor,
  })));
  const beforeReset = await getMembershipCredits('cycle', new Date('2026-02-28T08:29:59Z'));
  assert.equal(beforeReset.balance, 99);
  assert.equal(beforeReset.renewalNotice, null);
  const reset = await getMembershipCredits('cycle', new Date('2026-02-28T08:30:00Z'));
  assert.equal(reset.balance, 100);
  assert.equal(reset.resetsAt, '2026-03-31T08:30:00.000Z');
  assert.deepEqual(reset.renewalNotice, { grantId: reset.grantId, allowance: 100 });
  await acknowledgeMembershipReset('another-account', reset.grantId);
  assert.ok((await getMembershipCredits('cycle', new Date('2026-02-28T08:30:01Z'))).renewalNotice);
  await acknowledgeMembershipReset('cycle', reset.grantId);
  assert.equal((await getMembershipCredits('cycle', new Date('2026-02-28T08:30:02Z'))).renewalNotice, null);

  await db().insert(subscription).values({
    id: 'cycle-pro', userId: 'cycle', subscriptionNo: 'cycle-pro', subscriptionId: 'cycle-pro',
    paymentProvider: 'test', status: 'active', productId: 'tubitle-pro-yearly',
    createdAt: anchor, currentPeriodStart: anchor, currentPeriodEnd: new Date('2027-01-31T08:30:00Z'),
  });
  assert.equal((await getMembershipCredits('cycle', new Date('2026-02-01T00:00:00Z'))).balance, 1500);
  await withMembershipCharge({ userId: 'cycle', action: 'podcast', requestId: 'episode', now: new Date('2026-02-01T00:00:00Z') });
  assert.equal((await getMembershipCredits('cycle', new Date('2026-02-01T00:00:00Z'))).balance, 1485);
  assert.equal((await getMembershipCredits('cycle', new Date('2026-02-28T08:30:00Z'))).balance, 1500);
});

test('PDF downloads require authorization and share the same balance across site and extension', async () => {
  const { chargePdfDownload } = await import('../src/routes/api/credits');
  const { getMembershipCredits } = await import('../src/lib/membership-credits');
  const { credit } = await import('../src/config/db/schema');
  const { eq } = await import('drizzle-orm');
  const { testLogin } = await import('./helpers/login');
  const { userId, cookie } = await testLogin('pdf-credits');
  const grant = await getMembershipCredits(userId);
  await db().update(credit).set({ remainingCredits: 1 }).where(eq(credit.id, grant.grantId));
  const requestId = crypto.randomUUID();
  function request(origin: string, id: string, extension = false, accountId = userId) {
    return new Request('http://localhost:3000/api/credits', {
      method: 'POST',
      headers: { origin, cookie, 'content-type': 'application/json',
        ...(extension ? { 'x-tubitle-extension': '1', 'x-tubitle-account': accountId } : {}),
      },
      body: JSON.stringify({ requestId: id }),
    });
  }
  const extensionOrigin = 'chrome-extension://' + 'a'.repeat(32);
  assert.equal((await chargePdfDownload(request('https://example.test', requestId))).status, 403);
  assert.equal((await chargePdfDownload(request(extensionOrigin, requestId, true, 'wrong-user'))).status, 401);
  assert.equal((await chargePdfDownload(request('http://localhost:3000', requestId))).status, 200);
  assert.equal((await chargePdfDownload(request(extensionOrigin, requestId, true))).status, 200);
  const declined = await chargePdfDownload(request(extensionOrigin, crypto.randomUUID(), true));
  assert.equal(declined.status, 403);
  assert.equal((await declined.json()).data.reason, 'INSUFFICIENT_CREDITS');
  assert.equal((await getMembershipCredits(userId)).balance, 0);
  await assert.rejects(analysis.reserve(userId, 'no-points', 'Hello.'), { code: 'INSUFFICIENT_CREDITS' });
});

test('membership anniversaries preserve the local clock across short months and daylight saving', async () => {
  const { membershipCreditPeriod } = await import('../src/lib/membership-credit-period');
  const shanghai = new Date('2026-01-30T18:00:00Z'); // January 31 at 02:00.
  const feb = membershipCreditPeriod(shanghai, shanghai, 'Asia/Shanghai');
  assert.equal(feb.end.toISOString(), '2026-02-27T18:00:00.000Z');
  assert.equal(membershipCreditPeriod(shanghai, feb.end, 'Asia/Shanghai').end.toISOString(), '2026-03-30T18:00:00.000Z');

  const losAngeles = new Date('2026-02-08T10:30:00Z'); // February 8 at 02:30.
  const march = membershipCreditPeriod(losAngeles, losAngeles, 'America/Los_Angeles');
  assert.equal(march.end.toISOString(), '2026-03-08T10:30:00.000Z'); // March 8 at 03:30 after the gap.
  assert.equal(membershipCreditPeriod(losAngeles, march.end, 'America/Los_Angeles').end.toISOString(), '2026-04-08T09:30:00.000Z');
});

test('anonymous analysis enforces a shared daily quota and applies it after sign-in', async () => {
  const { handleExtensionAnalysis } = await import('../src/routes/api/extension/analysis');
  const { testLogin } = await import('./helpers/login');
  const { saveConfigs } = await import('../src/modules/config/service');
  const credential = await testLogin('guest-conversion');
  await saveConfigs({
    openai_base_url: 'https://api.deepseek.com/v1',
    openai_api_key: 'test-only-key',
    openai_model: 'deepseek-flash',
  });
  const common = { origin: 'moz-extension://' + crypto.randomUUID(), 'x-tubitle-extension': '1' };
  const endpoint = 'http://localhost:3000/api/extension/analysis';
  const admission = await handleExtensionAnalysis(new Request(endpoint, { headers: common }));
  const { guestToken } = (await admission.json()).data;
  const post = (login?: typeof credential) => {
    globalThis.__minIntervalRateLimitStore?.clear();
    return handleExtensionAnalysis(new Request(endpoint, {
      method: 'POST',
      headers: { ...common, 'content-type': 'application/json', 'x-tubitle-analysis-guest': guestToken,
        ...(login ? { cookie: login.cookie, 'x-tubitle-account': login.userId } : {}) },
      body: JSON.stringify({ requestId: crypto.randomUUID(), sentence: 'Hi.' }),
    }));
  };
  const oldFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json({
      usage: { prompt_tokens: 200, completion_tokens: 20 },
      choices: [{ finish_reason: 'stop', message: { content: 'Hello.' } }],
    });
  };
  try {
    const first = await Promise.all([post(), post(), post()]);
    assert.deepEqual(first.map((r) => r.status).sort(), [200, 200, 429]);
    for (const response of first) {
      if (response.ok) {
        assert.match(await response.text(), /Hello/);
      } else {
        const exhausted = await response.json();
        assert.equal(exhausted.data.reason, 'GUEST_QUOTA_EXHAUSTED');
        assert.equal(exhausted.data.quota.limit, 2);
        assert.equal(exhausted.data.quota.remaining, 0);
        assert.equal(exhausted.message, '今天的免费次数已用尽。登录后可体验更多免费额度。');
      }
    }
    assert.equal(calls, 2);
    for (let i = 0; i < 3; i++) assert.match(await (await post(credential)).text(), /Hello/);
    const denied = await post(credential);
    assert.equal(denied.status, 403);
    assert.equal((await denied.json()).data.reason, 'ANALYSIS_TRIAL_OFFER');
    const { aiTrialOffer, claimAiTrial } = await import('../src/lib/ai-trial');
    const { Route: membershipRoute } = await import('../src/routes/api/user/membership');
    const { POST: claim } = membershipRoute.options.server!.handlers as {
      POST: (options: { request: Request }) => Promise<Response>;
    };
    const requestClaim = () => claim({ request: new Request('http://localhost:3000/api/user/membership', {
      method: 'POST',
      headers: { origin: 'http://localhost:3000', cookie: credential.cookie },
    }) });
    assert.deepEqual(await aiTrialOffer(credential.userId), { eligible: true, available: true, firstTrial: true });
    await saveConfigs({ ai_trial_daily_claims: '0' });
    const paused = await post(credential);
    assert.equal((await paused.json()).data.reason, 'ANALYSIS_TRIAL_OFFER');
    const soldOut = await requestClaim();
    assert.equal(soldOut.status, 409);
    assert.equal((await soldOut.json()).message, 'AI_TRIAL_DAILY_LIMIT');
    await saveConfigs({ ai_trial_daily_claims: '5' });
    assert.equal((await analysis.quota(credential.userId)).creditBalance, 97);
    assert.equal(calls, 5);
    const claimed = await requestClaim();
    assert.equal(claimed.status, 200);
    assert.ok((await claimed.json()).data.endsAt);
    assert.equal((await analysis.quota(credential.userId)).creditBalance, 300);
    assert.equal((await aiTrialOffer(credential.userId)).eligible, false);
    const { aiProTrial } = await import('../src/config/db/schema');
    const { eq } = await import('drizzle-orm');
    await db().update(aiProTrial).set({ endsAt: new Date(Date.now() - 1) })
      .where(eq(aiProTrial.userId, credential.userId));
    const alreadyClaimed = await post(credential);
    assert.equal((await alreadyClaimed.json()).data.reason, 'QUOTA_EXHAUSTED');
    assert.equal(await claimAiTrial(credential.userId), null);
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test('budget reservations enforce a shared cap and use the current setting', async () => {
  const { reserveAiBudget, allowanceState } = await import('../src/lib/ai-budget');
  const { saveConfigs } = await import('../src/modules/config/service');
  const now = new Date('2026-12-19T04:00:00Z');
  const key = 'ai_free_voice_budget';
  await saveConfigs({ [key]: '0.30' });
  const reservations = await Promise.allSettled(Array.from({ length: 4 }, () => reserveAiBudget(key, 100000, now)));
  const accepted = reservations.flatMap((item) => item.status === 'fulfilled' ? [item.value] : []);
  assert.equal(accepted.length, 3);
  await Promise.all([accepted[0](25000), accepted[0](25000), accepted[1](), accepted[2](50000)]);
  const state = await allowanceState(key + ':2026-12-19');
  assert.equal(state.used, 175000);
  assert.equal(state.reserved, 0);
  await saveConfigs({ [key]: '0.17' });
  await assert.rejects(reserveAiBudget(key, 1, now), /AI_BUDGET_EXHAUSTED/);
});

test('guest analysis token issuance is capped at 5 per day per IP', async () => {
  const { issueGuestAnalysisToken, guestAnalysisId } = await import(
    '../src/server/learning/guest-analysis'
  );
  const makeRequest = (ip: string) =>
    new Request('http://localhost:3000/api/extension/analysis', {
      headers: { 'cf-connecting-ip': ip },
    });

  const ipA = '203.0.113.10';
  const ipB = '203.0.113.11';

  for (let i = 0; i < 5; i++) {
    const token = await issueGuestAnalysisToken(makeRequest(ipA));
    assert.ok(
      guestAnalysisId(
        new Request('http://localhost:3000/api/extension/analysis', {
          headers: { 'x-tubitle-analysis-guest': token },
        })
      )
    );
  }

  await assert.rejects(issueGuestAnalysisToken(makeRequest(ipA)), {
    code: 'GUEST_ISSUE_LIMIT',
    status: 429,
    message: '试用暂不可用，请稍后重试',
  });

  const otherIpToken = await issueGuestAnalysisToken(makeRequest(ipB));
  assert.ok(
    guestAnalysisId(
      new Request('http://localhost:3000/api/extension/analysis', {
        headers: { 'x-tubitle-analysis-guest': otherIpToken },
      })
    )
  );
});

test('extension origins match Chrome, Edge, Firefox and Safari identifiers exactly', async () => {
  const { isExtensionOrigin } = await import('../src/server/extension-origin');
  for (const origin of [
    'chrome-extension://' + 'a'.repeat(32),
    'moz-extension://' + crypto.randomUUID(),
    'safari-web-extension://' + crypto.randomUUID().toUpperCase(),
  ]) {
    assert.equal(isExtensionOrigin(origin), true);
    assert.equal(isExtensionOrigin(origin + '.example.com'), false);
    assert.equal(isExtensionOrigin(origin + '/page'), false);
  }
  assert.equal(isExtensionOrigin('moz-extension://invalid'), false);
  assert.equal(isExtensionOrigin(null), false);
});
