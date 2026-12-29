import {
  OPEN_LANGUAGE_SETTINGS_REQUEST,
  OPEN_LANGUAGE_SETTINGS_RESPONSE,
  PROFILE_LANGUAGE_REQUEST,
  PROFILE_LANGUAGE_RESPONSE,
  PROFILE_LANGUAGE_UPDATED,
  type ProfileLanguageSettings,
} from '../../../extension/src/shared/review-messages';

function isValidProfileLanguageSettings(
  value: unknown
): value is ProfileLanguageSettings {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.learningLanguage === 'string' &&
    candidate.learningLanguage.length > 0 &&
    typeof candidate.targetLanguage === 'string' &&
    candidate.targetLanguage.length > 0 &&
    (candidate.proficiencyLevel === 'A' ||
      candidate.proficiencyLevel === 'B' ||
      candidate.proficiencyLevel === 'C')
  );
}

export function readExtensionLanguageSettings(): Promise<ProfileLanguageSettings | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  const requestId = crypto.randomUUID();
  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => finish(null), 1500);
    function finish(settings: ProfileLanguageSettings | null) {
      window.clearTimeout(timeout);
      window.removeEventListener('message', onResponse);
      resolve(settings);
    }
    function onResponse(event: MessageEvent) {
      if (
        event.source !== window ||
        event.origin !== location.origin ||
        event.data?.type !== PROFILE_LANGUAGE_RESPONSE ||
        event.data.requestId !== requestId
      ) {
        return;
      }
      const settings = event.data.settings;
      finish(isValidProfileLanguageSettings(settings) ? settings : null);
    }
    window.addEventListener('message', onResponse);
    window.postMessage(
      { type: PROFILE_LANGUAGE_REQUEST, requestId },
      location.origin
    );
  });
}

export function openExtensionLanguageSettings(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  const requestId = crypto.randomUUID();
  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => finish(false), 1500);
    function finish(ok: boolean) {
      window.clearTimeout(timeout);
      window.removeEventListener('message', onResponse);
      resolve(ok);
    }
    function onResponse(event: MessageEvent) {
      if (
        event.source !== window ||
        event.origin !== location.origin ||
        event.data?.type !== OPEN_LANGUAGE_SETTINGS_RESPONSE ||
        event.data.requestId !== requestId
      ) {
        return;
      }
      finish(Boolean(event.data.ok));
    }
    window.addEventListener('message', onResponse);
    window.postMessage(
      { type: OPEN_LANGUAGE_SETTINGS_REQUEST, requestId },
      location.origin
    );
  });
}

export function subscribeExtensionLanguageSettings(
  onUpdate: (settings: ProfileLanguageSettings) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  function onMessage(event: MessageEvent) {
    if (
      event.source !== window ||
      event.origin !== location.origin ||
      event.data?.type !== PROFILE_LANGUAGE_UPDATED
    ) {
      return;
    }
    if (isValidProfileLanguageSettings(event.data.settings)) {
      onUpdate(event.data.settings);
    }
  }
  window.addEventListener('message', onMessage);
  return () => window.removeEventListener('message', onMessage);
}

export function formatLanguageName(code: string, locale: string): string {
  try {
    const displayLocale = locale === 'zh' ? 'zh-Hans' : locale;
    const targetCode =
      code === 'zh'
        ? 'zh-Hans'
        : code.toLowerCase() === 'zh-tw'
          ? 'zh-Hant'
          : code;
    return (
      new Intl.DisplayNames([displayLocale], { type: 'language' }).of(
        targetCode
      ) || code
    );
  } catch {
    return code;
  }
}
