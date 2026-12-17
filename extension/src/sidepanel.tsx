import { startPanelAutoReturn } from "./shared/panel-auto-return";
import { SubtitleToolbar } from "./subtitle-toolbar";
import { AI_TRANSLATION_ICON_PATH } from "./shared/ai-translation-icon";
import { OnlineDictionaries } from "./online-dictionaries";
import { DictionaryHeadword } from "./dictionary-pronunciation";
import { AnalysisText } from "./analysis-text";
import { copyAnalysisToClipboard } from "./shared/analysis-copy";
import { dictionaryLanguage, normalizeOnlineDictionaries, type OnlineDictionary } from "./shared/online-dictionaries";
import { HistoryDeleteButton } from "./history-delete-button";
import { t, initializeI18n, getUiLanguage } from "./shared/i18n";
import { useI18n } from "./shared/use-i18n";
import { playbackShortcutFromEvent, shortcutsMatch } from "./content/shortcuts";
import { WAND_PATHS } from "./content/wand-icon";
import { historyVideoTarget } from "./shared/history-navigation";
import { historyDateKey } from "./shared/history-retention";
import { LearningLibraryLink, LearningSyncStatusView } from "./learning-sync-indicator";
import { LEARNING_OWNER_KEY, learningPlaybackPosition, type LearningOwner, type SyncStatus } from "./shared/learning-sync";
import { sendMessage } from "./shared/messaging";
import { memo, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import Mdict from "@tubetitle/mdict-browser";
import {
  getOfflineDictionaryCss,
  getOfflineDictionaryFile,
  getOfflineDictionaryResourceFiles
} from "./shared/offline-dictionary";
import type {
  ExtensionSettings,
  SubtitleLookupSource,
  TranscriptPanelFrameMessage,
  TranscriptPanelHostMessage,
  TranscriptPanelSnapshot,
  TranscriptPanelTab
} from "./shared/types";
import { normalizeDictionaryText, normalizeDictionaryWord, selectDictionaryCandidates } from "./shared/dictionary-lookup";
import { sanitizeDictionaryHtml } from "./shared/dictionary-sanitize";
import { loadDictionaryCss } from "./shared/dictionary-presentation";
import { prepareDictionaryAudio } from "./shared/dictionary-audio";
import {
  analysisQueryKey,
  analysisQueryForPanel,
  streamSentenceAnalysis,
  type AnalysisQuery
} from "./shared/analysis-stream";
import { DEFAULT_SETTINGS, getSettings, normalizeAutoReturnSeconds } from "./shared/settings";
import {
  clearSidebarHistory,
  deleteSidebarHistory,
  DEFAULT_HISTORY_RETENTION_DAYS,
  parseSidebarHistory,
  getSidebarHistory,
  recordAnalysisHistory,
  recordDictionaryHistory,
  recordTranslationHistory,
  sidebarHistoryKey,
  filterRecentHistory,
  groupHistoryByDate,
  type AnalysisHistoryEntry,
  type SidebarHistoryEntry
} from "./shared/sidebar-history";

import { buildTranscriptNotes, formatCaptionTime } from "./shared/transcript-notes";



type SidebarTab = TranscriptPanelTab;

const PANEL_PARAMS = new URLSearchParams(location.search);
const EMBEDDED_MODE = PANEL_PARAMS.get("embedded");
document.documentElement.toggleAttribute("data-youtube-panel", EMBEDDED_MODE === "1");
const EMBEDDED = EMBEDDED_MODE !== null;
const LOOKUP_POPUP = EMBEDDED_MODE === "lookup";
const ANALYSIS_PANEL_ID = PANEL_PARAMS.get("panelId") || undefined;
const YOUTUBE_ORIGIN = "https://www.youtube.com";
const LOOKUP_SYNC_DISMISSED_DAY_KEY = "lookupSyncReminderDismissedDay";

interface LookupResult {
  word: string;
  definition?: string;
  css?: string;
  audioUrls?: string[];
  missingAudio?: number;
  suggestions: string[];
  error?: string;
}

let dictionaryPromise: Promise<Mdict> | undefined;
let dictionaryCssPromise: Promise<string> | undefined;
let resourceDictionariesPromise: Promise<Mdict[]> | undefined;
let activeAudio: HTMLAudioElement | undefined;

function postToHost(message: TranscriptPanelFrameMessage): void {
  if (!EMBEDDED || window.parent === window) return;
  window.parent.postMessage(message, YOUTUBE_ORIGIN);
}

function getCustomDictionaryCss(): Promise<string> {
  dictionaryCssPromise ??= getOfflineDictionaryCss().catch((error) => {
    dictionaryCssPromise = undefined;
    throw error;
  });
  return dictionaryCssPromise;
}

function getResourceDictionaries(): Promise<Mdict[]> {
  resourceDictionariesPromise ??= getOfflineDictionaryResourceFiles().then(async (files) => {
    const dictionaries: Mdict[] = [];
    for (const file of files) dictionaries.push(await Mdict.build(file));
    return dictionaries;
  }).catch((error) => {
    resourceDictionariesPromise = undefined;
    throw error;
  });
  return resourceDictionariesPromise;
}

async function getDictionary(): Promise<Mdict> {
  if (!dictionaryPromise) {
    dictionaryPromise = getOfflineDictionaryFile().then(async (file) => {
      if (!file) throw new Error("离线词典文件不存在，请在扩展设置中重新选择 MDX 文件");
      return Mdict.build(file);
    }).catch((error) => {
      dictionaryPromise = undefined;
      throw error;
    });
  }
  return dictionaryPromise;
}

async function lookupWord(word: string): Promise<LookupResult> {
  const normalized = normalizeDictionaryWord(word);
  if (!normalized) return { word, suggestions: [], error: "无法识别查询单词" };
  try {
    const dictionary = await getDictionary();
    const candidates = await dictionary.getWordList(normalized);
    const { exact, suggestions } = selectDictionaryCandidates(normalized, candidates);
    if (!exact) return { word: normalized, suggestions };
    const definition = await dictionary.getDefinition(exact.offset);
    const css = await loadDictionaryCss(dictionary, definition, await getCustomDictionaryCss());
    const audio = await prepareDictionaryAudio(sanitizeDictionaryHtml(definition), await getResourceDictionaries());
    return {
      word: exact.word,
      definition: audio.html,
      css,
      suggestions,
      audioUrls: audio.urls,
      missingAudio: audio.missing
    };
  } catch (error) {
    return {
      word: normalized,
      suggestions: [],
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

const ENTRY_BASE_CSS = `
  html, body { box-sizing: border-box; min-width: 0; margin: 0; padding: 0; background: #fff; color: #24262d;
    font: 15px/1.7 system-ui, -apple-system, "Segoe UI", sans-serif; overflow-wrap: anywhere; }
  *, *::before, *::after { box-sizing: inherit; }
  body { padding: 16px; }
  h1, h2, h3 { margin: .65em 0 .35em; line-height: 1.3; }
  p { margin: .55em 0; }
  ul, ol { padding-left: 1.5em; }
  table { max-width: 100%; border-collapse: collapse; }
  td, th { padding: 5px; border: 1px solid #d7d9df; }
  a { color: #5b45c8; cursor: pointer; text-decoration: none; }
  img, audio, video { display: none !important; }
`;

const ENTRY_LAYOUT_CSS = `
  html, body { width: 100% !important; min-height: 0 !important; height: auto !important; overflow: visible !important; }
`;

function DictionaryDefinition({ html, css, onSearch, onPlaybackError }: {
  html: string;
  css?: string;
  onSearch: (word: string) => void;
  onPlaybackError: (message: string) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const onSearchRef = useRef(onSearch);
  const onPlaybackErrorRef = useRef(onPlaybackError);
  onSearchRef.current = onSearch;
  onPlaybackErrorRef.current = onPlaybackError;

  useEffect(() => {
    const iframe = frame.current;
    if (!iframe) return;
    let observer: ResizeObserver | undefined;
    let resizeFrame: number | undefined;
    const render = () => {
      const documentValue = iframe.contentDocument;
      if (!documentValue) return;
      const style = documentValue.createElement("style");
      style.textContent = `${ENTRY_BASE_CSS}\n${css ?? ""}\n${ENTRY_LAYOUT_CSS}`;
      documentValue.head.replaceChildren(style);
      documentValue.body.innerHTML = html;
      const scheduleResize = () => {
        if (resizeFrame !== undefined) return;
        resizeFrame = window.requestAnimationFrame(() => {
          resizeFrame = undefined;
          const body = documentValue.body;
          const height = `${Math.max(120, body.offsetHeight, body.scrollHeight)}px`;
          if (iframe.style.height !== height) iframe.style.height = height;
        });
      };
      const click = (event: Event) => {
        const sound = (event.target as Element | null)?.closest<HTMLElement>("[data-sound]");
        if (sound) {
          event.preventDefault();
          const audioUrl = sound.dataset.audioUrl;
          if (!audioUrl) {
            onPlaybackErrorRef.current("未找到该发音资源，请在扩展设置中选择与 MDX 配套的 MDD 文件。");
            return;
          }
          activeAudio?.pause();
          activeAudio = new Audio(audioUrl);
          void activeAudio.play().catch(() => onPlaybackErrorRef.current("音频播放失败，该格式可能不受浏览器支持。"));
          return;
        }
        const link = (event.target as Element | null)?.closest<HTMLElement>("[data-entry]");
        const entry = link?.dataset.entry;
        if (entry) { event.preventDefault(); onSearchRef.current(entry); }
      };
      documentValue.addEventListener("click", click);
      observer = new ResizeObserver(scheduleResize);
      observer.observe(documentValue.body, { box: "border-box" });
      scheduleResize();
    };
    iframe.addEventListener("load", render, { once: true });
    iframe.srcdoc = "<!doctype html><html><head></head><body></body></html>";
    return () => {
      iframe.removeEventListener("load", render);
      observer?.disconnect();
      if (resizeFrame !== undefined) window.cancelAnimationFrame(resizeFrame);
    };
  }, [html, css]);
  return <iframe className="definition" ref={frame} title={t("离线词典释义")} sandbox="allow-same-origin" />;
}

function App() {
  useI18n();
  const [activeTab, setActiveTab] = useState<SidebarTab>(EMBEDDED && !LOOKUP_POPUP ? "subtitles" : "dictionary");
  const [hostReady, setHostReady] = useState(!LOOKUP_POPUP);
  const [autoReturnSeconds, setAutoReturnSeconds] = useState(0);
  const [playing, setPlaying] = useState(false);
  const shortcutsRef = useRef(DEFAULT_SETTINGS.shortcuts);
  const [transcript, setTranscript] = useState<TranscriptPanelSnapshot>();
  const transcriptRef = useRef<TranscriptPanelSnapshot | undefined>(undefined);
  transcriptRef.current = transcript;
  const [transcriptAutoFollow, setTranscriptAutoFollow] = useState(true);
  const [result, setResult] = useState<LookupResult>();
  const [lookup, setLookup] = useState<{ word: string; recordId?: string; owner?: LearningOwner; sourceLanguage?: string; guestLookupDay?: string }>();
  const [lookupSyncDismissedDay, setLookupSyncDismissedDay] = useState<string | null>();
  const [onlineProviders, setOnlineProviders] = useState<OnlineDictionary[]>(DEFAULT_SETTINGS.onlineDictionaries);
  const [customDictionaries, setCustomDictionaries] = useState<ExtensionSettings["customDictionaries"]>([]);
  const [lookupLanguage, setLookupLanguage] = useState(DEFAULT_SETTINGS.targetLanguage);
  const lookupLanguageRef = useRef(lookupLanguage);
  lookupLanguageRef.current = lookupLanguage;
  const [offlineConfigured, setOfflineConfigured] = useState(false);
  const [offlineRevision, setOfflineRevision] = useState(0);
  const wordNetController = useRef<AbortController | undefined>(undefined);
  const [playbackError, setPlaybackError] = useState("");
  const [savedTranslation, setSavedTranslation] = useState(false);
  const [analysisSentence, setAnalysisSentence] = useState("");
  const [analysisText, setAnalysisText] = useState("");
  const [analysisLanguage, setAnalysisLanguage] = useState<string>();
  const [analysisStatus, setAnalysisStatus] = useState<"streaming" | "done" | "error">("streaming");
  const [analysisError, setAnalysisError] = useState("");
  const [analysisAction, setAnalysisAction] = useState<{reason?: string; actionUrl?: string}>({});
  const [copyStatus, setCopyStatus] = useState("复制到笔记");
  const [studyFeedback, setStudyFeedback] = useState<{ videoId: string; text: string; error?: boolean }>();
  const ownerRef = useRef<LearningOwner | undefined>(undefined);
  const [owner, setOwner] = useState<LearningOwner>();
  const [syncStatus, setSyncStatus] = useState<SyncStatus>();
  const [checkingOwner, setCheckingOwner] = useState(true);
  const [history, setHistory] = useState<SidebarHistoryEntry[]>([]);
  const [historyClock, setHistoryClock] = useState(Date.now());
  useEffect(() => { const timer = window.setInterval(() => setHistoryClock(Date.now()), 60000); return () => window.clearInterval(timer); }, []);
  const [historyRetentionDays, setHistoryRetentionDays] = useState(DEFAULT_HISTORY_RETENTION_DAYS);
  const analysisController = useRef<AbortController | undefined>(undefined);
  const upstreamText = useRef("");
  const historyRetentionDaysRef = useRef(DEFAULT_HISTORY_RETENTION_DAYS);

  function applyOwner(next: LearningOwner | undefined) {
    if (ownerRef.current === next) return;
    const previous = ownerRef.current;
    ownerRef.current = next;
    setOwner(next);
    setHistory([]);
    setLookup(current => current?.owner === next ? current : undefined);
    setSyncStatus(current => current?.owner === next ? current : undefined);
    if (previous === undefined) return;
    wordNetController.current?.abort();
    stopAnalysisStream();
    upstreamText.current = "";
    setResult(undefined);
    setPlaybackError("");
    setAnalysisSentence("");
    setAnalysisText("");
    setAnalysisError("");
    setAnalysisAction({});
    setSavedTranslation(false);
    setStudyFeedback(undefined);
  }

  useEffect(() => {
    let active = true;
    let changed = false;
    function onDismissalChange(changes: Record<string, chrome.storage.StorageChange>, area: string) {
      const change = changes[LOOKUP_SYNC_DISMISSED_DAY_KEY];
      if (area !== "local" || !change) return;
      changed = true;
      setLookupSyncDismissedDay(typeof change.newValue === "string" ? change.newValue : null);
    }
    chrome.storage.onChanged.addListener(onDismissalChange);
    void chrome.storage.local.get(LOOKUP_SYNC_DISMISSED_DAY_KEY).then(stored => {
      if (!active || changed) return;
      const day = stored[LOOKUP_SYNC_DISMISSED_DAY_KEY];
      setLookupSyncDismissedDay(typeof day === "string" ? day : null);
    }).catch(() => undefined);
    return () => {
      active = false;
      chrome.storage.onChanged.removeListener(onDismissalChange);
    };
  }, []);

  useEffect(() => {
    let active = true;
    let version = 0;
    const refresh = () => {
      const request = ++version;
      void sendMessage<SyncStatus>({ type: "LEARNING_SYNC_STATUS" }).then(status => {
        if (!active || request !== version) return;
        applyOwner(status.owner);
        setSyncStatus(status);
        setCheckingOwner(false);
      }).catch(() => {
        if (!active || request !== version) return;
        applyOwner(undefined);
        setSyncStatus({ connected: false, pending: 0, error: "暂时无法连接 Tubitle，请稍后重试" });
        setCheckingOwner(false);
      });
    };
    const onOwnerChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      const change = changes[LEARNING_OWNER_KEY];
      if (area !== "local" || !change || change.oldValue === change.newValue) return;
      applyOwner(change.newValue as LearningOwner | undefined);
      refresh();
    };
    function recheckVisibleOwner() {
      if (document.visibilityState !== "visible") return;
      setCheckingOwner(true);
      refresh();
    }
    chrome.storage.onChanged.addListener(onOwnerChange);
    refresh();
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener("focus", recheckVisibleOwner);
    document.addEventListener("visibilitychange", recheckVisibleOwner);
    return () => {
      active = false;
      chrome.storage.onChanged.removeListener(onOwnerChange);
      window.clearInterval(timer);
      window.removeEventListener("focus", recheckVisibleOwner);
      document.removeEventListener("visibilitychange", recheckVisibleOwner);
    };
  }, []);

  useEffect(() => {
    if (!EMBEDDED || !hostReady) return;
    const listener = (event: MessageEvent<TranscriptPanelHostMessage>) => {
      if (event.source !== window.parent || event.origin !== YOUTUBE_ORIGIN) return;
      const message = event.data;
      if (message?.source !== "tubitle-host") return;
      if (LOOKUP_POPUP && message.type !== "LOOKUP_WORD") return;
      if (message.type === "TRANSCRIPT_STATE") {
        transcriptRef.current = message.state;
        setTranscript(message.state);
      } else if (message.type === "PANEL_PLAYBACK") {
        setPlaying(message.playing);
      } else if (message.type === "TRANSCRIPT_ACTIVE") {
        setTranscript((current) => current ? {
          ...current,
          activeIndex: message.activeIndex,
          currentTimeMs: message.currentTimeMs,
          durationMs: message.durationMs
        } : current);
      } else if (message.type === "TRANSCRIPT_TRANSLATION") {
        setTranscript((current) => current ? {
          ...current,
          sentences: current.sentences.map((sentence) => sentence.id === message.sentenceId
            ? { ...sentence, translation: message.translation, translationError: message.error, aiTranslation: message.aiTranslation }
            : sentence)
        } : current);
      } else if (message.type === "STUDY_TRANSLATION") {
        const { videoId, sentence, translation, error, owner } = message;
        if (ownerRef.current !== owner) return;
        if (!translation) {
          setStudyFeedback({ videoId, text: error || "这句没有可保存的译文", error: true });
          return;
        }
        void recordTranslationHistory({
          videoId, videoTitle: transcriptRef.current?.videoTitle, sentence: sentence.text, startMs: sentence.startMs, result: translation
        }, historyRetentionDaysRef.current, owner).then(() => {
          if (ownerRef.current !== owner) return;
          setStudyFeedback({ videoId, text: `${formatCaptionTime(sentence.startMs)} 的译文已加入 PDF 旁批` });
        }).catch(() => {
          if (ownerRef.current === owner) setStudyFeedback({ videoId, text: "无法保存句子译文", error: true });
        });
      } else if (message.type === "LOOKUP_WORD") {
        void search(message.word, true, message.subtitle);
      } else if (message.type === "OPEN_PANEL_TAB") {
        setActiveTab(message.tab);
      }
    };
    window.addEventListener("message", listener);
    postToHost({ source: "tubitle-panel", type: "PANEL_READY" });
    return () => window.removeEventListener("message", listener);
  }, [hostReady]);

  useEffect(() => {
    if (!EMBEDDED || LOOKUP_POPUP) return;
    function forwardShortcut(event: KeyboardEvent) {
      const shortcut = playbackShortcutFromEvent(event);
      if (!shortcut || !Object.values(shortcutsRef.current).some((binding) => shortcutsMatch(shortcut, binding))) return;
      event.preventDefault();
      event.stopPropagation();
      postToHost({ source: "tubitle-panel", type: "PLAYBACK_SHORTCUT", shortcut });
    }
    window.addEventListener("keydown", forwardShortcut, true);
    return () => window.removeEventListener("keydown", forwardShortcut, true);
  }, []);

  useEffect(() => {
    return startPanelAutoReturn({
      embedded: EMBEDDED, playing, tab: activeTab, seconds: autoReturnSeconds, analysisStatus
    }, () => {
      setActiveTab((current) => current === activeTab ? "subtitles" : current);
    });
  }, [activeTab, autoReturnSeconds, playing, transcript?.videoId, activeTab === "analysis" ? analysisStatus : undefined, activeTab === "analysis" ? analysisSentence : undefined]);

  function stopAnalysisStream() {
    analysisController.current?.abort();
    analysisController.current = undefined;
  }

  function analyze(query: AnalysisQuery, owner: LearningOwner) {
    stopAnalysisStream();
    setActiveTab("analysis");
    setSavedTranslation(false);
    setAnalysisSentence(query.sentence);
    setAnalysisText("");
    setAnalysisError("");
    setAnalysisAction({});
    setAnalysisStatus("streaming");
    setCopyStatus("复制到笔记");
    upstreamText.current = "";
    const analysisSourceLanguage = query.sourceLanguage || (query.videoId === transcriptRef.current?.videoId ? transcriptRef.current?.sourceLanguage : undefined);
    const analysisTargetLanguage = query.targetLanguage || lookupLanguageRef.current;
    setAnalysisLanguage(analysisTargetLanguage);
    const controller = new AbortController();
    analysisController.current = controller;
    void streamSentenceAnalysis(
      { owner, sentence: query.sentence, requestId: query.requestId, targetLanguage: analysisTargetLanguage, videoId: query.videoId, videoTitle: query.videoTitle },
      (delta) => {
        if (controller.signal.aborted || analysisController.current !== controller) return;
        setAnalysisText((current) => current + delta);
        upstreamText.current += delta;
      },
      controller.signal
    ).then(() => {
      if (analysisController.current !== controller) return;
      setAnalysisStatus("done");
      if (owner) void sendMessage({ type: "LEARNING_SYNC_ENQUEUE", owner, record: {
        clientRecordId: `analysis-${query.requestId}`, kind: "sentence", text: query.sentence,
        sourceLanguage: analysisSourceLanguage || undefined, targetLanguage: analysisTargetLanguage,
        analysis: upstreamText.current, videoId: query.videoId || "", videoTitle: query.videoTitle,
        ...learningPlaybackPosition(query.startMs, query.endMs)
      } }).catch(() => undefined);
      void recordAnalysisHistory({ ...query, targetLanguage: analysisTargetLanguage }, upstreamText.current, historyRetentionDaysRef.current, owner).catch(() => undefined);
    }).catch((error: unknown) => {
      if (controller.signal.aborted || analysisController.current !== controller) return;
      setAnalysisAction(error instanceof Error ? error as Error & {reason?: string; actionUrl?: string} : {});
      setAnalysisError(error instanceof Error ? error.message : String(error));
      setAnalysisStatus("error");
    });
  }

  async function search(input: string, saveToHistory = true, subtitle?: SubtitleLookupSource) {
    const word = normalizeDictionaryText(input);
    if (!word) return;
    wordNetController.current?.abort();
    const controller = new AbortController();
    wordNetController.current = controller;
    setActiveTab("dictionary");
    setLookup(undefined);
    setPlaybackError("");
    setResult(undefined);

    const lookupSnapshot = transcriptRef.current;
    const lookupTargetLanguage = lookupLanguageRef.current;
    const lookupSentence = lookupSnapshot?.sentences[lookupSnapshot.activeIndex];
    const source = subtitle ?? {
      videoId: lookupSnapshot?.videoId,
      videoTitle: lookupSnapshot?.videoTitle,
      sourceLanguage: lookupSnapshot?.sourceLanguage,
      startMs: lookupSentence?.startMs ?? lookupSnapshot?.currentTimeMs,
      endMs: lookupSentence?.endMs,
      context: lookupSentence?.text,
      translation: lookupSentence?.translation
    };
    const owner = saveToHistory
      ? await sendMessage<LearningOwner>({ type: "GET_LEARNING_OWNER" }).catch(() => undefined)
      : ownerRef.current;
    if (controller.signal.aborted || (!saveToHistory && owner === undefined)) return;
    const entries = saveToHistory && owner !== undefined
      ? await recordDictionaryHistory(word, historyRetentionDaysRef.current, {
          videoId: source.videoId, videoTitle: source.videoTitle, startMs: source.startMs, endMs: source.endMs, context: source.context,
        }, owner).catch(() => [])
      : [];
    if (controller.signal.aborted) return;
    const entry = entries.find(item => item.type === "dictionary" && normalizeDictionaryWord(item.word) === normalizeDictionaryWord(word));
    setLookup({
      word, recordId: entry?.id, owner, sourceLanguage: source.sourceLanguage,
      guestLookupDay: saveToHistory && owner === null ? historyDateKey(Date.now()) : undefined,
    });
    if (saveToHistory && owner) {
      void sendMessage({ type: "LEARNING_SYNC_ENQUEUE", owner, record: {
        clientRecordId: entry?.id || crypto.randomUUID(), kind: "word", text: word,
        sourceLanguage: ((language) => language === "auto" ? undefined : language)(dictionaryLanguage(word, source.sourceLanguage)), targetLanguage: lookupTargetLanguage,
        context: source.context || "", note: source.translation ? `语境译文：${source.translation}` : "",
        videoId: source.videoId || "", videoTitle: source.videoTitle || "",
        ...learningPlaybackPosition(source.startMs, source.endMs)
      } }).catch(() => undefined);
    }
  }

  useEffect(() => {
    setResult(undefined);
    setPlaybackError("");
    if (!lookup || !offlineConfigured) return;
    let cancelled = false;
    void lookupWord(lookup.word).then((next) => {
      if (!cancelled) {
        setResult(next);

      }
      else for (const url of next.audioUrls ?? []) URL.revokeObjectURL(url);
    });
    return () => { cancelled = true; };
  }, [lookup, offlineConfigured, offlineRevision]);

  useEffect(() => () => wordNetController.current?.abort(), []);

  useEffect(() => () => {
    for (const url of result?.audioUrls ?? []) URL.revokeObjectURL(url);
  }, [result]);

  useEffect(() => () => stopAnalysisStream(), []);

  useEffect(() => {
    if (owner === undefined) return;
    const historyKey = sidebarHistoryKey(owner);
    const queryKey = analysisQueryKey(owner);
    let active = true;
    let historyChanged = false;
    let lastAnalysisRequestId: string | undefined;
    const canReceiveAnalysis = !LOOKUP_POPUP && (!EMBEDDED || Boolean(ANALYSIS_PANEL_ID));
    function receiveAnalysis(value: unknown, savedHistory: SidebarHistoryEntry[]) {
      if (!canReceiveAnalysis || owner === undefined || ownerRef.current !== owner) return;
      const query = analysisQueryForPanel(value as AnalysisQuery | undefined, ANALYSIS_PANEL_ID);
      if (!query || query.requestId === lastAnalysisRequestId) return;
      lastAnalysisRequestId = query.requestId;
      const saved = savedHistory.find((entry): entry is AnalysisHistoryEntry =>
        entry.type === "analysis" && entry.requestId === query.requestId
      );
      if (saved) openSavedAnalysis(saved);
      else analyze(query, owner);
    }
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local" || ownerRef.current !== owner) return;
      if (changes[historyKey]) {
        historyChanged = true;
        setHistory(parseSidebarHistory(changes[historyKey].newValue));
      }
      if (changes[queryKey]) receiveAnalysis(changes[queryKey].newValue, []);
    };
    chrome.storage.onChanged.addListener(listener);
    void chrome.storage.local.get([historyKey, queryKey]).then(stored => {
      if (!active || ownerRef.current !== owner) return;
      const saved = parseSidebarHistory(stored[historyKey]);
      if (!historyChanged) setHistory(saved);
      receiveAnalysis(stored[queryKey], saved);
    }).catch(() => undefined);
    return () => {
      active = false;
      chrome.storage.onChanged.removeListener(listener);
    };
  }, [owner]);

  useEffect(() => {
    void getSettings().then(settings => {
      shortcutsRef.current = settings.shortcuts;
      setOfflineConfigured(settings.offlineDictionary.configured);
      setOnlineProviders(settings.onlineDictionaries);
      setCustomDictionaries(settings.customDictionaries);
      setLookupLanguage(settings.targetLanguage);
      setAutoReturnSeconds(settings.autoReturnToSubtitlesSeconds);
      historyRetentionDaysRef.current = settings.historyRetentionDays;
      setHistoryRetentionDays(settings.historyRetentionDays);
      if (LOOKUP_POPUP) setHostReady(true);
    }).catch(() => {
      if (LOOKUP_POPUP) setHostReady(true);
    });
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local") return;
      if (changes.settings) {
        const previous = changes.settings.oldValue as ExtensionSettings | undefined;
        const next = changes.settings.newValue as ExtensionSettings | undefined;
        shortcutsRef.current = { ...DEFAULT_SETTINGS.shortcuts, ...next?.shortcuts };
        setAutoReturnSeconds(normalizeAutoReturnSeconds(next?.autoReturnToSubtitlesSeconds));
        setOfflineConfigured(Boolean(next?.offlineDictionary?.configured));
        setOnlineProviders(normalizeOnlineDictionaries(next?.onlineDictionaries));
        setCustomDictionaries(next?.customDictionaries ?? []);
        setLookupLanguage(next?.targetLanguage ?? DEFAULT_SETTINGS.targetLanguage);
        const nextHistoryRetentionDays = next?.historyRetentionDays ?? DEFAULT_HISTORY_RETENTION_DAYS;
        historyRetentionDaysRef.current = nextHistoryRetentionDays;
        setHistoryRetentionDays(nextHistoryRetentionDays);
        const mdxChanged = (
          previous?.offlineDictionary?.name !== next?.offlineDictionary?.name ||
          previous?.offlineDictionary?.lastModified !== next?.offlineDictionary?.lastModified ||
          previous?.offlineDictionary?.size !== next?.offlineDictionary?.size
        );
        if (mdxChanged) dictionaryPromise = undefined;
        const cssChanged = (
          previous?.offlineDictionaryCss?.name !== next?.offlineDictionaryCss?.name ||
          previous?.offlineDictionaryCss?.lastModified !== next?.offlineDictionaryCss?.lastModified ||
          previous?.offlineDictionaryCss?.size !== next?.offlineDictionaryCss?.size
        );
        if (cssChanged) dictionaryCssPromise = undefined;
        const resourcesChanged = (
          JSON.stringify(previous?.offlineDictionaryResources?.files ?? []) !==
          JSON.stringify(next?.offlineDictionaryResources?.files ?? [])
        );
        if (resourcesChanged) resourceDictionariesPromise = undefined;
        if (mdxChanged || cssChanged || resourcesChanged) setOfflineRevision((revision) => revision + 1);
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, []);

  async function copyAnalysis() {
    if (!analysisSentence.trim()) return;
    try {
      await copyAnalysisToClipboard(analysisSentence, analysisText, { language: analysisLanguage, plain: savedTranslation });
      setCopyStatus("已复制 ✓");
    } catch {
      setCopyStatus("复制失败");
    }
    window.setTimeout(() => setCopyStatus("复制到笔记"), 1200);
  }

  function openSavedAnalysis(entry: Exclude<SidebarHistoryEntry, { type: "dictionary" }>) {
    stopAnalysisStream();
    upstreamText.current = entry.result;
    setActiveTab("analysis");
    setSavedTranslation(entry.type === "translation");
    setAnalysisSentence(entry.sentence);
    setAnalysisText(entry.result);
    setAnalysisLanguage(entry.type === "analysis" ? entry.targetLanguage : undefined);
    setAnalysisError("");
    setAnalysisAction({});
    setAnalysisStatus("done");
    setCopyStatus("复制到笔记");
  }

  async function clearHistory() {
    if (owner === undefined) return;
    if (await sendMessage<LearningOwner>({ type: "GET_LEARNING_OWNER" }) === owner) await clearSidebarHistory(owner);
  }

  async function deleteHistory(id: string) {
    if (owner === undefined) return;
    if (await sendMessage<LearningOwner>({ type: "GET_LEARNING_OWNER" }) === owner) await deleteSidebarHistory(id, owner);
  }

  const today = historyDateKey(Date.now());
  const showLookupSyncReminder = activeTab === "dictionary" && owner === null && lookup?.guestLookupDay === today
    && lookupSyncDismissedDay !== undefined && lookupSyncDismissedDay !== today;

  function dismissLookupSyncReminder() {
    setLookupSyncDismissedDay(today);
    void chrome.storage.local.set({ [LOOKUP_SYNC_DISMISSED_DAY_KEY]: today }).catch(() => undefined);
  }

  const tabs = <>
    <header className="panel-header">
      {LOOKUP_POPUP ? <strong className="side-tabs popup-dictionary-title">{t("查词")}</strong>
        : <SidebarTabs activeTab={activeTab} onSelect={setActiveTab} />}
      {EMBEDDED && <div className="panel-actions">
        {!LOOKUP_POPUP && <LearningLibraryLink />}
        <button type="button" className="subtitle-icon" aria-label={t("完整设置")} title={t("完整设置")} onClick={() => void chrome.runtime.openOptionsPage()}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M10 3h4l.6 2.4 1.7 1 2.4-.7 2 3.5-1.8 1.7v2.2l1.8 1.7-2 3.5-2.4-.7-1.7 1-.6 2.4h-4l-.6-2.4-1.7-1-2.4.7-2-3.5 1.8-1.7v-2.2L3.3 9.2l2-3.5 2.4.7 1.7-1L10 3Z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </button>
        <button type="button" className="subtitle-icon" aria-label={t("收起学习面板")} title={t("收起学习面板")} onClick={() => postToHost({ source: "tubitle-panel", type: "COLLAPSE_PANEL" })}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={LOOKUP_POPUP ? "m6 6 12 12M18 6 6 18" : "m6 15 6-6 6 6"} />
          </svg>
        </button>
      </div>}
    </header>
    <LearningSyncStatusView
      status={syncStatus}
      checkingOwner={checkingOwner}
      loginNotice={analysisAction.reason === "LOGIN_REQUIRED" ? analysisError : undefined}
      dismissLookupReminder={showLookupSyncReminder ? dismissLookupSyncReminder : undefined}
    />
  </>;

  if (activeTab === "subtitles") {
    return (
      <div className="sidepanel-shell embedded-shell">
        {tabs}
        <TranscriptPage
          snapshot={transcript}
          autoFollow={transcriptAutoFollow}
          onAutoFollowChange={setTranscriptAutoFollow}
          studyFeedback={studyFeedback?.videoId === transcript?.videoId ? studyFeedback : undefined}
          visible
        />
      </div>
    );
  }

  if (activeTab === "analysis") {
    const [beforeWand, afterWand] = t("在 YouTube 字幕中点击{0}，即可在这里查看解析。", "{0}").split("{0}");
    return (
      <div className="sidepanel-shell">
        {tabs}
        <TranscriptPage
          snapshot={transcript}
          autoFollow={transcriptAutoFollow}
          onAutoFollowChange={setTranscriptAutoFollow}
          visible={false}
        />
        <main className="analysis-page" id="analysis-panel" role="tabpanel" aria-labelledby="analysis-tab">
        {checkingOwner ? null : analysisSentence.trim() ? <>
        {savedTranslation && <header className="analysis-header"><h1>{t("句子译文")}</h1></header>}
        <section className="analysis-original">
          <div className="analysis-header">
            <span className="analysis-label">{t("原句")}</span>
            <button type="button" onClick={() => void copyAnalysis()}>{t(copyStatus)}</button>
          </div>
          <p dir="auto">{analysisSentence}</p>
        </section>
        <section className="analysis-output">
          {analysisText ? <AnalysisText value={analysisText} language={analysisLanguage} plain={savedTranslation} /> : <div className="analysis-waiting">{analysisStatus === "streaming" ? t("正在获取解析…") : t("未生成解析")}</div>}
          {analysisStatus === "streaming" && <span className="typewriter-cursor" aria-hidden="true" />}
        </section>
        {analysisError && analysisAction.reason !== "LOGIN_REQUIRED" && <div className="analysis-stream-error">{t(analysisError)}
          {analysisAction.reason === "INSUFFICIENT_CREDITS" && analysisAction.actionUrl && <button type="button" onClick={() => void chrome.tabs.create({ url: analysisAction.actionUrl })}>{t("查看积分")}</button>}
          {analysisAction.reason === "QUOTA_EXHAUSTED" && analysisAction.actionUrl && <button type="button" onClick={() => void chrome.tabs.create({ url: analysisAction.actionUrl })}>{t("查看 / 升级套餐")}</button>}
        </div>}
        <div className={`analysis-progress ${analysisStatus}`} hidden={analysisAction.reason === "LOGIN_REQUIRED"}>
          {analysisStatus === "streaming" ? (analysisText ? t("大模型正在生成，内容会实时显示…") : t("正在获取解析…")) : analysisStatus === "done" ? t("解析完成") : t("解析未完整完成")}
        </div>
        </> : <div className="status">
          {beforeWand}<span className="analysis-wand" role="img" aria-label={t("AI 解析本句")}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{WAND_PATHS.map(path => <path key={path} d={path} />)}</svg>
          </span>{afterWand}
        </div>}
        </main>
      </div>
    );
  }

  if (activeTab === "history") {
    const visibleHistory = checkingOwner ? [] : filterRecentHistory(history, historyRetentionDays, historyClock);
    return (
      <div className="sidepanel-shell">
        {tabs}
        <TranscriptPage
          snapshot={transcript}
          autoFollow={transcriptAutoFollow}
          onAutoFollowChange={setTranscriptAutoFollow}
          visible={false}
        />
        <main className="history-page" id="history-panel" role="tabpanel" aria-labelledby="history-tab">
          <header className="history-header">
            <div><h1>{t("历史记录")}</h1></div>
            {visibleHistory.length > 0 && <HistoryDeleteButton clearAll label={t("清空")} onDelete={() => clearHistory().catch(() => setPlaybackError("删除失败，请重试"))} />}
          </header>
          {playbackError && <p className="error" role="alert">{t(playbackError)}</p>}
          {checkingOwner ? null : visibleHistory.length > 0 ? (
            <div className="history-tree">
              {groupHistoryByDate(visibleHistory).map((group, dateIndex) => (
                <details className="history-date" key={group.date} open={dateIndex === 0}>
                  <summary><span>{group.date}</span><small>{t("记录数：{0}", group.entries.length)}</small></summary>
                  <div className="history-date-branches">
                    {(["dictionary", "analysis", "translation"] as const).map((kind) => {
                      const entries = group.entries.filter((entry) => entry.type === kind);
                      const label = kind === "dictionary" ? "查词" : kind === "analysis" ? "句子分析" : "句子翻译";
                      return entries.length ? <details className="history-category" key={kind} open>
                        <summary>{t(label)}<small>{entries.length}</small></summary>
                        <div className="history-list">
                          {entries.map((entry) => {
                            const target = historyVideoTarget(entry);
                            return <article className="history-item history-tree-item" key={entry.id}>
                              <button type="button" className="history-jump" onClick={() => entry.type === "dictionary" ? void search(entry.word, false) : openSavedAnalysis(entry)} title={entry.type === "dictionary" ? t("查看查词记录") : t("查看句子记录")}>
                                <span className="history-content"><strong>{entry.type === "dictionary" ? entry.word : entry.sentence}</strong>
                                  {entry.type !== "dictionary" && <small>{analysisPreview(entry.result)}</small>}
                                  <small>{target ? `${entry.videoTitle || t("原视频")} · ${formatCaptionTime(target.startMs)}` : t("无视频位置")}</small>
                                </span>
                              </button>
                              <div className="history-record-actions">
                                <time dateTime={new Date(entry.createdAt).toISOString()}>{formatHistoryTime(entry.createdAt)}</time>
                                <HistoryDeleteButton label={t("删除记录：{0}", entry.type === "dictionary" ? entry.word : entry.sentence)} onDelete={() => deleteHistory(entry.id).catch(() => setPlaybackError("删除失败，请重试"))} />
                              </div>
                            </article>;
                          })}
                        </div>
                      </details> : null;
                    })}
                  </div>
                </details>
              ))}
            </div>
          ) : <div className="status empty">{t("暂无历史记录。查词、保存译文或完成语句分析后会显示在这里。")}</div>}
        </main>
      </div>
    );
  }

  return (
    <div className="sidepanel-shell">
      {tabs}
      <TranscriptPage
        snapshot={transcript}
        autoFollow={transcriptAutoFollow}
        onAutoFollowChange={setTranscriptAutoFollow}
        visible={false}
      />
      <main
        className="page dictionary-page"
        id="dictionary-panel"
        role={LOOKUP_POPUP ? undefined : "tabpanel"}
        aria-labelledby={LOOKUP_POPUP ? undefined : "dictionary-tab"}
      >
        {checkingOwner ? null : lookup ? (
          <>
            <div className="dictionary-heading">
              <DictionaryHeadword key={lookup.word} word={lookup.word} language={lookup.sourceLanguage} />
              {lookupLanguage === "en" && <a className="dictionary-link" href={`https://www.ldoceonline.com/search/?${new URLSearchParams({ q: lookup.word })}`}
                target="_blank" rel="noopener noreferrer">{t("在朗文查看")}<span aria-hidden="true">↗</span></a>}
            </div>
            {offlineConfigured && (
              <section className="dictionary-source" aria-labelledby="offline-heading">
                <h2 id="offline-heading">{t("离线词典")}</h2>
                {playbackError && <div className="audio-error">{t(playbackError)}</div>}
                {!result ? <div className="status">{t("正在查询离线词典…")}</div>
                  : result.error ? <div className="status error">{t(result.error)}</div>
                  : result.definition ? (
                    <DictionaryDefinition
                      html={result.definition}
                      css={result.css}
                      onSearch={(entry) => void search(entry)}
                      onPlaybackError={setPlaybackError}
                    />
                  ) : <div className="status empty">{t("离线词典中没有找到完全匹配的词条。")}</div>}
              </section>
            )}
            <OnlineDictionaries word={lookup.word} language={dictionaryLanguage(lookup.word, transcript?.sourceLanguage)} targetLanguage={lookupLanguage} providers={onlineProviders} customDictionaries={customDictionaries} offlineConfigured={offlineConfigured} historyDays={historyRetentionDays} recordId={lookup.recordId} owner={lookup.owner} />
            {offlineConfigured && !!result?.suggestions.length && (
              <div className="suggestions"><div className="brand">{t("相关词条")}</div>{result.suggestions.map((word) => (
                <button type="button" key={word} onClick={() => void search(word)}>{word}</button>
              ))}</div>
            )}
          </>
        ) : <div className="status">{t("在 YouTube 字幕中双击词语，即可在这里查询。")}</div>}
      </main>
    </div>
  );
}

function SidebarTabs({ activeTab, onSelect }: {
  activeTab: SidebarTab;
  onSelect: (tab: SidebarTab) => void;
}) {
  return (
    <nav className="side-tabs" role="tablist" aria-label={t("学习工具")}>
      <button
        type="button"
        className={`side-tab${activeTab === "subtitles" ? " active" : ""}`}
        id="subtitles-tab"
        role="tab"
        aria-selected={activeTab === "subtitles"}
        aria-controls="subtitles-panel"
        onClick={() => onSelect("subtitles")}
      >{t("字幕")}</button>
      <button
        type="button"
        className={`side-tab${activeTab === "dictionary" ? " active" : ""}`}
        id="dictionary-tab"
        role="tab"
        aria-selected={activeTab === "dictionary"}
        aria-controls="dictionary-panel"
        onClick={() => onSelect("dictionary")}
      >{t("查词")}</button>
      <button
        type="button"
        className={`side-tab${activeTab === "analysis" ? " active" : ""}`}
        id="analysis-tab"
        role="tab"
        aria-selected={activeTab === "analysis"}
        aria-controls="analysis-panel"
        onClick={() => onSelect("analysis")}
      >{t("语句分析")}</button>
      <button
        type="button"
        className={`side-tab${activeTab === "history" ? " active" : ""}`}
        id="history-tab"
        role="tab"
        aria-selected={activeTab === "history"}
        aria-controls="history-panel"
        onClick={() => onSelect("history")}
      >{t("历史")}</button>
    </nav>
  );
}

function TranscriptPage({ snapshot, autoFollow, onAutoFollowChange, studyFeedback, visible }: {
  snapshot?: TranscriptPanelSnapshot;
  autoFollow: boolean;
  onAutoFollowChange: (value: boolean) => void;
  studyFeedback?: { text: string; error?: boolean };
  visible: boolean;
}) {
  useI18n();
  const listRef = useRef<HTMLOListElement>(null);
  const scrollFrame = useRef<number | undefined>(undefined);
  const lastFollow = useRef<{ videoId: string; index: number } | undefined>(undefined);
  const activeIndex = snapshot?.activeIndex ?? -1;
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  async function exportPdf() {
    if (!snapshot?.sentences.length || exporting) return;
    setExportError("");
    setExporting(true);
    try {
      const userId = await sendMessage<string>({ type: "CHECK_TRANSCRIPT_PDF_ACCESS" });
      const requestId = crypto.randomUUID();
      const [{ downloadTranscriptPdf }, history] = await Promise.all([import("./shared/transcript-pdf"), getSidebarHistory(userId)]);
      await downloadTranscriptPdf(snapshot.videoTitle, buildTranscriptNotes(snapshot, history),
        () => sendMessage({ type: "CHARGE_TRANSCRIPT_PDF", userId, requestId, videoId: snapshot.videoId, videoTitle: snapshot.videoTitle }));
    } catch (error) {
      setExportError(t("无法下载字幕 PDF：{0}", t(error instanceof Error ? error.message : String(error))));
    } finally {
      setExporting(false);
    }
  }

  function requestVisibleTranslations() {
    if (!visible || (snapshot?.displayMode ?? "bilingual") !== "bilingual" || snapshot?.positionPending) return;
    const list = listRef.current;
    if (!list || !snapshot?.sentences.length) return;
    const bounds = list.getBoundingClientRect();
    const indexes = Array.from(list.querySelectorAll<HTMLElement>(".transcript-item"))
      .filter((item) => {
        const itemBounds = item.getBoundingClientRect();
        return itemBounds.bottom >= bounds.top - 160 && itemBounds.top <= bounds.bottom + 160;
      })
      .map((item) => Number(item.dataset.index))
      .filter((index) => Number.isInteger(index) && !snapshot.sentences[index]?.translationSkipped);
    if (indexes.length > 0) postToHost({ source: "tubitle-panel", type: "PREFETCH_CAPTIONS", indexes });
  }

  useEffect(() => {
    if (!snapshot || !visible || snapshot.positionPending) return;
    if (autoFollow && activeIndex >= 0) {
      const list = listRef.current;
      const item = list?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
      if (list && item) {
        const previous = lastFollow.current;
        const adjacent = previous?.videoId === snapshot.videoId && Math.abs(previous.index - activeIndex) === 1;
        const listTop = list.getBoundingClientRect().top + list.clientTop;
        const itemBounds = item.getBoundingClientRect();
        // Scroll only the list so playback cannot pull the YouTube page out of the comments.
        list.scrollTo({
          top: list.scrollTop + itemBounds.top - listTop + (itemBounds.height - list.clientHeight) / 2,
          behavior: adjacent ? "smooth" : "instant"
        });
        lastFollow.current = { videoId: snapshot.videoId, index: activeIndex };
      }
    }
    const frame = window.requestAnimationFrame(requestVisibleTranslations);
    return () => {
      window.cancelAnimationFrame(frame);
      if (scrollFrame.current !== undefined) {
        window.cancelAnimationFrame(scrollFrame.current);
        scrollFrame.current = undefined;
      }
    };
  }, [snapshot?.videoId, snapshot?.sentences.length, snapshot?.positionPending, activeIndex, autoFollow, visible, snapshot?.displayMode]);

  useEffect(() => () => {
    if (scrollFrame.current !== undefined) window.cancelAnimationFrame(scrollFrame.current);
  }, []);

  const progress = snapshot && snapshot.durationMs > 0
    ? Math.min(100, Math.max(0, snapshot.currentTimeMs / snapshot.durationMs * 100))
    : 0;

  return (
    <main
      className="transcript-page"
      id="subtitles-panel"
      role="tabpanel"
      aria-labelledby="subtitles-tab"
      hidden={!visible}
    >
      <header className="transcript-header">
        <div className="transcript-heading-copy">
          <h1 title={snapshot?.videoTitle || t("双语字幕")}>{snapshot?.videoTitle || t("双语字幕")}</h1>
        </div>
        <SubtitleToolbar
          ai={snapshot?.aiTranslation}
          onAiTranslation={() => postToHost({ source: "tubitle-panel", type: "TOGGLE_AI_SUBTITLES" })}
          mode={snapshot?.displayMode ?? "bilingual"}
          onModeChange={mode => postToHost({ source: "tubitle-panel", type: "SET_SUBTITLE_MODE", mode })}
          autoFollow={autoFollow} onAutoFollowChange={onAutoFollowChange}
          canExport={Boolean(snapshot && !snapshot.loading && !snapshot.error && snapshot.sentences.length)}
          exporting={exporting} onExport={() => void exportPdf()}
        />
      </header>
      <div className="transcript-progress" aria-label={t("视频播放进度")}>
        <time>{formatCaptionTime(snapshot?.currentTimeMs ?? 0)}</time>
        <div><span style={{ width: `${progress}%` }} /></div>
        <time>{formatCaptionTime(snapshot?.durationMs ?? 0)}</time>
      </div>
      {(exportError || studyFeedback) && (
        <div className={`transcript-feedback${exportError || studyFeedback?.error ? " error" : ""}`} role="status">
          {t(exportError || studyFeedback?.text || "")}
        </div>
      )}
      {snapshot?.displayMode === "bilingual" && snapshot.sentences.some(sentence => sentence.translationError && !sentence.translation) && (
        <div className="transcript-feedback error" role="status">
          {t("翻译暂时不可用")}{" "}
          <button type="button" className="translation-settings-action" onClick={() => {
            void sendMessage({ type: "OPEN_TRANSLATION_SETTINGS" }).catch(() => undefined);
          }}>{t("切换翻译引擎")}</button>
        </div>
      )}
      {snapshot?.displayMode === "hidden" ? null : snapshot?.loading ? (
        <div className="transcript-state">{t("正在读取当前视频字幕…")}</div>
      ) : snapshot?.error ? (
        <div className="transcript-state error">{t(snapshot.error)}</div>
      ) : snapshot?.sentences.length ? (
        <ol
          className="transcript-list"
          ref={listRef}
          onScroll={() => {
            if (scrollFrame.current !== undefined) window.cancelAnimationFrame(scrollFrame.current);
            scrollFrame.current = window.requestAnimationFrame(requestVisibleTranslations);
          }}
        >
          {snapshot.sentences.map((sentence, index) => (
            <TranscriptCueRow sentence={sentence} index={index} active={index === activeIndex} key={sentence.id} />
          ))}
        </ol>
      ) : (
        <div className="transcript-state">{t("打开一个带英文字幕的 YouTube 视频后，字幕会显示在这里。")}</div>
      )}
    </main>
  );
}

const TranscriptCueRow = memo(function TranscriptCueRow({ sentence, index, active }: {
  sentence: TranscriptPanelSnapshot["sentences"][number];
  index: number;
  active: boolean;
}) {
  useI18n();
  return (
    <li className={`transcript-item${active ? " active" : ""}`} data-index={index}>
      <button
        type="button"
        className="transcript-seek"
        aria-current={active ? "true" : undefined}
        onClick={() => postToHost({ source: "tubitle-panel", type: "SEEK_TO_CAPTION", index })}
      >
        <time>{formatCaptionTime(sentence.startMs)}</time>
        <span className="timeline-node" aria-hidden="true">{active ? "▶" : ""}</span>
        <span className="transcript-copy">
          <strong>{sentence.text}</strong>
          {!sentence.translationSkipped && <small className={sentence.translationError ? "translation-error" : ""} title={sentence.translationError ? t(sentence.translationError) : undefined}>
            {active && sentence.translation && sentence.aiTranslation &&
              <svg className="transcript-ai-mark" viewBox="0 0 24 24" role="img" aria-label={t("已应用 AI 智能翻译")}>
                <path d={AI_TRANSLATION_ICON_PATH} />
              </svg>}
            {sentence.translation || t(sentence.translationError ? "翻译暂时不可用" : "正在翻译…")}
          </small>}
        </span>
      </button>

    </li>
  );
});

function analysisPreview(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, 100);
}

function formatHistoryTime(createdAt: number): string {
  const date = new Date(createdAt);
  return date.toLocaleTimeString(getUiLanguage(), { hour: "2-digit", minute: "2-digit" });
}

initializeI18n(true);
createRoot(document.getElementById("root")!).render(<App />);
