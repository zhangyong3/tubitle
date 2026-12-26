import { TUBITLE_SITE_URL } from "./learning-sync";
import { REVIEW_SHORTCUTS, type ReviewShortcuts } from "./review-shortcuts";
import { getSettings } from "./settings";
import { parseCustomDictionaryUrl } from "./custom-dictionaries";
import { normalizeOnlineDictionaries } from "./online-dictionaries";
import {
  OPEN_DICTIONARY_SETTINGS_REQUEST,
  OPEN_DICTIONARY_SETTINGS_RESPONSE,
  OPEN_LANGUAGE_SETTINGS_REQUEST,
  OPEN_LANGUAGE_SETTINGS_RESPONSE,
  PROFILE_LANGUAGE_REQUEST,
  PROFILE_LANGUAGE_RESPONSE,
  REVIEW_SETTINGS_REQUEST,
  REVIEW_SETTINGS_RESPONSE,
  TOOL_DICTIONARY_STATE_REQUEST,
  TOOL_DICTIONARY_STATE_RESPONSE,
  type ProfileLanguageSettings,
  type ToolCustomDictionaryLink,
  type ToolDictionaryState,
  type ToolExtraDictionaryProvider,
} from "./review-messages";
import type { ExtensionSettings } from "./types";

export function isReviewOrigin(origin: string): boolean {
  return origin === TUBITLE_SITE_URL || origin === "https://tubitle.com" || origin === "https://www.tubitle.com";
}

export function isReviewLibrary(url: URL): boolean {
  return isReviewOrigin(url.origin) && /^(?:\/(?:zh|zh-tw|ja|ko))?\/learning-library\/?$/i.test(url.pathname);
}

export function isToolPage(url: URL): boolean {
  return isReviewOrigin(url.origin) && /^(?:\/(?:zh|zh-tw|ja|ko))?\/tools\/(?:dictionary|epub-reader)\/?$/i.test(url.pathname);
}

export function isProfileSettingsPage(url: URL): boolean {
  return isReviewOrigin(url.origin) && /^(?:\/(?:zh|zh-tw|ja|ko))?\/settings\/profile\/?$/i.test(url.pathname);
}

export function pickProfileLanguageSettings(
  settings: Pick<ExtensionSettings, "learningLanguage" | "targetLanguage" | "proficiencyLevel">,
): ProfileLanguageSettings {
  return {
    learningLanguage: settings.learningLanguage,
    targetLanguage: settings.targetLanguage,
    proficiencyLevel: settings.proficiencyLevel,
  };
}

export function handleReviewSettings(
  message: unknown,
  reply: (message: unknown) => void,
): void {
  if (!message || typeof message !== "object" || !("type" in message) || message.type !== REVIEW_SETTINGS_REQUEST ||
    !("requestId" in message) || typeof message.requestId !== "string" || message.requestId.length > 64) return;
  const { requestId } = message;

  void getSettings().then(settings => {
    const shortcuts = Object.fromEntries(REVIEW_SHORTCUTS.map(key => [key, settings.shortcuts[key]])) as ReviewShortcuts;
    const dictionaryUrl = settings.offlineDictionary.configured ? chrome.runtime.getURL("learning-dictionary.html") : null;
    reply({ type: REVIEW_SETTINGS_RESPONSE, requestId, settings: { shortcuts, dictionaryUrl } });
  }).catch(() => reply({ type: REVIEW_SETTINGS_RESPONSE, requestId, settings: null }));
}

export function handleProfileLanguage(
  message: unknown,
  reply: (message: unknown) => void,
): void {
  if (!message || typeof message !== "object" || !("type" in message) ||
    !("requestId" in message) || typeof message.requestId !== "string" || message.requestId.length > 64) return;
  const { type, requestId } = message;

  if (type === PROFILE_LANGUAGE_REQUEST) {
    void getSettings()
      .then(settings => reply({ type: PROFILE_LANGUAGE_RESPONSE, requestId, settings: pickProfileLanguageSettings(settings) }))
      .catch(() => reply({ type: PROFILE_LANGUAGE_RESPONSE, requestId, settings: null }));
    return;
  }

  if (type === OPEN_LANGUAGE_SETTINGS_REQUEST) {
    void chrome.runtime.sendMessage({ type: "OPEN_LANGUAGE_SETTINGS" })
      .then((response: { ok?: boolean } | undefined) =>
        reply({ type: OPEN_LANGUAGE_SETTINGS_RESPONSE, requestId, ok: Boolean(response?.ok) }))
      .catch(() => reply({ type: OPEN_LANGUAGE_SETTINGS_RESPONSE, requestId, ok: false }));
  }
}

export function handleToolDictionaryBridge(
  message: unknown,
  reply: (message: unknown) => void,
): void {
  if (!message || typeof message !== "object" || !("type" in message) ||
    !("requestId" in message) || typeof message.requestId !== "string" || message.requestId.length > 64) return;
  const { type, requestId } = message;

  if (type === TOOL_DICTIONARY_STATE_REQUEST) {
    void getSettings().then(settings => {
      const online = normalizeOnlineDictionaries(settings.onlineDictionaries);
      const extraProviders = online.filter(
        (provider): provider is ToolExtraDictionaryProvider => provider === "bing" || provider === "youdao",
      );
      const customDictionaries: ToolCustomDictionaryLink[] = (settings.customDictionaries ?? []).flatMap(item => {
        const template = parseCustomDictionaryUrl(item.url);
        return template && item.name?.trim()
          ? [{ id: item.id, name: item.name.trim(), url: item.url }]
          : [];
      });
      const offlineConfigured = Boolean(settings.offlineDictionary?.configured);
      const state: ToolDictionaryState = {
        offlineConfigured,
        ...(offlineConfigured && settings.offlineDictionary?.name ? { offlineName: settings.offlineDictionary.name } : {}),
        dictionaryUrl: offlineConfigured ? chrome.runtime.getURL("learning-dictionary.html") : null,
        extraBridgeUrl: chrome.runtime.getURL("learning-dictionary.html?mode=extra"),
        extraProviders,
        customDictionaries,
      };
      reply({ type: TOOL_DICTIONARY_STATE_RESPONSE, requestId, state });
    }).catch(() => reply({ type: TOOL_DICTIONARY_STATE_RESPONSE, requestId, state: null }));
    return;
  }

  if (type === OPEN_DICTIONARY_SETTINGS_REQUEST) {
    void chrome.runtime.sendMessage({ type: "OPEN_DICTIONARY_SETTINGS" })
      .then((response: { ok?: boolean } | undefined) =>
        reply({ type: OPEN_DICTIONARY_SETTINGS_RESPONSE, requestId, ok: Boolean(response?.ok) }))
      .catch(() => reply({ type: OPEN_DICTIONARY_SETTINGS_RESPONSE, requestId, ok: false }));
  }
}
