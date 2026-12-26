import { knownUiMessage } from "../shared/i18n";
import { dictionaryWordAtOffset } from "../shared/dictionary-lookup";
import { speakDictionaryWord } from "../shared/dictionary-speech";
import { CommentDictionary } from "./comment-dictionary";
import { analysisSections } from "../shared/analysis-layout";
import { streamSentenceAnalysis } from "../shared/analysis-stream";
import { requestChromeTranslation } from "../shared/chrome-translator";
import { t } from "../shared/i18n";
import { sourceLanguage } from "../shared/languages";
import type { LearningOwner } from "../shared/learning-sync";
import { sendMessage } from "../shared/messaging";
import { requestSubtitleTranslation } from "../shared/subtitle-translation";
import { decodeTextEntities } from "../shared/text-entities";
import type { ExtensionSettings } from "../shared/types";
import { extractSentenceAtOffset } from "../shared/web-anchor";
import { AI_TRANSLATION_ICON } from "../shared/ai-translation-icon";

const COMMENTS = "ytd-watch-flexy:not([hidden]) ytd-comments";
const COMMENT = "ytd-comment-view-model, ytd-comment-renderer";

const TOGGLE_STYLE = `
  :host{display:inline-flex;vertical-align:middle;--tt-default-text:#0f0f0f}
  :host-context(html[dark]){--tt-default-text:#f1f1f1}
  button{display:inline-flex;align-items:center;justify-content:center;min-height:32px;margin-inline-start:12px;padding:0 14px;border:0;border-radius:999px;white-space:nowrap;cursor:pointer;translate:0 var(--tt-sort-offset,0px);font:var(--tt-comment-font,500 14px/22px Roboto,Arial,sans-serif);color:var(--tt-comment-color,var(--tt-default-text));background:color-mix(in srgb,currentColor 10%,transparent)}
  button:hover,button[aria-pressed=true]{background:color-mix(in srgb,currentColor 20%,transparent)}
  button[aria-pressed=true]:hover{background:color-mix(in srgb,currentColor 27%,transparent)}
  button:focus-visible{outline:2px solid currentColor;outline-offset:2px}
`;
const ACTION_STYLE = `
  :host{display:inline-flex;vertical-align:middle}
  button{display:grid;place-items:center;width:18px;height:18px;margin-inline-start:7px;padding:0;border:0;background:transparent;color:var(--yt-spec-text-secondary,var(--tt-comment-color,CanvasText));cursor:pointer}
  button:hover,button:focus-visible{color:var(--yt-spec-text-primary,var(--tt-comment-color,CanvasText))}
  button:focus-visible{outline:none}
  button:hover svg,button:focus-visible svg{transform:scale(1.14)}
  button[aria-busy=true]{opacity:.55;cursor:progress}
  svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.55;stroke-linecap:round;stroke-linejoin:round}
`;
const TIMESTAMP_STYLE = `
  ytd-comments :is(#published-time-text, #published-time):has(> [data-tubitle-comment-control]) {
    display: inline-flex;
    align-items: center;
  }
`;
const RESULT_STYLE = `
  :host{display:block}
  [hidden]{display:none}
  .result{margin-block:6px;padding-inline-start:10px;border-inline-start:2px solid color-mix(in srgb,currentColor 28%,transparent);overflow-wrap:anywhere;white-space:pre-wrap;color:var(--yt-spec-text-primary,var(--tt-comment-color,CanvasText));font:var(--tt-comment-font,400 14px/1.5 Roboto,Arial,sans-serif)}
  .analysis{margin-block:8px;font-weight:400;line-height:1.55;white-space:normal}
  .analysis-section+.analysis-section{margin-block-start:10px}
  .analysis-section h3{margin:0 0 4px;font-size:.95em;font-weight:700}
  .analysis-section p,.analysis-entries{margin:0;text-align:start}
  .analysis-section p+p,.analysis-entries li+li{margin-block-start:4px}
  .analysis-body{padding-inline-start:8px}
  .analysis-entries{padding-inline-start:1.3em;list-style:disc}
  .analysis-error{margin:8px 0 0}
  .analysis-footer{margin-block-start:10px;display:flex;align-items:center;gap:8px}
  .analysis-save-btn{border:0;border-radius:7px;padding:5px 12px;background:#6848ce;color:#fff;font:600 12px/1.4 Roboto,Arial,sans-serif;cursor:pointer}
  .analysis-save-btn:hover:not(:disabled){background:#593bbb}
  .analysis-save-btn:disabled{opacity:.8;cursor:default}
  .analysis-save-btn.saved{background:color-mix(in srgb,#0f766e 18%,transparent);color:#0f766e}
  :host-context(html[dark]) .analysis-save-btn.saved{color:#5eead4}
  .error{color:var(--yt-spec-text-secondary,var(--tt-comment-color,CanvasText))}
`;

interface CommentRow {
  body: HTMLElement;
  text: string;
  actionHost: HTMLElement;
  button: HTMLButtonElement;
  resultHost: HTMLElement;
  translation: HTMLElement;
  analysis: HTMLElement;
  translationRequest?: AbortController;
  analysisRequest?: AbortController;
  translated?: string;
  analyzed?: string;
  translationError?: string;
  analysisError?: string;
  analysisOwner?: LearningOwner | null;
  analysisSaved?: boolean;
  analysisSaving?: boolean;
}

function surface(css: string, control = false) {
  const host = document.createElement("span");
  if (control) host.dataset.tubitleCommentControl = "";
  else host.dataset.tubitleCommentResult = "";
  const root = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = css;
  root.append(style);
  return { host, root };
}

function useCommentAppearance(host: HTMLElement, original: Element): void {
  const style = getComputedStyle(original.querySelector(".yt-core-attributed-string") ?? original);
  host.style.setProperty("--tt-comment-color", style.color);
  host.style.setProperty("--tt-comment-font", `${style.fontWeight} ${style.fontSize}/${style.lineHeight} ${style.fontFamily}`);
}

function placeAfter(anchor: Element, node: HTMLElement): void {
  if (anchor.nextElementSibling !== node) anchor.after(node);
}

function commentText(body: HTMLElement): string {
  // Read the entire text even when YouTube visually clamps the comment.
  const text = document.createTreeWalker(body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let value = "";
  while (text.nextNode()) {
    const node = text.currentNode;
    if (node.nodeType === Node.TEXT_NODE) value += node.nodeValue;
    else if (node instanceof HTMLBRElement) value += "\n";
    else if (node instanceof HTMLImageElement) value += node.alt;
  }
  return value.trim();
}

async function translateComment(text: string, settings: ExtensionSettings, signal: AbortSignal): Promise<string> {
  const { provider, targetLanguage, learningLanguage } = settings;
  let source = "";
  if (provider === "chrome-local") {
    const detected = await chrome.i18n.detectLanguage(text);
    const language = detected.languages[0]?.language;
    const known = detected.isReliable && language && /^[a-zA-Z-]{2,20}$/.test(language) && language !== "und";
    source = known ? language : sourceLanguage(text, learningLanguage);
  }
  const parts: string[] = [];
  const sentences = new Intl.Segmenter(source || undefined, { granularity: "sentence" });
  const chunks: string[] = [];
  let current = "";
  for (const { segment } of sentences.segment(text)) {
    if (current.length + segment.length > 1000 && current) {
      chunks.push(current);
      current = "";
    }
    if (segment.length <= 1000) current += segment;
    else {
      let rest = segment;
      while (rest.length > 1000) {
        const space = rest.slice(0, 999).search(/\s+\S*$/u);
        const end = space > 500 ? space + 1 : /[\uD800-\uDBFF]/u.test(rest[999]!) ? 999 : 1000;
        chunks.push(rest.slice(0, end));
        rest = rest.slice(end);
      }
      current = rest;
    }
  }
  if (current) chunks.push(current);
  for (const chunk of chunks) {
    signal.throwIfAborted();
    if (!chunk.trim()) { parts.push(chunk); continue; }
    const translation = provider === "chrome-local"
      ? await requestChromeTranslation(chunk, source, targetLanguage, signal)
      : await requestSubtitleTranslation({
        type: "TRANSLATE", text: chunk.trim(), targetLanguage, provider, purpose: "comment", priority: "prefetch",
      }, signal);
    parts.push(chunk.replace(/^(\s*)[\s\S]*?(\s*)$/u, (_, before, after) => before + decodeTextEntities(translation).trim() + after));
  }
  return parts.join("").trim();
}

export class YouTubeComments {
  private videoId: string | null = null;
  private settings?: ExtensionSettings;
  private container?: HTMLElement;
  private readonly dictionary = new CommentDictionary();
  private readonly rows = new Map<Element, CommentRow>();
  private translating = false;
  private activeTranslations = 0;
  private frame?: number;
  private readonly discovery = new MutationObserver(records => {
    if (!this.container?.isConnected) this.schedule();
    if (records.some(record => record.type === "attributes")) {
      const sort = this.toggle.host.previousElementSibling;
      if (sort) this.matchSortAppearance(sort);
      for (const row of this.rows.values()) {
        useCommentAppearance(row.resultHost, row.body);
        useCommentAppearance(row.actionHost, row.body);
      }
    }
  });
  private readonly observer = new MutationObserver(() => this.schedule());
  private readonly timestampStyle = document.createElement("style");
  private readonly toggle = surface(TOGGLE_STYLE, true);
  private readonly toggleButton = document.createElement("button");

  constructor(private readonly disconnected: (error: unknown) => boolean) {
    this.timestampStyle.textContent = TIMESTAMP_STYLE;
    this.toggleButton.type = "button";
    this.toggleButton.addEventListener("click", () => {
      this.translating = !this.translating;
      for (const row of this.rows.values()) {
        if (!this.translating) {
          row.translationRequest?.abort();
          row.translationRequest = undefined;
          row.translationError = undefined;
        }
        this.renderTranslation(row);
      }
      this.localizeToggle();
      this.translateNext();
    });
    this.toggle.root.append(this.toggleButton);
  }

  sync(videoId: string | null, settings: ExtensionSettings, translationChanged = false, analysisChanged = false): void {
    this.settings = settings;
    const activeVideo = settings.enabled ? videoId : null;
    if (this.videoId !== activeVideo) {
      this.destroy();
      this.videoId = activeVideo;
      if (activeVideo) {
        document.head.append(this.timestampStyle);
        this.discovery.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["dark", "light"] });
        this.refresh();
      }
    } else {
      for (const row of this.rows.values()) {
        if (translationChanged) {
          row.translationRequest?.abort();
          row.translationRequest = undefined;
          row.translated = row.translationError = undefined;
          this.renderTranslation(row);
        }
        if (analysisChanged) {
          row.analysisRequest?.abort();
          row.analysisRequest = undefined;
          row.analyzed = row.analysisError = undefined;
          this.renderAnalysis(row);
        }
      }
      this.translateNext();
    }
  }

  destroy(): void {
    this.videoId = null;
    this.translating = false;
    this.discovery.disconnect();
    this.observer.disconnect();
    this.container?.removeEventListener("dblclick", this.lookupCommentWord);
    this.container = undefined;
    this.dictionary.close();
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.toggle.host.remove();
    this.timestampStyle.remove();
    for (const element of this.rows.keys()) this.removeRow(element);
  }

  localize(): void {
    this.dictionary.localize();
    this.localizeToggle();
    for (const row of this.rows.values()) {
      this.renderTranslation(row);
      this.renderAnalysis(row);
    }
  }

  private localizeToggle(): void {
    this.toggleButton.textContent = this.translating ? t("隐藏翻译") : t("翻译评论");
    this.toggleButton.setAttribute("aria-pressed", String(this.translating));
  }

  private schedule(): void {
    if (this.frame !== undefined) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = undefined;
      this.refresh();
    });
  }

  private matchSortAppearance(sort: Element): void {
    const label = sort.querySelector("#icon-label, button") ?? sort.querySelector("#label");
    if (!label) return;
    useCommentAppearance(this.toggle.host, label);
    const sortBox = sort.getBoundingClientRect();
    const labelBox = label.getBoundingClientRect();
    const offset = labelBox.top + labelBox.height / 2 - sortBox.top - sortBox.height / 2;
    this.toggle.host.style.setProperty("--tt-sort-offset", `${offset}px`);
  }

  private readonly lookupCommentWord = (event: MouseEvent): void => {
    if (!(event.target instanceof Element) || event.target.closest("a, button, [contenteditable=true]")) return;
    const element = event.target.closest(COMMENT);
    const row = element && this.rows.get(element);
    if (!row?.body.contains(event.target)) return;
    const caret = document.caretRangeFromPoint(event.clientX, event.clientY);
    if (!caret) return;
    const node = caret.startContainer;
    if (node.nodeType !== Node.TEXT_NODE || !row.body.contains(node)) return;
    const text = node.textContent ?? "";
    const token = dictionaryWordAtOffset(text, caret.startOffset);
    if (!token) return;
    const range = document.createRange();
    range.setStart(node, token.start);
    range.setEnd(node, token.end);
    if (this.disconnected(undefined)) return;
    const language = (node.parentElement?.closest<HTMLElement>("[lang]:not(html)")?.lang || this.settings?.learningLanguage);
    speakDictionaryWord(text.slice(token.start, token.end), language);
    this.dictionary.open(token.word, range.getBoundingClientRect(), {
      videoId: this.videoId || "",
      videoTitle: document.title.replace(/ - YouTube$/, "").slice(0, 300),
      startMs: 0,
      sourceLanguage: language,
      context: extractSentenceAtOffset(text, caret.startOffset).slice(0, 4000),
      sourceType: "youtube",
    });
  };

  private refresh(): void {
    if (!this.videoId) return;
    const container = document.querySelector<HTMLElement>(COMMENTS);
    if (container !== this.container) {
      this.observer.disconnect();
      this.container?.removeEventListener("dblclick", this.lookupCommentWord);
      this.container = container ?? undefined;
      if (container) {
        this.observer.observe(container, { childList: true, subtree: true, characterData: true });
        container.addEventListener("dblclick", this.lookupCommentWord);
      }
    }
    const sort = container?.querySelector("ytd-comments-header-renderer #sort-menu, ytd-comments-header-renderer yt-sort-filter-sub-menu-renderer");
    if (sort) {
      const moved = sort.nextElementSibling !== this.toggle.host;
      placeAfter(sort, this.toggle.host);
      this.localizeToggle();
      // YouTube can render the sort label after inserting its outer container.
      if (moved || !this.toggle.host.style.getPropertyValue("--tt-sort-offset")) this.matchSortAppearance(sort);
    } else this.toggle.host.remove();

    for (const [element] of this.rows) if (!container?.contains(element)) this.removeRow(element);
    for (const element of container?.querySelectorAll(COMMENT) ?? []) {
      const body = element.querySelector<HTMLElement>("#content-text, yt-attributed-string#content");
      const published = element.querySelector("#published-time-text, #published-time");
      const text = body && body.closest(COMMENT) === element && published?.closest(COMMENT) === element ? commentText(body) : "";
      const existing = this.rows.get(element);
      if (!body || !published || !text) { if (existing) this.removeRow(element); continue; }
      if (existing && (existing.text !== text || existing.body !== body)) this.removeRow(element);
      const row = this.rows.get(element) ?? this.addRow(element, body, text);
      if (published.matches("a, button, [role=link]")) placeAfter(published, row.actionHost);
      else if (row.actionHost.parentElement !== published) published.append(row.actionHost);
      const expander = body.closest("ytd-expander");
      placeAfter(expander && element.contains(expander) ? expander : body, row.resultHost);
    }
    this.translateNext();
  }

  private addRow(element: Element, body: HTMLElement, text: string): CommentRow {
    const action = surface(ACTION_STYLE, true);
    const output = surface(RESULT_STYLE);
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = AI_TRANSLATION_ICON;
    const translation = document.createElement("div");
    translation.className = "result";
    const analysis = document.createElement("div");
    analysis.className = "result analysis";
    action.root.append(button);
    output.root.append(translation, analysis);
    const row = { body, text, actionHost: action.host, button, resultHost: output.host, translation, analysis };
    useCommentAppearance(output.host, body);
    useCommentAppearance(action.host, body);
    this.rows.set(element, row);
    button.addEventListener("click", () => void this.analyze(row));
    this.renderTranslation(row);
    this.renderAnalysis(row);
    return row;
  }

  private removeRow(element: Element): void {
    const row = this.rows.get(element)!;
    this.rows.delete(element);
    row.translationRequest?.abort();
    row.analysisRequest?.abort();
    row.actionHost.remove();
    row.resultHost.remove();
  }

  private renderTranslation(row: CommentRow): void {
    const { translation } = row;
    translation.lang = row.translated ? this.settings!.targetLanguage : "";
    translation.dir = "auto";
    translation.classList.toggle("error", !!row.translationError);
    translation.textContent = row.translated ?? (row.translationError ? t(knownUiMessage(row.translationError, "翻译暂时不可用")) : row.translationRequest ? t("正在翻译…") : "");
    translation.hidden = !this.translating || !translation.textContent;
  }

  private translateNext(): void {
    if (!this.translating || !this.settings) return;
    const concurrency = this.settings.provider === "chrome-local" ? 1 : 2;
    for (const row of this.rows.values()) {
      if (this.activeTranslations >= concurrency) break;
      if (row.translated !== undefined || row.translationRequest || row.translationError || !row.body.isConnected) continue;
      const request = row.translationRequest = new AbortController();
      this.activeTranslations++;
      this.renderTranslation(row);
      void translateComment(row.text, this.settings, request.signal).then((translation) => {
        if (!request.signal.aborted) row.translated = translation === row.text ? "" : translation;
      }, (error: unknown) => {
        if (!request.signal.aborted && !this.disconnected(error)) row.translationError = String(error instanceof Error ? error.message : error);
      }).finally(() => {
        this.activeTranslations--;
        if (row.translationRequest === request) {
          row.translationRequest = undefined;
          this.renderTranslation(row);
        }
        this.translateNext();
      });
    }
  }

  private async analyze(row: CommentRow): Promise<void> {
    if (row.analysisRequest || (row.analyzed && !row.analysisError) || !this.settings) return;
    const targetLanguage = this.settings.targetLanguage;
    const request = row.analysisRequest = new AbortController();
    row.analysisError = undefined;
    row.analyzed = "";
    row.analysisSaved = false;
    row.analysisSaving = false;
    row.analysisOwner = undefined;
    void sendMessage<LearningOwner>({ type: "GET_LEARNING_OWNER" })
      .then((owner) => {
        row.analysisOwner = owner ?? null;
        if (!row.analysisRequest && row.analyzed) this.renderAnalysis(row);
      })
      .catch(() => {
        row.analysisOwner = null;
      });
    this.renderAnalysis(row);
    let frame: number | undefined;
    try {
      await streamSentenceAnalysis({ sentence: row.text, targetLanguage, requestId: crypto.randomUUID(), videoId: this.videoId || undefined, videoTitle: document.title.replace(/ - YouTube$/, '') },
        (delta) => {
          if (request.signal.aborted || row.analysisRequest !== request) return;
          row.analyzed = (row.analyzed ?? "") + delta;
          // A burst of tokens only needs one layout update per frame.
          frame ??= requestAnimationFrame(() => {
            frame = undefined;
            if (!request.signal.aborted && row.analysisRequest === request) this.renderAnalysis(row);
          });
        }, request.signal, "comment-analysis-stream");
    } catch (error) {
      if (!request.signal.aborted && !this.disconnected(error)) row.analysisError = String(error instanceof Error ? error.message : error);
    } finally {
      if (frame !== undefined) cancelAnimationFrame(frame);
      if (row.analysisRequest === request) {
        row.analysisRequest = undefined;
        this.renderAnalysis(row);
      }
    }
  }

  private renderAnalysis(row: CommentRow): void {
    const { analysis, button } = row;
    button.title = t("AI 解析本句");
    button.setAttribute("aria-label", button.title);
    button.setAttribute("aria-busy", String(!!row.analysisRequest));
    analysis.setAttribute("aria-busy", String(!!row.analysisRequest));
    const value = row.analyzed?.trim();
    analysis.hidden = !(value || row.analysisError || row.analysisRequest);
    if (!value) {
      analysis.lang = "";
      analysis.textContent = row.analysisError ? t(knownUiMessage(row.analysisError, "AI 解析暂不可用，本次未扣除积分")) : row.analysisRequest ? t("正在获取解析…") : "";
      return;
    }
    analysis.lang = this.settings!.targetLanguage;
    const direction = analysis.lang === "ar" ? "rtl" : "ltr";
    const sections = document.createDocumentFragment();
    for (const { heading, lines, list } of analysisSections(value, analysis.lang)) {
      const section = document.createElement("section");
      section.className = "analysis-section";
      if (heading) {
        const title = document.createElement("h3");
        title.textContent = t(heading);
        section.append(title);
      }
      const bulletList = list || (heading && heading !== "翻译" && heading !== "语境背景");
      const body = document.createElement("div");
      body.className = "analysis-body";
      body.dir = direction;
      const entries = bulletList ? document.createElement("ul") : body;
      for (const line of lines) {
        const entry = document.createElement(bulletList ? "li" : "p");
        entry.textContent = line;
        entries.append(entry);
      }
      if (bulletList && lines.length) {
        entries.className = "analysis-entries";
        body.append(entries);
      }
      section.append(body);
      sections.append(section);
    }
    if (row.analysisError) {
      const failure = document.createElement("p");
      failure.className = "analysis-error error";
      failure.setAttribute("role", "status");
      failure.textContent = t(knownUiMessage(row.analysisError, "AI 解析暂不可用，本次未扣除积分"));
      sections.append(failure);
    }
    if (!row.analysisRequest && value && row.analysisOwner) {
      const footer = document.createElement("div");
      footer.className = "analysis-footer";
      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = row.analysisSaved ? "analysis-save-btn saved" : "analysis-save-btn";
      saveBtn.disabled = Boolean(row.analysisSaved || row.analysisSaving);
      saveBtn.textContent = row.analysisSaved ? `${t("已收藏")} ✓` : t("收藏到学习库");
      saveBtn.addEventListener("click", () => {
        if (row.analysisSaved || row.analysisSaving || !row.analysisOwner) return;
        row.analysisSaving = true;
        this.renderAnalysis(row);
        void sendMessage({
          type: "LEARNING_SYNC_ENQUEUE",
          owner: row.analysisOwner,
          record: {
            clientRecordId: `yt-comment-s-${crypto.randomUUID()}`,
            kind: "sentence",
            text: row.text.slice(0, 2000),
            context: row.text.slice(0, 4000),
            analysis: value.slice(0, 50000),
            targetLanguage: this.settings?.targetLanguage,
            videoId: this.videoId || "",
            videoTitle: document.title.replace(/ - YouTube$/, "").slice(0, 300),
            startSeconds: 0,
            sourceType: "youtube",
          },
        }).then(() => {
          row.analysisSaved = true;
        }).finally(() => {
          row.analysisSaving = false;
          this.renderAnalysis(row);
        });
      });
      footer.append(saveBtn);
      sections.append(footer);
    }
    analysis.replaceChildren(sections);
  }
}
