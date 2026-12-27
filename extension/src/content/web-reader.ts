import {
  MAX_SELECTION_POPUP_LENGTH,
  SOFT_ANALYSIS_SELECTION_LIMIT,
  truncateToFirstTwoSentences,
} from "../../../web/src/lib/analysis-prompt";
import { analysisSections } from "../shared/analysis-layout";
import { dictionaryWordAtOffset } from "../shared/dictionary-lookup";
import { speakDictionaryWord } from "../shared/dictionary-speech";
import { initializeI18n, t } from "../shared/i18n";
import type { LearningOwner } from "../shared/learning-sync";
import { sendMessage } from "../shared/messaging";
import type {
  SubtitleLookupSource,
  TranscriptPanelFrameMessage,
  TranscriptPanelHostMessage,
} from "../shared/types";
import {
  buildWebTextFragmentUrl,
  extractSentenceAtOffset,
} from "../shared/web-anchor";
import { panelOrigin } from "./panel-origin";
import {
  applySavedPopupSize,
  attachPopupResize,
  clampPopupSize,
  POPUP_RESIZE_STYLES,
} from "./popup-resize";

declare global {
  interface Window {
    __tubitleWebReader?: {
      active: boolean;
      enable(): void;
      disable(): void;
    };
  }
}

const DEFAULT_LOOKUP_WIDTH = 468;
const DEFAULT_LOOKUP_HEIGHT = 700;

const LOOKUP_STYLES = `
  :host{all:initial;position:fixed;z-index:2147483647;display:block;width:min(${DEFAULT_LOOKUP_WIDTH}px,calc(100vw - 20px));height:min(${DEFAULT_LOOKUP_HEIGHT}px,calc(100dvh - 20px))}
  iframe{display:block;box-sizing:border-box;width:100%;height:100%;border:1px solid #393c4b;border-radius:13px;background:#111219;box-shadow:0 12px 36px #0006}
  ${POPUP_RESIZE_STYLES}
`;

const BADGE_STYLES = `
  :host{all:initial;position:fixed;z-index:2147483647;display:block;font-family:system-ui,-apple-system,"PingFang SC",sans-serif}
  .bar{display:inline-flex;align-items:center;gap:4px;padding:4px;border-radius:10px;background:#191b24;border:1px solid #3c3f55;box-shadow:0 10px 28px #0007}
  .hint{padding:0 6px;font:500 11px/1.3 system-ui,-apple-system,sans-serif;color:#fbbf24;white-space:nowrap}
  button{border:0;border-radius:7px;padding:5px 10px;font:600 12px/1.3 system-ui,-apple-system,sans-serif;cursor:pointer;color:#eceef5;background:transparent;white-space:nowrap}
  button:hover{background:#2a2442;color:#d6caff}
  button.primary{background:#6848ce;color:#fff}
  button.primary:hover{background:#593bbb}
`;

const ANALYSIS_CARD_STYLES = `
  :host{all:initial;position:fixed;z-index:2147483647;display:block;width:min(440px,calc(100vw - 24px));max-height:min(560px,calc(100dvh - 24px));font-family:system-ui,-apple-system,"PingFang SC",sans-serif}
  .card{display:flex;flex-direction:column;max-height:inherit;border-radius:13px;border:1px solid #393c4b;background:#151722;color:#eceef5;box-shadow:0 14px 38px #0008;overflow:hidden}
  header{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 13px;border-bottom:1px solid #292c38;background:#191b26}
  header strong{font-size:13px;color:#cbbcff}
  .close{border:0;background:transparent;color:#9ca0ad;font-size:16px;cursor:pointer;padding:2px 6px;border-radius:6px}
  .close:hover{background:#242735;color:#fff}
  .body{padding:12px 14px;overflow-y:auto;display:grid;gap:10px;font-size:13px;line-height:1.58}
  blockquote{margin:0;padding:8px 10px;border-left:3px solid #8d70ff;background:#1e2030;border-radius:0 8px 8px 0;font-size:13px;color:#e6e8f4}
  .sec{padding:9px 11px;border-radius:9px;background:#1d1f2d;border:1px solid #2b2e40}
  .sec h4{margin:0 0 4px;font-size:12px;color:#bdaeff}
  .sec p,.sec ul{margin:0}
  .sec ul{padding-left:18px}
  .status{color:#9ca0ad;font-size:12px}
  .error{color:#ffb8b8;font-size:12.5px}
  footer{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 13px;border-top:1px solid #292c38;background:#191b26}
  .save{border:0;border-radius:8px;padding:7px 12px;background:#6848ce;color:#fff;font:600 12.5px/1.3 system-ui,sans-serif;cursor:pointer}
  .save:hover{background:#593bbb}
  .save:disabled{opacity:.6;cursor:default}
  .saved-msg{font-size:12px;color:#70d7a6}
`;

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return true;
  return Boolean(
    target.closest(
      "a, button, input, textarea, select, [contenteditable='true'], [role='button']"
    )
  );
}

class WebLookupPopup {
  private popup?: {
    host: HTMLElement;
    frame: HTMLIFrameElement;
    listeners: AbortController;
    ready: boolean;
  };
  private word = "";
  private subtitle?: SubtitleLookupSource;
  private anchor?: DOMRectReadOnly;

  open(
    word: string,
    subtitle: SubtitleLookupSource,
    anchor: DOMRectReadOnly
  ): void {
    this.word = word;
    this.subtitle = subtitle;
    this.anchor = anchor;
    if (!this.popup) {
      const host = document.createElement("div");
      host.setAttribute("role", "dialog");
      host.setAttribute("aria-label", t("查词"));
      const root = host.attachShadow({ mode: "closed" });
      const style = document.createElement("style");
      style.textContent = LOOKUP_STYLES;
      const frame = document.createElement("iframe");
      frame.allow = "translator; clipboard-write";
      frame.title = t("查词");
      const url = chrome.runtime.getURL(
        `sidepanel.html?embedded=lookup&hostOrigin=${encodeURIComponent(location.origin)}`
      );
      const extOrigin = panelOrigin(chrome.runtime.getURL("").slice(0, -1));
      frame.src = url;
      root.append(style, frame);

      const listeners = new AbortController();
      const popup = { host, frame, listeners, ready: false };
      this.popup = popup;
      attachPopupResize(host, root, listeners.signal);
      applySavedPopupSize(
        host,
        DEFAULT_LOOKUP_WIDTH,
        DEFAULT_LOOKUP_HEIGHT,
        () => this.position()
      );

      window.addEventListener(
        "message",
        (event: MessageEvent<TranscriptPanelFrameMessage>) => {
          if (
            event.source !== frame.contentWindow ||
            panelOrigin(event.origin) !== extOrigin ||
            event.data?.source !== "tubitle-panel"
          )
            return;
          if (event.data.type === "PANEL_READY") {
            popup.ready = true;
            this.sendLookup();
          } else if (event.data.type === "COLLAPSE_PANEL") {
            this.close();
          }
        },
        { signal: listeners.signal }
      );
      window.addEventListener("resize", () => this.position(), {
        signal: listeners.signal,
      });
      document.addEventListener(
        "mousedown",
        (e) => {
          if (e.target !== host && !host.contains(e.target as Node))
            this.close();
        },
        { signal: listeners.signal }
      );
      document.documentElement.append(host);
    }
    this.position();
    this.sendLookup();
  }

  close(): void {
    this.popup?.listeners.abort();
    this.popup?.host.remove();
    this.popup = undefined;
  }

  private sendLookup(): void {
    if (!this.popup?.ready) return;
    const message: TranscriptPanelHostMessage = {
      source: "tubitle-host",
      type: "LOOKUP_WORD",
      word: this.word,
      subtitle: this.subtitle,
    };
    this.popup.frame.contentWindow?.postMessage(
      message,
      panelOrigin(chrome.runtime.getURL("").slice(0, -1))
    );
  }

  private position(): void {
    if (!this.popup || !this.anchor) return;
    const { host } = this.popup;
    const rect = host.getBoundingClientRect();
    const clamped = clampPopupSize(
      {
        width: rect.width || DEFAULT_LOOKUP_WIDTH,
        height: rect.height || DEFAULT_LOOKUP_HEIGHT,
      },
      window.innerWidth,
      window.innerHeight
    );
    if (rect.width > clamped.width) host.style.width = `${clamped.width}px`;
    if (rect.height > clamped.height) host.style.height = `${clamped.height}px`;
    const { width, height } = clamped;
    const { left, top, bottom } = this.anchor;
    const below = bottom + 8;
    const above = top - height - 8;
    const y =
      below + height <= window.innerHeight - 10 ? below : Math.max(10, above);
    host.style.left = `${Math.max(10, Math.min(left, window.innerWidth - width - 10))}px`;
    host.style.top = `${Math.max(10, Math.min(y, window.innerHeight - height - 10))}px`;
  }
}

class WebSelectionAnalyzer {
  private badgeHost?: HTMLElement;
  private cardHost?: HTMLElement;
  private port?: chrome.runtime.Port;

  showBadge(
    sentence: string,
    paragraph: string,
    rect: DOMRectReadOnly,
    onLookupFirst: () => void
  ): void {
    this.hideBadge();
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = BADGE_STYLES;
    const bar = document.createElement("div");
    bar.className = "bar";

    const isTooLong = sentence.length > SOFT_ANALYSIS_SELECTION_LIMIT;

    const lookupBtn = document.createElement("button");
    lookupBtn.type = "button";
    lookupBtn.textContent = t("查词");
    lookupBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      this.hideBadge();
      onLookupFirst();
    });

    const analyzeBtn = document.createElement("button");
    analyzeBtn.type = "button";
    analyzeBtn.className = "primary";
    analyzeBtn.textContent = isTooLong ? t("仅分析前两句") : t("难句分析");
    analyzeBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      this.hideBadge();
      const targetSentence = isTooLong
        ? truncateToFirstTwoSentences(sentence)
        : sentence;
      this.openAnalysisCard(targetSentence, paragraph, rect);
    });

    if (isTooLong) {
      const hint = document.createElement("span");
      hint.className = "hint";
      hint.textContent = t("选区过长（最多 800 字）");
      bar.append(hint, analyzeBtn, lookupBtn);
    } else {
      bar.append(lookupBtn, analyzeBtn);
    }
    root.append(style, bar);
    const estWidth = isTooLong ? 300 : 160;
    host.style.left = `${Math.max(10, Math.min(rect.left + rect.width / 2 - estWidth / 2, window.innerWidth - estWidth - 10))}px`;
    host.style.top = `${Math.max(10, rect.top - 40)}px`;
    document.documentElement.append(host);
    this.badgeHost = host;
  }

  hideBadge(): void {
    this.badgeHost?.remove();
    this.badgeHost = undefined;
  }

  closeAll(): void {
    this.hideBadge();
    this.port?.disconnect();
    this.port = undefined;
    this.cardHost?.remove();
    this.cardHost = undefined;
  }

  private openAnalysisCard(
    sentence: string,
    paragraph: string,
    anchor: DOMRectReadOnly
  ): void {
    this.closeAll();
    const host = document.createElement("div");
    host.setAttribute("role", "dialog");
    const root = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = ANALYSIS_CARD_STYLES;

    const card = document.createElement("div");
    card.className = "card";
    const header = document.createElement("header");
    const title = document.createElement("strong");
    title.textContent = `Tubitle · ${t("难句分析")}`;
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "close";
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => this.closeAll());
    header.append(title, closeBtn);

    const body = document.createElement("div");
    body.className = "body";
    const quote = document.createElement("blockquote");
    quote.textContent = sentence;
    const content = document.createElement("div");
    content.className = "status";
    content.textContent = t("正在解析…");
    body.append(quote, content);

    const footer = document.createElement("footer");
    footer.hidden = true;
    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "save";
    saveBtn.textContent = t("收藏到学习库");
    saveBtn.disabled = true;
    const statusSpan = document.createElement("span");
    statusSpan.className = "saved-msg";
    footer.append(saveBtn, statusSpan);

    let signedInOwner: LearningOwner | null = null;
    void sendMessage<LearningOwner>({ type: "GET_LEARNING_OWNER" })
      .then((owner) => {
        if (owner) {
          signedInOwner = owner;
          footer.hidden = false;
        }
      })
      .catch(() => undefined);

    card.append(header, body, footer);
    root.append(style, card);
    host.style.left = `${Math.max(12, Math.min(anchor.left, window.innerWidth - 456))}px`;
    host.style.top = `${Math.max(12, Math.min(anchor.bottom + 10, window.innerHeight - 360))}px`;
    document.documentElement.append(host);
    this.cardHost = host;

    let accumulated = "";
    const renderSections = () => {
      const sections = analysisSections(accumulated);
      if (!sections.length) {
        content.className = "";
        content.textContent = accumulated;
        return;
      }
      content.className = "";
      content.replaceChildren(
        ...sections.map((sec) => {
          const box = document.createElement("div");
          box.className = "sec";
          if (sec.heading) {
            const h4 = document.createElement("h4");
            h4.textContent = t(sec.heading);
            box.append(h4);
          }
          if (sec.lines.length > 1) {
            const ul = document.createElement("ul");
            for (const line of sec.lines) {
              const li = document.createElement("li");
              li.textContent = line;
              ul.append(li);
            }
            box.append(ul);
          } else {
            const p = document.createElement("p");
            p.textContent = sec.lines[0] ?? "";
            box.append(p);
          }
          return box;
        })
      );
    };

    const port = chrome.runtime.connect({ name: "web-analysis-stream" });
    this.port = port;
    port.onMessage.addListener(
      (msg: { delta?: string; done?: boolean; error?: string }) => {
        if (msg.delta) {
          accumulated += msg.delta;
          renderSections();
        }
        if (msg.done) {
          saveBtn.disabled = false;
        }
        if (msg.error) {
          const err = document.createElement("div");
          err.className = "error";
          err.textContent = t(msg.error);
          body.append(err);
        }
      }
    );
    port.postMessage({
      sentence,
      requestId: crypto.randomUUID(),
    });

    saveBtn.addEventListener("click", () => {
      saveBtn.disabled = true;
      void (async () => {
        const owner =
          signedInOwner ??
          (await sendMessage<LearningOwner>({
            type: "GET_LEARNING_OWNER",
          }).catch(() => null));
        if (!owner) {
          footer.hidden = true;
          return;
        }
        await sendMessage({
          type: "LEARNING_SYNC_ENQUEUE",
          owner,
          record: {
            clientRecordId: `web-s-${crypto.randomUUID()}`,
            kind: "sentence",
            text: sentence.slice(0, 2000),
            context: sentence.slice(0, 4000),
            contextParagraph: "",
            analysis: accumulated.slice(0, 50000),
            videoId: "",
            videoTitle: location.hostname.slice(0, 300),
            startSeconds: 0,
            sourceType: "web",
            sourceUrl: buildWebTextFragmentUrl(location.href, sentence),
            sourceLocator: JSON.stringify({ domain: location.hostname }),
          },
        });
        statusSpan.textContent = t("已收藏");
      })();
    });
  }
}

if (!window.__tubitleWebReader) {
  initializeI18n(true);
  const lookup = new WebLookupPopup();
  const analyzer = new WebSelectionAnalyzer();
  let controller: AbortController | undefined;

  const enable = () => {
    if (controller) return;
    controller = new AbortController();
    const { signal } = controller;

    document.addEventListener(
      "dblclick",
      (event: MouseEvent) => {
        if (isInteractiveTarget(event.target)) return;
        const caret = document.caretRangeFromPoint?.(
          event.clientX,
          event.clientY
        );
        if (!caret || caret.startContainer.nodeType !== Node.TEXT_NODE) return;
        const text = caret.startContainer.textContent ?? "";
        const token = dictionaryWordAtOffset(text, caret.startOffset);
        if (!token) return;
        const range = document.createRange();
        range.setStart(caret.startContainer, token.start);
        range.setEnd(caret.startContainer, token.end);
        const block =
          caret.startContainer.parentElement?.closest<HTMLElement>(
            "p, li, blockquote, article, div, section"
          ) ?? caret.startContainer.parentElement;
        const paragraph = (block?.innerText ?? text).replace(/\s+/gu, " ").trim();
        const sentence = extractSentenceAtOffset(text, caret.startOffset);
        const source: SubtitleLookupSource = {
          videoId: "",
          videoTitle: location.hostname.slice(0, 300),
          startMs: 0,
          context: sentence.slice(0, 4000),
          sourceType: "web",
          sourceUrl: buildWebTextFragmentUrl(location.href, sentence),
          sourceLocator: JSON.stringify({ domain: location.hostname }),
          contextParagraph: "",
        };
        speakDictionaryWord(token.word);
        analyzer.hideBadge();
        lookup.open(token.word, source, range.getBoundingClientRect());
      },
      { signal }
    );

    document.addEventListener(
      "mouseup",
      (event: MouseEvent) => {
        if (isInteractiveTarget(event.target)) return;
        window.setTimeout(() => {
          const sel = window.getSelection();
          const text = sel?.toString().trim() ?? "";
          if (
            text.length < 12 ||
            text.length > MAX_SELECTION_POPUP_LENGTH ||
            !text.includes(" ") ||
            !sel?.rangeCount
          ) {
            analyzer.hideBadge();
            return;
          }
          const range = sel.getRangeAt(0);
          const container = range.commonAncestorContainer;
          const hostEl =
            container.nodeType === Node.ELEMENT_NODE
              ? (container as Element)
              : container.parentElement;
          const block =
            hostEl?.closest<HTMLElement>(
              "p, li, blockquote, article, div, section"
            ) ?? hostEl;
          const paragraph = (block?.textContent ?? text)
            .replace(/\s+/gu, " ")
            .trim();
          const rect = range.getBoundingClientRect();
          if (rect.width === 0 && rect.height === 0) return;
          analyzer.showBadge(text, paragraph, rect, () => {
            const firstWord =
              text
                .split(/\s+/)[0]
                ?.replace(/^[^a-zA-Z]+|[^a-zA-Z'-]+$/g, "") || "";
            if (!firstWord) return;
            lookup.open(
              firstWord,
              {
                videoId: "",
                videoTitle: location.hostname.slice(0, 300),
                startMs: 0,
                context: text.slice(0, 4000),
                sourceType: "web",
                sourceUrl: buildWebTextFragmentUrl(location.href, text),
                sourceLocator: JSON.stringify({ domain: location.hostname }),
                contextParagraph: "",
              },
              rect
            );
          });
        }, 15);
      },
      { signal }
    );

    document.addEventListener(
      "keydown",
      (event: KeyboardEvent) => {
        if (event.key === "Escape") {
          lookup.close();
          analyzer.closeAll();
        }
      },
      { signal }
    );

    window.__tubitleWebReader!.active = true;
  };

  const disable = () => {
    controller?.abort();
    controller = undefined;
    lookup.close();
    analyzer.closeAll();
    if (window.__tubitleWebReader) window.__tubitleWebReader.active = false;
  };

  window.__tubitleWebReader = { active: false, enable, disable };
  enable();

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "WEB_READER_PING") {
      sendResponse({ ok: true, active: Boolean(window.__tubitleWebReader?.active) });
      return false;
    }
    if (msg?.type === "WEB_READER_SET_ACTIVE") {
      if (msg.active) enable();
      else disable();
      sendResponse({ ok: true, active: Boolean(window.__tubitleWebReader?.active) });
      return false;
    }
    return false;
  });
} else {
  window.__tubitleWebReader.enable();
}
