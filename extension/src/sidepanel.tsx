import { SignInButton } from "./sign-in-button";
import { PanelError, PanelErrorOutlet, PanelErrors } from "./panel-errors";
import { HistoryPanel } from "./history-panel";
import { RecordsGuide, RECORDS_GUIDE_TEXT_ID, useRecordsGuide } from "./records-guide";
import { VoiceErrorNotice, VoicePanel, type VoiceNoticeKind } from "./voice-panel";
import { startPanelAutoReturn } from "./shared/panel-auto-return";
import { SubtitleToolbar } from "./subtitle-toolbar";
import { AI_TRANSLATION_ICON_PATH } from "./shared/ai-translation-icon";
import { DictionaryLookupResults, type DictionaryLookupConfig } from "./dictionary-lookup-results";
import { DictionaryHeadword } from "./dictionary-pronunciation";
import { AnalysisText } from "./analysis-text";
import { copyAnalysisToClipboard } from "./shared/analysis-copy";
import { dictionaryLanguage, normalizeOnlineDictionaries, type OnlineDictionary } from "./shared/online-dictionaries";
import { sourceLanguage } from "./shared/languages";
import { translateInChrome } from "./shared/chrome-translator";
import { isAiSubtitleBusy } from "./shared/ai-subtitles";
import { translateMissingWithAdaptiveConcurrency } from "./shared/pdf-background-translate";
import { deterministicPdfRequestId, transcriptPdfFingerprint } from "../../web/src/lib/pdf-request-id";
import { t, getUiLanguage, initializeI18n, knownUiMessage } from "./shared/i18n";
import { useI18n } from "./shared/use-i18n";
import { playbackShortcutFromEvent, shortcutsMatch } from "./content/shortcuts";
import { historyDateKey } from "./shared/history-retention";
import { LearningLibraryLink, LearningSyncStatusView } from "./learning-sync-indicator";
import { LEARNING_OWNER_KEY, TRANSCRIPT_PDF_SIGN_IN_REQUIRED, VOICE_SIGN_IN_REQUIRED, learningPageUrl, learningPlaybackPosition, type LearningOwner, type SyncStatus } from "./shared/learning-sync";
import { sendMessage } from "./shared/messaging";
import { memo, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { invalidateOfflineDictionary } from "./offline-dictionary-definition";
import type {
  ExtensionSettings,
  SubtitleLookupSource,
  TranscriptPanelFrameMessage,
  TranscriptPanelHostMessage,
  TranscriptPanelSnapshot,
  TranscriptPanelTab
} from "./shared/types";
import { normalizeDictionaryText, normalizeDictionaryWord } from "./shared/dictionary-lookup";
import {
  analysisQueryKey,
  analysisQueryForPanel,
  streamSentenceAnalysis,
  type AnalysisQuery
} from "./shared/analysis-stream";
import { DEFAULT_SETTINGS, getSettings, normalizeAutoReturnSeconds } from "./shared/settings";
import {
  deleteSidebarHistoryEntries,
  DEFAULT_HISTORY_RETENTION_DAYS,
  parseSidebarHistory,
  getSidebarHistory,
  recordAnalysisHistory,
  recordDictionaryHistory,
  recordTranslationHistory,
  sidebarHistoryKey,
  filterRecentHistory,
  type AnalysisHistoryEntry,
  type SidebarHistoryEntry
} from "./shared/sidebar-history";

import { buildTranscriptNotes, formatCaptionTime, type TranscriptNoteRow } from "./shared/transcript-notes";



type SidebarTab = TranscriptPanelTab;

const PANEL_PARAMS = new URLSearchParams(location.search);
const EMBEDDED_MODE = PANEL_PARAMS.get("embedded");
document.documentElement.toggleAttribute("data-youtube-panel", EMBEDDED_MODE === "1");
const EMBEDDED = EMBEDDED_MODE !== null;
const LOOKUP_POPUP = EMBEDDED_MODE === "lookup";
const ANALYSIS_PANEL_ID = PANEL_PARAMS.get("panelId") || undefined;
const YOUTUBE_ORIGIN = "https://www.youtube.com";
const HOST_ORIGIN = (() => {
  if (!LOOKUP_POPUP) return YOUTUBE_ORIGIN;
  const raw = PANEL_PARAMS.get("hostOrigin");
  if (!raw) return YOUTUBE_ORIGIN;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.origin : YOUTUBE_ORIGIN;
  } catch {
    return YOUTUBE_ORIGIN;
  }
})();
const LOOKUP_SYNC_DISMISSED_DAY_KEY = "lookupSyncReminderDismissedDay";

let voicePushToTalkActive = false;

function postToHost(message: TranscriptPanelFrameMessage): void {
  if (message.type === "VOICE_PLAYER_STATE") {
    voicePushToTalkActive = Boolean(message.visible && message.pushToTalk);
  }
  if (!EMBEDDED || window.parent === window) return;
  window.parent.postMessage(message, HOST_ORIGIN);
}

function App() {
  useI18n();
  const [activeTab, setActiveTab] = useState<SidebarTab>(EMBEDDED && !LOOKUP_POPUP ? "subtitles" : "dictionary");
  const dragPoint = useRef<{ x: number; y: number } | null>(null);
  const lookupMode = useRef<"dictionary" | "analysis">("dictionary");
  const [hostReady, setHostReady] = useState(!LOOKUP_POPUP);
  const [autoReturnSeconds, setAutoReturnSeconds] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [historyAudioPlaying, setHistoryAudioPlaying] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceNotices, setVoiceNotices] = useState<Partial<Record<VoiceNoticeKind, string>>>({});
  const [voiceSentence, setVoiceSentence] = useState<import("./shared/types").VoiceSentenceRequest>();
  const shortcutsRef = useRef(DEFAULT_SETTINGS.shortcuts);
  const [transcript, setTranscript] = useState<TranscriptPanelSnapshot>();
  const [pdfExportError, setPdfExportError] = useState("");
  const transcriptRef = useRef<TranscriptPanelSnapshot | undefined>(undefined);
  transcriptRef.current = transcript;
  const [transcriptAutoFollow, setTranscriptAutoFollow] = useState(true);
  const [lookup, setLookup] = useState<{
    word: string;
    recordId?: string;
    owner?: LearningOwner;
    sourceLanguage?: string;
    guestLookupDay?: string;
    pendingSave?: { source: Partial<SubtitleLookupSource>; targetLanguage: string };
  }>();
  const [popupSaveState, setPopupSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [lookupSyncDismissedDay, setLookupSyncDismissedDay] = useState<string | null>();
  const [onlineProviders, setOnlineProviders] = useState<OnlineDictionary[]>(DEFAULT_SETTINGS.onlineDictionaries);
  const [customDictionaries, setCustomDictionaries] = useState<ExtensionSettings["customDictionaries"]>([]);
  const [lookupLanguage, setLookupLanguage] = useState(DEFAULT_SETTINGS.targetLanguage);
  const lookupLanguageRef = useRef(lookupLanguage);
  lookupLanguageRef.current = lookupLanguage;
  const [offlineConfigured, setOfflineConfigured] = useState(false);
  const [offlineRevision, setOfflineRevision] = useState(0);
  const lookupController = useRef<AbortController | undefined>(undefined);
  const [savedTranslation, setSavedTranslation] = useState(false);
  const [analysisSentence, setAnalysisSentence] = useState("");
  const [analysisText, setAnalysisText] = useState("");
  const [analysisLanguage, setAnalysisLanguage] = useState<string>();
  const [analysisStatus, setAnalysisStatus] = useState<"streaming" | "done" | "error">("streaming");
  const [analysisError, setAnalysisError] = useState("");
  const [analysisAction, setAnalysisAction] = useState<string>();
  const [copyStatus, setCopyStatus] = useState("复制到笔记");
  const [copyFailed, setCopyFailed] = useState(false);
  const [studyFeedback, setStudyFeedback] = useState<{ videoId: string; text: string; error?: boolean }>();
  const ownerRef = useRef<LearningOwner | undefined>(undefined);
  const [owner, setOwner] = useState<LearningOwner>();
  const [newRecordOwner, setNewRecordOwner] = useState<LearningOwner>();
  const recordsGuide = useRecordsGuide(
    !LOOKUP_POPUP && owner !== undefined && owner === newRecordOwner &&
      (activeTab === "dictionary" || activeTab === "analysis")
      ? (EMBEDDED && owner ? "library" : "history")
      : undefined
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>();
  const [checkingOwner, setCheckingOwner] = useState(true);
  const [history, setHistory] = useState<SidebarHistoryEntry[]>([]);
  const [historyStartsWithSentences, setHistoryStartsWithSentences] = useState(false);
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
    if (next) setVoiceNotices(current => current.connection === VOICE_SIGN_IN_REQUIRED
      ? { ...current, connection: undefined }
      : current);
    setHistory([]);
    setLookup(current => current?.owner === next ? current : undefined);
    setSyncStatus(current => current?.owner === next ? current : undefined);
    if (previous === undefined) return;
    setNewRecordOwner(undefined);
    lookupController.current?.abort();
    stopAnalysisStream();
    upstreamText.current = "";
    setAnalysisSentence("");
    setAnalysisText("");
    setAnalysisError("");
    setCopyFailed(false);
    setAnalysisAction(undefined);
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
    chrome.storage?.onChanged?.addListener(onDismissalChange);
    void chrome.storage?.local?.get(LOOKUP_SYNC_DISMISSED_DAY_KEY).then(stored => {
      if (!active || changed) return;
      const day = stored[LOOKUP_SYNC_DISMISSED_DAY_KEY];
      setLookupSyncDismissedDay(typeof day === "string" ? day : null);
    }).catch(() => undefined);
    return () => {
      active = false;
      chrome.storage?.onChanged?.removeListener(onDismissalChange);
    };
  }, []);

  useEffect(() => {
    let active = true;
    let version = 0;
    const refresh = (cached = false) => {
      const request = ++version;
      void sendMessage<SyncStatus>({ type: "LEARNING_SYNC_STATUS", ...(cached ? { cached: true } : {}) }).then(status => {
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
      refresh(true);
    };
    function recheckVisibleOwner() {
      if (document.visibilityState !== "visible") return;
      setCheckingOwner(true);
      refresh();
    }
    chrome.storage?.onChanged?.addListener(onOwnerChange);
    refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      refresh(true);
    }, 60000);
    window.addEventListener("focus", recheckVisibleOwner);
    document.addEventListener("visibilitychange", recheckVisibleOwner);
    return () => {
      active = false;
      chrome.storage?.onChanged?.removeListener(onOwnerChange);
      window.clearInterval(timer);
      window.removeEventListener("focus", recheckVisibleOwner);
      document.removeEventListener("visibilitychange", recheckVisibleOwner);
    };
  }, []);

  useEffect(() => {
    if (!EMBEDDED || !hostReady) return;
    const listener = (event: MessageEvent<TranscriptPanelHostMessage>) => {
      if (event.source !== window.parent || event.origin !== HOST_ORIGIN) return;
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
        void search(message.word, message.subtitle);
      } else if (message.type === "OPEN_PANEL_TAB") {
        if (message.tab === "voice") return;
        openTab(message.tab);
      }
    };
    const openVoice = (message: import("./shared/types").ExtensionMessage, sender: chrome.runtime.MessageSender) => {
      if (LOOKUP_POPUP || message?.type !== "START_VOICE_FROM_CAPTION" ||
          message.panelId !== ANALYSIS_PANEL_ID || sender.id !== chrome.runtime?.id ||
          !sender.url?.startsWith(YOUTUBE_ORIGIN + "/")) return;
      setVoiceSentence(message.sentence);
      setActiveTab("voice");
    };
    const firefoxPanel = !LOOKUP_POPUP && ANALYSIS_PANEL_ID && chrome.runtime.getURL("").startsWith("moz-extension://");
    const voicePort = firefoxPanel ? chrome.runtime.connect({ name: "voice-caption-panel" }) : undefined;
    if (voicePort) {
      voicePort.onMessage.addListener((sentence: import("./shared/types").VoiceSentenceRequest) => {
        setVoiceSentence(sentence);
        setActiveTab("voice");
      });
    } else chrome.runtime?.onMessage?.addListener(openVoice);
    window.addEventListener("message", listener);
    postToHost({ source: "tubitle-panel", type: "PANEL_READY" });
    return () => {
      voicePort?.disconnect();
      chrome.runtime?.onMessage?.removeListener(openVoice);
      window.removeEventListener("message", listener);
    };
  }, [hostReady]);

  useEffect(() => {
    if (!EMBEDDED || LOOKUP_POPUP) return;
    function forwardShortcut(event: KeyboardEvent) {
      const shortcut = playbackShortcutFromEvent(event);
      if (!shortcut || !Object.values(shortcutsRef.current).some((binding) => shortcutsMatch(shortcut, binding))) return;
      if (voicePushToTalkActive && shortcut === "Space") return;
      event.preventDefault();
      event.stopPropagation();
      postToHost({ source: "tubitle-panel", type: "PLAYBACK_SHORTCUT", shortcut });
    }
    window.addEventListener("keydown", forwardShortcut, true);
    return () => window.removeEventListener("keydown", forwardShortcut, true);
  }, []);

  useEffect(() => {
    return startPanelAutoReturn({
      embedded: EMBEDDED, playing: playing && !historyAudioPlaying, tab: activeTab, seconds: autoReturnSeconds, analysisStatus, voiceBusy
    }, () => {
      setActiveTab((current) => current === activeTab ? "subtitles" : current);
    });
  }, [activeTab, autoReturnSeconds, playing, historyAudioPlaying, voiceBusy, transcript?.videoId, activeTab === "analysis" ? analysisStatus : undefined, activeTab === "analysis" ? analysisSentence : undefined]);

  function openTab(tab: SidebarTab) {
    if (tab === "dictionary" || tab === "analysis") lookupMode.current = tab;
    setActiveTab(tab);
  }

  function stopAnalysisStream() {
    analysisController.current?.abort();
    analysisController.current = undefined;
  }

  function analyze(query: AnalysisQuery, owner: LearningOwner) {
    stopAnalysisStream();
    openTab("analysis");
    setSavedTranslation(false);
    setAnalysisSentence(query.sentence);
    setAnalysisText("");
    setAnalysisError("");
    setCopyFailed(false);
    setAnalysisAction(undefined);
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
      void recordAnalysisHistory({ ...query, targetLanguage: analysisTargetLanguage }, upstreamText.current, historyRetentionDaysRef.current, owner)
        .then(entries => {
          if (analysisController.current === controller && entries.some(entry => entry.type === "analysis" && entry.requestId === query.requestId)) {
            setNewRecordOwner(owner);
          }
        }).catch(() => undefined);
    }).catch((error: unknown) => {
      if (controller.signal.aborted || analysisController.current !== controller) return;
      setAnalysisAction(error instanceof Error ? (error as Error & { reason?: string }).reason : undefined);
      setAnalysisError(knownUiMessage(error instanceof Error ? error.message : error, "AI 解析暂不可用，本次未扣除积分"));
      setAnalysisStatus("error");
    });
  }

  async function search(input: string, subtitle?: SubtitleLookupSource) {
    const word = normalizeDictionaryText(input);
    if (!word) return;
    lookupController.current?.abort();
    const controller = new AbortController();
    lookupController.current = controller;
    openTab("dictionary");
    setLookup(undefined);
    setPopupSaveState("idle");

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
      translation: lookupSentence?.translation,
      sourceType: undefined,
      sourceUrl: undefined,
      sourceLocator: undefined,
      contextParagraph: undefined,
    };
    const owner = await sendMessage<LearningOwner>({ type: "GET_LEARNING_OWNER" }).catch(() => undefined);
    if (controller.signal.aborted) return;

    if (LOOKUP_POPUP) {
      setLookup({
        word,
        owner,
        sourceLanguage: source.sourceLanguage,
        pendingSave: { source, targetLanguage: lookupTargetLanguage },
      });
      return;
    }

    const entries = owner !== undefined
      ? await recordDictionaryHistory(word, historyRetentionDaysRef.current, {
          videoId: source.videoId, videoTitle: source.videoTitle, startMs: source.startMs, endMs: source.endMs, context: source.context,
          sourceLanguage: source.sourceLanguage,
        }, owner).catch(() => [])
      : [];
    if (controller.signal.aborted) return;
    const entry = entries.find(item => item.type === "dictionary" && normalizeDictionaryWord(item.word) === normalizeDictionaryWord(word));
    if (entry) setNewRecordOwner(owner);
    setLookup({
      word, recordId: entry?.id, owner, sourceLanguage: source.sourceLanguage,
      guestLookupDay: owner === null ? historyDateKey(Date.now()) : undefined,
    });
    if (owner) {
      void sendMessage({ type: "LEARNING_SYNC_ENQUEUE", owner, record: {
        clientRecordId: entry?.id || crypto.randomUUID(), kind: "word", text: word,
        sourceLanguage: ((language) => language === "auto" ? undefined : language)(dictionaryLanguage(word, source.sourceLanguage)), targetLanguage: lookupTargetLanguage,
        context: source.context || "", note: source.translation ? `语境译文：${source.translation}` : "",
        videoId: source.videoId || "", videoTitle: source.videoTitle || "",
        ...(source.sourceType ? { sourceType: source.sourceType } : {}),
        ...(source.sourceUrl ? { sourceUrl: source.sourceUrl } : {}),
        ...(source.sourceLocator ? { sourceLocator: source.sourceLocator } : {}),
        ...(source.contextParagraph ? { contextParagraph: source.contextParagraph } : {}),
        ...learningPlaybackPosition(source.startMs, source.endMs)
      } }).catch(() => undefined);
    }
  }

  async function savePopupLookupToLibrary() {
    if (!LOOKUP_POPUP || !lookup?.owner || !lookup.pendingSave || popupSaveState !== "idle") return;
    setPopupSaveState("saving");
    const { source, targetLanguage } = lookup.pendingSave;
    const owner = lookup.owner;
    try {
      const entries = await recordDictionaryHistory(lookup.word, historyRetentionDaysRef.current, {
        videoId: source.videoId,
        videoTitle: source.videoTitle,
        startMs: source.startMs,
        endMs: source.endMs,
        context: source.context,
        sourceLanguage: source.sourceLanguage,
      }, owner).catch(() => []);
      const entry = entries.find(item => item.type === "dictionary" && normalizeDictionaryWord(item.word) === normalizeDictionaryWord(lookup.word));
      const clientRecordId = entry?.id || crypto.randomUUID();
      await sendMessage({
        type: "LEARNING_SYNC_ENQUEUE",
        owner,
        record: {
          clientRecordId,
          kind: "word",
          text: lookup.word,
          sourceLanguage: ((language) => language === "auto" ? undefined : language)(dictionaryLanguage(lookup.word, source.sourceLanguage)),
          targetLanguage,
          context: source.context || "",
          note: source.translation ? `语境译文：${source.translation}` : "",
          videoId: source.videoId || "",
          videoTitle: source.videoTitle || "",
          ...(source.sourceType ? { sourceType: source.sourceType } : {}),
          ...(source.sourceUrl ? { sourceUrl: source.sourceUrl } : {}),
          ...(source.sourceLocator ? { sourceLocator: source.sourceLocator } : {}),
          ...(source.contextParagraph ? { contextParagraph: source.contextParagraph } : {}),
          ...learningPlaybackPosition(source.startMs, source.endMs),
        },
      });
      setLookup((current) => current && current.word === lookup.word ? { ...current, recordId: clientRecordId } : current);
      setPopupSaveState("saved");
    } catch {
      setPopupSaveState("idle");
    }
  }

  useEffect(() => () => lookupController.current?.abort(), []);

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
    chrome.storage?.onChanged?.addListener(listener);
    void chrome.storage?.local?.get([historyKey, queryKey]).then(stored => {
      if (!active || ownerRef.current !== owner) return;
      const saved = parseSidebarHistory(stored[historyKey]);
      if (!historyChanged) setHistory(saved);
      receiveAnalysis(stored[queryKey], saved);
    }).catch(() => undefined);
    return () => {
      active = false;
      chrome.storage?.onChanged?.removeListener(listener);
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
        const cssChanged = (
          previous?.offlineDictionaryCss?.name !== next?.offlineDictionaryCss?.name ||
          previous?.offlineDictionaryCss?.lastModified !== next?.offlineDictionaryCss?.lastModified ||
          previous?.offlineDictionaryCss?.size !== next?.offlineDictionaryCss?.size
        );
        const resourcesChanged = (
          JSON.stringify(previous?.offlineDictionaryResources?.files ?? []) !==
          JSON.stringify(next?.offlineDictionaryResources?.files ?? [])
        );
        invalidateOfflineDictionary({ mdx: mdxChanged, css: cssChanged, resources: resourcesChanged });
        if (mdxChanged || cssChanged || resourcesChanged) setOfflineRevision((revision) => revision + 1);
      }
    };
    chrome.storage?.onChanged?.addListener(listener);
    return () => { chrome.storage?.onChanged?.removeListener(listener); };
  }, []);

  async function copyAnalysis() {
    if (!analysisSentence.trim()) return;
    setCopyFailed(false);
    try {
      await copyAnalysisToClipboard(analysisSentence, analysisText, { language: analysisLanguage, plain: savedTranslation });
      setCopyStatus("已复制 ✓");
    } catch {
      setCopyFailed(true);
    }
    window.setTimeout(() => setCopyStatus("复制到笔记"), 1200);
  }

  function openSavedAnalysis(entry: Exclude<SidebarHistoryEntry, { type: "dictionary" }>) {
    stopAnalysisStream();
    upstreamText.current = entry.result;
    openTab("analysis");
    setSavedTranslation(entry.type === "translation");
    setAnalysisSentence(entry.sentence);
    setAnalysisText(entry.result);
    setAnalysisLanguage(entry.type === "analysis" ? entry.targetLanguage : undefined);
    setAnalysisError("");
    setCopyFailed(false);
    setAnalysisAction(undefined);
    setAnalysisStatus("done");
    setCopyStatus("复制到笔记");
  }

  async function deleteHistory(ids: string[]) {
    if (owner === undefined || await sendMessage<LearningOwner>({ type: "GET_LEARNING_OWNER" }) !== owner) {
      throw new Error("History owner changed");
    }
    await deleteSidebarHistoryEntries(ids, owner);
  }

  const today = historyDateKey(Date.now());
  const showLookupSyncReminder = activeTab === "dictionary" && owner === null && lookup?.guestLookupDay === today
    && lookupSyncDismissedDay !== undefined && lookupSyncDismissedDay !== today;

  function dismissLookupSyncReminder() {
    setLookupSyncDismissedDay(today);
    void chrome.storage.local.set({ [LOOKUP_SYNC_DISMISSED_DAY_KEY]: today }).catch(() => undefined);
  }

  const pdfExportNeedsSignIn = pdfExportError === TRANSCRIPT_PDF_SIGN_IN_REQUIRED;
  const tabs = <div className="panel-top">
    <header className="panel-header">
      {LOOKUP_POPUP ? <strong
        className="side-tabs popup-dictionary-title"
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          dragPoint.current = { x: event.screenX, y: event.screenY };
        }}
        onPointerMove={(event) => {
          const previous = dragPoint.current;
          if (!previous || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
          // Screen coordinates stay stable as the parent moves this iframe.
          const dx = event.screenX - previous.x;
          const dy = event.screenY - previous.y;
          if (!dx && !dy) return;
          dragPoint.current = { x: event.screenX, y: event.screenY };
          postToHost({ source: "tubitle-panel", type: "MOVE_LOOKUP", dx, dy });
        }}
        onLostPointerCapture={() => { dragPoint.current = null; }}
      >{t("查词")}</strong>
        : <SidebarTabs activeTab={activeTab} guideHistory={recordsGuide.visibleTarget === "history"} onSelect={(tab) => {
          if (tab === "history") {
            setHistoryStartsWithSentences(recordsGuide.visibleTarget === "history" && activeTab === "analysis");
            recordsGuide.dismiss();
          }
          if (tab === "voice" && activeTab !== "voice") setVoiceSentence(undefined);
          openTab(tab === "dictionary" ? lookupMode.current : tab);
        }} />}
      {EMBEDDED && <div className="panel-actions">
        {!LOOKUP_POPUP && <LearningLibraryLink onGuidedOpen={recordsGuide.visibleTarget === "library" ? recordsGuide.dismiss : undefined} />}
        <button type="button" className="subtitle-icon" aria-label={t("完整设置")} title={t("完整设置")} onClick={() => void chrome.runtime.sendMessage({ type: "OPEN_SETTINGS" })}>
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
      {recordsGuide.visibleTarget && <RecordsGuide target={recordsGuide.visibleTarget} onDismiss={recordsGuide.dismiss} />}
    </header>
    <PanelErrorOutlet />
    {activeTab === "voice" && Object.entries(voiceNotices).map(([kind, message]) => message && (
      <VoiceErrorNotice key={kind} error={message} videoId={transcript?.videoId}
        pauseVideo={() => {
          if (transcript?.videoId) postToHost({
            source: "tubitle-panel", type: "PAUSE_FOR_VOICE",
            videoId: transcript.videoId, requestId: crypto.randomUUID(),
          });
        }}
        onDismiss={() => setVoiceNotices(current => ({ ...current, [kind]: undefined }))} />
    ))}
    {activeTab === "analysis" && analysisError && (
      <PanelError message={t(analysisError)}>
        {(analysisAction === "LOGIN_REQUIRED" || analysisAction === "GUEST_QUOTA_EXHAUSTED") && <SignInButton />}
        {analysisAction === "ANALYSIS_TRIAL_OFFER" &&
          <a className="learning-login-link" href={learningPageUrl("settings/membership", getUiLanguage())}
            target="_blank" rel="noreferrer">{t("领取 7 天 Pro")}</a>}
        {analysisAction === "ANALYSIS_TRIAL_UNAVAILABLE" && <span>{t("今日 AI 试用服务已达上限，请稍后再试。")}</span>}
        {(analysisAction === "INSUFFICIENT_CREDITS" || analysisAction === "QUOTA_EXHAUSTED") &&
          <a className="learning-login-link"
            href={learningPageUrl(analysisAction === "INSUFFICIENT_CREDITS" ? "settings/membership" : "pricing", getUiLanguage())}
            target="_blank" rel="noreferrer">
            {analysisAction === "INSUFFICIENT_CREDITS" ? t("查看积分") : t("查看 / 升级套餐")}
          </a>}
      </PanelError>
    )}
    {activeTab === "analysis" && copyFailed && <PanelError message={t("复制失败")} />}
    {activeTab === "subtitles" && pdfExportError && (
      <PanelError message={pdfExportNeedsSignIn ? t(pdfExportError) : t("无法下载字幕 PDF：{0}", t(pdfExportError))}>
        {pdfExportNeedsSignIn && <SignInButton />}
      </PanelError>
    )}
    <LearningSyncStatusView
      status={syncStatus}
      checkingOwner={checkingOwner}
      dismissLookupReminder={showLookupSyncReminder ? dismissLookupSyncReminder : undefined}
    />
  </div>;

  function handleSentenceTranslated(videoId: string, sentenceId: string, translation: string) {
    setTranscript((current) => {
      if (!current || current.videoId !== videoId) return current;
      return {
        ...current,
        sentences: current.sentences.map((sentence) =>
          sentence.id === sentenceId && !sentence.aiTranslation
            ? { ...sentence, translation, translationError: undefined }
            : sentence
        ),
      };
    });
  }

  if (activeTab === "subtitles") {
    return (
      <div className="sidepanel-shell embedded-shell">
        {tabs}
        <TranscriptPage
          snapshot={transcript}
          autoFollow={transcriptAutoFollow}
          onAutoFollowChange={setTranscriptAutoFollow}
          onPdfExportError={setPdfExportError}
          onSentenceTranslated={handleSentenceTranslated}
          studyFeedback={!pdfExportError && studyFeedback?.videoId === transcript?.videoId ? studyFeedback : undefined}
          visible
        />
      </div>
    );
  }

  if (activeTab === "voice") {
    return <div className="sidepanel-shell embedded-shell">
      {tabs}
      <VoicePanel signedOut={owner === null} key={transcript?.videoId} snapshot={transcript} sentenceRequest={voiceSentence}
        onSentenceRequestHandled={() => setVoiceSentence(undefined)}
        onNotice={(kind, message) => setVoiceNotices(current => ({ ...current, [kind]: message }))}
        onBusyChange={setVoiceBusy}
        postToHost={postToHost} />
    </div>;
  }

  if (activeTab === "analysis") {
    return (
      <div className="sidepanel-shell">
        {tabs}
        <TranscriptPage
          snapshot={transcript}
          autoFollow={transcriptAutoFollow}
          onAutoFollowChange={setTranscriptAutoFollow}
          onPdfExportError={setPdfExportError}
          onSentenceTranslated={handleSentenceTranslated}
          visible={false}
        />
        <main className="analysis-page" id="lookup-panel" role="tabpanel" aria-labelledby="lookup-tab">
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
        {analysisStatus !== "error" && <div className={`analysis-progress ${analysisStatus}`}>
          {analysisStatus === "streaming" ? (analysisText ? t("大模型正在生成，内容会实时显示…") : t("正在获取解析…")) : t("解析完成")}
        </div>}
        </> : <LookupEmptyState />}
        </main>
      </div>
    );
  }

  const dictionaryConfig: DictionaryLookupConfig = {
    providers: onlineProviders,
    customDictionaries,
    targetLanguage: lookupLanguage,
    offlineConfigured,
    offlineRevision,
    historyDays: historyRetentionDays
  };

  if (activeTab === "history") {
    const visibleHistory = checkingOwner ? [] : filterRecentHistory(history, historyRetentionDays, historyClock);
    return (
      <div className="sidepanel-shell">
        {tabs}
        <TranscriptPage
          snapshot={transcript}
          autoFollow={transcriptAutoFollow}
          onAutoFollowChange={setTranscriptAutoFollow}
          onPdfExportError={setPdfExportError}
          onSentenceTranslated={handleSentenceTranslated}
          visible={false}
        />
        <HistoryPanel key={sidebarHistoryKey(owner ?? null)} entries={visibleHistory} checkingOwner={checkingOwner}
          initialCategory={historyStartsWithSentences ? "sentences" : "words"}
          dictionaryConfig={dictionaryConfig}
          onDelete={deleteHistory} onPlayingChange={setHistoryAudioPlaying} />
      </div>
    );
  }

  return (
    <div className={LOOKUP_POPUP ? "sidepanel-shell lookup-popup-shell" : "sidepanel-shell"}>
      {tabs}
      <TranscriptPage
        snapshot={transcript}
        autoFollow={transcriptAutoFollow}
        onAutoFollowChange={setTranscriptAutoFollow}
        onPdfExportError={setPdfExportError}
        onSentenceTranslated={handleSentenceTranslated}
        visible={false}
      />
      <main
        className="page dictionary-page"
        id={LOOKUP_POPUP ? "dictionary-panel" : "lookup-panel"}
        role={LOOKUP_POPUP ? undefined : "tabpanel"}
        aria-labelledby={LOOKUP_POPUP ? undefined : "lookup-tab"}
      >
        {checkingOwner ? null : lookup ? (
          <>
            <div className="dictionary-heading">
              <DictionaryHeadword key={lookup.word} word={lookup.word} language={lookup.sourceLanguage} />
              {lookupLanguage === "en" && <a className="dictionary-link" href={`https://www.ldoceonline.com/search/?${new URLSearchParams({ q: lookup.word })}`}
                target="_blank" rel="noopener noreferrer">{t("在朗文查看")}<span aria-hidden="true">↗</span></a>}
            </div>
            <DictionaryLookupResults word={lookup.word} sourceLanguage={lookup.sourceLanguage ?? transcript?.sourceLanguage}
              config={dictionaryConfig} recordId={lookup.recordId} owner={lookup.owner} onSearch={(word) => void search(word)} />
          </>
        ) : <LookupEmptyState />}
      </main>
      {LOOKUP_POPUP && !checkingOwner && lookup && Boolean(lookup.owner) && (
        <footer className="popup-save-footer">
          <button
            type="button"
            className={popupSaveState === "saved" ? "popup-save-btn saved" : "popup-save-btn"}
            disabled={popupSaveState !== "idle"}
            onClick={() => void savePopupLookupToLibrary()}
          >
            {popupSaveState === "saved" ? `${t("已收藏")} ✓` : t("收藏到学习库")}
          </button>
        </footer>
      )}
    </div>
  );
}

function LookupEmptyState() {
  const [beforeIcon, afterIcon] = t("在 YouTube 字幕中点击{0}，即可在这里查看解析。", "{0}").split("{0}");
  return <div className="status lookup-empty">
    <p>{t("在 YouTube 字幕中双击词语，即可在这里查询。")}</p>
    {!LOOKUP_POPUP && <p>
      {beforeIcon}<span className="analysis-wand" role="img" aria-label={t("AI 解析本句")}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={AI_TRANSLATION_ICON_PATH} /></svg>
      </span>{afterIcon}
    </p>}
  </div>;
}

function SidebarTabs({ activeTab, guideHistory, onSelect }: {
  activeTab: SidebarTab;
  guideHistory: boolean;
  onSelect: (tab: SidebarTab) => void;
}) {
  const lookupActive = activeTab === "dictionary" || activeTab === "analysis";
  return (
    <nav className={EMBEDDED ? "side-tabs with-voice" : "side-tabs"} role="tablist" aria-label={t("学习工具")}>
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
        className={`side-tab${lookupActive ? " active" : ""}`}
        id="lookup-tab"
        role="tab"
        aria-selected={lookupActive}
        aria-controls="lookup-panel"
        onClick={() => onSelect("dictionary")}
      >{t("查词与分析")}</button>
      {EMBEDDED && <button
        type="button"
        className={`side-tab${activeTab === "voice" ? " active" : ""}`}
        id="voice-tab"
        role="tab"
        aria-selected={activeTab === "voice"}
        aria-controls="voice-panel"
        onClick={() => onSelect("voice")}
      >{t("语聊")}</button>}
      <button
        type="button"
        className={`side-tab${activeTab === "history" ? " active" : ""}`}
        id="history-tab"
        role="tab"
        aria-selected={activeTab === "history"}
        aria-controls="history-panel"
        data-records-guide-anchor={guideHistory ? "" : undefined}
        aria-describedby={guideHistory ? RECORDS_GUIDE_TEXT_ID : undefined}
        onClick={() => onSelect("history")}
      >{t("历史")}</button>
    </nav>
  );
}

function TranscriptPage({ snapshot, autoFollow, onAutoFollowChange, onPdfExportError, onSentenceTranslated, studyFeedback, visible }: {
  snapshot?: TranscriptPanelSnapshot;
  autoFollow: boolean;
  onAutoFollowChange: (value: boolean) => void;
  onPdfExportError: (message: string) => void;
  onSentenceTranslated: (videoId: string, sentenceId: string, translation: string) => void;
  studyFeedback?: { text: string; error?: boolean };
  visible: boolean;
}) {
  useI18n();
  const listRef = useRef<HTMLOListElement>(null);
  const scrollFrame = useRef<number | undefined>(undefined);
  const lastFollow = useRef<{ videoId: string; index: number } | undefined>(undefined);
  const activeIndex = snapshot?.activeIndex ?? -1;
  const [exporting, setExporting] = useState(false);
  const [pdfTranslateProgress, setPdfTranslateProgress] = useState<{ done: number; total: number } | undefined>(undefined);
  const exportDialog = useRef<HTMLDialogElement>(null);
  const pendingExport = useRef<{ snapshot: TranscriptPanelSnapshot; userId: string; rows: TranscriptNoteRow[] } | undefined>(undefined);
  const translationAbort = useRef<AbortController | undefined>(undefined);
  const currentSnapshot = useRef<TranscriptPanelSnapshot | undefined>(undefined);
  const latestVideoSnapshot = useRef<TranscriptPanelSnapshot | undefined>(undefined);
  currentSnapshot.current = visible ? snapshot : undefined;
  latestVideoSnapshot.current = snapshot;

  useEffect(() => {
    translationAbort.current?.abort();
    translationAbort.current = undefined;
    pendingExport.current = undefined;
    setPdfTranslateProgress(undefined);
    setExporting(false);
    exportDialog.current?.close();
  }, [snapshot?.videoId]);

  useEffect(() => {
    const dialog = exportDialog.current;
    if (!dialog) return;
    if (!visible) {
      if (dialog.open) dialog.close();
    } else if (pendingExport.current && pendingExport.current.snapshot.videoId === snapshot?.videoId && !dialog.open) {
      dialog.returnValue = "";
      dialog.showModal();
    }
  }, [visible, snapshot?.videoId]);

  useEffect(() => () => {
    translationAbort.current?.abort();
  }, []);

  const PAID_TRANSCRIPT_PDF_KEY = "paidTranscriptPdfIds";

  async function hasPaidTranscriptPdf(userId: string, requestId: string): Promise<boolean> {
    try {
      const stored = await chrome.storage.local.get(PAID_TRANSCRIPT_PDF_KEY);
      const list = stored[PAID_TRANSCRIPT_PDF_KEY];
      return Array.isArray(list) && list.includes(`${userId}:${requestId}`);
    } catch {
      return false;
    }
  }

  async function markPaidTranscriptPdf(userId: string, requestId: string): Promise<void> {
    try {
      const stored = await chrome.storage.local.get(PAID_TRANSCRIPT_PDF_KEY);
      const existing = Array.isArray(stored[PAID_TRANSCRIPT_PDF_KEY])
        ? stored[PAID_TRANSCRIPT_PDF_KEY].filter((item): item is string => typeof item === "string")
        : [];
      const key = `${userId}:${requestId}`;
      const next = [...existing.filter((item) => item !== key), key].slice(-500);
      await chrome.storage.local.set({ [PAID_TRANSCRIPT_PDF_KEY]: next });
    } catch {
      // Ignore local storage errors; server-side idempotency still prevents double-charging.
    }
  }

  async function downloadPdf({ snapshot, userId, rows }: NonNullable<typeof pendingExport.current>) {
    const { downloadTranscriptPdf } = await import("./shared/transcript-pdf");
    const settings = await getSettings();
    const requestId = snapshot.videoId
      ? await deterministicPdfRequestId(transcriptPdfFingerprint(snapshot.videoId, settings.targetLanguage))
      : crypto.randomUUID();
    const videoUrl = snapshot.videoId ? `https://www.youtube.com/watch?v=${encodeURIComponent(snapshot.videoId)}` : undefined;
    await downloadTranscriptPdf(
      snapshot.videoTitle,
      rows,
      () => sendMessage({ type: "CHARGE_TRANSCRIPT_PDF", userId, requestId, videoId: snapshot.videoId, videoTitle: snapshot.videoTitle }),
      videoUrl
    );
    if (snapshot.videoId) await markPaidTranscriptPdf(userId, requestId);
  }

  function mergeLiveAiTranslations(rows: TranscriptNoteRow[], videoId: string) {
    const live = latestVideoSnapshot.current;
    if (!live || live.videoId !== videoId) return;
    live.sentences.forEach((sentence, index) => {
      const text = sentence.translation?.trim();
      if (sentence.aiTranslation && text && rows[index]) {
        rows[index]!.translation = text;
      }
    });
  }

  async function waitForAiSubtitlesIfRunning(videoId: string, signal: AbortSignal): Promise<boolean> {
    while (!signal.aborted) {
      const live = latestVideoSnapshot.current;
      if (!live || live.videoId !== videoId) return false;
      const ai = live.aiTranslation;
      if (!ai || !isAiSubtitleBusy(ai.status)) return true;
      const total = ai.total || live.sentences.length || 1;
      setPdfTranslateProgress({ done: Math.min(ai.progress, total), total });
      await new Promise<void>((resolve) => {
        const onAbort = () => { clearTimeout(timer); resolve(); };
        const timer = setTimeout(() => { signal.removeEventListener("abort", onAbort); resolve(); }, 300);
        signal.addEventListener("abort", onAbort, { once: true });
      });
    }
    return false;
  }

  async function translateMissingRowsInBackground(
    latest: TranscriptPanelSnapshot,
    rows: TranscriptNoteRow[],
    signal: AbortSignal
  ): Promise<boolean> {
    const missingIndexes = rows.reduce<number[]>((list, row, index) => {
      if (!latest.sentences[index]?.translationSkipped && !row.translation?.trim()) list.push(index);
      return list;
    }, []);
    if (missingIndexes.length === 0) return true;

    const settings = await getSettings();
    const initialConcurrency = settings.provider === "chrome-local" ? 3 : 8;
    const maxConcurrency = settings.provider === "chrome-local" ? 4 : 12;

    const completed = await translateMissingWithAdaptiveConcurrency({
      indexes: missingIndexes,
      initialConcurrency,
      minConcurrency: 2,
      maxConcurrency,
      signal,
      onProgress: (done, total) => setPdfTranslateProgress({ done, total }),
      translateOne: async (index, runSignal) => {
        const sentence = latest.sentences[index];
        if (!sentence) return;
        const liveSentence = latestVideoSnapshot.current?.videoId === latest.videoId
          ? latestVideoSnapshot.current.sentences[index]
          : undefined;
        const liveTranslation = liveSentence?.translation?.trim();
        if (liveTranslation) {
          rows[index]!.translation = liveTranslation;
          return;
        }
        const srcLang = sourceLanguage(sentence.text, latest.sourceLanguage ?? "");
        const translated = settings.provider === "chrome-local"
          ? await translateInChrome(sentence.text, srcLang, settings.targetLanguage, runSignal)
          : await sendMessage<string>({
              type: "TRANSLATE",
              text: sentence.text,
              sourceLanguage: srcLang,
              provider: settings.provider,
              priority: "prefetch"
            });
        if (runSignal.aborted) return;
        const cleaned = translated?.trim();
        if (cleaned) {
          rows[index]!.translation = cleaned;
          onSentenceTranslated(latest.videoId, sentence.id, cleaned);
        }
      }
    });

    if (completed) mergeLiveAiTranslations(rows, latest.videoId);
    return completed;
  }

  async function exportPdf() {
    if (!snapshot?.sentences.length || exporting) return;
    onPdfExportError("");
    setExporting(true);
    try {
      const userId = await sendMessage<string>({ type: "CHECK_TRANSCRIPT_PDF_ACCESS" });
      let history = await getSidebarHistory(userId);
      let latest = latestVideoSnapshot.current;
      if (!latest || latest.videoId !== snapshot.videoId || latest.loading || latest.error || !latest.sentences.length) return;
      const aiBusy = Boolean(latest.aiTranslation && isAiSubtitleBusy(latest.aiTranslation.status));
      let built = buildTranscriptNotes(latest, history);
      if (!aiBusy && !built.hasMissingTranslations) {
        await downloadPdf({ snapshot: latest, userId, rows: built.rows });
        return;
      }

      translationAbort.current?.abort();
      const controller = new AbortController();
      translationAbort.current = controller;

      if (aiBusy) {
        const aiFinished = await waitForAiSubtitlesIfRunning(latest.videoId, controller.signal);
        if (!aiFinished || latestVideoSnapshot.current?.videoId !== latest.videoId) {
          setPdfTranslateProgress(undefined);
          return;
        }
        latest = latestVideoSnapshot.current;
        history = await getSidebarHistory(userId);
        built = buildTranscriptNotes(latest, history);
      }

      const completed = built.hasMissingTranslations
        ? await translateMissingRowsInBackground(latest, built.rows, controller.signal)
        : true;
      if (translationAbort.current === controller) translationAbort.current = undefined;
      setPdfTranslateProgress(undefined);
      if (!completed || latestVideoSnapshot.current?.videoId !== latest.videoId) return;

      mergeLiveAiTranslations(built.rows, latest.videoId);
      const prepared = { snapshot: latestVideoSnapshot.current, userId, rows: built.rows };
      const settings = await getSettings();
      const requestId = latest.videoId
        ? await deterministicPdfRequestId(transcriptPdfFingerprint(latest.videoId, settings.targetLanguage))
        : "";
      if (requestId && await hasPaidTranscriptPdf(userId, requestId)) {
        await downloadPdf(prepared);
        return;
      }
      pendingExport.current = prepared;
      const dialog = exportDialog.current;
      if (dialog && currentSnapshot.current?.videoId === latest.videoId && !dialog.open) {
        dialog.returnValue = "";
        dialog.showModal();
      }
    } catch (error) {
      setPdfTranslateProgress(undefined);
      onPdfExportError(error instanceof Error ? error.message : String(error));
    } finally {
      if (!pendingExport.current) setExporting(false);
    }
  }

  async function finishPdfConfirmation(dialog: HTMLDialogElement) {
    if (!visible && !dialog.returnValue) return;
    const prepared = pendingExport.current;
    pendingExport.current = undefined;
    try {
      if (prepared && dialog.returnValue === "download" && prepared.snapshot.videoId === latestVideoSnapshot.current?.videoId) {
        await downloadPdf(prepared);
      }
    } catch (error) {
      onPdfExportError(error instanceof Error ? error.message : String(error));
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
      <dialog className="pdf-export-dialog" ref={exportDialog} aria-labelledby="pdf-export-title"
        aria-describedby="pdf-export-description" onClose={event => void finishPdfConfirmation(event.currentTarget)}>
        <h2 id="pdf-export-title">{t("全片字幕翻译完成")}</h2>
        <p id="pdf-export-description">{t("全片字幕已翻译完成，点击下方按钮即可保存带旁批的 PDF。")}</p>
        <form method="dialog" className="pdf-export-dialog-actions">
          <button type="submit" className="collapse-panel" value="cancel">{t("取消")}</button>
          <button type="submit" className="collapse-panel" value="download" autoFocus>{t("保存 PDF（1 积分）")}</button>
        </form>
      </dialog>
      <div className="transcript-progress" aria-label={t("视频播放进度")}>
        <time>{formatCaptionTime(snapshot?.currentTimeMs ?? 0)}</time>
        <div><span style={{ width: `${progress}%` }} /></div>
        <time>{formatCaptionTime(snapshot?.durationMs ?? 0)}</time>
      </div>
      {visible && pdfTranslateProgress && (
        <div className="transcript-feedback" role="status">
          {t("正在后台翻译全片字幕（{0}/{1}），完成后将弹出保存对话框…", pdfTranslateProgress.done, pdfTranslateProgress.total)}
        </div>
      )}
      {visible && studyFeedback && (studyFeedback.error ? <PanelError message={t(studyFeedback.text)} /> :
        <div className="transcript-feedback" role="status">{t(studyFeedback.text)}</div>)}
      {visible && snapshot?.error && <PanelError key={`transcript:${snapshot.videoId}`} message={t(snapshot.error)} />}
      {visible && snapshot?.displayMode === "bilingual" && snapshot.sentences.some(sentence => sentence.translationError && !sentence.translation) && (
        <PanelError key={`translation:${snapshot.videoId}`} message={t("翻译暂时不可用")}>
          <button type="button" className="learning-login-link" onClick={() => {
            void sendMessage({ type: "OPEN_TRANSLATION_SETTINGS" }).catch(() => undefined);
          }}>{t("切换翻译引擎")}</button>
        </PanelError>
      )}
      {snapshot?.displayMode === "hidden" || snapshot?.error ? null : snapshot?.loading ? (
        <div className="transcript-state">{t("正在读取当前视频字幕…")}</div>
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
          {!sentence.translationSkipped && (!sentence.translationError || sentence.translation) && <small>
            {active && sentence.translation && sentence.aiTranslation &&
              <svg className="transcript-ai-mark" viewBox="0 0 24 24" role="img" aria-label={t("已应用 AI 智能翻译")}>
                <path d={AI_TRANSLATION_ICON_PATH} />
              </svg>}
            {sentence.translation || t("正在翻译…")}
          </small>}
        </span>
      </button>

    </li>
  );
});

initializeI18n(true);
createRoot(document.getElementById("root")!).render(<PanelErrors><App /></PanelErrors>);
