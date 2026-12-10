import { addDailyLearning, readDailyLearning, type LearningActivity } from "./shared/learning-activity";
import { SYNC_STATE_KEY, TUBITLE_SITE_URL, syncRecordWithoutOfflineDictionary, type SyncRecord, type SyncStatus } from './shared/learning-sync';
interface Account { userId: string; name: string; plan?: 'free' | 'pro' }
export const ACTIVITY_SYNC_INTERVAL_MS = 10 * 60 * 1000;
interface ActivityTotals { sentences: number; durationMs: number; syncedSentences?: number; syncedDurationMs?: number }
interface State { accountCheckedAt?: number; activityClientId?: string; activity?: Record<string, ActivityTotals>; account?: Account; queue: SyncRecord[]; lastSyncedAt?: number; error?: string }
let writes = Promise.resolve();
let flushing: Promise<void> | undefined;
let activityFlushing: Promise<void> | undefined;
let finalActivityFlush = false;
let refreshing: Promise<Account | undefined> | undefined;
async function read(): Promise<State> {
  // Discard retired manual credentials/queues; local query history is separate.
  await chrome.storage.local.remove?.('learningSyncState');
  return (await chrome.storage.local.get(SYNC_STATE_KEY))[SYNC_STATE_KEY] as State || { queue: [] };
}
function mutate(fn: (state: State) => void): Promise<void> {
  const next = writes.then(async () => { const state = await read(); fn(state); await chrome.storage.local.set({ [SYNC_STATE_KEY]: state }); });
  writes = next.catch(() => undefined);
  return next;
}
async function request(path: string, data?: unknown, userId?: string, signal?: AbortSignal) {
  const init: RequestInit = {
    method: data ? 'POST' : 'GET', credentials: 'include', redirect: 'error', cache: 'no-store',
    signal: AbortSignal.any([AbortSignal.timeout(path === 'analysis' ? 65000 : 15000), ...(signal ? [signal] : [])]),
    headers: {
      'X-Tubitle-Extension': '1',
      ...(userId ? { 'X-Tubitle-Account': userId } : {}),
      ...(data ? { 'Content-Type': 'application/json' } : {}),
      ...(path === 'analysis' && data ? { Accept: 'text/event-stream, application/json' } : {}),
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
  };
  const url = `${TUBITLE_SITE_URL}/api/${path === "credits" ? path : `extension/${path}`}`;
  let response = await fetch(url, init);
  if (!data && response.status === 429) {
    await new Promise(resolve => setTimeout(resolve, 250));
    response = await fetch(url, init);
  }
  return response;
}
async function signedOut() {
  await mutate(state => { state.account = undefined; state.queue = []; state.activity = {}; state.accountCheckedAt = Date.now(); state.error = undefined; state.lastSyncedAt = undefined; });
}
export function refreshAccount(): Promise<Account | undefined> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const response = await request('learning');
    if (response.status === 401) { await signedOut(); return undefined; }
    const payload = await response.json() as { code: number; data?: Account };
    if (!response.ok || payload.code !== 0 || !payload.data?.userId) throw new Error('暂时无法确认登录状态');
    const account = payload.data;
    await mutate(state => {
      if (state.account?.userId !== account.userId) { state.queue = []; state.activity = {}; state.lastSyncedAt = undefined; }
      state.accountCheckedAt = Date.now();
      state.account = account; if (!state.queue.length) state.error = undefined;
    });
    return account;
  })().finally(() => { refreshing = undefined; });
  return refreshing;
}
export async function syncStatus(cached = false): Promise<SyncStatus> {
  let verified = false;
  let connectionError: string | undefined;
  try {
    await writes;
    const local = await read();
    const pendingActivity = Object.values(local.activity || {}).some(value => value.sentences !== (value.syncedSentences || 0) || value.durationMs !== (value.syncedDurationMs || 0));
    if (!cached || local.accountCheckedAt === undefined || (!pendingActivity && Date.now() - local.accountCheckedAt >= ACTIVITY_SYNC_INTERVAL_MS)) await refreshAccount();
    verified = true;
  } catch {
    connectionError = '暂时无法连接 Tubitle，请稍后重试';
    if (cached) await mutate(state => { state.accountCheckedAt = Date.now(); state.error = connectionError; });
  }
  await writes;
  const state = await read();
  return { today: verified && state.account ? await readDailyLearning(state.account.userId) : undefined, connected: verified && !!state.account, name: state.account?.name, pending: state.queue.length, lastSyncedAt: state.lastSyncedAt, error: connectionError || state.error };
}
export async function enqueueLearning(record: SyncRecord) {
  record = syncRecordWithoutOfflineDictionary(record);
  let account: Account | undefined;
  try { account = await refreshAccount(); } catch { return; }
  if (!account) return; // Anonymous queries stay local and are never backfilled.
  await mutate(state => {
    if (state.account?.userId !== account.userId) return;
    const index = state.queue.findIndex(item => item.clientRecordId === record.clientRecordId);
    if (index >= 0) { state.queue[index] = { ...state.queue[index], ...record, analysis: record.analysis || state.queue[index]!.analysis }; return; }
    if (state.queue.length >= 1000) { state.error = '待上传记录已达上限，新记录保存在本地历史中'; return; }
    state.queue.push(record);
  });
  void flushLearning().catch(() => undefined);
}
export function flushLearning(): Promise<void> {
  if (flushing) return flushing;
  flushing = drain().finally(() => { flushing = undefined; });
  return flushing;
}
async function drain() {
  await writes;
  const account = (await read()).account;
  if (!account) return;
  for (let i = 0; i < 20; i++) {
    await writes;
    const state = await read();
    const record = state.queue[0];
    if (state.account?.userId !== account.userId || !record) return;
    try {
      // Server compares this queue owner against the live cookie session atomically
      // with authentication. A newly signed-in account cannot receive old records.
      const response = await request('learning', syncRecordWithoutOfflineDictionary(record), account.userId);
      if (response.status === 401) { await signedOut(); return; }
      const payload = await response.json() as { code?: number; message?: string };
      if (!response.ok || payload.code !== 0) throw new Error(payload.message || '上传暂未成功，稍后自动重试');
      await mutate(current => {
        if (current.account?.userId !== account.userId) return;
        current.queue = current.queue.filter(item => item.clientRecordId !== record.clientRecordId || JSON.stringify(item) !== JSON.stringify(record));
        current.error = undefined; current.lastSyncedAt = Date.now();
      });
    } catch (error) {
      await mutate(current => { if (current.account?.userId === account.userId) current.error = error instanceof Error ? error.message : '上传暂未成功，稍后自动重试'; });
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
}
export async function requireTranscriptPdfAccess(): Promise<string> {
  const account = await refreshAccount();
  if (!account) throw new Error('请先登录 Tubitle 后下载旁批 PDF');
  return account.userId;
}
export async function chargeTranscriptPdf(userId: string, requestId: string, video?: import("../../web/src/lib/credit-video").CreditVideo): Promise<void> {
  const data = { requestId, ...(video ? { videos: [video] } : {}) };
  const response = await request('credits', data, userId).catch(() => request('credits', data, userId));
  if (response.status === 401) throw new Error('请先登录 Tubitle 后下载旁批 PDF');
  const payload = await response.json() as { code?: number; data?: { reason?: string } };
  if (payload.data?.reason === 'INSUFFICIENT_CREDITS') throw new Error('积分不足，无法下载 PDF');
  if (!response.ok || payload.code !== 0) throw new Error('暂时无法确认 PDF 下载扣分，请重试');
}
export class AnalysisAccessError extends Error {
  constructor(message: string, public reason?: string, public actionUrl?: string) { super(message); }
}
export interface AccountTranslationSelection { userId: string; provider: string; model: string; revision: string }
function translationFailure(response: Response, message: string): Error {
  const header = response.headers.get('retry-after')?.trim();
  const delay = header ? (/^\d+(?:\.\d+)?$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now()) : 0;
  return Object.assign(new Error(message), { status: response.status, retryAfterMs: Number.isFinite(delay) ? Math.max(0, delay) : 0 });
}
let translationDiscovery: Promise<AccountTranslationSelection> | undefined;
let translationDiscoveryOwner = '';
export async function getAccountTranslationSelection(): Promise<AccountTranslationSelection> {
  // Coalesce only within the same account; an older anonymous discovery
  // must not be reused by the first subtitle requests after sign-in.
  const owner = (await read()).account?.userId || '';
  if (translationDiscovery && translationDiscoveryOwner === owner) return translationDiscovery;
  translationDiscoveryOwner = owner;
  const discovery = (async () => {
    const response = await request('translation');
    const payload = await response.json() as { code?: number; message?: string; data?: AccountTranslationSelection };
    if (response.status === 401) await signedOut();
    if (!response.ok || payload.code !== 0 || typeof payload.data?.userId !== 'string' || !/^[a-f0-9]{64}$/.test(payload.data.revision)) {
      throw translationFailure(response, payload.message || '字幕翻译暂不可用，请先登录 Tubitle 并确认服务已启用');
    }
    return payload.data;
  })();
  translationDiscovery = discovery;
  try { return await discovery; }
  finally { if (translationDiscovery === discovery) translationDiscovery = undefined; }
}
export async function requestAccountTranslation(text: string, source: string, target: string, selection: AccountTranslationSelection, signal?: AbortSignal): Promise<string> {
  const response = await request('translation', { text, ...(source ? { source } : {}), target, expectedRevision: selection.revision }, selection.userId, signal);
  const payload = await response.json() as { code?: number; message?: string; data?: { translation?: string; revision?: string } };
  // Anonymous quota exhaustion is not evidence that a cookie session ended.
  // It may arrive after the user has already signed in in another tab.
  if (response.status === 401 && selection.userId) await refreshAccount().catch(() => undefined);
  if (!response.ok || payload.code !== 0) throw translationFailure(response, payload.message || '字幕翻译暂不可用，请稍后重试');
  if (payload.data?.revision !== selection.revision || typeof payload.data.translation !== 'string' || !payload.data.translation.trim()) throw new Error('翻译配置已切换或译文无效，请重新请求');
  if (selection.userId && (await refreshAccount())?.userId !== selection.userId) throw new Error('账户已切换，请重新请求翻译');
  signal?.throwIfAborted();
  return payload.data.translation;
}
export async function requestAccountAnalysis(sentence: string, requestId: string, signal: AbortSignal, targetLanguage?: string, video?: import("../../web/src/lib/credit-video").CreditVideo): Promise<Response> {
  signal.throwIfAborted();
  // The analysis endpoint checks the current cookie against this owner before
  // invoking the provider. A known owner doesn't need a separate network lookup.
  const account = (await read()).account ?? await refreshAccount();
  signal.throwIfAborted();
  if (!account) throw new AnalysisAccessError('请先登录 Tubitle 后使用 AI 解析', 'LOGIN_REQUIRED', `${TUBITLE_SITE_URL}/zh/sign-in`);
  const response = await request('analysis', { sentence, requestId, targetLanguage, ...(video || {}) }, account.userId, signal);
  if (response.ok && response.headers.get('content-type')?.includes('text/event-stream') && response.body) {
    try {
      signal.throwIfAborted();
      if ((await read()).account?.userId !== account.userId) throw new Error('账户已切换，请重新发起解析');
      signal.throwIfAborted();
    } catch (error) { await response.body.cancel(); throw error; }
    const reader = response.body.getReader();
    return new Response(new ReadableStream<Uint8Array>({
      async pull(controller) {
        const chunk = await reader.read();
        if (chunk.done) {
          // Gate completion/history on the account still owning this request.
          if ((await refreshAccount())?.userId !== account.userId) throw new Error('账户已切换，请重新发起解析');
          controller.close();
        } else controller.enqueue(chunk.value);
      },
      cancel(reason) { return reader.cancel(reason); },
    }), { headers: response.headers });
  }
  const payload = await response.json() as { code?: number; message?: string; data?: { reason?: string; choices?: unknown } };
  if (!response.ok || payload.code !== 0) {
    if (response.status === 401) await refreshAccount().catch(() => undefined);
    const reason = payload.data?.reason;
    throw new AnalysisAccessError(payload.message || 'AI 解析暂不可用，本次未扣除积分', reason,
      reason === 'INSUFFICIENT_CREDITS' ? `${TUBITLE_SITE_URL}/settings/membership` : reason === 'QUOTA_EXHAUSTED' ? `${TUBITLE_SITE_URL}/zh/pricing` : reason === 'LOGIN_REQUIRED' ? `${TUBITLE_SITE_URL}/zh/sign-in` : undefined);
  }
  // Do not display/upload an old account's result after a login switch.
  if ((await refreshAccount())?.userId !== account.userId) throw new Error('账户已切换，请重新发起解析');
  return Response.json(payload.data);
}

function recentActivityDay(day: string): boolean {
  const now = Date.now();
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= new Date(now).toISOString().slice(0, 10) && day >= new Date(now - 6 * 86400000).toISOString().slice(0, 10);
}
function pruneActivity(state: State): void {
  for (const day of Object.keys(state.activity || {})) if (!recentActivityDay(day)) delete state.activity![day];
}

export async function recordLearningActivity(activity: LearningActivity): Promise<void> {
  if (!recentActivityDay(activity.day) || !Number.isInteger(activity.sentences) || activity.sentences < 0 || activity.sentences > 20000 || !Number.isFinite(activity.durationMs) || activity.durationMs < 0 || activity.durationMs > 30000 || (!activity.sentences && !activity.durationMs)) return;
  await writes;
  const owner = (await read()).account;
  if (!owner) return; // Never backfill anonymous playback into a later account.
  await addDailyLearning(owner.userId, activity);
  await mutate(state => {
    if (state.account?.userId !== owner.userId) return;
    state.activityClientId ||= crypto.randomUUID();
    state.activity ||= {};
    const previous = state.activity[activity.day] || { sentences: 0, durationMs: 0 };
    state.activity[activity.day] = { ...previous, sentences: previous.sentences + activity.sentences, durationMs: previous.durationMs + Math.round(activity.durationMs) };
    pruneActivity(state);
  });
}

export function syncLearningActivity(final = false): Promise<void> {
  if (final) finalActivityFlush = true;
  if (activityFlushing) return activityFlushing;
  activityFlushing = (async () => {
    do {
      finalActivityFlush = false;
      await uploadLearningActivity();
    } while (finalActivityFlush);
  })().finally(() => { activityFlushing = undefined; });
  return activityFlushing;
}
async function uploadLearningActivity(): Promise<void> {
  await writes;
  await mutate(pruneActivity);
  const state = await read();
  const owner = state.account;
  if (!owner || !state.activityClientId) return;
  const days = Object.entries(state.activity || {}).sort(([a], [b]) => a.localeCompare(b)).filter(([, value]) => value.sentences !== (value.syncedSentences || 0) || value.durationMs !== (value.syncedDurationMs || 0))
    .slice(0, 7).map(([day, value]) => ({ day, sentences: value.sentences, durationMs: value.durationMs }));
  if (!days.length) return;
  try {
    const response = await request('learning', { type: 'activity', clientId: state.activityClientId, days }, owner.userId);
    if (response.status === 401) { await signedOut(); return; }
    const payload = await response.json() as { code?: number; data?: Account };
    if (!response.ok || payload.code !== 0 || payload.data?.userId !== owner.userId) return;
    await mutate(current => {
      if (current.account?.userId !== owner.userId || current.activityClientId !== state.activityClientId) return;
      current.account = payload.data;
      current.accountCheckedAt = Date.now();
      for (const sent of days) {
        const value = current.activity?.[sent.day];
        if (value) { value.syncedSentences = sent.sentences; value.syncedDurationMs = sent.durationMs; }
      }
    });
  } catch { /* Retain durable totals for the next interval or browser startup. */ }
}

export async function requestAccountAiSubtitles(data: import('./shared/ai-subtitles').AiSubtitleRequest): Promise<import('./shared/ai-subtitles').AiSubtitleReply> {
  const account = await refreshAccount();
  if (!account) throw Object.assign(new Error('请先登录 Tubitle 后使用 AI 字幕翻译'), { status: 401, definitive: true });
  const response = data.action === 'status'
    ? await request(`subtitle-ai?id=${encodeURIComponent(data.id)}`, undefined, account.userId)
    : await request('subtitle-ai', data, account.userId);
  const payload = await response.json();
  if ((await read()).account?.userId !== account.userId) throw Object.assign(new Error('账户已切换，请重新发起翻译'), { status: 401, definitive: true });
  if (!response.ok || payload.code !== 0) throw Object.assign(new Error(payload.message || 'AI 字幕翻译暂不可用，请稍后重试'), { status: response.status, definitive: (response.status >= 400 && response.status < 500) || payload.data?.reason === 'NOT_CONFIGURED', retryAfterMs: Number(response.headers.get('retry-after') || 0) * 1000 });
  return payload.data;
}
