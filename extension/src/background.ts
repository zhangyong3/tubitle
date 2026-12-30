import { refreshAccount, flushTargetLanguage, queueTargetLanguage, syncProficiencyLevel, flushProficiencyLevel, requestAccountAiSubtitles, requestVoiceTicket } from "./learning-sync";
import { readAnalysisResponse } from "./shared/read-analysis";
import { handleInstallStatus } from "./shared/install-status";
import { requestSentenceAnalysis } from "./analysis-provider";
import { chargeTranscriptPdf, requireTranscriptPdfAccess, AnalysisAccessError, recordLearningActivity, syncLearningActivity, enqueueLearning, flushLearning, syncStatus, getAccountTranslationSelection, requestAccountTranslation, type AccountTranslationSelection } from "./learning-sync";
import { pruneSidebarHistory } from "./shared/sidebar-history";
import { SYNC_ALARM } from "./shared/learning-sync";
import { sourceLanguage, shouldSkipTranslation } from "./shared/languages";
import { getSettings, updateSettings } from "./shared/settings";
import type { ExtensionMessage, MessageResponse, TranslationProvider } from "./shared/types";
import { analysisQueryKey, type AnalysisStreamRequest } from "./shared/analysis-stream";
import { cacheTranslation, getCachedTranslation, getCachedTranslations } from "./background-cache";
import { getTubitleModel, MicrosoftRateLimitError, translateLocally } from "./local-providers";
import { SUBTITLE_TRANSLATION_PORT, type SubtitleTranslationRequest } from "./shared/subtitle-translation";
import { tubitleConnection } from "./shared/tubitle-connection";
import { MAX_ANALYSIS_TEXT_LENGTH } from "../../web/src/lib/analysis-prompt";
import { openVoiceSignIn, returnToVoice } from "./voice-sign-in";
import { webReaderScriptId } from "./shared/web-anchor";

const PENDING_WEB_READER_KEY = "tubitle_pending_web_reader_enable";
const WEB_READER_SITES_KEY = "webReaderAutoSites";

async function readSavedWebReaderSites(): Promise<string[]> {
  const stored = await chrome.storage.local.get(WEB_READER_SITES_KEY).catch(() => ({} as Record<string, unknown>));
  const raw = stored[WEB_READER_SITES_KEY];
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((item): item is string => typeof item === "string" && /^https?:\/\//i.test(item)))];
}

async function writeSavedWebReaderSites(origins: string[]): Promise<void> {
  await chrome.storage.local.set({ [WEB_READER_SITES_KEY]: [...new Set(origins)] }).catch(() => undefined);
}

async function enableWebReaderForTab(tabId: number): Promise<void> {
  const reply = await chrome.tabs.sendMessage(tabId, { type: "WEB_READER_SET_ACTIVE", active: true }).catch(() => null);
  if (!reply?.ok) {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["web-reader.js"],
    });
  }
}

async function registerWebReaderScript(origin: string): Promise<boolean> {
  const id = webReaderScriptId(origin);
  const pattern = `${origin}/*`;
  const allowed = await chrome.permissions?.contains?.({ origins: [pattern] }).catch(() => false);
  if (!allowed) return false;
  const existing = await chrome.scripting?.getRegisteredContentScripts?.({ ids: [id] }).catch(() => []) ?? [];
  if (!existing.length) {
    await chrome.scripting?.registerContentScripts?.([{
      id,
      matches: [pattern],
      js: ["web-reader.js"],
      runAt: "document_idle",
      persistAcrossSessions: true,
    }]);
  }
  return true;
}

async function setWebReaderSiteAuto(origin: string, enabled: boolean): Promise<void> {
  const id = webReaderScriptId(origin);
  const saved = await readSavedWebReaderSites();
  if (enabled) {
    const ok = await registerWebReaderScript(origin);
    if (!ok) throw new Error("未获得该网站访问权限");
    if (!saved.includes(origin)) {
      await writeSavedWebReaderSites([...saved, origin]);
    }
  } else {
    await chrome.scripting?.unregisterContentScripts?.({ ids: [id] }).catch(() => undefined);
    if (saved.includes(origin)) {
      await writeSavedWebReaderSites(saved.filter((item) => item !== origin));
    }
  }
}

async function restoreWebReaderSites(): Promise<void> {
  if (!chrome.scripting?.registerContentScripts || !chrome.permissions?.contains) return;
  const saved = await readSavedWebReaderSites();
  if (!saved.length) return;
  const kept: string[] = [];
  for (const origin of saved) {
    try {
      if (await registerWebReaderScript(origin)) kept.push(origin);
    } catch {
      // Keep origin if registration transiently fails; only drop when permission is gone.
      const stillAllowed = await chrome.permissions.contains({ origins: [`${origin}/*`] }).catch(() => false);
      if (stillAllowed) kept.push(origin);
    }
  }
  if (kept.length !== saved.length) {
    await writeSavedWebReaderSites(kept);
  }
}

chrome.permissions?.onAdded?.addListener((permissions) => {
  const origins = permissions.origins ?? [];
  if (!origins.length) return;
  void (async () => {
    const stored = await chrome.storage.local.get(PENDING_WEB_READER_KEY).catch(() => ({} as Record<string, unknown>));
    const pending = stored[PENDING_WEB_READER_KEY] as { origin?: string; tabId?: number; requestedAt?: number } | undefined;
    if (!pending?.origin || typeof pending.tabId !== "number") return;
    if (Date.now() - Number(pending.requestedAt || 0) > 120_000) {
      await chrome.storage.local.remove(PENDING_WEB_READER_KEY).catch(() => undefined);
      return;
    }
    const expected = `${pending.origin}/*`;
    if (!origins.some((item) => item === expected || item.startsWith(`${pending.origin}/`))) return;
    await chrome.storage.local.remove(PENDING_WEB_READER_KEY).catch(() => undefined);
    await setWebReaderSiteAuto(pending.origin, true).catch(() => undefined);
    await enableWebReaderForTab(pending.tabId).catch(() => undefined);
  })();
});

const learningTabs = new Set<number>();

chrome.runtime.onMessageExternal?.addListener(handleInstallStatus);
void chrome.storage.local.remove("geminiLiveApiKey").catch(() => undefined);

interface TranslationJob {
  key?: string; text: string; provider: TranslationProvider;
  priority: "current" | "prefetch";
  settings: Awaited<ReturnType<typeof getSettings>>; source: string;
  signal?: AbortSignal; expectedModel?: string;
  accountSelection?: AccountTranslationSelection;
  resolve: (value: string) => void; reject: (error: unknown) => void;
}

const memoryCache = new Map<string, string>();
interface PendingTranslation {
  promise: Promise<string>; controller: AbortController; consumers: number;
  complete: boolean; priority: "current" | "prefetch"; job?: TranslationJob;
}
const pending = new Map<string, PendingTranslation>();
const cacheWrites = new Map<string, Promise<void>>();
const MAX_MEMORY_TRANSLATIONS = 1000;

function rememberTranslation(key: string, value: string): void {
  memoryCache.delete(key);
  memoryCache.set(key, value);
  if (memoryCache.size > MAX_MEMORY_TRANSLATIONS) memoryCache.delete(memoryCache.keys().next().value!);
}

async function persistTranslation(key: string, value: string): Promise<void> {
  let write = cacheWrites.get(key);
  if (!write) {
    write = cacheTranslation(key, value).catch(() => {
      throw Object.assign(new Error('译文已获取，但本地缓存写入失败，请检查浏览器存储后重试'), { status: 507 });
    }).finally(() => { cacheWrites.delete(key); });
    cacheWrites.set(key, write);
  }
  await write;
}

function joinTranslation(group: PendingTranslation, signal?: AbortSignal): Promise<string> {
  group.consumers++;
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (done: () => void) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', abort);
      group.consumers--;
      if (!group.consumers && !group.complete) group.controller.abort();
      done();
    };
    const abort = () => finish(() => reject(signal?.reason));
    signal?.addEventListener('abort', abort, { once: true });
    group.promise.then(value => finish(() => resolve(value)), error => finish(() => reject(error)));
    if (signal?.aborted) abort();
  });
}

function promoteTranslation(group: PendingTranslation, priority: "current" | "prefetch"): void {
  if (priority !== 'current' || group.priority === 'current') return;
  group.priority = 'current';
  if (!group.job) return;
  group.job.priority = 'current';
  const index = queue.indexOf(group.job);
  if (index >= 0) { queue.splice(index, 1); queue.unshift(group.job); drainTranslationQueue(); }
}
const queue: TranslationJob[] = [];
let activeTranslations = 0;
let localActiveTranslations = 0;
let microsoftActive = false;
let microsoftNextRequestAt = 0;
let microsoftBlockedUntil = 0;
const MICROSOFT_MIN_INTERVAL_MS = 250;
// Leave headroom under the F0 guideline of roughly 33,300 characters per minute.
const MICROSOFT_CHARACTERS_PER_SECOND = 400;
const MICROSOFT_RETRY_BUDGET_MS = 10_000;
const TRANSLATION_SLOTS = 12;
const LOCAL_TRANSLATION_SLOTS = 3;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "发生未知错误";
}

function translationErrorDetails(error: unknown): { status?: number; retryAfterMs?: number } {
  if (!error || typeof error !== 'object') return {};
  const detail = error as { status?: number; retryAfterMs?: number };
  return {
    ...(typeof detail.status === 'number' && Number.isFinite(detail.status) ? { status: detail.status } : {}),
    ...(typeof detail.retryAfterMs === 'number' && Number.isFinite(detail.retryAfterMs) ? { retryAfterMs: detail.retryAfterMs } : {}),
  };
}

function translationKey(provider: string, text: string, source: string, target: string): string {
  return `${provider}\0${source || "auto"}\0${target}\0${text}`;
}

async function waitForDelay(delay: number, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  if (delay <= 0) return;
  await new Promise<void>((resolve, reject) => {
    function abort() {
      clearTimeout(timer);
      reject(signal?.reason);
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, delay);
    signal?.addEventListener("abort", abort, { once: true });
  });
}

async function runMicrosoftTranslation(job: TranslationJob): Promise<string> {
  if (Date.now() < microsoftBlockedUntil) {
    throw new MicrosoftRateLimitError(microsoftBlockedUntil - Date.now());
  }
  const interval = Math.max(MICROSOFT_MIN_INTERVAL_MS, Math.ceil(job.text.length * 1000 / MICROSOFT_CHARACTERS_PER_SECOND));
  let retryWait = 0;
  for (let attempt = 0; ; attempt += 1) {
    const delay = microsoftNextRequestAt - Date.now();
    if (delay > 0) await waitForDelay(delay, job.signal);
    job.signal?.throwIfAborted();
    microsoftNextRequestAt = Date.now() + interval;
    try {
      return await translateLocally(job.provider, job.text, job.settings, job.source, job.signal);
    } catch (error) {
      job.signal?.throwIfAborted();
      if (!(error instanceof MicrosoftRateLimitError)) throw error;
      const wait = Math.max(1500 * 2 ** attempt, error.retryAfterMs);
      const now = Date.now();
      microsoftNextRequestAt = Math.max(microsoftNextRequestAt, now + wait);
      retryWait += microsoftNextRequestAt - now;
      if (attempt >= 2 || retryWait > MICROSOFT_RETRY_BUDGET_MS) {
        // A sustained limit should not start another retry loop for every queued subtitle.
        microsoftBlockedUntil = Math.max(microsoftNextRequestAt, now + 15_000);
        throw error;
      }
    }
  }
}

async function runTranslation(job: TranslationJob): Promise<string> {
  if (job.settings.serviceMode === "tubitle") {
    const selection = job.accountSelection ?? await getAccountTranslationSelection();
    return requestAccountTranslation(job.text, job.source, job.settings.targetLanguage, selection, job.signal);
  }
  if (job.provider === "microsoft") return runMicrosoftTranslation(job);
  job.signal?.throwIfAborted();
  return translateLocally(job.provider, job.text, job.settings, job.source, job.signal, job.expectedModel);
}

async function lookupCachedTranslations(
  items: Array<{ id: string; text: string; sourceLanguage?: string }>,
  requestedProvider: TranslationProvider
): Promise<Record<string, string>> {
  if (!items.length) return {};
  const settings = await getSettings();
  const provider = settings.provider || requestedProvider;
  const accountSelection = settings.serviceMode === "tubitle"
    ? await getAccountTranslationSelection().catch(() => undefined)
    : undefined;
  const expectedModel = !accountSelection && provider === "hy-mt-local"
    ? await getTubitleModel(settings).catch(() => undefined)
    : undefined;
  const cacheProvider = accountSelection
    ? `account:${accountSelection.userId}:${accountSelection.revision}`
    : expectedModel
      ? `${provider}:${tubitleConnection(settings).origin}:${expectedModel}`
      : provider;

  const hits: Record<string, string> = {};
  const diskLookups: Array<{ id: string; key: string }> = [];
  for (const item of items) {
    const source = sourceLanguage(item.text, item.sourceLanguage ?? "");
    if (shouldSkipTranslation(source, settings)) continue;
    const key = translationKey(cacheProvider, item.text, source, settings.targetLanguage);
    const memory = memoryCache.get(key);
    if (memory) {
      hits[item.id] = memory;
    } else {
      diskLookups.push({ id: item.id, key });
    }
  }
  if (diskLookups.length > 0) {
    const diskHits = await getCachedTranslations(diskLookups.map((entry) => entry.key)).catch(() => new Map<string, string>());
    for (const { id, key } of diskLookups) {
      const value = diskHits.get(key);
      if (value) {
        rememberTranslation(key, value);
        hits[id] = value;
      }
    }
  }
  return hits;
}

async function enqueueTranslation(text: string, provider: TranslationProvider, priority: "current" | "prefetch" = "prefetch", trackLanguage = "", signal?: AbortSignal, purpose?: SubtitleTranslationRequest["purpose"], expectedTarget?: string): Promise<string> {
  const settings = await getSettings();
  provider = settings.provider;
  signal?.throwIfAborted();
  if (purpose && expectedTarget && expectedTarget !== settings.targetLanguage) {
    throw new Error("翻译目标语言已更改，请重试");
  }
  const source = purpose === "comment" ? "" : purpose === "dictionary" && trackLanguage ? trackLanguage : sourceLanguage(text, trackLanguage);
  if (!purpose && shouldSkipTranslation(source, settings)) return "";
  const accountSelection = settings.serviceMode === "tubitle" ? await getAccountTranslationSelection() : undefined;
  const expectedModel = !accountSelection && provider === "hy-mt-local" ? await getTubitleModel(settings) : undefined;
  signal?.throwIfAborted();
  const cacheProvider = accountSelection ? `account:${accountSelection.userId}:${accountSelection.revision}`
    : expectedModel ? `${provider}:${tubitleConnection(settings).origin}:${expectedModel}` : provider;
  const key = translationKey(cacheProvider, text, source, settings.targetLanguage);
  const memory = memoryCache.get(key);
  if (memory) {
    rememberTranslation(key, memory);
    await persistTranslation(key, memory);
    signal?.throwIfAborted();
    return memory;
  }
  let existing = pending.get(key);
  if (existing && !existing.controller.signal.aborted) {
    promoteTranslation(existing, priority);
    return joinTranslation(existing, signal);
  }
  let disk: string | undefined;
  try { disk = await getCachedTranslation(key); }
  catch { throw Object.assign(new Error('无法读取本地翻译缓存，请检查浏览器存储后重试'), { status: 507 }); }
  signal?.throwIfAborted();
  if (disk) { rememberTranslation(key, disk); return disk; }
  existing = pending.get(key);
  if (existing && !existing.controller.signal.aborted) {
    promoteTranslation(existing, priority);
    return joinTranslation(existing, signal);
  }
  const controller = new AbortController();
  const group: PendingTranslation = {
    controller, consumers: 0, complete: false, priority,
    promise: Promise.resolve().then(() => scheduleTranslation({ key, text, provider, priority: group.priority, settings, source, signal: controller.signal, expectedModel, accountSelection }, job => { group.job = job; }))
      .finally(() => {
        group.complete = true;
        if (pending.get(key) === group) pending.delete(key);
      }),
  };
  pending.set(key, group);
  return joinTranslation(group, signal);
}

function scheduleTranslation(input: Omit<TranslationJob, "resolve" | "reject">, onQueued?: (job: TranslationJob) => void): Promise<string> {
  const signal = input.signal;
  let abort: (() => void) | undefined;
  return new Promise<string>((resolve, reject) => {
    signal?.throwIfAborted();
    const job: TranslationJob = { ...input, resolve, reject };
    onQueued?.(job);
    abort = () => {
      const index = queue.indexOf(job);
      if (index >= 0) queue.splice(index, 1);
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", abort, { once: true });
    if (job.priority === "current") queue.unshift(job); else queue.push(job);
    drainTranslationQueue();
  }).finally(() => { if (abort) signal?.removeEventListener("abort", abort); });
}

function drainTranslationQueue(): void {
  for (;;) {
    const index = queue.findIndex((job) => {
      if (job.provider === "microsoft") return !microsoftActive;
      if (job.provider === "hy-mt-local") {
        // Reserve one model slot for a subtitle that is already on screen.
        return localActiveTranslations < LOCAL_TRANSLATION_SLOTS - (job.priority === "prefetch" ? 1 : 0);
      }
      return activeTranslations < TRANSLATION_SLOTS;
    });
    if (index < 0) return;
    const [job] = queue.splice(index, 1) as [TranslationJob];
    const microsoft = job.provider === "microsoft";
    const local = job.provider === "hy-mt-local";
    if (microsoft) microsoftActive = true;
    else if (local) localActiveTranslations += 1;
    else activeTranslations += 1;
    void runTranslation(job).then(async (translation) => {
      job.signal?.throwIfAborted();
      if (job.key !== undefined) {
        rememberTranslation(job.key, translation);
        await persistTranslation(job.key, translation);
      }
      job.resolve(translation);
    }).catch(job.reject).finally(() => {
      if (microsoft) microsoftActive = false;
      else if (local) localActiveTranslations -= 1;
      else activeTranslations -= 1;
      drainTranslationQueue();
    });
  }
}

// Firefox does not reliably deliver content-script broadcasts to an embedded extension page.
const voicePanels = new Map<string, chrome.runtime.Port>();

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse: (response: MessageResponse) => void) => {
  void (async () => {
    try {
      if (message.type.startsWith("LEARNING_SYNC_")) {
        const extensionUrl = chrome.runtime.getURL("");
        if (_sender.id !== chrome.runtime.id || !_sender.url?.startsWith(extensionUrl)) throw new Error("仅允许插件内部页面操作账户同步");

      }
      switch (message.type) {
        case "START_VOICE_FROM_CAPTION": {
          const panel = voicePanels.get(message.panelId);
          if (_sender.id === chrome.runtime.id && _sender.frameId === 0 &&
              _sender.url?.startsWith("https://www.youtube.com/") &&
              _sender.tab?.id !== undefined && panel?.sender?.tab?.id === _sender.tab.id) {
            panel.postMessage(message.sentence);
          }
          sendResponse({ ok: true, data: null });
          break;
        }
        case "VOICE_TICKET": {
          if (_sender.id !== chrome.runtime.id || _sender.url?.split("?")[0] !== chrome.runtime.getURL("sidepanel.html")) {
            throw new Error("仅允许学习面板启动语聊");
          }
          sendResponse({ ok: true, data: await requestVoiceTicket(message.sessionId) });
          break;
        }
        case "OPEN_VOICE_SIGN_IN":
          await openVoiceSignIn(_sender, message.videoId, message.language);
          sendResponse({ ok: true, data: null });
          break;
        case "AI_SUBTITLES": sendResponse({ ok: true, data: await requestAccountAiSubtitles(message.request) }); break;
        case "LEARNING_ACTIVITY": {
          if (_sender.tab?.id !== undefined) learningTabs.add(_sender.tab.id);
          // refreshAccount() uses the 5-minute TTL cache so 15s playback ticks stay local.
          if (message.owner && (await refreshAccount().catch(() => undefined))?.userId === message.owner) {
            await recordLearningActivity(message.activity, message.owner);
            if (message.synchronize) await syncLearningActivity(true);
          }
          sendResponse({ ok: true, data: null });
          break;
        }
        case "CHECK_TRANSCRIPT_PDF_ACCESS": sendResponse({ ok: true, data: await requireTranscriptPdfAccess() }); break;
        case "CHARGE_TRANSCRIPT_PDF": await chargeTranscriptPdf(message.userId, message.requestId, message.videoId ? { videoId: message.videoId, videoTitle: message.videoTitle || "" } : undefined); sendResponse({ ok: true, data: null }); break;
        case "GET_LEARNING_OWNER": sendResponse({ ok: true, data: (await refreshAccount(message.fresh))?.userId ?? null }); break;
        case "LEARNING_SYNC_STATUS": sendResponse({ ok: true, data: await syncStatus(message.cached, message.fresh) }); break;
        case "LEARNING_SYNC_ENQUEUE": await enqueueLearning(message.record, message.owner); sendResponse({ ok: true, data: null }); break;
        case "CHECK_DICTIONARY_ACCESS": {
          if (_sender.id !== chrome.runtime.id || !_sender.url?.startsWith(chrome.runtime.getURL(""))) {
            throw new Error("仅允许插件内部页面检查词典权限");
          }
          const allowed = await chrome.permissions.contains({ origins: message.origins });
          sendResponse({ ok: true, data: allowed });
          break;
        }
        case "OPEN_SETTINGS":
          await chrome.tabs.create({ url: chrome.runtime.getURL("options.html") });
          sendResponse({ ok: true, data: null });
          break;
        case "OPEN_TRANSLATION_SETTINGS":
          await chrome.tabs.create({ url: chrome.runtime.getURL("options.html#services") });
          sendResponse({ ok: true, data: null });
          break;
        case "OPEN_LANGUAGE_SETTINGS":
          await chrome.tabs.create({ url: chrome.runtime.getURL("options.html#language") });
          sendResponse({ ok: true, data: null });
          break;
        case "OPEN_DICTIONARY_SETTINGS":
          await chrome.tabs.create({ url: chrome.runtime.getURL("options.html#dictionary") });
          sendResponse({ ok: true, data: null });
          break;
        case "GET_SETTINGS": sendResponse({ ok: true, data: await getSettings() }); break;
        case "UPDATE_SETTINGS": sendResponse({ ok: true, data: await updateSettings(message.settings) }); break;
        case "TRANSLATE": sendResponse({ ok: true, data: await enqueueTranslation(message.text, message.provider, message.priority, message.sourceLanguage, undefined, message.purpose, message.targetLanguage) }); break;
        case "GET_CACHED_TRANSLATIONS": sendResponse({ ok: true, data: await lookupCachedTranslations(message.items, message.provider) }); break;
        case "TEST_PROVIDER": {
          const settings = await getSettings();
          if (message.provider === "microsoft" || message.provider === "hy-mt-local") {
            await scheduleTranslation({ provider: message.provider, text: "This is a connection test.", priority: "current", settings, source: "" });
          } else {
            await translateLocally(message.provider, "This is a connection test.", settings);
          }
          sendResponse({ ok: true, data: null });
          break;
        }
        case "OPEN_ANALYSIS": {
          const sentence = message.sentence.trim();
          if (!sentence) throw new Error("当前没有可解析的句子");
          const owner = (await refreshAccount(true))?.userId ?? null;
          const { targetLanguage } = await getSettings();
          await chrome.storage.local.set({ [analysisQueryKey(owner)]: { sentence, targetLanguage, requestId: crypto.randomUUID(), createdAt: Date.now() } });
          sendResponse({ ok: true, data: null });
          break;
        }
        case "ENABLE_WEB_READER": {
          await enableWebReaderForTab(message.tabId);
          sendResponse({ ok: true, data: { active: true } });
          break;
        }
        case "DISABLE_WEB_READER": {
          await chrome.tabs.sendMessage(message.tabId, { type: "WEB_READER_SET_ACTIVE", active: false }).catch(() => undefined);
          sendResponse({ ok: true, data: { active: false } });
          break;
        }
        case "GET_WEB_READER_STATE": {
          const ping = await chrome.tabs.sendMessage(message.tabId, { type: "WEB_READER_PING" }).catch(() => null);
          const id = webReaderScriptId(message.origin);
          const scripts = await chrome.scripting?.getRegisteredContentScripts?.({ ids: [id] }).catch(() => []) ?? [];
          let autoSite = scripts.length > 0;
          if (!autoSite) {
            const saved = await readSavedWebReaderSites();
            if (saved.includes(message.origin)) {
              autoSite = await registerWebReaderScript(message.origin).catch(() => false);
            }
          }
          sendResponse({ ok: true, data: { active: Boolean(ping?.active), autoSite } });
          break;
        }
        case "SET_WEB_READER_SITE_AUTO": {
          await setWebReaderSiteAuto(message.origin, message.enabled);
          sendResponse({ ok: true, data: { autoSite: message.enabled } });
          break;
        }
      }
    } catch (error) {
      const failure = error as Error & { status?: number; retryAfterMs?: number; definitive?: boolean };
      sendResponse({ ok: false, error: errorMessage(error), ...(message.type === "AI_SUBTITLES" ? { status: failure.status, retryAfterMs: failure.retryAfterMs, definitive: failure.definitive } : {}) });
    }
  })();
  return true;
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === "voice-caption-panel") {
    const sender = port.sender;
    if (sender?.id !== chrome.runtime.id || sender.url?.split("?")[0] !== chrome.runtime.getURL("sidepanel.html")) {
      port.disconnect();
      return;
    }
    const id = new URL(sender.url).searchParams.get("panelId");
    if (!id) { port.disconnect(); return; }
    voicePanels.set(id, port);
    port.onDisconnect.addListener(() => {
      if (voicePanels.get(id) === port) voicePanels.delete(id);
    });
    return;
  }
  if (port.name === SUBTITLE_TRANSLATION_PORT) {
    const controller = new AbortController();
    let started = false;
    port.onDisconnect.addListener(() => controller.abort());
    function reply(response: MessageResponse<string>) {
      if (controller.signal.aborted) return;
      try { port.postMessage(response); } catch { controller.abort(); }
    }
    port.onMessage.addListener((message: SubtitleTranslationRequest) => {
      if (started || message.type !== "TRANSLATE") return;
      started = true;
      void enqueueTranslation(message.text, message.provider, message.priority, message.sourceLanguage, controller.signal, message.purpose, message.targetLanguage)
        .then((data) => reply({ ok: true, data }), (error: unknown) => reply({ ok: false, error: errorMessage(error), ...translationErrorDetails(error) }));
    });
    return;
  }
  const fromComment = port.name === "comment-analysis-stream";
  const fromWebReader = port.name === "web-analysis-stream";
  if (!fromComment && !fromWebReader && port.name !== "analysis-stream") return;
  const sender = port.sender;
  const trustedPage = fromComment
    ? sender?.frameId === 0 && !!sender.url && /^https:\/\/www\.youtube\.com\/watch(?:\?|$)/u.test(sender.url)
    : fromWebReader
      ? sender?.frameId === 0 && !!sender.url && /^https?:\/\//u.test(sender.url)
      : sender?.url?.startsWith(chrome.runtime.getURL(""));
  if (sender?.id !== chrome.runtime.id || !trustedPage) { port.disconnect(); return; }
  let controller: AbortController | undefined;
  port.onDisconnect.addListener(() => controller?.abort());
  port.onMessage.addListener((message: AnalysisStreamRequest) => {
    if (controller || typeof message?.sentence !== "string" || !message.sentence.trim() || message.sentence.length > MAX_ANALYSIS_TEXT_LENGTH) {
      port.disconnect();
      return;
    }
    controller = new AbortController();
    void streamAnalysis(message, controller.signal, (payload) => port.postMessage(payload))
      .catch((error) => {
        if (controller?.signal.aborted) return;
        try { port.postMessage({ error: errorMessage(error), ...(error instanceof AnalysisAccessError ? { reason: error.reason } : {}) }); }
        catch { controller?.abort(); }
      })
      .finally(() => { try { port.disconnect(); } catch { /* already closed */ } });
  });
});

async function streamAnalysis(request: AnalysisStreamRequest, signal: AbortSignal, emit: (payload: { delta?: string; done?: boolean }) => void): Promise<void> {
  const settings = await getSettings();
  const response = await requestSentenceAnalysis(request.sentence, request.requestId || crypto.randomUUID(), {
    ...settings, targetLanguage: request.targetLanguage || settings.targetLanguage
  }, signal, request.videoId ? { videoId: request.videoId, videoTitle: request.videoTitle || "" } : undefined, request.owner);
  await readAnalysisResponse(response, (delta) => emit({ delta }), signal);
  emit({ done: true });
}

async function cleanHistory() {
  await pruneSidebarHistory((await getSettings()).historyRetentionDays);
}
async function scheduleLearningSync(resumeActivity = false) {
  await chrome.alarms.create(SYNC_ALARM, { periodInMinutes: 1 });
  if (!await chrome.alarms.get?.("learning-activity-sync")) await chrome.alarms.create("learning-activity-sync", { periodInMinutes: 10 });
  await chrome.alarms.create("history-retention", { periodInMinutes: 60 });
  await cleanHistory();
  await flushLearning();
  await flushTargetLanguage();
  await flushProficiencyLevel();
  if (resumeActivity) await syncLearningActivity();
}
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== SYNC_ALARM) return;
  void flushLearning().catch(() => undefined);
  void flushTargetLanguage().catch(() => undefined);
  void flushProficiencyLevel().catch(() => undefined);
});
chrome.runtime.onStartup.addListener(() => {
  void scheduleLearningSync(true).catch(() => undefined);
  void restoreWebReaderSites().catch(() => undefined);
});
chrome.runtime.onInstalled.addListener(({ reason }) => {
  void getSettings().catch(() => undefined);
  void scheduleLearningSync(true).catch(() => undefined);
  void restoreWebReaderSites().catch(() => undefined);
  if (reason === "install") {
    void chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") }).catch(() => undefined);
  }
});
void scheduleLearningSync().catch(() => undefined);
void restoreWebReaderSites().catch(() => undefined);

chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === "history-retention") void cleanHistory().catch(() => undefined); });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.settings && changes.settings.newValue?.historyRetentionDays !== changes.settings.oldValue?.historyRetentionDays) void cleanHistory().catch(() => undefined);
  const previous = changes.settings?.oldValue?.targetLanguage;
  const current = changes.settings?.newValue?.targetLanguage;
  if (area === "local" && previous && current && current !== previous)
    void queueTargetLanguage(current).catch(() => undefined);
  const prevLevel = changes.settings?.oldValue?.proficiencyLevel;
  const nextLevel = changes.settings?.newValue?.proficiencyLevel;
  if (area === "local" && nextLevel && nextLevel !== prevLevel)
    void syncProficiencyLevel(nextLevel).catch(() => undefined);
});

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === 'learning-activity-sync') void syncLearningActivity().catch(() => undefined);
});
// The background can finish uploading after a YouTube tab has closed. Persisted
// totals also cover a missed pagehide; duplicate triggers are coalesced.
chrome.tabs?.onRemoved?.addListener(tabId => { if (learningTabs.delete(tabId)) void syncLearningActivity(true).catch(() => undefined); });
chrome.tabs?.onUpdated?.addListener((tabId, change, tab) => {
  if (change.status === "complete" && tab.url?.includes("voiceReturn=")) {
    void returnToVoice(tabId, tab.url).catch(() => undefined);
  }
});
