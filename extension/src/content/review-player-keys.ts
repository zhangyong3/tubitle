import { playbackShortcutFromEvent, shortcutsMatch } from "./shortcuts";
import { isReviewOrigin } from "../shared/review-bridge";
import { REVIEW_PLAYER_ACTION, REVIEW_PLAYER_ENABLE, REVIEW_PLAYER_READY } from "../shared/review-messages";
import { REVIEW_SHORTCUTS, type ReviewShortcuts } from "../shared/review-shortcuts";
import { getSettings } from "../shared/settings";

const parentOrigin = location.ancestorOrigins[0];
if (parentOrigin && window.parent === window.top && isReviewOrigin(parentOrigin)) {
  let shortcuts: ReviewShortcuts | undefined;
  const refresh = () => {
    void getSettings().then(settings => { shortcuts = settings.shortcuts; }).catch(() => undefined);
  };
  const enable = (event: MessageEvent) => {
    if (event.source !== window.parent || event.origin !== parentOrigin || event.data?.type !== REVIEW_PLAYER_ENABLE) return;
    window.removeEventListener("message", enable);
    refresh();
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area === "local" && changes.settings) refresh();
    });
    window.addEventListener("keydown", event => {
      const key = playbackShortcutFromEvent(event);
      if (!key || !shortcuts) return;
      const bindings = shortcuts;
      const action = REVIEW_SHORTCUTS.find(name => bindings[name] && shortcutsMatch(key, bindings[name]));
      if (!action) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      window.parent.postMessage({ type: REVIEW_PLAYER_ACTION, action }, parentOrigin);
    }, true);
  };
  window.addEventListener("message", enable);
  window.parent.postMessage({ type: REVIEW_PLAYER_READY }, parentOrigin);
}
