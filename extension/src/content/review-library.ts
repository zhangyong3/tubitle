import {
  handleProfileLanguage,
  handleReviewSettings,
  handleToolDictionaryBridge,
  isProfileSettingsPage,
  isReviewLibrary,
  isToolPage,
  pickProfileLanguageSettings,
} from "../shared/review-bridge";
import { PROFILE_LANGUAGE_UPDATED } from "../shared/review-messages";
import { getSettings } from "../shared/settings";

if (window === window.top) {
  window.addEventListener("message", event => {
    if (event.source !== window || event.origin !== location.origin) return;
    const currentUrl = new URL(location.href);
    if (isReviewLibrary(currentUrl)) {
      handleReviewSettings(event.data, response => window.postMessage(response, location.origin));
    } else if (isToolPage(currentUrl)) {
      handleReviewSettings(event.data, response => window.postMessage(response, location.origin));
      handleToolDictionaryBridge(event.data, response => window.postMessage(response, location.origin));
    } else if (isProfileSettingsPage(currentUrl)) {
      handleProfileLanguage(event.data, response => window.postMessage(response, location.origin));
    }
  });

  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local" || !changes.settings) return;
    const currentUrl = new URL(location.href);
    if (!isProfileSettingsPage(currentUrl)) return;
    const prev = changes.settings.oldValue;
    const next = changes.settings.newValue;
    if (
      prev?.learningLanguage === next?.learningLanguage &&
      prev?.targetLanguage === next?.targetLanguage &&
      prev?.proficiencyLevel === next?.proficiencyLevel
    ) {
      return;
    }
    void getSettings()
      .then(settings => {
        window.postMessage(
          { type: PROFILE_LANGUAGE_UPDATED, settings: pickProfileLanguageSettings(settings) },
          location.origin,
        );
      })
      .catch(() => undefined);
  });
}
