import { pageEvent } from "./page-event";
import { PlayerNotice } from "./player-notice";
import { CAPTION_GUIDE_COMPLETE, CaptionGuide } from "./caption-guide";
import { PlayerVoiceControl } from "./player-voice-control";
import { AiSubtitleSession, subtitleCredits, subtitleCharacters, MAX_SUBTITLE_CHARACTERS } from "../shared/ai-subtitles";
import { subtitleDisplayMode, subtitleDisplayPatch, subtitleTranslationEnabled } from "../shared/subtitle-display";
import { requestChromeTranslation } from "../shared/chrome-translator";
import { SYNC_STATE_KEY } from "../shared/learning-sync";
import { PlaybackActivity } from "../shared/learning-activity";
import { PrefetchQueue } from "./prefetch-queue";
import { initializeI18n, subscribeUiLanguage } from "../shared/i18n";
import { historyNavigationAction } from "../shared/history-navigation";
import { decodeTextEntities } from "../shared/text-entities";
import { captionErrorNotice, CAPTION_NOTICE_DURATION_MS } from "./caption-errors";
import { sourceLanguage, shouldSkipTranslation } from "../shared/languages";
import { fetchBilingualCaptions } from "./captions";
import { PageLearningPanel } from "./learning-panel";
import { playVoiceClip } from "./voice-clip";
import { SubtitleOverlay } from "./overlay";
import { prefetchBatchPlan, type PrefetchBatchState } from "./prefetch";
import { CaptionPlaybackPosition } from "./playback-position";
import { AutoPauseControl, CaptionAutoPause } from "./auto-pause";
import { playbackShortcutFromEvent, shortcutsMatch } from "./shortcuts";
import { findSentenceIndex, navigationTargetIndex, type NavigationDirection } from "./navigation";
import { requestSubtitleTranslation } from "../shared/subtitle-translation";
import { sendMessage } from "../shared/messaging";
import { getSettings, updateSettings } from "../shared/settings";
import { LEARNING_OWNER_KEY, type LearningOwner } from "../shared/learning-sync";
import { analysisQueryKey } from "../shared/analysis-stream";
import { normalizeDictionaryText } from "../shared/dictionary-lookup";
import { speakDictionaryWord } from "../shared/dictionary-speech";
import type {
  CaptionSentence,
  CaptionTrack,
  ExtensionSettings,
  TranscriptPanelSnapshot
} from "../shared/types";
import type { TranscriptCue } from "../shared/youtube-transcript";
import { cuesToSentences } from "./captions";
import { isExtensionContextInvalidated } from "../shared/extension-context";
import { YouTubeComments } from "./comments";

const pageSession = new AbortController();
const pageEvents = { signal: pageSession.signal };
const mediaEvents = { ...pageEvents, capture: true };
let unsubscribeUiLanguage: (() => void) | undefined;
let settings: ExtensionSettings;
const comments = new YouTubeComments(stopIfExtensionDisconnected);
let sentences: CaptionSentence[] = [];
let activeIndex = -1;
let captionLanguage = "";
let latestTracks: CaptionTrack[] = [];
let captionVideoId: string | null = null;
let finishedVideo: HTMLVideoElement | undefined;
let loadVersion = 0;
let pausedByHover = false;
let lastLayoutUpdate = 0;
let captionSession: AbortController | undefined;
let observedCaptionButton: HTMLButtonElement | null = null;
let captionButtonObserver: MutationObserver | undefined;
let unavailableSubtitleTimer: number | undefined;
let transcriptLoading = false;
let transcriptError = "";
const playbackPosition = new CaptionPlaybackPosition();
const autoPause = new CaptionAutoPause();
let autoPauseControl: AutoPauseControl | undefined;
let positionPending = false;
const translations = new Map<string, string>();
const officialTranslations = new Map<string, string>();
const playerNotice = new PlayerNotice();
const captionGuide = new CaptionGuide();
let playerVoice: PlayerVoiceControl | undefined;
const aiCueIndexes = new Map<string, number>();
let aiCredits = 0;
let aiAvailable = false;
const aiSubtitles = new AiSubtitleSession(() => {
  if (!aiSubtitles.state.enabled) overlay.resetAiTranslationEffect();
  translationErrors.clear();
  publishTranscriptSnapshot();
  const sentence = sentences[activeIndex];
  if (sentence && captionSession) void translateSentence(sentence);
}, (text, error) => {
  const video = videoElement();
  if (!video) return;
  const fullscreen = document.fullscreenElement;
  playerNotice.attachTo(fullscreen?.contains(video) ? fullscreen : document.documentElement);
  playerNotice.show(text, error);
  playerNotice.updateVideoBounds(video.getBoundingClientRect());
});
function aiSubtitleInput() {
  return { videoId: captionVideoId || '', videoTitle: currentVideoTitle(), source: captionLanguage, target: settings.targetLanguage,
    cues: sentences.map(({ text, startMs, endMs }) => ({ text, startMs, endMs })) };
}
function aiSentenceTranslation(sentence: CaptionSentence): string | undefined {
  if (!aiSubtitles.state.enabled || aiSubtitles.targetLanguage !== settings.targetLanguage) return undefined;
  const index = aiCueIndexes.get(sentence.id) ?? -1;
  return index >= 0 ? aiSubtitles.translations[index] : undefined;
}
function showPanelTranslation(sentence: CaptionSentence, translation: string, ai: string | undefined): void {
  if (ai) learningPanel.setTranslation(sentence.id, ai, undefined, true);
  else learningPanel.setTranslation(sentence.id, translation);
}
function restoreAiSubtitles() {
  if (sentences.length && captionVideoId && subtitleCharacters(sentences) <= MAX_SUBTITLE_CHARACTERS) void aiSubtitles.restore(aiSubtitleInput());
}

const translationErrors = new Map<string, string>();
const pendingTranslations = new Map<string, Promise<string>>();
const prefetchStateByProvider = new Map<ExtensionSettings["provider"], PrefetchBatchState>();
let accountPrefetchRetry: { signal: AbortSignal; indexes: number[] } | undefined;
type PrefetchItem = { sentence: CaptionSentence; provider: ExtensionSettings["provider"]; signal: AbortSignal; version: number };
const prefetchQueue = new PrefetchQueue<PrefetchItem>({
  async run(item) {
    if (item.signal.aborted || item.signal !== captionSession?.signal || !isCurrentCaptionLoad(item.version)) return;
    await getSentenceTranslation(item.sentence, item.provider);
  },
  onError(item, error) {
    if (stopIfExtensionDisconnected(error)) return;
    if (item.signal.aborted || !isCurrentCaptionLoad(item.version) || aiSentenceTranslation(item.sentence)) return;
    translationErrors.set(item.sentence.id, errorMessage(error));
    learningPanel.setTranslation(item.sentence.id, undefined, errorMessage(error));
  },
  onIdle() {
    if (resumeAccountPrefetch()) return;
    if (activeIndex >= 0) scheduleTranslationPrefetch(activeIndex);
  },
});

// Let cancelled tasks release their queue slots before planning the new
// account's window; otherwise their old keys make the new window skip rows.
function resumeAccountPrefetch(): boolean {
  if (!accountPrefetchRetry) return false;
  if (!prefetchQueue.idle) return true;
  const retry = accountPrefetchRetry;
  accountPrefetchRetry = undefined;
  if (retry.signal !== captionSession?.signal) return false;
  prefetchStateByProvider.clear();
  if (activeIndex >= 0) scheduleTranslationPrefetch(activeIndex);
  prefetchCaptionIndexes(retry.indexes, true);
  return true;
}

const nativeCaptionStyle = document.createElement("style");
nativeCaptionStyle.id = "tubetitle-hide-native-captions";
nativeCaptionStyle.textContent = ".ytp-caption-window-container{display:none!important}";

function videoElement(): HTMLVideoElement | null {
  return document.querySelector("video.html5-main-video, video");
}

function isReviewingFinishedVideo(video = videoElement()): boolean {
  return Boolean(settings?.enabled && video?.ended && video === finishedVideo);
}

function watchVideoId(url = location.href): string | null {
  const page = new URL(url);
  return page.hostname === "www.youtube.com" && page.pathname === "/watch" ? page.searchParams.get("v") : null;
}

function currentVideoTitle(): string {
  const heading = document.querySelector<HTMLElement>("ytd-watch-metadata h1 yt-formatted-string, #title h1 yt-formatted-string");
  const title = heading?.textContent?.trim() || document.title.replace(/\s*-\s*YouTube\s*$/i, "").trim();
  return title || "双语字幕";
}

function transcriptSnapshot(video = videoElement()): TranscriptPanelSnapshot {
  return {
    aiTranslation: { ...aiSubtitles.state, credits: aiCredits, available: aiAvailable },
    videoId: captionVideoId ?? "",
    videoTitle: currentVideoTitle(),
    sourceLanguage: captionLanguage,
    displayMode: subtitleDisplayMode(settings),
    sentences: settings.hideSubtitles ? [] : sentences.map((sentence) => {
      const translationEnabled = subtitleTranslationEnabled(settings);
      const ai = translationEnabled ? aiSentenceTranslation(sentence) : undefined;
      return {
        ...sentence,
        translationSkipped: !translationEnabled || skipSentenceTranslation(sentence),
        translation: translationEnabled ? ai || officialTranslations.get(sentence.id) || translations.get(translationKey(sentence, settings.provider)) : undefined,
        aiTranslation: Boolean(ai),
        translationError: translationEnabled ? translationErrors.get(sentence.id) : undefined
      };
    }),
    activeIndex,
    currentTimeMs: (video?.currentTime ?? 0) * 1000,
    durationMs: Number.isFinite(video?.duration) ? (video?.duration ?? 0) * 1000 : 0,
    loading: !settings.hideSubtitles && transcriptLoading,
    positionPending,
    error: settings.hideSubtitles ? undefined : transcriptError || undefined
  };
}

function publishTranscriptSnapshot(): void {
  if (!settings) return;
  learningPanel.setSnapshot(transcriptSnapshot());
}

const overlay = new SubtitleOverlay({
  onEnter: () => {
    if (stopIfExtensionDisconnected() || !settings?.hoverPause) return;
    const video = videoElement();
    if (video && !video.paused) {
      pausedByHover = true;
      video.pause();
    }
  },
  onLeave: () => {
    const video = videoElement();
    if (pausedByHover && settings.resumeAfterHover && video) void video.play().catch(() => undefined);
    pausedByHover = false;
  },
  onLookup: openDictionary,
  onCopy: async (word) => {
    await navigator.clipboard.writeText(word);
  },
  onPositionChange: (position) => {
    settings = { ...settings, subtitlePosition: position };
    savePageSettings({ subtitlePosition: position });
  },
  onAnalyze: () => void analyzeCurrentSentence(),
  onAskVoice: askVoiceForCurrentSentence,
  onSwitchTranslation: () => {
    void sendMessage({ type: "OPEN_TRANSLATION_SETTINGS" }).catch(stopIfExtensionDisconnected);
  }
});

const learningPanel = new PageLearningPanel({
  onHistorySeek: (videoId, startMs) => {
    const action = historyNavigationAction({ videoId, startMs }, new URL(location.href).searchParams.get("v"));
    if (action?.type === "navigate") location.assign(action.url);
    else if (action?.type === "seek") {
      const video = videoElement();
      if (!video) return;
      video.currentTime = Number.isFinite(video.duration) ? Math.min(action.seconds, video.duration) : action.seconds;
      void video.play().catch(() => undefined);
    }
  },
  onSeek: (index, play) => seekTo(index, undefined, play),
  onShortcut: runPlaybackShortcut,
  onVoiceState: (videoId, input) => {
    const player = videoId && videoId === watchVideoId() && document.querySelector("#movie_player");
    if (!player) {
      playerVoice?.hide();
      return;
    }
    playerVoice ??= new PlayerVoiceControl(() => learningPanel.endVoice());
    playerVoice.show(player, input);
  },
  onAskCurrentVoice: askVoiceForCurrentSentence,
  onVoicePlayback: (videoId, play) => {
    const video = videoElement();
    if (!videoId || videoId !== watchVideoId() || !video ||
        document.querySelector("#movie_player.ad-showing, #movie_player.ad-interrupting")) return false;
    pausedByHover = false;
    if (play) void video.play().catch(() => undefined);
    else video.pause();
    return true;
  },
  onVoiceClip: (videoId, startMs, endMs, report) => {
    const video = videoElement();
    if (!video) {
      queueMicrotask(() => report("failed"));
      return () => {};
    }
    pausedByHover = false;
    autoPause.reset();
    return playVoiceClip(video, startMs, endMs, () =>
      watchVideoId() === videoId && videoElement() === video &&
      !document.querySelector("#movie_player.ad-showing, #movie_player.ad-interrupting"),
      report
    );
  },
  onStudy: (videoId, id) => void studySentenceTranslation(videoId, id),
  onAiSubtitles: () => { if (sentences.length && captionVideoId) void aiSubtitles.toggle(aiSubtitleInput()); },
  onSubtitleMode: (mode) => savePageSettings(subtitleDisplayPatch(mode)),
  onPrefetch: (indexes) => prefetchCaptionIndexes(indexes)
});

function applySettings(): void {
  syncYouTubeCaptionVisibility();
  overlay.setEnabled(Boolean(captionSession) && !settings.hideSubtitles);
  overlay.setChineseVisible(settings.showChinese);
  overlay.setAppearance(settings.subtitleAppearance);
  overlay.setPosition(settings.subtitlePosition);
  syncNativeCaptionStyle();
  if (!positionPending && settings.showChinese && activeIndex >= 0) void translateSentence(sentences[activeIndex]!);
}

function requestTranscript(videoId: string, languageCode?: string): Promise<{ cues: TranscriptCue[]; languageCode?: string }> {
  const requestId = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    pageSession.signal.throwIfAborted();
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("读取 YouTube 文字稿超时"));
    }, 25_000);
    function cleanup() {
      window.clearTimeout(timeout);
      document.removeEventListener("tubitle:transcript", onResponse);
      pageSession.signal.removeEventListener("abort", onAbort);
    }
    function onAbort() {
      cleanup();
      reject(pageSession.signal.reason);
    }
    const onResponse = (event: Event): void => {
      const detail = (event as CustomEvent<{
        requestId?: string;
        videoId?: string;
        cues?: TranscriptCue[];
        languageCode?: string;
        error?: string;
      }>).detail;
      if (detail?.requestId !== requestId || detail.videoId !== videoId) return;
      cleanup();
      if (detail.error) reject(new Error(detail.error));
      else resolve({ cues: detail.cues ?? [], languageCode: typeof detail.languageCode === "string" ? detail.languageCode : undefined });
    };
    document.addEventListener("tubitle:transcript", onResponse);
    pageSession.signal.addEventListener("abort", onAbort, { once: true });
    document.dispatchEvent(pageEvent("tubitle:request-transcript", { requestId, videoId, languageCode }));
  });
}

function resetCaptionData(): void {
  playerNotice.clear();
  aiSubtitles.reset();
  overlay.resetAiTranslationEffect();
  aiCueIndexes.clear();
  aiCredits = 0;
  aiAvailable = false;
  autoPause.reset();
  ++loadVersion;
  captionLanguage = "";
  window.clearTimeout(unavailableSubtitleTimer);
  unavailableSubtitleTimer = undefined;
  sentences = [];
  activeIndex = -1;
  translations.clear();
  officialTranslations.clear();
  translationErrors.clear();
  prefetchQueue.clear();
  prefetchStateByProvider.clear();
  overlay.hideSentence();
  overlay.clearStatus();
  transcriptLoading = false;
  transcriptError = "";
}

function syncCaptionVideo(): string | null {
  if (stopIfExtensionDisconnected()) return null;
  const videoId = watchVideoId();
  if (videoId === captionVideoId) return videoId;
  captionVideoId = videoId;
  captionGuide.hide();
  if (settings) comments.sync(videoId, settings);
  playbackPosition.reset(location.href);
  positionPending = playbackPosition.pending;
  finishedVideo = undefined;
  latestTracks = [];
  pausedByHover = false;
  stopCaptionSession();
  resetCaptionData();
  transcriptLoading = Boolean(videoId);
  learningPanel.setVisible(false);
  overlay.setEnabled(false);
  syncNativeCaptionStyle();
  publishTranscriptSnapshot();
  return videoId;
}

function isCurrentCaptionLoad(version: number): boolean {
  return !stopIfExtensionDisconnected() && version === loadVersion && captionVideoId === watchVideoId();
}

// A native transcript can arrive before YouTube exposes its track list.
// Require multiple distinct English function words before enabling translation.
export function inferTranscriptLanguage(rows: CaptionSentence[]): string {
  const text = rows.slice(0, 30).map(row => row.text).join(" ");
  const script = sourceLanguage(text);
  if (script) return script;
  const words = text.toLowerCase().match(/\b(?:the|you|your|we|they|this|that|are|is|have|with|and|for|here|going|what|can|to)\b/g);
  return new Set(words).size >= 4 ? "en" : "";
}

async function loadTracks(tracks: CaptionTrack[], pageUrl = location.href): Promise<void> {
  const videoId = syncCaptionVideo();
  if (!settings || !videoId || watchVideoId(pageUrl) !== videoId) return;
  latestTracks = tracks;
  resetCaptionData();
  const version = loadVersion;
  transcriptLoading = true;
  applySettings();
  publishTranscriptSnapshot();
  try {
    let loaded;
    try {
      loaded = await fetchBilingualCaptions(tracks, settings, async (languageCode) => (await requestTranscript(videoId, languageCode)).cues);
    } catch (captionError) {
      if (!isCurrentCaptionLoad(version)) return;
      try {
        const transcript = await requestTranscript(videoId);
        const fallbackSentences = cuesToSentences(transcript.cues);
        if (fallbackSentences.length === 0) throw new Error("YouTube 文字稿为空");
        loaded = { sentences: fallbackSentences, officialTranslations: new Map<string, string>(), sourceLanguage: transcript.languageCode || inferTranscriptLanguage(fallbackSentences) };
      } catch (transcriptError) {
        const primary = errorMessage(captionError);
        const fallback = errorMessage(transcriptError);
        throw new Error(`${primary}；文字稿回退失败：${fallback}`);
      }
    }
    if (!isCurrentCaptionLoad(version)) return;
    captionLanguage = loaded.sourceLanguage ?? "";
    sentences = loaded.sentences;
    sentences.forEach((cue, index) => aiCueIndexes.set(cue.id, index));
    aiCredits = subtitleCredits(sentences);
    aiAvailable = Boolean(sentences.length && sentences.length <= 5000 && subtitleCharacters(sentences) <= MAX_SUBTITLE_CHARACTERS);
    for (const [id, translation] of loaded.officialTranslations) {
      const sentence = sentences.find((item) => item.id === id);
      if (sentence && !shouldSkipTranslation(sourceLanguage(sentence.text, captionLanguage), settings)) officialTranslations.set(id, translation);
    }
    transcriptLoading = false;
    restoreAiSubtitles();
    applySettings();
    overlay.clearStatus();
    // Publish the loaded transcript at its current position, rather than briefly
    // exposing the top of the list to viewport prefetch before the next tick.
    const video = videoElement();
    if (captionSession && !positionPending && video && !video.seeking && video.readyState >= 2 &&
        !document.querySelector("#movie_player.ad-showing, #movie_player.ad-interrupting")) {
      activateSentence(findSentenceIndex(sentences, video.currentTime * 1000));
    }
    publishTranscriptSnapshot();
    void hydrateCachedTranslations(version);
  } catch (error) {
    if (!isCurrentCaptionLoad(version)) return;
    const detail = errorMessage(error);
    console.debug(`[Tubitle] 字幕加载失败: ${detail}`, pageUrl);
    const notice = captionErrorNotice(detail);
    transcriptLoading = false;
    transcriptError = notice;
    overlay.showStatus(notice, true);
    publishTranscriptSnapshot();
    unavailableSubtitleTimer = window.setTimeout(() => {
      if (!isCurrentCaptionLoad(version)) return;
      overlay.clearStatus();
      overlay.hideSentence();
      unavailableSubtitleTimer = undefined;
    }, CAPTION_NOTICE_DURATION_MS);
  }
}

function skipSentenceTranslation(sentence: CaptionSentence): boolean {
  return shouldSkipTranslation(sourceLanguage(sentence.text, captionLanguage), settings);
}

function translationKey(sentence: CaptionSentence, provider: ExtensionSettings["provider"]): string {
  return `${loadVersion}:${provider}:${settings.targetLanguage}:${sentence.id}`;
}

async function hydrateCachedTranslations(version: number): Promise<void> {
  if (!isCurrentCaptionLoad(version) || !subtitleTranslationEnabled(settings) || !sentences.length) return;
  const provider = settings.provider;
  if (provider === "chrome-local") return;
  const target = settings.targetLanguage;
  const pendingItems = sentences
    .filter((sentence) =>
      !skipSentenceTranslation(sentence) &&
      !officialTranslations.has(sentence.id) &&
      !aiSentenceTranslation(sentence) &&
      !translations.has(translationKey(sentence, provider))
    )
    .map((sentence) => ({
      id: sentence.id,
      text: sentence.text,
      sourceLanguage: sourceLanguage(sentence.text, captionLanguage)
    }));
  if (pendingItems.length === 0) return;
  try {
    const cached = await sendMessage<Record<string, string>>({
      type: "GET_CACHED_TRANSLATIONS",
      items: pendingItems,
      provider
    });
    if (!isCurrentCaptionLoad(version) || provider !== settings.provider || target !== settings.targetLanguage) return;
    if (!cached || typeof cached !== "object") return;
    let updated = 0;
    for (const sentence of sentences) {
      const value = cached[sentence.id];
      if (!value) continue;
      const decoded = decodeTextEntities(value);
      const key = translationKey(sentence, provider);
      if (translations.get(key) === decoded) continue;
      translations.set(key, decoded);
      translationErrors.delete(sentence.id);
      updated += 1;
    }
    if (updated > 0) {
      publishTranscriptSnapshot();
      const current = sentences[activeIndex];
      if (current && settings.showChinese && !aiSentenceTranslation(current) && !officialTranslations.has(current.id)) {
        const currentText = translations.get(translationKey(current, provider));
        if (currentText) overlay.showTranslation(current.id, currentText, false);
      }
    }
  } catch {
    // Non-critical optimization: normal on-demand translation still works if cache hydration fails.
  }
}

async function getSentenceTranslation(
  sentence: CaptionSentence,
  provider: ExtensionSettings["provider"],
  userRequested = false
): Promise<string> {
  const signal = captionSession?.signal;
  if (!subtitleTranslationEnabled(settings) || !signal || (!userRequested && positionPending) || captionVideoId !== watchVideoId() || skipSentenceTranslation(sentence)) return "";
  const version = loadVersion;
  const target = settings.targetLanguage;
  const ai = aiSentenceTranslation(sentence);
  if (ai) return ai;
  const official = officialTranslations.get(sentence.id);
  if (official) return official;
  const key = translationKey(sentence, provider);
  const cached = translations.get(key);
  if (cached) return cached;
  const pending = pendingTranslations.get(key);
  if (pending) return pending;

  const request = (provider === "chrome-local" ? requestChromeTranslation(sentence.text, sourceLanguage(sentence.text, captionLanguage), target, signal) : requestSubtitleTranslation({
    type: "TRANSLATE",
    text: sentence.text,
    sourceLanguage: sourceLanguage(sentence.text, captionLanguage),
    provider,
    priority: userRequested || sentence.id === sentences[activeIndex]?.id ? "current" : "prefetch"
  }, signal)).then((translation) => {
    if (signal.aborted || !isCurrentCaptionLoad(version) || target !== settings.targetLanguage) return "";
    translation = decodeTextEntities(translation);
    translations.set(key, translation);
    translationErrors.delete(sentence.id);
    const ai = aiSentenceTranslation(sentence);
    showPanelTranslation(sentence, translation, ai);
    return ai || translation;
  }).finally(() => {
    if (pendingTranslations.get(key) === request) pendingTranslations.delete(key);
  });
  pendingTranslations.set(key, request);
  return request;
}

async function translateSentence(sentence: CaptionSentence): Promise<void> {
  const signal = captionSession?.signal;
  if (!signal || !subtitleTranslationEnabled(settings)) return;
  if (skipSentenceTranslation(sentence)) {
    overlay.showTranslation(sentence.id, "");
    return;
  }
  const provider = settings.provider;
  const version = loadVersion;
  const target = settings.targetLanguage;
  try {
    const translation = await getSentenceTranslation(sentence, provider);
    if (signal.aborted || !isCurrentCaptionLoad(version) || target !== settings.targetLanguage) return;
    translationErrors.delete(sentence.id);
    const ai = aiSentenceTranslation(sentence);
    showPanelTranslation(sentence, translation, ai);
    if (settings.showChinese && (ai || provider === settings.provider || officialTranslations.has(sentence.id))) {
      overlay.showTranslation(sentence.id, ai || translation, Boolean(ai));
    }
  } catch (error) {
    if (stopIfExtensionDisconnected(error) || signal.aborted || !isCurrentCaptionLoad(version) || target !== settings.targetLanguage) return;
    if (aiSentenceTranslation(sentence)) return;
    const message = errorMessage(error);
    if (message === '今日匿名双语翻译额度已用完，请登录Tubitle开启更高额度') prefetchQueue.clear(false);
    translationErrors.set(sentence.id, message);
    learningPanel.setTranslation(sentence.id, undefined, message);
    if (settings.showChinese) overlay.showTranslationError(sentence.id, message);
  }
}

function scheduleTranslationPrefetch(currentIndex: number): void {
  if (!subtitleTranslationEnabled(settings) || !captionSession || positionPending || isReviewingFinishedVideo()) return;
  const provider = settings.provider;
  const previous = prefetchStateByProvider.get(provider);
  const plan = prefetchBatchPlan(currentIndex, sentences.length, previous, { busy: !prefetchQueue.idle });
  if (plan.reset) prefetchQueue.clear(false);
  prefetchStateByProvider.set(provider, plan.state);
  prefetchCaptionIndexes(plan.indexes, true);
}

function prefetchCaptionIndexes(indexes: number[], planned = false): void {
  if (!subtitleTranslationEnabled(settings) || !captionSession || positionPending || isReviewingFinishedVideo()) return;
  const provider = settings.provider;
  const window = prefetchStateByProvider.get(provider);
  for (const index of new Set(indexes)) {
    // Scrolling the panel must not silently grow the playback prefetch window.
    // A user can still explicitly translate any sentence using its study button.
    if (!planned && (!window || index < activeIndex || index >= window.cursor)) continue;
    const sentence = sentences[index];
    if (!sentence || skipSentenceTranslation(sentence) || officialTranslations.has(sentence.id)) continue;
    if (!planned && translationErrors.has(sentence.id)) continue;
    const key = translationKey(sentence, provider);
    if (translations.has(key) || pendingTranslations.has(key) || prefetchQueue.has(key)) continue;
    if (!prefetchQueue.add(key, { sentence, provider, signal: captionSession.signal, version: loadVersion })) break;
  }
}

async function studySentenceTranslation(videoId: string, id: string): Promise<void> {
  const signal = captionSession?.signal;
  if (!signal || !subtitleTranslationEnabled(settings)) return;
  if (!videoId || videoId !== captionVideoId || videoId !== watchVideoId()) return;
  const sentence = sentences.find((item) => item.id === id);
  if (!sentence) return;
  const version = loadVersion;
  let owner: LearningOwner | undefined;
  try {
    owner = await sendMessage<LearningOwner>({ type: "GET_LEARNING_OWNER" });
    const translation = await getSentenceTranslation(sentence, settings.provider, true);
    if (signal.aborted || !isCurrentCaptionLoad(version)) return;
    learningPanel.studyTranslation({
      owner, videoId, sentence, translation: translation || undefined, error: translation ? undefined : "这句没有可保存的译文"
    });
  } catch (error) {
    if (!stopIfExtensionDisconnected(error) && owner !== undefined && !signal.aborted && isCurrentCaptionLoad(version)) learningPanel.studyTranslation({ owner, videoId, sentence, error: errorMessage(error) });
  }
}

async function analyzeCurrentSentence(): Promise<void> {
  if (stopIfExtensionDisconnected() || !captionSession) return;
  const sentence = sentences[activeIndex];
  if (!sentence) return;
  try {
    const owner = await sendMessage<LearningOwner>({ type: "GET_LEARNING_OWNER", fresh: true });
    await chrome.storage.local.set({
      [analysisQueryKey(owner)]: {
        sentence: sentence.text,
        panelId: learningPanel.analysisPanelId,
        sourceLanguage: sourceLanguage(sentence.text, captionLanguage) || undefined,
        targetLanguage: settings.targetLanguage,
        videoId: new URL(location.href).searchParams.get("v") ?? undefined,
        videoTitle: document.title.replace(/ - YouTube$/, ""),
        startMs: sentence.startMs,
        endMs: sentence.endMs,
        requestId: crypto.randomUUID(),
        createdAt: Date.now()
      }
    });
    if (!stopIfExtensionDisconnected()) learningPanel.openTab("analysis");
  } catch (error) {
    if (!stopIfExtensionDisconnected(error)) overlay.showStatus(errorMessage(error), true);
  }
}

function openDictionary(value: string, sentence: CaptionSentence): void {
  if (stopIfExtensionDisconnected() || !captionSession || !captionVideoId || captionVideoId !== watchVideoId()) return;
  const original = normalizeDictionaryText(value);
  if (!original) return;
  // Speak in the double-click handler while the page has user activation.
  speakDictionaryWord(original, captionLanguage || settings.learningLanguage);
  learningPanel.lookupWord(original.toLowerCase(), {
    videoId: captionVideoId,
    videoTitle: currentVideoTitle(),
    sourceLanguage: captionLanguage,
    startMs: sentence.startMs,
    endMs: sentence.endMs,
    context: sentence.text,
    translation: subtitleTranslationEnabled(settings)
      ? aiSentenceTranslation(sentence) || officialTranslations.get(sentence.id) || translations.get(translationKey(sentence, settings.provider))
      : undefined
  });
}

function activateSentence(index: number): void {
  if (index === activeIndex) return;
  activeIndex = index;
  if (activeIndex < 0) {
    overlay.hideSentence();
    return;
  }
  const sentence = sentences[activeIndex]!;
  overlay.clearStatus();
  overlay.showSentence(sentence);
  void translateSentence(sentence);
  scheduleTranslationPrefetch(activeIndex);
}

function seekTo(index: number, video = videoElement(), play = true): void {
  const sentence = sentences[index];
  if (!sentence || !video || (!captionSession && !isReviewingFinishedVideo(video))) return;
  autoPause.reset();
  video.currentTime = sentence.startMs / 1000 + 0.01;
  if (captionSession) activateSentence(index);
  if (play) void video.play().catch(() => undefined);
  else video.pause();
}

function seekRelative(direction: NavigationDirection): void {
  const video = videoElement();
  if (!video) return;
  const held = autoPause.heldIndex(video);
  const targetIndex = held === undefined
    ? navigationTargetIndex(sentences, video.currentTime * 1000, direction)
    : Math.min(sentences.length - 1, Math.max(0, held + direction));
  if (targetIndex >= 0) seekTo(targetIndex, video);
}

let ownsSpacePress = false;

function isSpaceKey(event: KeyboardEvent): boolean {
  return event.code === "Space" || event.key === " ";
}

function consumeShortcut(event: KeyboardEvent): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}

function handleShortcut(event: KeyboardEvent): void {
  const space = isSpaceKey(event);
  if (space && event.repeat && ownsSpacePress) {
    consumeShortcut(event);
    return;
  }
  if (space) ownsSpacePress = false;
  if ((event.target as HTMLElement | null)?.dataset?.tubitleCommentControl !== undefined) return;
  const shortcut = playbackShortcutFromEvent(event);
  if (!shortcut || !runPlaybackShortcut(shortcut)) return;
  ownsSpacePress ||= space;
  consumeShortcut(event);
}

function handleShortcutRelease(event: KeyboardEvent): void {
  if (!ownsSpacePress || !isSpaceKey(event)) return;
  ownsSpacePress = false;
  consumeShortcut(event);
}

function askVoiceForCurrentSentence(displayed?: CaptionSentence): boolean {
  if (stopIfExtensionDisconnected() || !captionVideoId || captionVideoId !== watchVideoId()) return false;
  const video = videoElement();
  if (!video || video.seeking || video.closest(".ad-showing, .ad-interrupting")) return false;
  if (!displayed && positionPending) return false;
  const index = autoPause.heldIndex(video) ?? findSentenceIndex(sentences, video.currentTime * 1000);
  const sentence = displayed ?? sentences[index];
  if (!sentence?.text.trim()) return false;
  learningPanel.openTab("voice", { ...sentence, videoId: captionVideoId });
  return true;
}

function runPlaybackShortcut(shortcut: string): boolean {
  if (stopIfExtensionDisconnected() || !settings || !captionSession) return false;
  const video = videoElement();
  if (!video || video.closest(".ad-showing, .ad-interrupting")) return false;
  if (shortcutsMatch(shortcut, settings.shortcuts.previous)) seekRelative(-1);
  else if (shortcutsMatch(shortcut, settings.shortcuts.next)) seekRelative(1);
  else if (shortcutsMatch(shortcut, settings.shortcuts.repeat)) seekRelative(0);
  else if (shortcutsMatch(shortcut, settings.shortcuts.slower)) video.playbackRate = Math.max(0.25, video.playbackRate - 0.25);
  else if (shortcutsMatch(shortcut, settings.shortcuts.normalSpeed)) video.playbackRate = 1;
  else if (shortcutsMatch(shortcut, settings.shortcuts.faster)) video.playbackRate = Math.min(2, video.playbackRate + 0.25);
  else if (shortcutsMatch(shortcut, settings.shortcuts.togglePlayback)) {
    if (video.paused) void video.play().catch(() => undefined);
    else video.pause();
  }
  else if (shortcutsMatch(shortcut, settings.shortcuts.toggleTranslation)) {
    savePageSettings({ showChinese: !settings.showChinese, hideSubtitles: false });
  } else if (shortcutsMatch(shortcut, settings.shortcuts.analyze)) void analyzeCurrentSentence();
  else if (shortcutsMatch(shortcut, settings.shortcuts.askVoice)) return askVoiceForCurrentSentence();
  else return false;
  return true;
}

function syncNativeCaptionStyle(): void {
  if (captionSession && sentences.length) {
    if (!nativeCaptionStyle.isConnected) document.documentElement.append(nativeCaptionStyle);
  } else {
    nativeCaptionStyle.remove();
  }
}

function stopCaptionSession(): void {
  captionSession?.abort();
  captionSession = undefined;
  autoPause.reset();
  autoPauseControl?.hide();
  pendingTranslations.clear();
  prefetchQueue.clear();
  prefetchStateByProvider.clear();
  activeIndex = -1;
}

function stopIfExtensionDisconnected(error?: unknown): boolean {
  if (pageSession.signal.aborted) return true;
  if (chrome.runtime?.id && !isExtensionContextInvalidated(error)) return false;
  aiSubtitles.reset();
  pageSession.abort();
  comments.destroy();
  captionButtonObserver?.disconnect();
  if (pausedByHover && settings?.resumeAfterHover) void videoElement()?.play().catch(() => undefined);
  pausedByHover = false;
  stopCaptionSession();
  resetCaptionData();
  nativeCaptionStyle.remove();
  overlay.destroy();
  playerNotice.destroy();
  captionGuide.destroy();
  playerVoice?.hide();
  learningPanel.destroy();
  unsubscribeUiLanguage?.();
  return true;
}

function savePageSettings(patch: Partial<ExtensionSettings>): void {
  if (stopIfExtensionDisconnected()) return;
  void updateSettings(patch).catch((error) => {
    if (!stopIfExtensionDisconnected(error)) console.warn("[Tubitle] 设置保存失败", error);
  });
}

function syncYouTubeCaptionVisibility(): void {
  const videoId = syncCaptionVideo();
  const button = settings?.enabled && videoId && videoElement()
    ? document.querySelector<HTMLButtonElement>("#movie_player .ytp-subtitles-button")
    : null;
  if (button !== observedCaptionButton) {
    captionButtonObserver?.disconnect();
    observedCaptionButton = button;
    if (button) {
      captionButtonObserver ??= new MutationObserver(syncYouTubeCaptionVisibility);
      captionButtonObserver.observe(button, { attributes: true, attributeFilter: ["aria-pressed", "disabled", "aria-disabled"] });
    }
  }
  const visible = !button?.disabled && button?.getAttribute("aria-disabled") !== "true" &&
    button?.getAttribute("aria-pressed") === "true";
  if (Boolean(captionSession) === visible) return;
  if (visible) {
    captionSession = new AbortController();
    lastLayoutUpdate = -Infinity;
  } else {
    stopCaptionSession();
    overlay.hideSentence();
  }
  syncNativeCaptionStyle();
  overlay.setEnabled(visible && !settings.hideSubtitles);
  overlay.setCaptionsVisible(visible);
  learningPanel.setVisible((visible || isReviewingFinishedVideo()) && !document.fullscreenElement);
  if (!visible && pausedByHover) {
    pausedByHover = false;
    if (settings.resumeAfterHover) void videoElement()?.play().catch(() => undefined);
  }
  // A load attempted with CC off could not use the player's transcript panel.
  if (visible && transcriptError && !sentences.length) void loadTracks(latestTracks);
}

function finishCaptionPlayback(event: Event): boolean {
  const video = videoElement();
  if (!settings?.enabled || !captionSession || !sentences.length || !video?.ended || event.target !== video ||
      !captionVideoId || captionVideoId !== watchVideoId() ||
      document.querySelector("#movie_player.ad-showing, #movie_player.ad-interrupting")) return false;

  // Keep this video on screen before YouTube handles the end event and advances.
  event.stopImmediatePropagation();
  learningPanel.setPlaybackActive(false);
  finishedVideo = video;
  pausedByHover = false;
  video.pause();
  activateSentence(-1);
  lastLayoutUpdate = -Infinity;
  learningPanel.setActive(-1, video.currentTime * 1000, Number.isFinite(video.duration) ? video.duration * 1000 : 0);
  learningPanel.setVisible(!document.fullscreenElement);
  learningPanel.openTab("subtitles");
  if (document.fullscreenElement?.contains(video)) void document.exitFullscreen().catch(() => undefined);
  return true;
}

let playbackOwner: LearningOwner | undefined;
let playbackActivity: PlaybackActivity | undefined;

function setPlaybackOwner(owner: LearningOwner | undefined): void {
  if (owner === playbackOwner) return;
  playbackOwner = owner;
  // A pending sample may span a login change. Start a fresh playback interval.
  playbackActivity = owner ? new PlaybackActivity(async (activity, synchronize) => {
    if (stopIfExtensionDisconnected()) return;
    try {
      await chrome.runtime.sendMessage({ type: "LEARNING_ACTIVITY", owner, activity, synchronize });
    } catch (error) {
      stopIfExtensionDisconnected(error);
    }
  }) : undefined;
}

let ownerCheck = 0;
function checkPlaybackOwner(): void {
  if (stopIfExtensionDisconnected()) return;
  const check = ++ownerCheck;
  void sendMessage<LearningOwner>({ type: "GET_LEARNING_OWNER" }).then(owner => {
    if (check === ownerCheck) setPlaybackOwner(owner);
  }).catch(error => {
    if (check === ownerCheck) setPlaybackOwner(undefined);
    stopIfExtensionDisconnected(error);
  });
}
checkPlaybackOwner();
window.addEventListener("focus", checkPlaybackOwner, pageEvents);
window.addEventListener("pagehide", () => playbackActivity?.flush(true), pageEvents);

function tick(timestamp: number): void {
  if (stopIfExtensionDisconnected()) return;
  syncYouTubeCaptionVisibility();
  const video = videoElement();
  if (!video) captionGuide.hide();
  const reviewing = isReviewingFinishedVideo(video);
  if (!video?.ended || video !== finishedVideo) finishedVideo = undefined;
  const captionUnavailable = observedCaptionButton?.disabled || observedCaptionButton?.getAttribute("aria-disabled") === "true" ||
    (!transcriptLoading && sentences.length === 0);
  const topicOnly = Boolean(settings?.enabled && captionVideoId && video && !transcriptLoading && captionUnavailable);
  const panelVisible = Boolean((captionSession || reviewing || topicOnly) && !document.fullscreenElement);
  learningPanel.setVisible(panelVisible);
  if (captionSession || reviewing) {
    if (video) {
      const wasPending = positionPending;
      positionPending = !reviewing && !playbackPosition.ready(video, timestamp,
        Boolean(document.querySelector("#movie_player.ad-showing, #movie_player.ad-interrupting")));
      if (captionSession && !reviewing && !positionPending) {
        activateSentence(autoPause.update(video, sentences, learningPanel.replayingVoiceClip));
      } else autoPause.reset();
      if (positionPending !== wasPending) publishTranscriptSnapshot();
      if (timestamp - lastLayoutUpdate >= 200) {
        const fullscreenParent = document.fullscreenElement;
        overlay.attachTo(fullscreenParent?.contains(video) ? fullscreenParent : document.documentElement);
        playerNotice.attachTo(fullscreenParent?.contains(video) ? fullscreenParent : document.documentElement);
        const bounds = video.getBoundingClientRect();
        playerNotice.updateVideoBounds(bounds);
        overlay.updateVideoBounds(bounds);
        const player = document.querySelector("#movie_player");
        if (captionSession && player) {
          autoPauseControl ??= new AutoPauseControl(() => {
            autoPause.reset();
            return autoPause.enabled = !autoPause.enabled;
          });
          autoPauseControl.attachTo(player);
        }
      }
    }
  }
  if (video && timestamp - lastLayoutUpdate >= 200) {
    const guidePlayer = settings.enabled && !settings.hideSubtitles && captionVideoId &&
      !document.fullscreenElement && !video.ended && (latestTracks.length || sentences.length)
      ? document.querySelector<HTMLElement>("#movie_player")
      : null;
    captionGuide.update(guidePlayer, observedCaptionButton);
    if (panelVisible) {
      const playerHeight = document.querySelector("#movie_player")?.getBoundingClientRect?.().height || video.getBoundingClientRect().height;
      learningPanel.updateLayout(playerHeight);
      if (!positionPending) learningPanel.setActive(activeIndex, video.currentTime * 1000, Number.isFinite(video.duration) ? video.duration * 1000 : 0);
    }
    lastLayoutUpdate = timestamp;
  }
  learningPanel.setPlaybackActive(Boolean(panelVisible && video && !video.paused && !video.seeking && !video.ended &&
    video.playbackRate > 0 && video.readyState >= video.HAVE_FUTURE_DATA &&
    !video.closest(".ad-showing, .ad-interrupting")));
  playbackActivity?.update({
    at: timestamp, position: (video?.currentTime ?? 0) * 1000, videoId: captionVideoId || "",
    sentenceId: sentences[activeIndex]?.id,
    playing: Boolean(captionSession && sentences.length > 0 && !positionPending && video && !video.paused && !video.seeking && !video.ended &&
      video.playbackRate > 0 && video.readyState >= video.HAVE_FUTURE_DATA &&
      !document.querySelector("#movie_player.ad-showing, #movie_player.ad-interrupting")),
    rate: video?.playbackRate ?? 1,
  });
  if (!pageSession.signal.aborted) requestAnimationFrame(tick);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "发生未知错误";
}

document.addEventListener("tubetitle:tracks", (event) => {
  const detail = (event as CustomEvent<{ tracks: CaptionTrack[]; url?: string }>).detail;
  if (detail?.tracks) void loadTracks(detail.tracks, detail.url);
}, pageEvents);
document.addEventListener("yt-navigate-finish", syncCaptionVideo, pageEvents);
for (const eventName of ["pause", "waiting", "seeking", "ended"]) {
  document.addEventListener(eventName, (event) => {
    if (event.target !== videoElement() || stopIfExtensionDisconnected()) return;
    if (eventName === "ended" && finishCaptionPlayback(event)) return;
    if (eventName === "seeking") autoPause.reset();
    learningPanel.setPlaybackActive(false);
  }, mediaEvents);
}
document.addEventListener("timeupdate", (event) => {
  if (!document.hidden || (!autoPause.enabled && !learningPanel.replayingVoiceClip) ||
      !captionSession || positionPending || stopIfExtensionDisconnected()) return;
  const video = videoElement();
  if (video && event.target === video && !video.seeking && !video.ended && !video.closest(".ad-showing, .ad-interrupting")) {
    activateSentence(autoPause.update(video, sentences, learningPanel.replayingVoiceClip));
  }
}, mediaEvents);
window.addEventListener("popstate", syncCaptionVideo, pageEvents);
// Capture before YouTube's document and player handlers. Consume keyup too
// when Tubitle owns the press, so the player cannot toggle a second time.
window.addEventListener("keydown", handleShortcut, mediaEvents);
window.addEventListener("keyup", handleShortcutRelease, mediaEvents);
window.addEventListener("blur", () => { ownsSpacePress = false; }, pageEvents);
chrome.storage?.onChanged?.addListener((changes, area) => {
  if (area === "local" && changes[CAPTION_GUIDE_COMPLETE]?.newValue === true) captionGuide.markComplete();
  const ownerChange = changes[LEARNING_OWNER_KEY];
  if (area === "local" && ownerChange && ownerChange.oldValue !== ownerChange.newValue) {
    ownerCheck++;
    setPlaybackOwner(ownerChange.newValue as LearningOwner | undefined);
  }
  if (area !== "local" || !settings || stopIfExtensionDisconnected()) return;
  const accountChange = changes[SYNC_STATE_KEY];
  if (accountChange?.oldValue?.account?.userId !== accountChange?.newValue?.account?.userId) {
    aiSubtitles.reset();
    restoreAiSubtitles();
    publishTranscriptSnapshot();
    const currentSentence = sentences[activeIndex];
    if (currentSentence && captionSession) void translateSentence(currentSentence);
    comments.sync(watchVideoId(), settings, settings.serviceMode === "tubitle", true);
  }
  if (settings?.serviceMode === "tubitle" && accountChange?.oldValue?.account?.userId !== accountChange?.newValue?.account?.userId) {
    const failedIndexes = sentences.flatMap((sentence, index) => translationErrors.has(sentence.id) ? [index] : []);
    // Old anonymous requests must not put quota errors back after sign-in.
    const hadSession = Boolean(captionSession);
    captionSession?.abort();
    captionSession = hadSession ? new AbortController() : undefined;
    pendingTranslations.clear();
    prefetchQueue.clear();
    prefetchStateByProvider.clear();
    translationErrors.clear();
    publishTranscriptSnapshot();
    if (captionSession && activeIndex >= 0) {
      overlay.showTranslation(sentences[activeIndex]!.id, "");
      void translateSentence(sentences[activeIndex]!);
      accountPrefetchRetry = { signal: captionSession.signal, indexes: failedIndexes };
      resumeAccountPrefetch();
    }
  }
  if (!changes.settings) return;
  void getSettings().then((next) => {
    if (stopIfExtensionDisconnected()) return;
    const languagesChanged = settings.targetLanguage !== next.targetLanguage || settings.learningLanguage !== next.learningLanguage;
    const localModeChanged = (settings.provider === "hy-mt-local") !== (next.provider === "hy-mt-local");
    const connectionChanged =
      settings.provider !== next.provider ||
      settings.microsoftTranslatorKey !== next.microsoftTranslatorKey ||
      settings.microsoftTranslatorRegion !== next.microsoftTranslatorRegion ||
      settings.microsoftTranslatorEndpoint !== next.microsoftTranslatorEndpoint ||
      settings.googleTranslateApiKey !== next.googleTranslateApiKey;
    const displayChanged = subtitleDisplayMode(settings) !== subtitleDisplayMode(next);
    if (displayChanged || languagesChanged || connectionChanged) {
      const hadSession = Boolean(captionSession);
      captionSession?.abort();
      captionSession = hadSession ? new AbortController() : undefined;
      pendingTranslations.clear();
      prefetchQueue.clear();
      prefetchStateByProvider.clear();
      accountPrefetchRetry = undefined;
    }
    if (connectionChanged) {
      translationErrors.clear();
      const current = sentences[activeIndex];
      if (current) overlay.showTranslation(current.id, "");
    }
    const commentTranslationChanged = connectionChanged || languagesChanged ||
      settings.serviceMode !== next.serviceMode ||
      settings.tubitleBaseUrl !== next.tubitleBaseUrl ||
      settings.tubitleApiKey !== next.tubitleApiKey;
    const commentAnalysisChanged = settings.targetLanguage !== next.targetLanguage;
    settings = next;
    comments.sync(watchVideoId(), next, commentTranslationChanged, commentAnalysisChanged);
    syncCaptionVideo();
    if (languagesChanged || localModeChanged) { void loadTracks(latestTracks); return; }
    applySettings();
    publishTranscriptSnapshot();
    if (connectionChanged || displayChanged) void hydrateCachedTranslations(loadVersion);
    if ((connectionChanged || displayChanged) && activeIndex >= 0) scheduleTranslationPrefetch(activeIndex);
  }).catch((error) => {
    if (!stopIfExtensionDisconnected(error)) console.warn("[Tubitle] 设置读取失败", error);
  });
});

initializeI18n();
globalThis.speechSynthesis?.getVoices();
unsubscribeUiLanguage = subscribeUiLanguage(() => {
  overlay.localize();
  playerNotice.localize();
  captionGuide.localize();
  playerVoice?.localize();
  autoPauseControl?.localize();
  learningPanel.localize();
  comments.localize();
});
void getSettings().then((loaded) => {
  if (stopIfExtensionDisconnected()) return;
  settings = loaded;
  comments.sync(watchVideoId(), settings);
  applySettings();
  document.dispatchEvent(new CustomEvent("tubetitle:request-tracks"));
  requestAnimationFrame(tick);
}).catch((error) => {
  if (!stopIfExtensionDisconnected(error)) console.warn("[Tubitle] 设置读取失败", error);
});
