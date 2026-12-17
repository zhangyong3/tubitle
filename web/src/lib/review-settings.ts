import {
  REVIEW_SETTINGS_REQUEST, REVIEW_SETTINGS_RESPONSE, type ReviewSettings,
} from '../../../extension/src/shared/review-messages';
import { REVIEW_SHORTCUTS } from '../../../extension/src/shared/review-shortcuts';

export function readReviewSettings(): Promise<ReviewSettings | null> {
  const requestId = crypto.randomUUID();
  return new Promise(resolve => {
    const timeout = window.setTimeout(() => finish(null), 2000);
    function finish(settings: ReviewSettings | null) {
      window.clearTimeout(timeout);
      window.removeEventListener('message', onResponse);
      resolve(settings);
    }
    function onResponse(event: MessageEvent) {
      if (event.source !== window || event.origin !== location.origin ||
        event.data?.type !== REVIEW_SETTINGS_RESPONSE || event.data.requestId !== requestId) return;
      const settings = event.data.settings as ReviewSettings | null;
      if (!settings?.shortcuts || !REVIEW_SHORTCUTS.every(action => typeof settings.shortcuts[action] === 'string')) {
        finish(null);
        return;
      }
      const url = settings.dictionaryUrl;
      const dictionaryUrl = typeof url === 'string' && /^chrome-extension:\/\/[a-p]{32}\/learning-dictionary\.html$/.test(url)
        ? url : null;
      finish({ shortcuts: settings.shortcuts, dictionaryUrl });
    }
    window.addEventListener('message', onResponse);
    window.postMessage({ type: REVIEW_SETTINGS_REQUEST, requestId }, location.origin);
  });
}
