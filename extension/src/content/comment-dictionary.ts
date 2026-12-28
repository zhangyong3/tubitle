import { panelOrigin } from "./panel-origin";
import {
  applySavedPopupSize,
  attachPopupResize,
  moveLookupPopup,
  clampPopupSize,
  POPUP_RESIZE_STYLES,
} from "./popup-resize";
import { t } from "../shared/i18n";
import type { SubtitleLookupSource, TranscriptPanelFrameMessage, TranscriptPanelHostMessage } from "../shared/types";

const DEFAULT_WIDTH = 468;
const DEFAULT_HEIGHT = 720;

const STYLES = `
  :host{all:initial;position:fixed;z-index:2147483647;display:block;width:min(${DEFAULT_WIDTH}px,calc(100vw - 20px));height:min(${DEFAULT_HEIGHT}px,calc(100dvh - 20px))}
  iframe{display:block;box-sizing:border-box;width:100%;height:100%;border:1px solid #393c4b;border-radius:13px;background:#111219;box-shadow:0 12px 36px #0006}
  ${POPUP_RESIZE_STYLES}
`;

export class CommentDictionary {
  private popup?: { host: HTMLElement; frame: HTMLIFrameElement; listeners: AbortController; ready: boolean };
  private word = "";
  private subtitle?: SubtitleLookupSource;
  private anchor?: DOMRectReadOnly;

  open(word: string, anchor: DOMRectReadOnly, subtitle?: SubtitleLookupSource): void {
    this.word = word;
    this.subtitle = subtitle;
    this.anchor = anchor;
    if (!this.popup) {
      const host = document.createElement("div");
      host.setAttribute("role", "dialog");
      const root = host.attachShadow({ mode: "closed" });
      const style = document.createElement("style");
      style.textContent = STYLES;
      const frame = document.createElement("iframe");
      frame.allow = "translator; clipboard-write";
      const url = chrome.runtime.getURL("sidepanel.html?embedded=lookup");
      const origin = panelOrigin(chrome.runtime.getURL("").slice(0, -1));
      frame.src = url;
      root.append(style, frame);
      const listeners = new AbortController();
      const options = { signal: listeners.signal };
      const popup = { host, frame, listeners, ready: false };
      this.popup = popup;
      attachPopupResize(host, root, listeners.signal);
      applySavedPopupSize(host, DEFAULT_WIDTH, DEFAULT_HEIGHT, () => this.position());
      window.addEventListener("message", (event: MessageEvent<TranscriptPanelFrameMessage>) => {
        if (event.source !== frame.contentWindow || panelOrigin(event.origin) !== origin || event.data?.source !== "tubitle-panel") return;
        if (event.data.type === "PANEL_READY") {
          popup.ready = true;
          this.sendLookup();
        } else if (event.data.type === "MOVE_LOOKUP") {
          moveLookupPopup(host, event.data.dx, event.data.dy);
        } else if (event.data.type === "COLLAPSE_PANEL") this.close();
      }, options);
      window.addEventListener("resize", () => this.position(), options);
      this.localize();
      document.documentElement.append(host);
    }
    this.position();
    this.sendLookup();
  }

  close(): void {
    this.popup?.listeners.abort();
    this.popup?.host.remove();
    this.popup = undefined;
    this.anchor = undefined;
    this.word = "";
    this.subtitle = undefined;
  }

  localize(): void {
    if (!this.popup) return;
    const label = t("查词");
    this.popup.frame.title = label;
    this.popup.host.setAttribute("aria-label", label);
  }

  private sendLookup(): void {
    if (!this.popup?.ready) return;
    const message: TranscriptPanelHostMessage = {
      source: "tubitle-host",
      type: "LOOKUP_WORD",
      word: this.word,
      ...(this.subtitle ? { subtitle: this.subtitle } : {}),
    };
    this.popup.frame.contentWindow?.postMessage(message, panelOrigin(chrome.runtime.getURL("").slice(0, -1)));
  }

  private position(): void {
    if (!this.popup || !this.anchor) return;
    const { host } = this.popup;
    const rect = host.getBoundingClientRect();
    const clamped = clampPopupSize(
      { width: rect.width || DEFAULT_WIDTH, height: rect.height || DEFAULT_HEIGHT },
      window.innerWidth,
      window.innerHeight
    );
    if (rect.width > clamped.width) host.style.width = `${clamped.width}px`;
    if (rect.height > clamped.height) host.style.height = `${clamped.height}px`;
    const { width, height } = clamped;
    const { left, top, bottom } = this.anchor;
    const below = bottom + 8;
    const above = top - height - 8;
    const y = below + height <= window.innerHeight - 10 ? below : Math.max(10, above);
    host.style.left = `${Math.max(10, Math.min(left, window.innerWidth - width - 10))}px`;
    host.style.top = `${Math.max(10, Math.min(y, window.innerHeight - height - 10))}px`;
  }
}
