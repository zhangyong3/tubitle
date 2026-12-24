import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEARNING_OWNER_KEY, SYNC_STATE_KEY, TUBITLE_SITE_URL } from './shared/learning-sync';
import { enforceMinIntervalRateLimit } from '../../web/src/lib/rate-limit';
import { readAnalysisResponse } from './shared/read-analysis';
let stored: Record<string, unknown>;
let account: { userId: string; name: string; image?: string } | undefined;
let offlineUpload: boolean;
const record = { clientRecordId: 'lookup-1', kind: 'word' as const, text: 'show', videoId: 'abcdefghijk', startSeconds: 14 };
const ok = (data: unknown = { saved: true }) => Response.json({ code: 0, data });
const request = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.resetModules(); stored = {}; account = undefined; offlineUpload = false;
  vi.stubGlobal('chrome', { storage: { local: {
    get: vi.fn(async () => structuredClone(stored)),
    set: vi.fn(async value => { stored = { ...stored, ...structuredClone(value) }; }),
    remove: vi.fn(async key => { delete stored[key]; }),
  } } });
  request.mockReset().mockImplementation(async (_url, init) => {
    if (!account) return Response.json({ code: -1, data: { reason: 'LOGIN_REQUIRED' } }, { status: 401 });
    if (init?.method === 'GET') return ok(account);
    if ((init?.headers as Record<string, string>)['X-Tubitle-Account'] !== account.userId) return new Response('{}', {status: 401});
    if (offlineUpload) throw new Error('offline');
    return ok();
  });
  vi.stubGlobal('fetch', request);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
describe('automatic session sync', () => {
  it('holds a completed voice transcript for the ticket owner after an account switch', async () => {
    account = { userId: 'bob', name: 'Bob' };
    const sync = await import('./learning-sync');
    await sync.syncStatus();
    const voiceRecord = {
      ...record, clientRecordId: 'voice-chat-session', kind: 'sentence' as const,
      text: 'I see.', analysis: 'You: What does that mean?\n\nAI: It means I understand.'
    };
    await sync.enqueueLearning(voiceRecord, 'alice');
    await sync.flushLearning();
    expect(request.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
    expect(stored[SYNC_STATE_KEY]).toMatchObject({ inactive: { 'account:alice': { queue: [voiceRecord] } } });

    account = { userId: 'alice', name: 'Alice' };
    await sync.refreshAccount(true);
    await sync.syncStatus();
    await sync.flushLearning();
    const [, upload] = request.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(upload?.headers).toMatchObject({ 'X-Tubitle-Account': 'alice' });
    expect(JSON.parse(String(upload?.body))).toEqual(voiceRecord);
  });
  it('retries the latest target language for its original account after an offline change', async () => {
    account = { userId: 'alice', name: 'Alice' };
    offlineUpload = true;
    let sync = await import('./learning-sync');
    await sync.queueTargetLanguage('fr');
    await sync.queueTargetLanguage('zh-TW');
    expect(stored[SYNC_STATE_KEY]).toMatchObject({ pendingTargetLanguage: 'zh-TW' });
    vi.resetModules();
    sync = await import('./learning-sync');
    offlineUpload = false;
    request.mockClear();
    await sync.flushTargetLanguage();
    const [url, init] = request.mock.calls[0]!;
    expect(url).toBe(`${TUBITLE_SITE_URL}/api/extension/preferences`);
    expect(init?.headers).toMatchObject({ 'X-Tubitle-Account': 'alice' });
    expect(JSON.parse(String(init?.body))).toEqual({ targetLanguage: 'zh-TW' });
    expect((stored[SYNC_STATE_KEY] as { pendingTargetLanguage?: string }).pendingTargetLanguage).toBeUndefined();
  });
  it('never uploads a queued target language to a different signed-in account', async () => {
    account = { userId: 'alice', name: 'Alice' };
    offlineUpload = true;
    const sync = await import('./learning-sync');
    await sync.queueTargetLanguage('fr');
    account = { userId: 'bob', name: 'Bob' };
    offlineUpload = false;
    request.mockClear();
    await sync.flushTargetLanguage();
    expect(request.mock.calls.filter(([, init]) => init?.method === 'POST').map(([, init]) => init?.headers))
      .toEqual([expect.objectContaining({ 'X-Tubitle-Account': 'alice' })]);
    expect(stored[SYNC_STATE_KEY]).toMatchObject({ account: { userId: 'bob' } });
    expect((stored[SYNC_STATE_KEY] as { pendingTargetLanguage?: string }).pendingTargetLanguage).toBeUndefined();
  });
  it('keeps anonymous queries local and never backfills them after login', async () => {
    const sync = await import('./learning-sync');
    await sync.enqueueLearning(record, 'alice');
    expect((await sync.syncStatus()).pending).toBe(0);
    account = { userId: 'alice', name: 'Alice' };
    await sync.flushLearning();
    expect(request.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });
  it('uploads after website login with cookies and a server-checked queue owner', async () => {
    account = { userId: 'alice', name: 'Alice' };
    const sync = await import('./learning-sync');
    await sync.enqueueLearning(record, 'alice'); await sync.flushLearning();
    const [, init] = request.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(init?.credentials).toBe('include');
    expect(init?.headers).toMatchObject({ 'X-Tubitle-Account': 'alice', 'X-Tubitle-Extension': '1' });
    expect((await sync.syncStatus()).pending).toBe(0);
    expect(JSON.stringify(stored)).not.toContain('token');
  });
  it('preserves a failed upload across worker restarts and retries its stable key', async () => {
    account = { userId: 'alice', name: 'Alice' }; offlineUpload = true;
    let sync = await import('./learning-sync');
    await sync.enqueueLearning(record, 'alice'); await sync.flushLearning();
    expect((await sync.syncStatus()).pending).toBe(1);
    vi.resetModules(); sync = await import('./learning-sync'); offlineUpload = false;
    await sync.flushLearning();
    expect((await sync.syncStatus()).pending).toBe(0);
    const uploads = request.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(uploads.every(([, init]) => JSON.parse(init!.body as string).clientRecordId === record.clientRecordId)).toBe(true);
  });
  it('holds unsynced records for their owner across account switches', async () => {
    account = { userId: 'alice', name: 'Alice' }; offlineUpload = true;
    const sync = await import('./learning-sync');
    await sync.enqueueLearning(record, 'alice'); await sync.flushLearning();
    expect((await sync.syncStatus()).pending).toBe(1);

    account = { userId: 'bob', name: 'Bob' }; offlineUpload = false;
    await sync.refreshAccount(true);
    expect(await sync.syncStatus()).toMatchObject({ owner: 'bob', pending: 0 });
    request.mockClear();
    await sync.enqueueLearning({ ...record, analysis: 'late definition' }, 'alice');
    await sync.flushLearning();
    expect(request.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);

    account = undefined;
    await sync.refreshAccount(true);
    expect(await sync.syncStatus()).toMatchObject({ owner: null, connected: false, pending: 0 });
    account = { userId: 'alice', name: 'Alice' };
    expect(await sync.syncStatus()).toMatchObject({ owner: 'alice', pending: 1 });
    await sync.flushLearning();
    expect(request.mock.calls.find(([, init]) => init?.method === 'POST')?.[1]?.headers)
      .toMatchObject({ 'X-Tubitle-Account': 'alice' });
    expect((await sync.syncStatus()).pending).toBe(0);
  });
  it('keeps the queue with its original owner if cookies change during upload', async () => {
    account = { userId: 'alice', name: 'Alice' };
    request.mockImplementation(async (_url, init) => {
      if (init?.method === 'GET') return ok(account);
      account = { userId: 'bob', name: 'Bob' };
      return new Response('{}', { status: 401 });
    });
    const sync = await import('./learning-sync');
    await sync.enqueueLearning(record, 'alice'); await sync.flushLearning();
    expect(stored[SYNC_STATE_KEY]).toMatchObject({
      account: { userId: 'bob' }, queue: [],
      inactive: { 'account:alice': { queue: [record] } },
    });
  });
  it('removes legacy manual credentials without uploading their old queue', async () => {
    stored.learningSyncState = { connection: { token: 'old-secret' }, queue: [record] };
    account = { userId: 'alice', name: 'Alice' };
    const sync = await import('./learning-sync');
    await sync.flushLearning();
    expect(stored.learningSyncState).toBeUndefined();
    expect(request.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });
  it('does not send a queued sentence analysis under another account', async () => {
    account = { userId: 'bob', name: 'Bob' };
    const sync = await import('./learning-sync');
    const signal = new AbortController().signal;
    await expect(sync.requestAccountAnalysis('Hello.', 'analysis-a', signal, 'zh', undefined, 'alice'))
      .rejects.toThrow('账户已切换');
    expect(request.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });
  it('returns localized-message sources for guest and free account limits', async () => {
    const sync = await import('./learning-sync');
    request.mockImplementation(async (url, init) => {
      if (!String(url).endsWith('/analysis')) return new Response('{}', { status: 401 });
      if (init?.method === 'GET') return ok({ guestToken: 'test-visitor' });
      expect(init?.headers).toMatchObject({ 'X-Tubitle-Analysis-Guest': 'test-visitor' });
      return Response.json({ code: -1, data: { reason: 'GUEST_QUOTA_EXHAUSTED' } }, { status: 429 });
    });
    await expect(sync.requestAccountAnalysis('Hello.', crypto.randomUUID(), new AbortController().signal)).rejects.toMatchObject({ reason: 'GUEST_QUOTA_EXHAUSTED', message: '今天的免费次数已用尽。登录后可体验更多免费额度。' });
    account = { userId: 'alice', name: 'Alice' };
    request.mockImplementation(async (_url, init) => init?.method === 'GET' ? ok(account) : Response.json({ code: -1, message: '额度已用完', data: { reason: 'QUOTA_EXHAUSTED', quota: { limit: 7 } } }, { status: 403 }));
    await expect(sync.requestAccountAnalysis('Hello.', crypto.randomUUID(), new AbortController().signal)).rejects.toMatchObject({ reason: 'QUOTA_EXHAUSTED', message: '今日免费解析已达 7 次，请明日再试或升级 Pro' });
  });
});


it('reports connection failure separately from a signed-out session and recovers', async () => {
  const sync = await import('./learning-sync');
  request.mockResolvedValueOnce(new Response('{}', { status: 403 }));
  expect(await sync.syncStatus()).toMatchObject({ connected: false, error: '暂时无法连接 Tubitle，请稍后重试' });
  expect(await sync.syncStatus()).toMatchObject({ connected: false, error: undefined });
  account = { userId: 'alice', name: 'Alice' };
  expect(await sync.syncStatus()).toMatchObject({ connected: true, error: undefined });
});

describe('account subtitle translation', () => {
  const selection = { userId: 'alice', provider: 'microsoft', model: 'Translator/v3.0', revision: 'a'.repeat(64) };
  it('retains platform rate-limit status and Retry-After for the prefetch scheduler', async () => {
    request.mockResolvedValue(Response.json({ code: -1, message: '翻译请求过于频繁' }, {status:429, headers:{'retry-after':'12'}}));
    const sync = await import('./learning-sync');
    await expect(sync.requestAccountTranslation('Hello', 'en', 'zh', selection)).rejects.toMatchObject({status:429, retryAfterMs:12000});
  });
  it('discovers fresh revisions, coalesces lookups and sends only account-bound requests', async () => {
    account = { userId: 'alice', name: 'Alice' };
    let revision = selection.revision;
    request.mockImplementation(async (url, init) => String(url).endsWith('/translation')
      ? ok(init?.method === 'GET' ? { ...selection, revision } : { translation: '你好', revision }) : ok(account));
    const sync = await import('./learning-sync');
    const [first, duplicate] = await Promise.all([sync.getAccountTranslationSelection(), sync.getAccountTranslationSelection()]);
    expect(first).toEqual(duplicate);
    expect(request).toHaveBeenCalledTimes(1);
    expect(await sync.requestAccountTranslation('Hello', 'en', 'zh', first)).toBe('你好');
    const [, init] = request.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(init).toMatchObject({ credentials: 'include', redirect: 'error', headers: { 'X-Tubitle-Account': 'alice' } });
    expect(JSON.parse(String(init?.body))).toEqual({ text: 'Hello', source: 'en', target: 'zh', expectedRevision: first.revision });
    revision = 'b'.repeat(64);
    expect((await sync.getAccountTranslationSelection()).revision).toBe(revision);
    expect(JSON.stringify(init)).not.toContain('api_key');
  });
  it('rejects signed-out discovery and switched or invalid results without fallback', async () => {
    const sync = await import('./learning-sync');
    await expect(sync.getAccountTranslationSelection()).rejects.toThrow();
    request.mockResolvedValue(Response.json({ code: -1, message: '翻译配置已切换' }, { status: 409 }));
    await expect(sync.requestAccountTranslation('Hello', 'en', 'zh', selection)).rejects.toThrow('翻译配置已切换');
    request.mockResolvedValue(ok({ translation: 'old', revision: 'b'.repeat(64) }));
    await expect(sync.requestAccountTranslation('Hello', 'en', 'zh', selection)).rejects.toThrow('译文无效');
  });
  it('discards an in-flight translation if the cookie account changes', async () => {
    account = { userId: 'bob', name: 'Bob' };
    request.mockImplementation(async (_url, init) => init?.method === 'POST' ? ok({ translation: '你好', revision: selection.revision }) : ok(account));
    const sync = await import('./learning-sync');
    await expect(sync.requestAccountTranslation('Hello', 'en', 'zh', selection)).rejects.toThrow('账户已切换');
  });
});

describe('account analysis streaming', () => {
  it('starts guest analysis immediately after verifying sign-out without repeating the rate-limited lookup', async () => {
    vi.useFakeTimers();
    globalThis.__minIntervalRateLimitStore?.clear();
    const limitKey = 'guest-analysis-sign-out-test';
    const visitor = 'test-visitor';
    account = { userId: 'alice', name: 'Alice' };
    stored.tubitleAnalysisGuest = visitor;
    request.mockImplementation(async (url, init) => {
      if (String(url).endsWith('/learning')) {
        const limited = enforceMinIntervalRateLimit(new Request(String(url)), { intervalMs: 20, keyPrefix: limitKey });
        return limited ?? (account ? ok(account) : new Response('{}', { status: 401 }));
      }
      expect(init?.headers).toMatchObject({ 'X-Tubitle-Analysis-Guest': visitor });
      expect(init?.headers).not.toHaveProperty('X-Tubitle-Account');
      return new Response('data: {"choices":[{"delta":{"content":"分析结果"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
        { headers: { 'content-type': 'text/event-stream' } });
    });
    const sync = await import('./learning-sync');
    await sync.refreshAccount();
    account = undefined;
    vi.advanceTimersByTime(20);
    expect(await sync.refreshAccount(true)).toBeUndefined();
    expect(stored[LEARNING_OWNER_KEY]).toBeNull();

    const response = await sync.requestAccountAnalysis('Do you know what this is called?', crypto.randomUUID(),
      new AbortController().signal, 'zh', undefined, null);
    expect(request.mock.calls.filter(([url]) => String(url).endsWith('/learning'))).toHaveLength(2);
    const completed = response.text();
    await vi.advanceTimersByTimeAsync(1000);
    expect(await completed).toContain('分析结果');
    expect(request.mock.calls.filter(([url]) => String(url).endsWith('/learning'))).toHaveLength(4);
    expect(request.mock.calls.filter(([url, init]) => String(url).endsWith('/analysis') && init?.method === 'POST')).toHaveLength(1);
  });
  it('returns a live body without waiting for generation to finish', async () => {
    account = { userId: 'alice', name: 'Alice' };
    let upstream!: ReadableStreamDefaultController<Uint8Array>;
    const bytes = new TextEncoder();
    request.mockImplementation(async (_url, init) => init?.method === 'GET' ? ok(account) : new Response(new ReadableStream({ start(controller) {
      upstream = controller;
      controller.enqueue(bytes.encode('data: first\n\n'));
    } }), {headers:{'content-type':'text/event-stream'}}));
    const sync = await import('./learning-sync');
    const requestId = crypto.randomUUID();
    const response = await sync.requestAccountAnalysis('Hello.', requestId, new AbortController().signal, 'ja');
    const upstreamRequest = request.mock.calls.find(([url]) => String(url).endsWith('/analysis'));
    expect(JSON.parse(String(upstreamRequest?.[1]?.body))).toEqual({ sentence: 'Hello.', requestId, targetLanguage: 'ja' });
    const reader = response.body!.getReader();
    expect(new TextDecoder().decode((await reader.read()).value)).toContain('first');
    upstream.close();
    expect((await reader.read()).done).toBe(true);
  });
  it('delivers the first text for a known account before any network revalidation or provider completion', async () => {
    account = { userId: 'alice', name: 'Alice' };
    stored[SYNC_STATE_KEY] = { account, queue: [] };
    let upstream!: ReadableStreamDefaultController<Uint8Array>;
    const bytes = new TextEncoder();
    request.mockImplementation(async (_url, init) => init?.method === 'GET' ? ok(account) : new Response(
      new ReadableStream<Uint8Array>({ start(controller) { upstream = controller; } }),
      { headers: { 'content-type': 'text/event-stream' } },
    ));
    const sync = await import('./learning-sync');
    const signal = new AbortController().signal;
    const response = await sync.requestAccountAnalysis('Hello.', crypto.randomUUID(), signal);
    expect(request.mock.calls.map(([, init]) => init?.method)).toEqual(['POST']);
    const received: string[] = [];
    let firstDelta!: () => void;
    const visible = new Promise<void>(resolve => { firstDelta = resolve; });
    const completed = readAnalysisResponse(response, delta => {
      received.push(delta);
      firstDelta();
    }, signal);
    upstream.enqueue(bytes.encode('data: {"choices":[{"delta":{"content":"翻译：你好"}}]}\n\n'));
    await visible;
    expect(received).toEqual(['翻译：你好']);
    expect(request.mock.calls.map(([, init]) => init?.method)).toEqual(['POST']);
    upstream.enqueue(bytes.encode('data: {"choices":[{"delta":{"content":"。"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'));
    upstream.close();
    await completed;
    expect(received.join('')).toBe('翻译：你好。');
    expect(request.mock.calls.map(([, init]) => init?.method)).toEqual(['POST', 'GET']);
  });
  it('refuses successful completion after an account switch', async () => {
    account = { userId: 'alice', name: 'Alice' };
    let upstream!: ReadableStreamDefaultController<Uint8Array>;
    request.mockImplementation(async (_url, init) => init?.method === 'GET' ? ok(account) : new Response(new ReadableStream({ start(controller) { upstream = controller; } }), {headers:{'content-type':'text/event-stream'}}));
    const sync = await import('./learning-sync');
    const response = await sync.requestAccountAnalysis('Hello.', crypto.randomUUID(), new AbortController().signal);
    account = { userId: 'bob', name: 'Bob' };
    upstream.close();
    await expect(response.text()).rejects.toThrow('账户已切换');
  });
});

describe('anonymous subtitle translation', () => {
  it('accepts anonymous discovery and translations without a session or account header', async () => {
    const selection = { userId: '', provider: 'microsoft', model: 'Translator/v3.0', revision: 'a'.repeat(64) };
    request.mockImplementation(async (_url, init) => ok(init?.method === 'POST' ? { translation: '你好', revision: selection.revision } : selection));
    const sync = await import('./learning-sync');
    expect(await sync.getAccountTranslationSelection()).toEqual(selection);
    expect(await sync.requestAccountTranslation('Hello', 'en', 'zh', selection)).toBe('你好');
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1]?.[1]?.headers).not.toHaveProperty('X-Tubitle-Account');
  });
});

describe('server-synced credits and voice time for the account', () => {
  it('returns remaining credits and today voice duration on-demand when fresh=true', async () => {
    const sync = await import('./learning-sync');
    account = { userId: 'alice', name: 'Alice', image: 'https://example.test/alice.png', creditsBalance: 271, todayVoiceSeconds: 141 } as typeof account;
    expect(await sync.syncStatus(false, true)).toMatchObject({
      name: 'Alice', image: 'https://example.test/alice.png', creditsBalance: 271, todayVoiceSeconds: 141,
    });
    account = { userId: 'alice', name: 'Alice', creditsBalance: 260, todayVoiceSeconds: 300 } as typeof account;
    // Cached call does not poll the server
    expect(await sync.syncStatus(true)).toMatchObject({ creditsBalance: 271, todayVoiceSeconds: 141 });
    // On-demand fresh call fetches latest server values
    expect(await sync.syncStatus(false, true)).toMatchObject({ creditsBalance: 260, todayVoiceSeconds: 300 });
  });
});

it('does not clear a newly verified account when an older anonymous translation returns its quota error', async () => {
  const sync = await import('./learning-sync');
  account = { userId: 'alice', name: 'Alice' };
  await sync.refreshAccount();
  request.mockResolvedValue(Response.json({ code: -1, message: '今日匿名双语翻译额度已用完，请登录Tubitle开启更高额度', data: { reason: 'LOGIN_REQUIRED' } }, { status: 401 }));
  const guestSelection = { userId: '', provider: 'microsoft', model: 'Translator/v3.0', revision: 'a'.repeat(64) };
  await expect(sync.requestAccountTranslation('Hello', 'en', 'zh', guestSelection)).rejects.toMatchObject({ status: 401 });
  expect((stored[SYNC_STATE_KEY] as { account?: { userId: string } }).account?.userId).toBe('alice');
});

it('starts fresh account discovery after login while an anonymous discovery is still in flight', async () => {
  const pending: Array<(response: Response) => void> = [];
  request.mockImplementation(async (url) => String(url).endsWith('/translation')
    ? new Promise<Response>(resolve => pending.push(resolve)) : ok(account));
  const sync = await import('./learning-sync');
  const old = sync.getAccountTranslationSelection();
  await vi.waitFor(() => expect(pending).toHaveLength(1));
  account = { userId: 'alice', name: 'Alice' };
  await sync.refreshAccount();
  const fresh = sync.getAccountTranslationSelection();
  await vi.waitFor(() => expect(pending).toHaveLength(2));
  const selection = { userId: '', provider: 'microsoft', model: 'Translator/v3.0', revision: 'a'.repeat(64) };
  pending[0]!(ok(selection));
  await old;
  const duplicate = sync.getAccountTranslationSelection();
  // Let the second lookup reach the coalescing check before resolving it.
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(pending).toHaveLength(2);
  pending[1]!(ok({ ...selection, userId: 'alice' }));
  expect((await fresh).userId).toBe('alice');
  expect((await duplicate).userId).toBe('alice');
});

it('keeps enriched dictionary payloads queued when an older upload finishes', async () => {
  account = { userId: 'alice', name: 'Alice' };
  const sync = await import('./learning-sync');
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  const base = request.getMockImplementation()!;
  const uploads: string[] = [];
  request.mockImplementation(async (url, init) => {
    if (init?.method === 'POST') {
      uploads.push(String(init.body));
      if (uploads.length === 1) await blocked;
    }
    return base(url, init);
  });
  await sync.enqueueLearning(record, 'alice');
  await vi.waitFor(() => expect(uploads).toHaveLength(1));
  await sync.enqueueLearning({ ...record, analysis: 'saved dictionary content' }, 'alice');
  release();
  await sync.flushLearning();
  expect(uploads).toHaveLength(2);
  expect(JSON.parse(uploads[1]!).analysis).toBe('saved dictionary content');
  expect((await sync.syncStatus()).pending).toBe(0);
});

for (const queued of [false, true]) {
  it(`omits offline dictionary content from ${queued ? 'previously persisted' : 'new'} uploads while preserving online results`, async () => {
    account = { userId: 'alice', name: 'Alice' };
    const { DICTIONARY_SNAPSHOT_PREFIX } = await import('./shared/learning-sync');
    const online = { provider: 'youdao', senses: [{ definitions: ['online definition'] }] };
    const mixed = { ...record, analysis: DICTIONARY_SNAPSHOT_PREFIX + JSON.stringify([
      { provider: 'offline', senses: [{ definitions: ['private offline definition'] }] }, online,
    ]) };
    if (queued) stored[SYNC_STATE_KEY] = { account, queue: [mixed] };
    const sync = await import('./learning-sync');
    if (!queued) await sync.enqueueLearning(mixed, 'alice');
    await sync.flushLearning();
    const uploads = request.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(uploads).toHaveLength(1);
    const uploaded = JSON.parse(uploads[0]![1]!.body as string);
    expect(uploaded.analysis).toBe(DICTIONARY_SNAPSHOT_PREFIX + JSON.stringify([online]));
    expect(uploaded.text).toBe(record.text);
    expect(JSON.stringify(uploaded)).not.toContain('private offline definition');
    expect((stored[SYNC_STATE_KEY] as { queue: unknown[] }).queue).toEqual([]);
  });
}

it('uploads the word record without definitions when an old queue contains only offline dictionary data', async () => {
  account = { userId: 'alice', name: 'Alice' };
  const { DICTIONARY_SNAPSHOT_PREFIX } = await import('./shared/learning-sync');
  stored[SYNC_STATE_KEY] = { account, queue: [{ ...record, analysis: DICTIONARY_SNAPSHOT_PREFIX + JSON.stringify([{ provider: 'offline', senses: [{ definitions: ['private offline definition'] }] }]) }] };
  const sync = await import('./learning-sync');
  await sync.flushLearning();
  const uploaded = JSON.parse(request.mock.calls.find(([, init]) => init?.method === 'POST')![1]!.body as string);
  expect(uploaded.text).toBe(record.text);
  expect(uploaded.analysis).toBeUndefined();
  expect(JSON.stringify(uploaded)).not.toContain('private offline definition');
});

it('asks guests to sign in before downloading a transcript PDF', async () => {
  const sync = await import('./learning-sync');
  await expect(sync.requireTranscriptPdfAccess()).rejects.toThrow('登录后下载 PDF');
  request.mockResolvedValue(Response.json({}, { status: 401 }));
  await expect(sync.chargeTranscriptPdf('alice', crypto.randomUUID())).rejects.toThrow('登录后下载 PDF');
});

it('lets Free and Pro accounts spend one credit for a transcript PDF', async () => {
  const sync = await import('./learning-sync');
  const requestId = crypto.randomUUID();
  for (const plan of ['free', 'pro']) {
    request.mockImplementation(async (_url, init) => init?.method === 'POST'
      ? ok({ charged: true })
      : ok({ userId: 'alice', name: 'Alice', plan }));
    await expect(sync.requireTranscriptPdfAccess()).resolves.toBe('alice');
    await expect(sync.chargeTranscriptPdf('alice', requestId)).resolves.toBeUndefined();
    expect(request).toHaveBeenLastCalledWith(`${TUBITLE_SITE_URL}/api/credits`, expect.objectContaining({
      method: 'POST', body: JSON.stringify({ requestId }),
      headers: expect.objectContaining({ 'X-Tubitle-Account': 'alice' }),
    }));
  }
  request.mockResolvedValue(Response.json({ code: -1, data: { reason: 'INSUFFICIENT_CREDITS' } }, { status: 403 }));
  await expect(sync.chargeTranscriptPdf('alice', requestId)).rejects.toThrow('积分不足');
});

it('shows library quota messages and drops the rejected 403 record instead of retrying forever', async () => {
  account = { userId: 'alice', name: 'Alice' };
  request.mockImplementation(async (_url, init) => init?.method === 'GET' ? ok(account) : Response.json({code: -1, message: '免费版每天可新增 5 条学习库记录，请明日再试或升级 Pro'}, {status: 403}));
  const sync = await import('./learning-sync');
  await sync.enqueueLearning(record, 'alice');
  await sync.flushLearning();
  expect(await sync.syncStatus()).toMatchObject({pending: 0, error: '免费版每天可新增 5 条学习库记录，请明日再试或升级 Pro'});
});

it('keeps playback updates and repeated account-bar polling local until the ten-minute sync', async () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-26T01:00:00Z'));
  const sync = await import('./learning-sync');
  const { learningDay } = await import('./shared/learning-activity');
  account = {userId:'alice',name:'Alice'};
  await sync.syncStatus(true);
  request.mockClear();
  for(let i=0;i<40;i++) {
    vi.advanceTimersByTime(15000);
    await sync.recordLearningActivity({day:learningDay(),sentences:1,durationMs:15000}, 'alice');
    expect(await sync.syncStatus(true)).toMatchObject({connected:true});
  }
  expect(request).not.toHaveBeenCalled();
  request.mockImplementation(async (_url, init) => {
    expect(init?.method).toBe('POST');
    const body = JSON.parse(init?.body as string);
    expect(body).toMatchObject({type:'activity',days:[{day:learningDay(),sentences:40,durationMs:600000}]});
    return ok(account);
  });
  await Promise.all([sync.syncLearningActivity(),sync.syncLearningActivity()]);
  expect(request).toHaveBeenCalledTimes(1);
  await sync.syncLearningActivity();
  expect(request).toHaveBeenCalledTimes(1);
});

it('preserves failed activity uploads across worker restarts and retries with stable cumulative totals', async () => {
  let sync = await import('./learning-sync');
  const {learningDay}=await import('./shared/learning-activity');
  account={userId:'alice',name:'Alice'};
  await sync.refreshAccount();
  await sync.recordLearningActivity({day:learningDay(),sentences:2,durationMs:15000}, 'alice');
  request.mockRejectedValue(new Error('offline'));
  await sync.syncLearningActivity();
  const first = request.mock.calls.at(-1)![1]!.body;
  vi.resetModules(); sync=await import('./learning-sync');
  request.mockImplementation(async()=>ok(account));
  await sync.syncLearningActivity();
  expect(request.mock.calls.at(-1)![1]!.body).toBe(first);
  request.mockClear();
  await sync.syncLearningActivity();
  expect(request).not.toHaveBeenCalled();
});

it('does not let a completed upload discard playback accumulated while it was in flight', async () => {
  const sync=await import('./learning-sync');
  const {learningDay}=await import('./shared/learning-activity');
  account={userId:'alice',name:'Alice'};
  await sync.refreshAccount();
  await sync.recordLearningActivity({day:learningDay(),sentences:1,durationMs:10000}, 'alice');
  let release!: (response:Response)=>void;
  request.mockImplementation(async()=>new Promise<Response>(resolve=>{release=resolve;}));
  const upload=sync.syncLearningActivity();
  await vi.waitFor(()=>expect(request.mock.calls.some(([,init])=>init?.method==='POST')).toBe(true));
  await sync.recordLearningActivity({day:learningDay(),sentences:1,durationMs:10000}, 'alice');
  release(ok(account)); await upload;
  request.mockImplementation(async()=>ok(account));
  await sync.syncLearningActivity();
  expect(JSON.parse(request.mock.calls.at(-1)![1]!.body as string).days[0]).toMatchObject({sentences:2,durationMs:20000});
});

it('does not repeatedly request account status when the service is unavailable', async () => {
  const sync=await import('./learning-sync');
  request.mockRejectedValue(new Error('offline'));
  await sync.syncStatus(true);
  for(let i=0;i<10;i++) await sync.syncStatus(true);
  expect(request).toHaveBeenCalledTimes(1);
});


it('bounds unsynced offline playback statistics to seven UTC days', async () => {
  vi.useFakeTimers();
  const start = new Date('2026-10-01T01:00:00Z').getTime();
  vi.setSystemTime(start);
  const sync = await import('./learning-sync');
  account = {userId:'retention-check',name:'Retention check'};
  await sync.syncStatus(true);
  offlineUpload = true;
  for (let day = 0; day < 40; day++) {
    vi.setSystemTime(start + day * 86400000);
    await sync.recordLearningActivity({day:new Date().toISOString().slice(0,10),sentences:1,durationMs:1000}, 'retention-check');
  }
  const state = stored[SYNC_STATE_KEY] as {activity:Record<string,unknown>};
  expect(Object.keys(state.activity)).toHaveLength(7);
  expect(Object.keys(state.activity).sort()[0]).toBe('2026-11-03');
  await sync.syncLearningActivity();
  expect(Object.keys((stored[SYNC_STATE_KEY] as typeof state).activity)).toHaveLength(7);
});

describe('refreshAccount TTL caching and 429 handling', () => {
  it('caches the verified account for 5 minutes, coalesces concurrent calls, and honors force refresh', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-19T12:00:00Z'));
    account = { userId: 'alice', name: 'Alice' };
    const sync = await import('./learning-sync');

    const [a, b] = await Promise.all([sync.refreshAccount(), sync.refreshAccount()]);
    expect(a).toEqual(account);
    expect(b).toEqual(account);
    expect(request).toHaveBeenCalledTimes(1);

    // Subsequent calls within the 5-minute TTL stay local.
    vi.advanceTimersByTime(sync.ACCOUNT_CACHE_TTL_MS - 1000);
    expect(await sync.refreshAccount()).toEqual(account);
    expect(await sync.syncStatus()).toMatchObject({ connected: true, owner: 'alice' });
    expect(request).toHaveBeenCalledTimes(1);

    // Explicit force=true bypasses the TTL cache.
    expect(await sync.refreshAccount(true)).toEqual(account);
    expect(request).toHaveBeenCalledTimes(2);

    // After TTL expiration, a normal call fetches again.
    vi.advanceTimersByTime(sync.ACCOUNT_CACHE_TTL_MS);
    expect(await sync.refreshAccount()).toEqual(account);
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('invalidates the account cache on 401 and does not retry GET 429 after 250ms', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-19T12:00:00Z'));
    account = { userId: 'alice', name: 'Alice' };
    const sync = await import('./learning-sync');

    expect(await sync.refreshAccount()).toEqual(account);
    expect(request).toHaveBeenCalledTimes(1);

    // AI subtitle status polls reuse the cached account without extra /learning calls.
    request.mockImplementation(async (url) => {
      if (String(url).includes('/subtitle-ai')) {
        return ok({ id: 'job-1', status: 'running', progress: 1, total: 10, credits: 2 });
      }
      return ok(account);
    });
    await sync.requestAccountAiSubtitles({ action: 'status', id: 'job-1' });
    await sync.requestAccountAiSubtitles({ action: 'status', id: 'job-1' });
    expect(request.mock.calls.filter(([url]) => String(url).endsWith('/learning'))).toHaveLength(1);

    // A 429 on GET /subtitle-ai is NOT retried after 250ms and preserves Retry-After.
    request.mockClear();
    request.mockResolvedValueOnce(Response.json(
      { code: -1, message: 'Too many requests' },
      { status: 429, headers: { 'retry-after': '17' } },
    ));
    await expect(sync.requestAccountAiSubtitles({ action: 'status', id: 'job-1' }))
      .rejects.toMatchObject({ status: 429, retryAfterMs: 17000 });
    expect(request).toHaveBeenCalledTimes(1);

    // A 401 on /subtitle-ai invalidates the cache and forces an account refresh.
    request.mockClear();
    account = undefined;
    request.mockImplementation(async (url) => {
      if (String(url).includes('/subtitle-ai')) {
        return Response.json({ code: -1, message: 'Unauthorized' }, { status: 401 });
      }
      return Response.json({ code: -1, data: { reason: 'LOGIN_REQUIRED' } }, { status: 401 });
    });
    await expect(sync.requestAccountAiSubtitles({ action: 'status', id: 'job-1' }))
      .rejects.toMatchObject({ status: 401, definitive: true });
    expect(request.mock.calls.filter(([url]) => String(url).endsWith('/learning'))).toHaveLength(1);
  });

  it('drops permanently rejected 4xx items in drain and flushTargetLanguage instead of retrying forever', async () => {
    account = { userId: 'alice', name: 'Alice' };
    const sync = await import('./learning-sync');
    await sync.refreshAccount();

    const rejected403 = { ...record, clientRecordId: 'bad-403' };
    const rejected400 = { ...record, clientRecordId: 'bad-400' };
    const valid = { ...record, clientRecordId: 'good-1' };
    stored[SYNC_STATE_KEY] = { account, accountCheckedAt: Date.now(), queue: [rejected403, rejected400, valid] };

    request.mockClear();
    request.mockImplementation(async (_url, init) => {
      if (init?.method === 'GET') return ok(account);
      const body = JSON.parse(String(init?.body)) as { clientRecordId?: string; targetLanguage?: string };
      if (body.clientRecordId === 'bad-403') return Response.json({ code: -1, message: 'Forbidden' }, { status: 403 });
      if (body.clientRecordId === 'bad-400') return new Response('Bad Request', { status: 400 });
      if (body.targetLanguage === 'invalid-lang') return Response.json({ code: -1, message: 'Invalid' }, { status: 400 });
      return ok();
    });

    await sync.flushLearning();
    expect((stored[SYNC_STATE_KEY] as { queue: unknown[] }).queue).toEqual([]);
    const uploadedIds = request.mock.calls
      .filter(([, init]) => init?.method === 'POST')
      .map(([, init]) => (JSON.parse(String(init?.body)) as { clientRecordId?: string }).clientRecordId);
    expect(uploadedIds).toEqual(['bad-403', 'bad-400', 'good-1']);

    // A second flush sends nothing because the permanently rejected items were dropped.
    request.mockClear();
    await sync.flushLearning();
    expect(request).not.toHaveBeenCalled();

    // A permanent 4xx on target language clears pendingTargetLanguage.
    await sync.queueTargetLanguage('invalid-lang');
    expect((stored[SYNC_STATE_KEY] as { pendingTargetLanguage?: string }).pendingTargetLanguage).toBeUndefined();
    request.mockClear();
    await sync.flushTargetLanguage();
    expect(request).not.toHaveBeenCalled();
  });

  it('queues proficiencyLevel selected before sign-in and uploads it once the user signs in', async () => {
    const sync = await import('./learning-sync');
    // User picks level C on the welcome page before signing in.
    await sync.syncProficiencyLevel('C');
    expect(request).not.toHaveBeenCalled();
    expect((stored[SYNC_STATE_KEY] as { pendingProficiencyLevel?: string }).pendingProficiencyLevel).toBe('C');

    // User registers / signs in; refreshAccount detects the account and flushes the queued level.
    account = { userId: 'new-user', name: 'New User' };
    request.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/extension/learning') && init?.method === 'GET') {
        return Response.json({ code: 0, data: account });
      }
      if (url.endsWith('/api/extension/preferences') && init?.method === 'POST') {
        return Response.json({ code: 0, data: JSON.parse(String(init.body)) });
      }
      return Response.json({ code: 0, data: {} });
    });

    await sync.refreshAccount(true);
    await sync.flushProficiencyLevel();

    const prefCall = request.mock.calls.find(
      ([url, init]) => String(url).endsWith('/api/extension/preferences') && init?.method === 'POST'
    );
    expect(prefCall).toBeTruthy();
    expect(JSON.parse(String(prefCall![1]!.body))).toEqual({ proficiencyLevel: 'C' });
    expect((stored[SYNC_STATE_KEY] as { pendingProficiencyLevel?: string }).pendingProficiencyLevel).toBeUndefined();
  });
});
