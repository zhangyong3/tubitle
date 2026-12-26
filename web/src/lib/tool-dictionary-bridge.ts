import {
  OPEN_DICTIONARY_SETTINGS_REQUEST,
  OPEN_DICTIONARY_SETTINGS_RESPONSE,
  TOOL_DICTIONARY_STATE_REQUEST,
  TOOL_DICTIONARY_STATE_RESPONSE,
  type ToolDictionaryState,
} from '../../../extension/src/shared/review-messages';

const VALID_EXT_URL =
  /^chrome-extension:\/\/[a-p]{32}\/learning-dictionary\.html(?:\?mode=extra)?$/;
const VALID_MOZ_URL =
  /^moz-extension:\/\/[0-9a-f-]{36}\/learning-dictionary\.html(?:\?mode=extra)?$/i;
const VALID_SAFARI_URL =
  /^safari-web-extension:\/\/[0-9a-f-]{36}\/learning-dictionary\.html(?:\?mode=extra)?$/i;

function sanitizeExtensionUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  if (
    VALID_EXT_URL.test(value) ||
    VALID_MOZ_URL.test(value) ||
    VALID_SAFARI_URL.test(value)
  ) {
    return value;
  }
  return null;
}

export function readToolDictionaryState(): Promise<ToolDictionaryState | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  const requestId = crypto.randomUUID();
  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => finish(null), 1500);
    function finish(state: ToolDictionaryState | null) {
      window.clearTimeout(timeout);
      window.removeEventListener('message', onResponse);
      resolve(state);
    }
    function onResponse(event: MessageEvent) {
      if (
        event.source !== window ||
        event.origin !== location.origin ||
        event.data?.type !== TOOL_DICTIONARY_STATE_RESPONSE ||
        event.data.requestId !== requestId
      )
        return;
      const raw = event.data.state as ToolDictionaryState | null;
      if (!raw || typeof raw !== 'object') {
        finish(null);
        return;
      }
      const extraBridgeUrl = sanitizeExtensionUrl(raw.extraBridgeUrl);
      if (!extraBridgeUrl) {
        finish(null);
        return;
      }
      const dictionaryUrl = sanitizeExtensionUrl(raw.dictionaryUrl);
      const extraProviders = Array.isArray(raw.extraProviders)
        ? raw.extraProviders.filter((p): p is 'bing' | 'youdao' =>
            p === 'bing' || p === 'youdao'
          )
        : [];
      const customDictionaries = Array.isArray(raw.customDictionaries)
        ? raw.customDictionaries.filter(
            (d) =>
              d &&
              typeof d.id === 'string' &&
              typeof d.name === 'string' &&
              typeof d.url === 'string'
          )
        : [];
      finish({
        offlineConfigured: Boolean(raw.offlineConfigured && dictionaryUrl),
        offlineName:
          typeof raw.offlineName === 'string' ? raw.offlineName : undefined,
        dictionaryUrl,
        extraBridgeUrl,
        extraProviders,
        customDictionaries,
      });
    }
    window.addEventListener('message', onResponse);
    window.postMessage(
      { type: TOOL_DICTIONARY_STATE_REQUEST, requestId },
      location.origin
    );
  });
}

export function openExtensionDictionarySettings(): Promise<boolean> {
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
        event.data?.type !== OPEN_DICTIONARY_SETTINGS_RESPONSE ||
        event.data.requestId !== requestId
      )
        return;
      finish(Boolean(event.data.ok));
    }
    window.addEventListener('message', onResponse);
    window.postMessage(
      { type: OPEN_DICTIONARY_SETTINGS_REQUEST, requestId },
      location.origin
    );
  });
}
