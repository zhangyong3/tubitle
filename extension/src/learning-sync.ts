import { knownUiMessage } from './shared/i18n';
import type { ProficiencyLevel } from './shared/types';
import { ANALYSIS_DAILY_LIMITS } from '../../web/src/config/learning-plans';
import type { LearningActivity } from "./shared/learning-activity";
import { isVoiceLearningRecord } from "../../web/src/lib/voice-learning";
import { LEARNING_OWNER_KEY, SYNC_STATE_KEY, TRANSCRIPT_PDF_SIGN_IN_REQUIRED, TUBITLE_SITE_URL, VOICE_SIGN_IN_REQUIRED, syncRecordWithoutOfflineDictionary, type LearningOwner, type SyncRecord, type SyncStatus } from './shared/learning-sync';
interface Account {
  userId: string;
  name: string;
  image?: string | null;
  plan?: 'free' | 'pro';
  creditsBalance?: number;
  todayVoiceSeconds?: number;
}
export const ACTIVITY_SYNC_INTERVAL_MS = 10 * 60 * 1000;
export const ACCOUNT_CACHE_TTL_MS = 5 * 60_000;
interface ActivityTotals { sentences: number; durationMs: number; syncedSentences?: number; syncedDurationMs?: number }
interface AccountData {
  activityClientId?: string;
  activity?: Record<string, ActivityTotals>;
  queue: SyncRecord[];
  lastSyncedAt?: number;
  error?: string;
  pendingTargetLanguage?: string;
}
interface State extends AccountData {
  accountCheckedAt?: number;
  account?: Account;
  inactive?: Record<string, AccountData>;
  pendingProficiencyLevel?: ProficiencyLevel;
}
let writes = Promise.resolve();
let flushing: Promise<void> | undefined;
let activityFlushing: Promise<void> | undefined;
let finalActivityFlush = false;
let refreshing: Promise<Account | undefined> | undefined;
let accountCache: { account: Account; checkedAt: number } | undefined;
let targetLanguageWrite = Promise.resolve();
let targetLanguageUpload: Promise<void> | undefined;
let proficiencyWrite = Promise.resolve();
let proficiencyUpload: Promise<void> | undefined;
async function read(): Promise<State> {
  // Discard retired manual credentials/queues; local query history is separate.
  await chrome.storage.local.remove?.('learningSyncState');
  return (await chrome.storage.local.get(SYNC_STATE_KEY))[SYNC_STATE_KEY] as State || { queue: [] };
}
function mutate(fn: (state: State) => void | Promise<void>, verified = false): Promise<void> {
  const next = writes.then(async () => {
    const state = await read();
    await fn(state);
    await chrome.storage.local.set({
      [SYNC_STATE_KEY]: state,
      ...(verified ? { [LEARNING_OWNER_KEY]: state.account?.userId ?? null } : {}),
    });
  });
  writes = next.catch(() => undefined);
  return next;
}
function isPermanentClientError(status: number): boolean {
  return status >= 400 && status < 500 && status !== 401 && status !== 408 && status !== 429;
}
function parseRetryAfterMs(response: Response): number {
  const header = response.headers.get('retry-after')?.trim();
  if (!header) return 0;
  const delay = /^\d+(?:\.\d+)?$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
  return Number.isFinite(delay) ? Math.max(0, delay) : 0;
}
async function request(path: string, data?: unknown, userId?: string, signal?: AbortSignal, guestToken?: string) {
  const init: RequestInit = {
    method: data ? 'POST' : 'GET', credentials: 'include', redirect: 'error', cache: 'no-store',
    signal: AbortSignal.any([AbortSignal.timeout(path === 'analysis' ? 65000 : 15000), ...(signal ? [signal] : [])]),
    headers: {
      'X-Tubitle-Extension': '1',
      ...(guestToken ? { 'X-Tubitle-Analysis-Guest': guestToken } : {}),
      ...(userId ? { 'X-Tubitle-Account': userId } : {}),
      ...(data ? { 'Content-Type': 'application/json' } : {}),
      ...(path === 'analysis' && data ? { Accept: 'text/event-stream, application/json' } : {}),
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
  };
  const url = `${TUBITLE_SITE_URL}/api/${path === "credits" ? path : `extension/${path}`}`;
  return fetch(url, init);
}
function switchAccount(state: State, account?: Account) {
  if (state.account?.userId !== account?.userId) {
    accountCache = undefined;
    const { queue, activity, activityClientId, pendingTargetLanguage, lastSyncedAt, error } = state;
    const inactive = state.inactive ??= {};
    if (state.account) inactive[`account:${state.account.userId}`] = { queue, activity, activityClientId, pendingTargetLanguage, lastSyncedAt, error };
    const key = account && `account:${account.userId}`;
    const saved = key === undefined ? undefined : inactive[key];
    if (key) delete inactive[key];
    Object.assign(state, {
      queue: saved?.queue ?? [],
      activity: saved?.activity,
      activityClientId: saved?.activityClientId,
      pendingTargetLanguage: saved?.pendingTargetLanguage,
      lastSyncedAt: saved?.lastSyncedAt,
      error: saved?.error,
    });
  }
  state.account = account;
  state.accountCheckedAt = Date.now();
}
export function refreshAccount(force = false): Promise<Account | undefined> {
  if (force) accountCache = undefined;
  else if (accountCache && Date.now() - accountCache.checkedAt < ACCOUNT_CACHE_TTL_MS) {
    return Promise.resolve(accountCache.account);
  }
  if (refreshing) return refreshing;
  refreshing = (async () => {
    if (!force) {
      await writes;
      const local = await read();
      if (local.account && typeof local.accountCheckedAt === 'number' && Date.now() - local.accountCheckedAt < ACCOUNT_CACHE_TTL_MS) {
        accountCache = { account: local.account, checkedAt: local.accountCheckedAt };
        return local.account;
      }
    }
    let response = await request('learning');
    const retryAfterMs = response.status === 429 ? parseRetryAfterMs(response) : 0;
    if (retryAfterMs > 0 && retryAfterMs <= 1000) {
      await new Promise(resolve => setTimeout(resolve, retryAfterMs));
      response = await request('learning');
    }
    if (response.status === 401) {
      accountCache = undefined;
      await mutate(state => switchAccount(state), true);
      return undefined;
    }
    const payload = await response.json().catch(() => ({})) as { code?: number; data?: Account };
    if (!response.ok || payload.code !== 0 || !payload.data?.userId) {
      throw Object.assign(new Error('暂时无法确认登录状态'), {
        status: response.status,
        retryAfterMs: parseRetryAfterMs(response),
      });
    }
    const account = payload.data;
    let hasPendingProficiency = false;
    await mutate(state => {
      switchAccount(state, account);
      if (!state.queue.length) state.error = undefined;
      hasPendingProficiency = !!state.pendingProficiencyLevel;
    }, true);
    accountCache = { account, checkedAt: Date.now() };
    if (hasPendingProficiency) void flushProficiencyLevel().catch(() => undefined);
    return account;
  })().finally(() => { refreshing = undefined; });
  return refreshing;
}

export async function syncProficiencyLevel(proficiencyLevel: ProficiencyLevel): Promise<void> {
  const pending = proficiencyWrite.then(async () => {
    await writes;
    await mutate(state => {
      state.pendingProficiencyLevel = proficiencyLevel;
    });
  });
  proficiencyWrite = pending.catch(() => undefined);
  await pending;
  await flushProficiencyLevel();
}

export function flushProficiencyLevel(): Promise<void> {
  if (proficiencyUpload) return proficiencyUpload;
  proficiencyUpload = (async () => {
    for (;;) {
      await writes;
      const { account, pendingProficiencyLevel } = await read();
      if (!account || !pendingProficiencyLevel) return;
      try {
        const response = await request('preferences', { proficiencyLevel: pendingProficiencyLevel }, account.userId);
        if (response.status === 401) {
          await refreshAccount(true);
          return;
        }
        if (isPermanentClientError(response.status)) {
          await mutate(s => {
            if (s.pendingProficiencyLevel === pendingProficiencyLevel) s.pendingProficiencyLevel = undefined;
          });
          return;
        }
        if (!response.ok || (await response.json()).code !== 0) return;
        await mutate(s => {
          if (s.pendingProficiencyLevel === pendingProficiencyLevel) s.pendingProficiencyLevel = undefined;
        });
      } catch {
        return; // Retries on next sync alarm or sign-in refresh.
      }
    }
  })().finally(() => { proficiencyUpload = undefined; });
  return proficiencyUpload;
}

export async function queueTargetLanguage(targetLanguage: string): Promise<void> {
  const pending = targetLanguageWrite.then(async () => {
    await writes;
    const cachedOwner = (await read()).account;
    const owner = await refreshAccount().catch(() => cachedOwner);
    if (!owner) return;
    await mutate(state => {
      if (state.account?.userId === owner.userId) state.pendingTargetLanguage = targetLanguage;
    });
  });
  targetLanguageWrite = pending.catch(() => undefined);
  await pending;
  await flushTargetLanguage();
}

export function flushTargetLanguage(): Promise<void> {
  if (targetLanguageUpload) return targetLanguageUpload;
  targetLanguageUpload = (async () => {
    for (;;) {
      await writes;
      const { account, pendingTargetLanguage } = await read();
      if (!account || !pendingTargetLanguage) return;
      try {
        const response = await request('preferences', { targetLanguage: pendingTargetLanguage }, account.userId);
        if (response.status === 401) {
          await refreshAccount(true);
          return;
        }
        if (isPermanentClientError(response.status)) {
          await mutate(state => {
            if (state.account?.userId === account.userId && state.pendingTargetLanguage === pendingTargetLanguage)
              state.pendingTargetLanguage = undefined;
          });
          return;
        }
        if (!response.ok || (await response.json()).code !== 0) return;
        await mutate(state => {
          if (state.account?.userId === account.userId && state.pendingTargetLanguage === pendingTargetLanguage)
            state.pendingTargetLanguage = undefined;
        });
      } catch {
        return; // The next sync alarm retries the pending setting for the same owner.
      }
    }
  })().finally(() => { targetLanguageUpload = undefined; });
  return targetLanguageUpload;
}
export async function syncStatus(cached = false, fresh = false): Promise<SyncStatus> {
  let verified = false;
  let connectionError: string | undefined;
  try {
    await writes;
    const local = await read();
    const pendingActivity = Object.values(local.activity || {}).some(value => value.sentences !== (value.syncedSentences || 0) || value.durationMs !== (value.syncedDurationMs || 0));
    if (fresh) await refreshAccount(true);
    else if (!cached || local.accountCheckedAt === undefined || (!pendingActivity && Date.now() - local.accountCheckedAt >= ACTIVITY_SYNC_INTERVAL_MS)) await refreshAccount();
    verified = true;
  } catch {
    connectionError = '暂时无法连接 Tubitle，请稍后重试';
    if (cached) await mutate(state => { state.accountCheckedAt = Date.now(); state.error = connectionError; });
  }
  await writes;
  const state = await read();
  if (!verified) return { connected: false, pending: 0, error: connectionError };
  const owner = state.account?.userId ?? null;
  return {
    owner,
    creditsBalance: state.account?.creditsBalance,
    todayVoiceSeconds: state.account?.todayVoiceSeconds,
    connected: !!owner,
    name: state.account?.name,
    image: state.account?.image,
    pending: state.queue.length,
    lastSyncedAt: state.lastSyncedAt,
    error: state.error,
  };
}
export async function enqueueLearning(record: SyncRecord, owner: string) {
  if (!owner) return;
  record = syncRecordWithoutOfflineDictionary(record);
  if (isVoiceLearningRecord(record.clientRecordId)) {
    // The owner comes from the authenticated voice ticket. Retain the entry if
    // the browser goes offline or signs into another account before hangup.
    await mutate(state => {
      const key = `account:${owner}`;
      const account = state.account?.userId === owner ? state : (state.inactive ??= {})[key] ??= { queue: [] };
      const index = account.queue.findIndex(item => item.clientRecordId === record.clientRecordId);
      if (index >= 0) account.queue[index] = record;
      else if (account.queue.length < 1000) account.queue.push(record);
      else throw new Error('待上传记录已达上限');
    });
    void flushLearning().catch(() => undefined);
    return;
  }
  let account: Account | undefined;
  try { account = await refreshAccount(); } catch { return; }
  if (!account || account.userId !== owner) return;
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
      if (response.status === 401) { await refreshAccount(true); return; }
      const payload = await response.json().catch(() => ({})) as { code?: number; message?: string };
      if (isPermanentClientError(response.status)) {
        await mutate(current => {
          if (current.account?.userId !== account.userId) return;
          current.queue = current.queue.filter(item => item.clientRecordId !== record.clientRecordId || JSON.stringify(item) !== JSON.stringify(record));
          current.error = knownUiMessage(payload.message, '部分记录无法同步，已跳过');
        });
        continue;
      }
      if (!response.ok || payload.code !== 0) throw new Error(knownUiMessage(payload.message, '上传暂未成功，稍后自动重试'));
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
export async function requestVoiceTicket(sessionId?: string): Promise<import("../../web/src/lib/voice-protocol").VoiceTicket & { owner: string }> {
  const account = await refreshAccount();
  if (!account) throw new Error(VOICE_SIGN_IN_REQUIRED);
  const response = await request("voice", { sessionId }, account.userId);
  const payload = await response.json().catch(() => undefined) as
    | { code: number; data?: import("../../web/src/lib/voice-protocol").VoiceTicket & { reason?: string } }
    | undefined;
  if (response.status === 401) {
    accountCache = undefined;
    throw new Error(VOICE_SIGN_IN_REQUIRED);
  }
  if (payload?.data?.reason === "VOICE_TRIAL_OFFER") throw new Error("今天的免费语聊已用完，可以领取 7 天 Pro 和 300 积分");
  if (payload?.data?.reason === "VOICE_DAILY_LIMIT") throw new Error("今天的免费语聊已用完，请明天再试");
  if (payload?.data?.reason === "PRO_REQUIRED") throw new Error("AI 语聊仅限 Pro 会员");
  if (payload?.data?.reason === "INSUFFICIENT_CREDITS") throw new Error("积分不足，语聊已停止");
  if (!response.ok || payload?.code !== 0 || !payload.data?.ticket) throw new Error("AI 语音服务暂不可用，请稍后重试");
  return { ticket: payload.data.ticket, owner: account.userId };
}

export async function requireTranscriptPdfAccess(): Promise<string> {
  const account = await refreshAccount();
  if (!account) throw new Error(TRANSCRIPT_PDF_SIGN_IN_REQUIRED);
  return account.userId;
}
export async function chargeTranscriptPdf(userId: string, requestId: string, video?: import("../../web/src/lib/credit-video").CreditVideo): Promise<void> {
  const data = { requestId, ...(video ? { videos: [video] } : {}) };
  const response = await request('credits', data, userId).catch(() => request('credits', data, userId));
  if (response.status === 401) {
    accountCache = undefined;
    throw new Error(TRANSCRIPT_PDF_SIGN_IN_REQUIRED);
  }
  const payload = await response.json() as { code?: number; data?: { reason?: string } };
  if (payload.data?.reason === 'INSUFFICIENT_CREDITS') throw new Error('积分不足，无法下载 PDF');
  if (!response.ok || payload.code !== 0) throw new Error('暂时无法确认 PDF 下载扣分，请重试');
}
export class AnalysisAccessError extends Error {
  constructor(message: string, public reason?: string) { super(message); }
}
export interface AccountTranslationSelection { userId: string; provider: string; model: string; revision: string }
function translationFailure(response: Response, message: string): Error {
  return Object.assign(new Error(message), { status: response.status, retryAfterMs: parseRetryAfterMs(response) });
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
    const payload = await response.json().catch(() => ({})) as { code?: number; message?: string; data?: AccountTranslationSelection };
    if (response.status === 401) await refreshAccount(true).catch(() => undefined);
    if (!response.ok || payload.code !== 0 || typeof payload.data?.userId !== 'string' || !/^[a-f0-9]{64}$/.test(payload.data.revision)) {
      throw translationFailure(response, knownUiMessage(payload.message, '翻译暂时不可用'));
    }
    return payload.data;
  })();
  translationDiscovery = discovery;
  try { return await discovery; }
  finally { if (translationDiscovery === discovery) translationDiscovery = undefined; }
}
export async function requestAccountTranslation(text: string, source: string, target: string, selection: AccountTranslationSelection, signal?: AbortSignal): Promise<string> {
  const response = await request('translation', { text, ...(source ? { source } : {}), target, expectedRevision: selection.revision }, selection.userId, signal);
  const payload = await response.json().catch(() => ({})) as { code?: number; message?: string; data?: { translation?: string; revision?: string } };
  // Anonymous quota exhaustion is not evidence that a cookie session ended.
  // It may arrive after the user has already signed in in another tab.
  if (response.status === 401 && selection.userId) await refreshAccount(true).catch(() => undefined);
  if (!response.ok || payload.code !== 0) throw translationFailure(response, payload.message || '字幕翻译暂不可用，请稍后重试');
  if (payload.data?.revision !== selection.revision || typeof payload.data.translation !== 'string' || !payload.data.translation.trim()) throw new Error('翻译配置已切换或译文无效，请重新请求');
  if (selection.userId && (await refreshAccount())?.userId !== selection.userId) throw new Error('账户已切换，请重新请求翻译');
  signal?.throwIfAborted();
  return payload.data.translation;
}
const analysisGuestKey = 'tubitleAnalysisGuest';
let pendingGuestToken: Promise<string> | undefined;
async function analysisGuestToken(): Promise<string> {
  const saved = (await chrome.storage.local.get(analysisGuestKey))[analysisGuestKey];
  if (typeof saved === 'string') return saved;
  pendingGuestToken ??= (async () => {
    const response = await request('analysis');
    const payload = await response.json() as { data?: { guestToken?: string } };
    if (!response.ok || !payload.data?.guestToken)
      throw new AnalysisAccessError('匿名分析暂不可用，请稍后重试', 'GUEST_UNAVAILABLE');
    await chrome.storage.local.set({ [analysisGuestKey]: payload.data.guestToken });
    return payload.data.guestToken;
  })().finally(() => { pendingGuestToken = undefined; });
  return pendingGuestToken;
}
export async function requestAccountAnalysis(sentence: string, requestId: string, signal: AbortSignal, targetLanguage?: string, video?: import("../../web/src/lib/credit-video").CreditVideo, owner?: LearningOwner, proficiencyLevel?: import("./shared/types").ProficiencyLevel): Promise<Response> {
  signal.throwIfAborted();
  // Sentence analysis validates the current cookie before invoking the provider.
  // Reuse a guest identity already verified when the user selected the sentence.
  const storedAccount = (await read()).account;
  const verifiedGuest = owner === null && !storedAccount &&
    (await chrome.storage.local.get(LEARNING_OWNER_KEY))[LEARNING_OWNER_KEY] === null;
  const account = storedAccount ?? (verifiedGuest ? undefined : await refreshAccount());
  if (owner !== undefined && owner !== (account?.userId ?? null)) throw new Error('账户已切换，请重新发起解析');
  signal.throwIfAborted();
  const accountId = account?.userId;
  const token = accountId
    ? (await chrome.storage.local.get(analysisGuestKey))[analysisGuestKey] as string | undefined
    : await analysisGuestToken();
  const analysisBody = { sentence, requestId, targetLanguage, ...(proficiencyLevel ? { proficiencyLevel } : {}), ...(video || {}) };
  let response = await request('analysis', analysisBody, accountId, signal, token);
  if (!accountId && response.status === 401) {
    const failure = await response.clone().json().catch(() => undefined);
    if (failure?.data?.reason === 'GUEST_TOKEN_REQUIRED') {
      await chrome.storage.local.remove(analysisGuestKey);
      response = await request('analysis', analysisBody, undefined, signal, await analysisGuestToken());
    }
  }
  if (response.ok && response.headers.get('content-type')?.includes('text/event-stream') && response.body) {
    try {
      signal.throwIfAborted();
      if ((await read()).account?.userId !== accountId) throw new Error('账户已切换，请重新发起解析');
      signal.throwIfAborted();
    } catch (error) { await response.body.cancel(); throw error; }
    const reader = response.body.getReader();
    return new Response(new ReadableStream<Uint8Array>({
      async pull(controller) {
        const chunk = await reader.read();
        if (chunk.done) {
          // Gate completion/history on the account still owning this request.
          if ((await refreshAccount(true))?.userId !== accountId) throw new Error('账户已切换，请重新发起解析');
          controller.close();
        } else controller.enqueue(chunk.value);
      },
      cancel(reason) { return reader.cancel(reason); },
    }), { headers: response.headers });
  }
  const payload = await response.json().catch(() => null) as {
    code?: number; message?: string; data?: { reason?: string; quota?: { limit?: unknown }; choices?: unknown }
  } | null;
  if (!response.ok || payload?.code !== 0) {
    if (response.status === 401) await refreshAccount(true).catch(() => undefined);
    const reason = payload?.data?.reason;
    const limit = payload?.data?.quota?.limit;
    const dailyLimit = typeof limit === 'number' && Number.isSafeInteger(limit) && limit > 0 ? limit : ANALYSIS_DAILY_LIMITS.free;
    const messages: Record<string, string> = {
      LOGIN_REQUIRED: '请先登录 Tubitle 后使用 AI 解析',
      GUEST_QUOTA_EXHAUSTED: '今天的免费次数已用尽。登录后可体验更多免费额度。',
      INSUFFICIENT_CREDITS: '积分不足，无法进行 AI 语句分析',
      ANALYSIS_IN_PROGRESS: '解析正在进行，请稍候',
      QUOTA_EXHAUSTED: `今日免费解析已达 ${dailyLimit} 次，请明日再试或升级 Pro`,
      ANALYSIS_TRIAL_OFFER: `今日免费解析已达 ${dailyLimit} 次。`,
      ANALYSIS_TRIAL_UNAVAILABLE: `今日免费解析已达 ${dailyLimit} 次。`,
    };
    const message = reason && Object.hasOwn(messages, reason) ? messages[reason] : undefined;
    throw new AnalysisAccessError(
      message ?? knownUiMessage(payload?.message, 'AI 解析暂不可用，本次未扣除积分'),
      reason
    );
  }
  // Do not display/upload an old account's result after a login switch.
  if ((await refreshAccount(true))?.userId !== accountId) throw new Error('账户已切换，请重新发起解析');
  return Response.json(payload.data);
}

function recentActivityDay(day: string): boolean {
  const now = Date.now();
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= new Date(now).toISOString().slice(0, 10) && day >= new Date(now - 6 * 86400000).toISOString().slice(0, 10);
}
function pruneActivity(state: State): void {
  for (const day of Object.keys(state.activity || {})) if (!recentActivityDay(day)) delete state.activity![day];
}

export async function recordLearningActivity(activity: LearningActivity, userId: string): Promise<void> {
  if (!recentActivityDay(activity.day) || !Number.isInteger(activity.sentences) || activity.sentences < 0 || activity.sentences > 20000 || !Number.isFinite(activity.durationMs) || activity.durationMs < 0 || activity.durationMs > 30000 || (!activity.sentences && !activity.durationMs)) return;
  if (!userId) return;
  await mutate(async state => {
    if (state.account?.userId !== userId) return;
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
    if (response.status === 401) { await refreshAccount(true); return; }
    const payload = await response.json() as { code?: number; data?: Account };
    if (!response.ok || payload.code !== 0 || payload.data?.userId !== owner.userId) return;
    await mutate(current => {
      if (current.account?.userId !== owner.userId || current.activityClientId !== state.activityClientId) return;
      current.account = payload.data;
      current.accountCheckedAt = Date.now();
      accountCache = { account: payload.data!, checkedAt: current.accountCheckedAt };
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
  const payload = await response.json().catch(() => ({})) as { code?: number; message?: string; data?: ({ reason?: string } & import('./shared/ai-subtitles').AiSubtitleReply) };
  if ((await read()).account?.userId !== account.userId) throw Object.assign(new Error('账户已切换，请重新发起翻译'), { status: 401, definitive: true });
  if (!response.ok || payload.code !== 0) {
    if (response.status === 401) await refreshAccount(true).catch(() => undefined);
    const reason = payload.data?.reason;
    const message = reason === 'SUBTITLE_DAILY_LIMIT' ? '免费用户每天仅可使用一次 AI 智能翻译，请明天再试或升级 Pro。'
      : reason === 'INSUFFICIENT_CREDITS' ? '积分不足，无法进行 AI 字幕翻译'
        : response.status === 401 ? '请先登录 Tubitle 后使用 AI 字幕翻译'
          : response.status === 429 ? 'AI 字幕翻译请求过于频繁，请稍后重试'
            : knownUiMessage(payload.message, 'AI 字幕翻译暂不可用，请稍后重试');
    throw Object.assign(new Error(message), {
      status: response.status,
      definitive: (response.status >= 400 && response.status < 500) || reason === 'NOT_CONFIGURED',
      retryAfterMs: parseRetryAfterMs(response),
    });
  }
  return payload.data!;
}
