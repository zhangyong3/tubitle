import { AI_TRANSLATION_ICON } from "../shared/ai-translation-icon";
import { dictionaryTokens } from "../shared/dictionary-lookup";
import { knownUiMessage, t } from "../shared/i18n";
import type {
  CaptionSentence,
  SubtitleAppearance,
  SubtitlePosition
} from "../shared/types";
import {
  clampNumber,
  normalizeSubtitlePosition,
  positionToViewport,
  viewportToPosition
} from "./positioning";

interface OverlayHandlers {
  onEnter: () => void;
  onLeave: () => void;
  onLookup: (word: string, sentence: CaptionSentence) => void;
  onCopy: (word: string) => Promise<void>;
  onPositionChange: (position: SubtitlePosition) => void;
  onAnalyze: () => void;
  onAskVoice: (sentence: CaptionSentence) => void;
  onSwitchTranslation: () => void;
}

const STYLES = `
  :host{all:initial;position:fixed;z-index:2147483646;left:50%;top:74%;transform:translate(-50%,-50%);width:min(900px,88vw);pointer-events:none;font-family:Inter,system-ui,-apple-system,"PingFang SC",sans-serif}
  *{box-sizing:border-box}.panel{position:relative;display:none;pointer-events:auto;text-align:center;color:#fff}.panel.visible{display:block}
  .caption{display:none;position:relative;isolation:isolate;grid-template-columns:minmax(0,1fr);align-items:center;gap:5px;max-width:calc(100% - 80px);padding:10px 12px;cursor:grab;touch-action:none}.caption.visible{display:inline-grid}.caption.dragging{cursor:grabbing}
  .caption::before{content:"";position:absolute;z-index:-1;inset:var(--caption-backdrop-inset,0);border-radius:12px;background:rgba(48,48,48,.28)}
  .caption:is(:hover,:has(.caption-action:focus-visible))::before{inset:var(--caption-backdrop-active-inset,var(--caption-backdrop-inset,0))}
  .english,.chinese{grid-column:1;max-width:100%;line-height:1.42;text-wrap:balance;overflow-wrap:anywhere;cursor:default;text-shadow:0 1px 3px rgba(0,0,0,.92),0 0 5px rgba(0,0,0,.55)}.english{font-size:var(--tt-english-size,19px);font-weight:680;letter-spacing:.01em;color:var(--tt-english-color,#fff)}.chinese{font-size:var(--tt-chinese-size,20px);font-weight:520;color:var(--tt-chinese-color,#ffe58f)}.chinese.hidden{display:none}
  .english{white-space:pre-line}
  .ai-translation-mark{display:inline-flex;margin-inline-end:5px;vertical-align:middle;color:#d6c6ff;filter:drop-shadow(0 1px 2px rgba(0,0,0,.65))}
  .ai-translation-mark[hidden]{display:none}.ai-translation-mark svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
  @media (prefers-reduced-motion:no-preference){.ai-translation-mark[data-intro]{animation:ai-translation-intro .25s ease-out}}
  @keyframes ai-translation-intro{from{opacity:.55;filter:drop-shadow(0 0 4px #b29aff)}to{opacity:1}}
  .translation-switch{margin-inline-start:8px;padding:2px 7px;border:1px solid rgba(255,255,255,.45);border-radius:5px;background:rgba(12,13,18,.8);color:#fff;font-family:inherit;font-size:12px;font-weight:600;line-height:1.5;cursor:pointer;white-space:nowrap}.translation-switch[hidden]{display:none}.translation-switch:hover{background:#534387}.translation-switch:focus-visible{outline:2px solid #fff;outline-offset:2px}
  .word{position:relative;border-radius:4px;cursor:pointer;transition:background .12s,color .12s;user-select:none}.word:hover{background:#7c5cff;color:#fff}.word.copied::after,.word.copy-error::after{content:attr(data-copy-success);position:absolute;z-index:4;left:50%;top:-8px;transform:translate(-50%,-100%);border:1px solid rgba(255,255,255,.22);border-radius:7px;padding:4px 7px;background:#7c5cff;color:#fff;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,.35)}.word.copy-error::after{content:attr(data-copy-error);background:#b83a4b}
  .caption-actions{position:absolute;left:var(--caption-actions-left,100%);top:var(--caption-actions-top,50%);transform:translateY(-50%);display:flex;flex-direction:column;gap:3px;align-items:center;opacity:0;pointer-events:none}
  .caption:is(:hover,:has(.caption-action:focus-visible)) .caption-actions{opacity:1;pointer-events:auto}
  .caption-action{display:grid;width:30px;height:30px;place-items:center;appearance:none;border:0;border-radius:50%;padding:0;background:transparent;color:#d8ceff;cursor:pointer;transition:background .15s,color .15s}
  .caption-action:hover,.caption-action:focus-visible{background:#534387;color:#fff;outline:none}
  .caption-action:active{background:#6a54ac}
  .caption-action svg{width:19px;height:19px;filter:drop-shadow(0 1px 2px rgba(0,0,0,.8));fill:none;stroke:currentColor;stroke-width:1.55;stroke-linecap:round;stroke-linejoin:round}
  .status{display:none;margin:0 auto 8px;width:max-content;max-width:80vw;padding:7px 11px;border-radius:8px;background:rgba(12,13,18,.85);color:#d9dae2;font-size:12px}.status.visible{display:block}.status.error{color:#ffb4b4}
`;

const tokenize = dictionaryTokens;

export class SubtitleOverlay {
  private readonly host = document.createElement("div");
  private readonly panel: HTMLDivElement;
  private readonly english: HTMLDivElement;
  private readonly chinese: HTMLDivElement;
  private readonly aiTranslationMark: HTMLSpanElement;
  private readonly translationText: HTMLSpanElement;
  private readonly translationSwitch: HTMLButtonElement;
  private readonly status: HTMLDivElement;
  private readonly caption: HTMLDivElement;
  private readonly actions: HTMLDivElement;
  private readonly captionResize: ResizeObserver;
  private layoutFrame?: number;
  private sentence?: CaptionSentence;
  private translationError?: string;
  private aiTranslationIntroduced = false;
  private chineseVisible = true;
  private position: SubtitlePosition = { xPercent: 50, yPercent: 74 };
  private videoBounds?: DOMRect;
  private wordClickTimer?: number;
  private wordFeedbackTimer?: number;
  private drag?: { pointerId: number; offsetX: number; offsetY: number };

  constructor(private readonly handlers: OverlayHandlers) {
    this.host.id = "tubetitle-root";
    const root = this.host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = STYLES;
    root.append(style);

    this.panel = document.createElement("div");
    this.panel.className = "panel";
    this.panel.innerHTML = `
      <div class="status"></div>
      <div class="caption">
        <div class="english"></div>
        <div class="chinese">
          <span class="ai-translation-mark" role="img" hidden>${AI_TRANSLATION_ICON}</span><span class="translation-text"></span><button class="translation-switch" type="button" hidden></button>
        </div>
        <div class="caption-actions">
          <button class="caption-action" type="button" data-action="analyze">${AI_TRANSLATION_ICON}</button>
          <button class="caption-action" type="button" data-action="voice">
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5.5 11.5v.5a6.5 6.5 0 0 0 13 0v-.5M12 18.5V22m-3 0h6"/></svg>
          </button>
        </div>
      </div>`;
    root.append(this.panel);
    this.english = this.panel.querySelector(".english")!;
    this.chinese = this.panel.querySelector(".chinese")!;
    this.aiTranslationMark = this.chinese.querySelector(".ai-translation-mark")!;
    this.translationText = this.chinese.querySelector(".translation-text")!;
    this.translationSwitch = this.chinese.querySelector("button")!;
    this.translationSwitch.addEventListener("click", () => this.handlers.onSwitchTranslation());
    this.status = this.panel.querySelector(".status")!;
    this.caption = this.panel.querySelector(".caption")!;
    this.actions = this.caption.querySelector(".caption-actions")!;
    this.captionResize = new ResizeObserver(() => this.scheduleCaptionLayout());
    this.captionResize.observe(this.english);
    this.captionResize.observe(this.chinese);

    this.panel.addEventListener("pointerenter", this.handlers.onEnter);
    this.panel.addEventListener("pointerleave", () => {
      this.handlers.onLeave();
    });
    this.caption.addEventListener("pointerdown", (event) => this.startDrag(event));
    this.caption.addEventListener("pointermove", (event) => this.moveDrag(event));
    this.caption.addEventListener("pointerup", (event) => this.endDrag(event));
    this.caption.addEventListener("pointercancel", (event) => this.endDrag(event));
    this.panel.querySelector('[data-action="analyze"]')?.addEventListener("click", () => {
      this.handlers.onAnalyze();
    });
    this.panel.querySelector('[data-action="voice"]')?.addEventListener("click", (event) => {
      if (event.isTrusted && this.sentence) this.handlers.onAskVoice(this.sentence);
    });
    this.localize();
    document.documentElement.append(this.host);
  }

  localize(): void {
    this.aiTranslationMark.title = t("已应用 AI 智能翻译");
    this.aiTranslationMark.setAttribute("aria-label", this.aiTranslationMark.title);
    this.translationSwitch.textContent = t("切换翻译引擎");
    if (this.translationError) this.renderTranslationError();
    const voice = this.panel.querySelector<HTMLButtonElement>('[data-action="voice"]')!;
    voice.title = t("问这句");
    voice.setAttribute("aria-label", voice.title);
    const action = this.panel.querySelector<HTMLButtonElement>('[data-action="analyze"]')!;
    action.title = t("AI 解析本句");
    action.setAttribute("aria-label", action.title);
    if (this.status.dataset.message) this.status.textContent = t(this.status.dataset.message);
    for (const word of this.english.querySelectorAll<HTMLElement>(".word")) {
      word.title = t("单击复制，双击查询");
      word.dataset.copySuccess = t("已复制");
      word.dataset.copyError = t("复制失败");
    }
  }

  setEnabled(enabled: boolean): void {
    this.host.style.display = enabled ? "block" : "none";
  }

  setCaptionsVisible(visible: boolean): void {
    // Keep the active sentence and translation so toggling CC restores them immediately.
    this.caption.style.display = visible ? "" : "none";
    if (visible) this.scheduleCaptionLayout();
  }

  setChineseVisible(visible: boolean): void {
    this.chineseVisible = visible;
    this.chinese.classList.toggle("hidden", !visible);
    this.scheduleCaptionLayout();
  }

  setAppearance(appearance: SubtitleAppearance): void {
    this.host.style.setProperty("--tt-english-size", `${clampNumber(appearance.englishFontSize, 14, 48, 19)}px`);
    this.host.style.setProperty("--tt-chinese-size", `${clampNumber(appearance.chineseFontSize, 12, 42, 20)}px`);
    this.host.style.setProperty("--tt-english-color", validColor(appearance.englishColor, "#ffffff"));
    this.host.style.setProperty("--tt-chinese-color", validColor(appearance.chineseColor, "#ffe58f"));
    this.scheduleCaptionLayout();
  }

  setPosition(position: SubtitlePosition): void {
    this.position = normalizeSubtitlePosition(position);
    this.applyVideoPosition();
  }

  updateVideoBounds(bounds: DOMRect): void {
    this.videoBounds = bounds;
    this.host.style.width = `${Math.max(260, Math.min(900, bounds.width * 0.92))}px`;
    this.applyVideoPosition();
  }

  attachTo(parent: Element): void {
    if (this.host.parentElement !== parent) parent.append(this.host);
  }

  showSentence(sentence: CaptionSentence): void {
    if (this.sentence?.id === sentence.id) return;
    this.sentence = sentence;
    this.showTranslation(sentence.id, "");
    this.panel.classList.add("visible");
    this.caption.classList.add("visible");
    window.clearTimeout(this.wordClickTimer);
    window.clearTimeout(this.wordFeedbackTimer);
    this.english.replaceChildren();
    for (const token of tokenize(sentence.text)) {
      if (!token.word) {
        this.english.append(document.createTextNode(token.value));
        continue;
      }
      const span = document.createElement("span");
      span.className = "word";
      span.textContent = token.value;
      span.title = t("单击复制，双击查询");
      span.dataset.copySuccess = t("已复制");
      span.dataset.copyError = t("复制失败");
      span.addEventListener("click", (event) => this.handleWordClick(event, span, token.value));
      span.addEventListener("dblclick", (event) => this.handleWordDoubleClick(event, token.value, sentence));
      this.english.append(span);
    }
    this.chinese.classList.toggle("hidden", !this.chineseVisible);
    this.scheduleCaptionLayout();
  }

  hideSentence(): void {
    this.sentence = undefined;
    this.caption.classList.remove("visible");
    if (!this.status.classList.contains("visible")) this.panel.classList.remove("visible");
  }

  resetAiTranslationEffect(): void {
    this.aiTranslationIntroduced = false;
    if (this.sentence && !this.aiTranslationMark.hidden) this.showTranslation(this.sentence.id, "");
  }

  showTranslation(sentenceId: string, translation: string, ai = false): void {
    if (this.sentence?.id !== sentenceId) return;
    this.aiTranslationMark.hidden = !ai || !translation;
    if (this.aiTranslationMark.hidden) {
      this.aiTranslationMark.removeAttribute("data-intro");
    } else if (this.chineseVisible && !this.aiTranslationIntroduced) {
      this.aiTranslationIntroduced = true;
      this.aiTranslationMark.setAttribute("data-intro", "");
    }
    this.translationError = undefined;
    this.translationText.textContent = translation;
    this.translationText.removeAttribute("title");
    this.translationSwitch.hidden = true;
    this.scheduleCaptionLayout();
  }

  showTranslationError(sentenceId: string, message = "翻译暂时不可用"): void {
    if (this.sentence?.id !== sentenceId) return;
    this.translationError = message;
    this.renderTranslationError();
  }

  private renderTranslationError(): void {
    this.aiTranslationMark.hidden = true;
    this.aiTranslationMark.removeAttribute("data-intro");
    const detail = t(knownUiMessage(this.translationError, "翻译暂时不可用"));
    this.translationText.textContent = this.translationError === "今日匿名双语翻译额度已用完，请登录Tubitle开启更高额度" ? detail : t("翻译暂时不可用");
    this.translationText.title = detail;
    this.translationSwitch.hidden = false;
    this.scheduleCaptionLayout();
  }

  showStatus(message: string, error = false): void {
    this.panel.classList.add("visible");
    this.status.dataset.message = message;
    this.status.textContent = t(message);
    this.status.className = `status visible${error ? " error" : ""}`;
  }

  clearStatus(): void {
    this.status.className = "status";
    this.status.textContent = "";
    if (!this.sentence) this.panel.classList.remove("visible");
  }

  destroy(): void {
    window.clearTimeout(this.wordClickTimer);
    window.clearTimeout(this.wordFeedbackTimer);
    this.captionResize.disconnect();
    if (this.layoutFrame !== undefined) window.cancelAnimationFrame(this.layoutFrame);
    this.host.remove();
  }

  private scheduleCaptionLayout(): void {
    if (this.layoutFrame !== undefined) return;
    this.layoutFrame = window.requestAnimationFrame(() => {
      this.layoutFrame = undefined;
      if (!this.sentence) return;
      const caption = this.caption.getBoundingClientRect();
      if (!caption.width || !caption.height) return;

      const range = document.createRange();
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      // Balanced wrapping can leave empty space inside a full-width caption
      // column. Use the rendered line fragments as the edge of the subtitle.
      for (const line of [this.english, this.chinese]) {
        range.selectNodeContents(line);
        for (const rect of range.getClientRects()) {
          if (!rect.width || !rect.height) continue;
          left = Math.min(left, rect.left);
          top = Math.min(top, rect.top);
          right = Math.max(right, rect.right);
          bottom = Math.max(bottom, rect.bottom);
        }
      }
      if (!Number.isFinite(left)) return;

      const paddingX = 12;
      const paddingY = 7;
      const actionGap = 8;
      const actionsLeft = right + actionGap;
      const actionsCenter = (top + bottom) / 2;
      const actionsSize = this.actions.getBoundingClientRect();
      const actionsTop = actionsCenter - actionsSize.height / 2;
      const actionsBottom = actionsCenter + actionsSize.height / 2;
      const inset = (contentTop: number, contentRight: number, contentBottom: number) =>
        `${contentTop - caption.top - paddingY}px ${caption.right - contentRight - paddingX}px ${caption.bottom - contentBottom - paddingY}px ${left - caption.left - paddingX}px`;
      this.caption.style.setProperty("--caption-backdrop-inset", inset(top, right, bottom));
      this.caption.style.setProperty("--caption-backdrop-active-inset", inset(
        Math.min(top, actionsTop),
        actionsLeft + actionsSize.width,
        Math.max(bottom, actionsBottom)
      ));
      this.caption.style.setProperty("--caption-actions-left", `${actionsLeft - caption.left}px`);
      this.caption.style.setProperty("--caption-actions-top", `${actionsCenter - caption.top}px`);
    });
  }

  private handleWordClick(event: MouseEvent, element: HTMLElement, word: string): void {
    event.stopPropagation();
    window.clearTimeout(this.wordClickTimer);
    this.wordClickTimer = window.setTimeout(() => { void this.copyWord(word, element); }, 220);
  }

  private handleWordDoubleClick(event: MouseEvent, word: string, sentence: CaptionSentence): void {
    event.preventDefault();
    event.stopPropagation();
    window.clearTimeout(this.wordClickTimer);
    this.handlers.onLookup(word, sentence);
  }

  private async copyWord(word: string, element: HTMLElement): Promise<void> {
    window.clearTimeout(this.wordFeedbackTimer);
    element.classList.remove("copied", "copy-error");
    try {
      await this.handlers.onCopy(word);
      element.classList.add("copied");
    } catch {
      element.classList.add("copy-error");
    }
    this.wordFeedbackTimer = window.setTimeout(() => {
      element.classList.remove("copied", "copy-error");
    }, 1000);
  }

  private startDrag(event: PointerEvent): void {
    if (event.target !== this.caption || !this.videoBounds) return;
    const anchor = positionToViewport(this.videoBounds, this.position);
    this.drag = { pointerId: event.pointerId, offsetX: event.clientX - anchor.x, offsetY: event.clientY - anchor.y };
    this.caption.setPointerCapture(event.pointerId);
    this.caption.classList.add("dragging");
    event.preventDefault();
  }

  private moveDrag(event: PointerEvent): void {
    if (!this.drag || this.drag.pointerId !== event.pointerId || !this.videoBounds) return;
    this.position = viewportToPosition(
      this.videoBounds,
      event.clientX - this.drag.offsetX,
      event.clientY - this.drag.offsetY
    );
    this.applyVideoPosition();
  }

  private endDrag(event: PointerEvent): void {
    if (!this.drag || this.drag.pointerId !== event.pointerId) return;
    this.drag = undefined;
    this.caption.classList.remove("dragging");
    if (this.caption.hasPointerCapture(event.pointerId)) this.caption.releasePointerCapture(event.pointerId);
    this.handlers.onPositionChange({ ...this.position });
  }

  private applyVideoPosition(): void {
    if (!this.videoBounds) return;
    const point = positionToViewport(this.videoBounds, this.position);
    this.host.style.left = `${point.x}px`;
    this.host.style.top = `${point.y}px`;
  }
}

function validColor(value: string, fallback: string): string {
  return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}
