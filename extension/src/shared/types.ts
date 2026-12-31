import type { WebReaderModifier } from "./web-reader-shortcut";

export type TranslationProvider = "microsoft" | "google" | "hy-mt-local" | "edge-free" | "google-free" | "volcengine-free" | "tencent-free" | "chrome-local";

export interface ShortcutSettings {
  previous: string;
  next: string;
  repeat: string;
  slower: string;
  normalSpeed: string;
  faster: string;
  togglePlayback: string;
  toggleTranslation: string;
  analyze: string;
  askVoice: string;
}

export interface SubtitlePosition {
  xPercent: number;
  yPercent: number;
}

export interface SubtitleAppearance {
  englishFontSize: number;
  chineseFontSize: number;
  englishColor: string;
  chineseColor: string;
}

export type ProficiencyLevel = "A" | "B" | "C";

export interface ExtensionSettings {
  settingsVersion: number;
  uiLanguage: import("./ui-language").UiLanguage;
  serviceMode: import("./service-mode").ServiceMode;
  onlineDictionaries: import("./online-dictionaries").OnlineDictionary[];
  customDictionaries: import("./custom-dictionaries").CustomDictionary[];
  enabled: boolean;
  showChinese: boolean;
  hideSubtitles: boolean;
  learningLanguage: string;
  targetLanguage: string;
  proficiencyLevel: ProficiencyLevel;
  hoverPause: boolean;
  resumeAfterHover: boolean;
  autoReturnToSubtitlesSeconds: number;
  provider: TranslationProvider;
  tubitleBaseUrl: string;
  tubitleApiKey: string;
  microsoftTranslatorKey: string;
  microsoftTranslatorRegion: string;
  microsoftTranslatorEndpoint: string;
  googleTranslateApiKey: string;
  historyRetentionDays: number;
  offlineDictionary: {
    configured: boolean;
    name: string;
    size: number;
    lastModified: number;
  };
  offlineDictionaryCss: {
    configured: boolean;
    name: string;
    size: number;
    lastModified: number;
  };
  offlineDictionaryResources: {
    configured: boolean;
    files: Array<{ name: string; size: number; lastModified: number }>;
  };
  offlineDictionaryDirectory: {
    name: string;
    lastImported: number;
  };
  subtitlePosition: SubtitlePosition;
  subtitleAppearance: SubtitleAppearance;
  shortcuts: ShortcutSettings;
  webReaderModifiers: WebReaderModifier[];
}

export interface CaptionTrack {
  baseUrl: string;
  languageCode: string;
  name: string;
  kind?: string;
  isTranslatable?: boolean;
}

export interface CaptionSentence {
  id: string;
  text: string;
  startMs: number;
  endMs: number;
}

export interface TranscriptPanelSentence extends CaptionSentence {
  translationSkipped?: boolean;
  translation?: string;
  aiTranslation?: boolean;
  translationError?: string;
}

export interface TranscriptPanelSnapshot {
  aiTranslation?: import("./ai-subtitles").AiSubtitleState & { credits: number; available: boolean };
  displayMode?: import("./subtitle-display").SubtitleDisplayMode;
  sourceLanguage?: string;
  videoId: string;
  videoTitle: string;
  sentences: TranscriptPanelSentence[];
  activeIndex: number;
  currentTimeMs: number;
  durationMs: number;
  loading: boolean;
  positionPending?: boolean;
  error?: string;
}

export type TranscriptPanelTab = "subtitles" | "dictionary" | "analysis" | "voice" | "history";

export interface SubtitleLookupSource {
  videoId: string;
  videoTitle: string;
  sourceLanguage?: string;
  startMs: number;
  endMs?: number;
  context: string;
  translation?: string;
  sourceType?: "youtube" | "epub" | "web" | "dictionary";
  sourceUrl?: string;
  sourceLocator?: string;
  contextParagraph?: string;
}

export type VoiceSentenceRequest = CaptionSentence & { videoId: string };

export type TranscriptPanelHostMessage =
  | { source: "tubitle-host"; type: "TRANSCRIPT_STATE"; state: TranscriptPanelSnapshot }
  | { source: "tubitle-host"; type: "TRANSCRIPT_ACTIVE"; activeIndex: number; currentTimeMs: number; durationMs: number }
  | { source: "tubitle-host"; type: "PANEL_PLAYBACK"; playing: boolean }
  | { source: "tubitle-host"; type: "VOICE_PLAYBACK_PAUSED"; requestId: string; paused: boolean }
  | { source: "tubitle-host"; type: "VOICE_CLIP_STATUS"; requestId: string; status: import("../../../web/src/lib/voice-protocol").GuidedPlaybackStatus }
  | { source: "tubitle-host"; type: "VOICE_PTT"; active: boolean }
  | { source: "tubitle-host"; type: "END_VOICE" }
  | { source: "tubitle-host"; type: "VOICE_NO_CURRENT_CAPTION" }
  | { source: "tubitle-host"; type: "PANEL_HIDDEN" }
  | { source: "tubitle-host"; type: "TRANSCRIPT_TRANSLATION"; sentenceId: string; translation?: string; error?: string; aiTranslation?: boolean }
  | { source: "tubitle-host"; type: "STUDY_TRANSLATION"; owner: import("./learning-sync").LearningOwner; videoId: string; sentence: CaptionSentence; translation?: string; error?: string }
  | { source: "tubitle-host"; type: "OPEN_PANEL_TAB"; tab: Exclude<TranscriptPanelTab, "voice"> }
  | { source: "tubitle-host"; type: "OPEN_PANEL_TAB"; tab: "voice"; sentence?: VoiceSentenceRequest }
  | { source: "tubitle-host"; type: "LOOKUP_WORD"; word: string; subtitle?: SubtitleLookupSource };

export type TranscriptPanelFrameMessage =
  | { source: "tubitle-panel"; type: "TOGGLE_AI_SUBTITLES" }
  | { source: "tubitle-panel"; type: "PANEL_READY" }
  | { source: "tubitle-panel"; type: "SET_SUBTITLE_MODE"; mode: import("./subtitle-display").SubtitleDisplayMode }
  | { source: "tubitle-panel"; type: "SEEK_HISTORY"; videoId: string; startMs: number }
  | { source: "tubitle-panel"; type: "SEEK_TO_CAPTION"; index: number; play?: boolean }
  | { source: "tubitle-panel"; type: "PLAYBACK_SHORTCUT"; shortcut: string }
  | { source: "tubitle-panel"; type: "ASK_CURRENT_CAPTION" }
  | { source: "tubitle-panel"; type: "PAUSE_FOR_VOICE"; videoId: string; requestId: string }
  | { source: "tubitle-panel"; type: "PLAY_VOICE_CLIP"; requestId: string; videoId: string; startMs: number; endMs: number }
  | { source: "tubitle-panel"; type: "STOP_VOICE_CLIP"; requestId: string }
  | { source: "tubitle-panel"; type: "VOICE_PLAYER_STATE"; videoId: string; visible: boolean; input: number; pushToTalk?: boolean }
  | { source: "tubitle-panel"; type: "STUDY_CAPTION"; videoId: string; sentenceId: string }
  | { source: "tubitle-panel"; type: "PREFETCH_CAPTIONS"; indexes: number[] }
  | { source: "tubitle-panel"; type: "MOVE_LOOKUP"; dx: number; dy: number }
  | { source: "tubitle-panel"; type: "COLLAPSE_PANEL" };

export interface SentenceAnalysis {
  original: string;
  translation: string;
  structure: string[];
  vocabulary: Array<{ word: string; level: "B2" | "C1" | "C2"; meaning: string; example: string }>;
  phrases: Array<{ phrase: string; meaning: string; example: string }>;
}

export type ExtensionMessage =
  | { type: "START_VOICE_FROM_CAPTION"; panelId: string; sentence: VoiceSentenceRequest }
  | { type: "VOICE_TICKET"; sessionId?: string }
  | { type: "OPEN_VOICE_SIGN_IN"; videoId: string; language: string }
  | { type: "AI_SUBTITLES"; request: import("./ai-subtitles").AiSubtitleRequest }
  | { type: "LEARNING_ACTIVITY"; owner: string; activity: import("./learning-activity").LearningActivity; synchronize?: boolean }
  | { type: "GET_LEARNING_OWNER"; fresh?: boolean }
  | { type: "LEARNING_SYNC_STATUS"; cached?: boolean; fresh?: boolean }
  | { type: "CHECK_TRANSCRIPT_PDF_ACCESS" }
  | { type: "CHARGE_TRANSCRIPT_PDF"; userId: string; requestId: string; videoId?: string; videoTitle?: string }
  | { type: "LEARNING_SYNC_ENQUEUE"; owner: string; record: import("./learning-sync").SyncRecord }
  | { type: "CHECK_DICTIONARY_ACCESS"; origins: string[] }
  | { type: "OPEN_SETTINGS" }
  | { type: "OPEN_TRANSLATION_SETTINGS" }
  | { type: "OPEN_LANGUAGE_SETTINGS" }
  | { type: "OPEN_DICTIONARY_SETTINGS" }
  | { type: "GET_SETTINGS" }
  | { type: "UPDATE_SETTINGS"; settings: Partial<ExtensionSettings> }
  | { type: "TRANSLATE"; text: string; sourceLanguage?: string; targetLanguage?: string; provider: TranslationProvider; priority?: "current" | "prefetch"; purpose?: "dictionary" | "comment" }
  | { type: "GET_CACHED_TRANSLATIONS"; items: Array<{ id: string; text: string; sourceLanguage?: string }>; provider: TranslationProvider }
  | { type: "TEST_PROVIDER"; provider: TranslationProvider }
  | { type: "OPEN_ANALYSIS"; sentence: string }
  | { type: "ENABLE_WEB_READER"; tabId: number }
  | { type: "DISABLE_WEB_READER"; tabId: number }
  | { type: "GET_WEB_READER_STATE"; tabId: number; origin: string }
  | { type: "SET_WEB_READER_SITE_AUTO"; origin: string; enabled: boolean };

export type MessageResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string; status?: number; retryAfterMs?: number; definitive?: boolean };
