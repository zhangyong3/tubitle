import { TUBITLE_SITE_URL } from "./learning-sync";
import { REVIEW_SHORTCUTS, type ReviewShortcuts } from "./review-shortcuts";
import { getSettings } from "./settings";
import { REVIEW_SETTINGS_REQUEST, REVIEW_SETTINGS_RESPONSE } from "./review-messages";

export function isReviewOrigin(origin: string): boolean {
  return origin === TUBITLE_SITE_URL || origin === "https://tubitle.com" || origin === "https://www.tubitle.com";
}

export function isReviewLibrary(url: URL): boolean {
  return isReviewOrigin(url.origin) && /^(?:\/(?:zh|ja))?\/learning-library\/?$/.test(url.pathname);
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
