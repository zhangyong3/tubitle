import { LANGUAGES } from "./languages";
import { DEFAULT_ONLINE_DICTIONARY, normalizeOnlineDictionaries } from "./online-dictionaries";
import { normalizeCustomDictionaries } from "./custom-dictionaries";
import { getBrowserLanguage, resolveUiLanguage } from "./ui-language";
declare const __TUBITLE_TRANSLATION_URL__: string | undefined;
import { DEFAULT_TRANSLATION_PROVIDER, serviceMode, translationProvider, TUBITLE_SUBTITLE_SERVICE_ENABLED } from "./service-mode";
import { DEFAULT_HISTORY_RETENTION_DAYS, normalizeHistoryDays } from "./history-retention";
import type { ExtensionSettings, ShortcutSettings } from "./types";
import { findShortcutConflict } from "../content/shortcuts";
import { DEFAULT_REVIEW_SHORTCUTS } from "./review-shortcuts";
import { DEFAULT_WEB_READER_MODIFIERS, normalizeWebReaderModifiers } from "./web-reader-shortcut";

export const MAX_AUTO_RETURN_SECONDS = 3600;
const LEGACY_NAVIGATION_SHORTCUTS = { previous: "Alt+ArrowLeft", next: "Alt+ArrowRight", repeat: "Alt+R" } as const;
const SHORTCUT_SETTINGS_VERSION = 13;
const DICTIONARY_DEFAULT_SETTINGS_VERSION = 16;

export const DEFAULT_SETTINGS: ExtensionSettings = {
  settingsVersion: DICTIONARY_DEFAULT_SETTINGS_VERSION,
  uiLanguage: resolveUiLanguage(getBrowserLanguage()),
  serviceMode: "custom",
  onlineDictionaries: [DEFAULT_ONLINE_DICTIONARY],
  customDictionaries: [],
  enabled: true,
  showChinese: true,
  hideSubtitles: false,
  learningLanguage: "en",
  targetLanguage: "zh",
  proficiencyLevel: "B",
  hoverPause: true,
  resumeAfterHover: true,
  autoReturnToSubtitlesSeconds: 10,
  provider: DEFAULT_TRANSLATION_PROVIDER,
  tubitleBaseUrl: typeof __TUBITLE_TRANSLATION_URL__ === "string" ? __TUBITLE_TRANSLATION_URL__ : "http://127.0.0.1:18081",
  tubitleApiKey: "",
  microsoftTranslatorKey: "",
  microsoftTranslatorRegion: "",
  microsoftTranslatorEndpoint: "https://api.cognitive.microsofttranslator.com",
  googleTranslateApiKey: "",
  historyRetentionDays: DEFAULT_HISTORY_RETENTION_DAYS,
  offlineDictionary: { configured: false, name: "", size: 0, lastModified: 0 },
  offlineDictionaryCss: { configured: false, name: "", size: 0, lastModified: 0 },
  offlineDictionaryResources: { configured: false, files: [] },
  offlineDictionaryDirectory: { name: "", lastImported: 0 },
  subtitlePosition: { xPercent: 50, yPercent: 74 },
  subtitleAppearance: {
    englishFontSize: 19,
    chineseFontSize: 20,
    englishColor: "#ffffff",
    chineseColor: "#ffe58f"
  },
  shortcuts: {
    ...DEFAULT_REVIEW_SHORTCUTS,
    togglePlayback: "Space",
    toggleTranslation: "Alt+T",
    analyze: "Alt+A",
    askVoice: "Alt+V"
  },
  webReaderModifiers: [...DEFAULT_WEB_READER_MODIFIERS]
};

const STORAGE_KEY = "settings";

function normalizeLearningLanguage(value: unknown): string {
  return LANGUAGES.find(([code]) => code === value)?.[0] ?? DEFAULT_SETTINGS.learningLanguage;
}

export function normalizeProficiencyLevel(value: unknown): ExtensionSettings["proficiencyLevel"] {
  return value === "A" || value === "B" || value === "C" ? value : DEFAULT_SETTINGS.proficiencyLevel;
}

function restoreShortcuts(saved?: Partial<ExtensionSettings>): ShortcutSettings {
  const overrides = { ...saved?.shortcuts };
  const shortcuts = { ...DEFAULT_SETTINGS.shortcuts };
  if ((saved?.settingsVersion ?? 0) < SHORTCUT_SETTINGS_VERSION) {
    const normalize = (key: string) => key.replace(/\s+/g, "").toLowerCase();
    for (const name of Object.keys(LEGACY_NAVIGATION_SHORTCUTS) as Array<keyof typeof LEGACY_NAVIGATION_SHORTCUTS>) {
      if (normalize(overrides[name] ?? "") === normalize(LEGACY_NAVIGATION_SHORTCUTS[name])) delete overrides[name];
    }
    const reserved = new Set(Object.values(overrides).map(normalize));
    for (const name of Object.keys(shortcuts) as Array<keyof ShortcutSettings>) {
      if (reserved.has(normalize(shortcuts[name]))) shortcuts[name] = "";
    }
  }
  const restored = { ...shortcuts, ...overrides };
  if (overrides.askVoice === undefined && findShortcutConflict(restored, "askVoice", restored.askVoice)) {
    restored.askVoice = "";
  }
  return restored;
}

export function normalizeAutoReturnSeconds(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(MAX_AUTO_RETURN_SECONDS, Math.max(0, Math.round(value)))
    : DEFAULT_SETTINGS.autoReturnToSubtitlesSeconds;
}

export async function getSettings(): Promise<ExtensionSettings> {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  if (!result[STORAGE_KEY]) {
    const browserLanguage = getBrowserLanguage();
    const targetLanguage = /^zh-(?:tw|hk|hant)/i.test(browserLanguage) ? 'zh-TW' : LANGUAGES.find(([code]) => code === browserLanguage.split('-')[0])?.[0] || DEFAULT_SETTINGS.targetLanguage;
    result[STORAGE_KEY] = {
      ...DEFAULT_SETTINGS,
      uiLanguage: resolveUiLanguage(browserLanguage),
      targetLanguage: targetLanguage === DEFAULT_SETTINGS.learningLanguage ? DEFAULT_SETTINGS.targetLanguage : targetLanguage,
    };
    await chrome.storage.local.set({ [STORAGE_KEY]: result[STORAGE_KEY] });
  }
  const raw = result[STORAGE_KEY] as (Partial<ExtensionSettings> & Record<string, unknown>) | undefined;
  const saved = raw ? { ...raw } : undefined;
  const customDictionaries = normalizeCustomDictionaries(saved?.customDictionaries, saved?.customDictionaryUrls);
  if (saved) {
    delete saved.customDictionaryUrls;
    delete saved.excludedLanguages;
    delete saved.historyLimit;
    delete saved.accessToken;
    delete saved.refreshToken;
    delete saved.installationId;
    delete saved.accountEmail;
    delete saved.serverBaseUrl;
    delete saved.serverAccessToken;
  }
  const legacyAppearance = { ...DEFAULT_SETTINGS.subtitleAppearance, ...saved?.subtitleAppearance };
  if (saved && (saved.settingsVersion ?? 0) < 1) {
    if (saved.subtitleAppearance?.englishFontSize === 28) legacyAppearance.englishFontSize = 19;
    if (saved.subtitleAppearance?.chineseFontSize === 22) legacyAppearance.chineseFontSize = 20;
  }
  const requestedMode = serviceMode(saved?.serviceMode ?? DEFAULT_SETTINGS.serviceMode);
  const subtitleMode = TUBITLE_SUBTITLE_SERVICE_ENABLED ? requestedMode : "custom";
  const onlineDictionaries = normalizeOnlineDictionaries(saved?.onlineDictionaries);
  if ((saved?.settingsVersion ?? 0) < DICTIONARY_DEFAULT_SETTINGS_VERSION &&
    onlineDictionaries.length === 1 && onlineDictionaries[0] === "wordnet") {
    onlineDictionaries[0] = DEFAULT_ONLINE_DICTIONARY;
  }
  const settings: ExtensionSettings = {
    ...DEFAULT_SETTINGS,
    ...saved,
    tubitleBaseUrl: DEFAULT_SETTINGS.tubitleBaseUrl,
    tubitleApiKey: "",
    uiLanguage: resolveUiLanguage(saved?.uiLanguage || DEFAULT_SETTINGS.uiLanguage),
    serviceMode: subtitleMode,
    onlineDictionaries,
    customDictionaries,
    provider: translationProvider(subtitleMode, !TUBITLE_SUBTITLE_SERVICE_ENABLED && requestedMode === "tubitle" ? DEFAULT_TRANSLATION_PROVIDER : saved?.provider || DEFAULT_SETTINGS.provider),
    historyRetentionDays: normalizeHistoryDays(saved?.historyRetentionDays),
    learningLanguage: normalizeLearningLanguage(saved?.learningLanguage),
    proficiencyLevel: normalizeProficiencyLevel(saved?.proficiencyLevel),
    autoReturnToSubtitlesSeconds: normalizeAutoReturnSeconds(saved?.autoReturnToSubtitlesSeconds),
    offlineDictionary: { ...DEFAULT_SETTINGS.offlineDictionary, ...saved?.offlineDictionary },
    offlineDictionaryCss: { ...DEFAULT_SETTINGS.offlineDictionaryCss, ...saved?.offlineDictionaryCss },
    offlineDictionaryResources: { ...DEFAULT_SETTINGS.offlineDictionaryResources, ...saved?.offlineDictionaryResources },
    offlineDictionaryDirectory: { ...DEFAULT_SETTINGS.offlineDictionaryDirectory, ...saved?.offlineDictionaryDirectory },
    subtitlePosition: { ...DEFAULT_SETTINGS.subtitlePosition, ...saved?.subtitlePosition },
    subtitleAppearance: legacyAppearance,
    shortcuts: restoreShortcuts(saved),
    webReaderModifiers: normalizeWebReaderModifiers(saved?.webReaderModifiers)
  };
  if (raw && ((raw.settingsVersion as number | undefined) ?? 0) < DEFAULT_SETTINGS.settingsVersion) {
    settings.settingsVersion = DEFAULT_SETTINGS.settingsVersion;
    await chrome.storage.local.set({ [STORAGE_KEY]: settings });
  }
  return settings;
}

export async function updateSettings(
  patch: Partial<ExtensionSettings>
): Promise<ExtensionSettings> {
  const current = await getSettings();
  const requestedMode = serviceMode(patch.serviceMode ?? current.serviceMode);
  const subtitleMode = TUBITLE_SUBTITLE_SERVICE_ENABLED ? requestedMode : "custom";
  const next = {
    ...current,
    ...patch,
    tubitleBaseUrl: DEFAULT_SETTINGS.tubitleBaseUrl,
    tubitleApiKey: "",
    uiLanguage: resolveUiLanguage(patch.uiLanguage ?? current.uiLanguage),
    serviceMode: subtitleMode,
    onlineDictionaries: normalizeOnlineDictionaries(patch.onlineDictionaries ?? current.onlineDictionaries),
    customDictionaries: normalizeCustomDictionaries(patch.customDictionaries ?? current.customDictionaries),
    provider: translationProvider(subtitleMode, !TUBITLE_SUBTITLE_SERVICE_ENABLED && requestedMode === "tubitle" ? DEFAULT_TRANSLATION_PROVIDER : patch.provider ?? current.provider),
    historyRetentionDays: normalizeHistoryDays(patch.historyRetentionDays ?? current.historyRetentionDays),
    learningLanguage: normalizeLearningLanguage(patch.learningLanguage ?? current.learningLanguage),
    proficiencyLevel: normalizeProficiencyLevel(patch.proficiencyLevel ?? current.proficiencyLevel),
    autoReturnToSubtitlesSeconds: normalizeAutoReturnSeconds(patch.autoReturnToSubtitlesSeconds ?? current.autoReturnToSubtitlesSeconds),
    offlineDictionary: { ...current.offlineDictionary, ...patch.offlineDictionary },
    offlineDictionaryCss: { ...current.offlineDictionaryCss, ...patch.offlineDictionaryCss },
    offlineDictionaryResources: { ...current.offlineDictionaryResources, ...patch.offlineDictionaryResources },
    offlineDictionaryDirectory: { ...current.offlineDictionaryDirectory, ...patch.offlineDictionaryDirectory },
    subtitlePosition: { ...current.subtitlePosition, ...patch.subtitlePosition },
    subtitleAppearance: { ...current.subtitleAppearance, ...patch.subtitleAppearance },
    shortcuts: { ...current.shortcuts, ...patch.shortcuts },
    webReaderModifiers: normalizeWebReaderModifiers(patch.webReaderModifiers ?? current.webReaderModifiers)
  };
  await chrome.storage.local.set({ [STORAGE_KEY]: next });
  return next;
}
