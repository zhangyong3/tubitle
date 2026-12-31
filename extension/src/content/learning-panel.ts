import { panelOrigin } from "./panel-origin";
import { t } from "../shared/i18n";
import type { GuidedPlaybackStatus } from "../../../web/src/lib/voice-protocol";
import type {
  TranscriptPanelFrameMessage,
  TranscriptPanelHostMessage,
  TranscriptPanelSnapshot,
  TranscriptPanelTab,
  VoiceSentenceRequest,
  SubtitleLookupSource
} from "../shared/types";

interface LearningPanelHandlers {
  onAiSubtitles?: () => void;
  onHistorySeek: (videoId: string, startMs: number) => void;
  onSeek: (index: number, play?: boolean) => void;
  onShortcut: (shortcut: string) => void;
  onAskCurrentVoice: () => boolean;
  onVoicePlayback: (videoId: string, play: boolean) => boolean;
  onVoiceClip: (
    videoId: string, startMs: number, endMs: number, report: (status: GuidedPlaybackStatus) => void
  ) => () => void;
  onVoiceState: (videoId: string | undefined, input: number) => void;
  onStudy: (videoId: string, sentenceId: string) => void;
  onPrefetch: (indexes: number[]) => void;
  onSubtitleMode?: (mode: import("../shared/subtitle-display").SubtitleDisplayMode) => void;
}

const HOST_STYLES = `
  :host{all:initial;display:none;flex:none;align-self:stretch;width:100%;min-width:0;font-family:Inter,system-ui,-apple-system,"PingFang SC",sans-serif}
  :host([data-visible]){display:block}
  :host{color-scheme:light;--tt-panel-bg:#fff;--tt-panel-border:#dedee6;--tt-launcher-bg:#f0ebff;--tt-launcher-text:#5137ad;--tt-launcher-hover:#e5dcff;--tt-launcher-hover-text:#3f288d;--tt-launcher-focus:#6848ce}
  :host-context(html[dark]){color-scheme:dark;--tt-panel-bg:#111219;--tt-panel-border:#292c38;--tt-launcher-bg:#201b31;--tt-launcher-text:#c5b9ff;--tt-launcher-hover:#302650;--tt-launcher-hover-text:#fff;--tt-launcher-focus:#a999ff}
  .panel-content{padding-bottom:12px}
  *{box-sizing:border-box}.frame{display:block;width:100%;height:var(--tt-player-height,clamp(280px,62vh,640px));border:1px solid var(--tt-panel-border);border-radius:13px;background:var(--tt-panel-bg)}
  .launcher{display:none;align-items:center;gap:7px;width:100%;min-height:28px;border:0;border-radius:8px;padding:4px 12px;background:var(--tt-launcher-bg);color:var(--tt-launcher-text);font:600 13px/1 Inter,system-ui,-apple-system,"PingFang SC",sans-serif;cursor:pointer}
  .launcher:hover{background:var(--tt-launcher-hover);color:var(--tt-launcher-hover-text)}.launcher svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
  .launcher:focus-visible{outline:2px solid var(--tt-launcher-focus);outline-offset:2px}.launcher .chevron{margin-inline-start:auto}
  :host([data-collapsed]) .frame{display:none}:host([data-collapsed]) .launcher{display:flex}
`;

function launcherIcon(pathData: string): SVGSVGElement {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(namespace, "path");
  path.setAttribute("d", pathData);
  svg.append(path);
  return svg;
}

export class PageLearningPanel {
  private voiceClip?: { requestId: string; cancel: () => void };
  get replayingVoiceClip(): boolean { return !!this.voiceClip; }
  readonly analysisPanelId = crypto.randomUUID();
  private readonly host = document.createElement("div");
  private readonly frame = document.createElement("iframe");
  private readonly launcher = document.createElement("button");
  private readonly launcherLabel = document.createTextNode("");
  private readonly extensionOrigin: string;
  private snapshot?: TranscriptPanelSnapshot;
  private pendingTab?: Extract<TranscriptPanelHostMessage, { type: "OPEN_PANEL_TAB" }>;
  private pendingLookup?: Extract<TranscriptPanelHostMessage, { type: "LOOKUP_WORD" }>;
  private frameReady = false;
  private visible = false;
  private playbackActive = false;
  private voicePttEnabled = false;
  private voicePttHeld = false;

  constructor(private readonly handlers: LearningPanelHandlers) {
    this.host.id = "tubitle-learning-panel-host";
    const root = this.host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = HOST_STYLES;
    root.append(style);

    this.frame.className = "frame";
    this.frame.id = "tubitle-learning-panel";
    this.frame.allow = "translator; clipboard-write; microphone; autoplay";
    this.extensionOrigin = panelOrigin(chrome.runtime.getURL("").slice(0, -1));
    const frameUrl = new URL(chrome.runtime.getURL("sidepanel.html"));
    frameUrl.searchParams.set("embedded", "1");
    frameUrl.searchParams.set("panelId", this.analysisPanelId);
    this.frame.src = frameUrl.href;

    this.launcher.className = "launcher";
    this.launcher.type = "button";
    this.launcher.setAttribute("aria-controls", this.frame.id);
    const chevron = launcherIcon("m6 9 6 6 6-6");
    chevron.classList.add("chevron");
    this.launcher.append(launcherIcon("M4 5.5h16v11H9l-5 3v-14Zm4 4h8M8 13h5"), this.launcherLabel, chevron);
    this.launcher.addEventListener("click", () => {
      this.setCollapsed(false);
      this.frame.focus();
    });
    this.setCollapsed(false);
    this.localize();
    // Keep the gap inside the shadow tree so YouTube's layout styles cannot reset it.
    const content = document.createElement("div");
    content.className = "panel-content";
    content.append(this.frame, this.launcher);
    root.append(content);
    window.addEventListener("message", this.onMessage);
    window.addEventListener("keydown", this.onKeyDown, true);
    window.addEventListener("keyup", this.onKeyUp, true);
    window.addEventListener("blur", this.onWindowBlur);
  }

  private isEditableTarget(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    if (!el) return false;
    return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.voicePttEnabled || event.code !== "Space") return;
    if (this.isEditableTarget(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    if (!event.repeat && !this.voicePttHeld) {
      this.voicePttHeld = true;
      this.post({ source: "tubitle-host", type: "VOICE_PTT", active: true });
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (!this.voicePttEnabled || event.code !== "Space") return;
    if (this.isEditableTarget(event.target) && !this.voicePttHeld) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    if (this.voicePttHeld) {
      this.voicePttHeld = false;
      this.post({ source: "tubitle-host", type: "VOICE_PTT", active: false });
    }
  };

  private readonly onWindowBlur = (): void => {
    if (!this.voicePttHeld) return;
    this.voicePttHeld = false;
    this.post({ source: "tubitle-host", type: "VOICE_PTT", active: false });
  };

  localize(): void {
    this.frame.title = t("Tubitle 学习面板");
    this.launcherLabel.textContent = this.frame.title;
  }

  setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    this.host.toggleAttribute("data-visible", visible);
    if (visible) this.updateLayout();
    else {
      this.voiceClip?.cancel();
      this.setPlaybackActive(false);
      this.handlers.onVoiceState(undefined, 0);
      this.post({ source: "tubitle-host", type: "PANEL_HIDDEN" });
    }
  }

  setPlaybackActive(playing: boolean): void {
    const active = playing && !this.voiceClip && this.visible && this.host.isConnected && !this.host.hasAttribute("data-collapsed");
    if (active === this.playbackActive) return;
    this.playbackActive = active;
    this.post({ source: "tubitle-host", type: "PANEL_PLAYBACK", playing: active });
  }

  updateLayout(playerHeight?: number): void {
    if (!this.visible) return;
    if (playerHeight !== undefined && Number.isFinite(playerHeight) && playerHeight > 0) {
      const height = `${playerHeight}px`;
      if (this.frame.style.getPropertyValue("--tt-player-height") !== height) {
        this.frame.style.setProperty("--tt-player-height", height);
      }
    }
    const recommendations = Array.from(document.querySelectorAll<HTMLElement>("ytd-watch-flexy #related"))
      .find((element) => element.offsetWidth > 0);
    if (!recommendations || recommendations.previousElementSibling === this.host) return;
    if (recommendations.parentElement === this.host.parentElement) {
      // The panel already precedes this list in the same container.
      if (this.host.compareDocumentPosition(recommendations) & Node.DOCUMENT_POSITION_FOLLOWING) return;
    }
    this.frameReady = false;
    recommendations.before(this.host);
  }

  setSnapshot(snapshot: TranscriptPanelSnapshot): void {
    this.snapshot = snapshot;
    this.post({ source: "tubitle-host", type: "TRANSCRIPT_STATE", state: snapshot });
  }

  setActive(activeIndex: number, currentTimeMs: number, durationMs: number): void {
    if (this.snapshot) {
      this.snapshot = { ...this.snapshot, activeIndex, currentTimeMs, durationMs };
    }
    this.post({ source: "tubitle-host", type: "TRANSCRIPT_ACTIVE", activeIndex, currentTimeMs, durationMs });
  }

  setTranslation(sentenceId: string, translation?: string, error?: string, aiTranslation?: boolean): void {
    if (this.snapshot) {
      this.snapshot = {
        ...this.snapshot,
        sentences: this.snapshot.sentences.map((sentence) => sentence.id === sentenceId
          ? { ...sentence, translation, translationError: error, aiTranslation }
          : sentence)
      };
    }
    this.post({ source: "tubitle-host", type: "TRANSCRIPT_TRANSLATION", sentenceId, translation, error, aiTranslation });
  }

  studyTranslation(result: Omit<Extract<TranscriptPanelHostMessage, { type: "STUDY_TRANSLATION" }>, "type" | "source">): void {
    this.post({ source: "tubitle-host", type: "STUDY_TRANSLATION", ...result });
  }

  openTab(tab: TranscriptPanelTab, sentence?: VoiceSentenceRequest): void {
    if (tab === "voice" && sentence) this.pauseForVoice(sentence.videoId);
    const message = tab === "voice"
      ? { source: "tubitle-host", type: "OPEN_PANEL_TAB", tab, sentence } as const
      : { source: "tubitle-host", type: "OPEN_PANEL_TAB", tab } as const;
    this.setCollapsed(false);
    if (this.frameReady) this.post(message);
    else this.pendingTab = message;
  }

  lookupWord(word: string, subtitle: SubtitleLookupSource): void {
    this.openTab("dictionary");
    const message = { source: "tubitle-host", type: "LOOKUP_WORD", word, subtitle } as const;
    if (this.frameReady) this.post(message);
    else this.pendingLookup = message;
  }

  endVoice(): void {
    this.handlers.onVoiceState(undefined, 0);
    this.post({ source: "tubitle-host", type: "END_VOICE" });
  }

  destroy(): void {
    this.voiceClip?.cancel();
    this.frameReady = false;
    window.removeEventListener("message", this.onMessage);
    this.host.remove();
  }

  private pauseForVoice(videoId: string): boolean {
    const paused = this.handlers.onVoicePlayback(videoId, false);
    if (paused) this.setPlaybackActive(false);
    return paused;
  }

  private readonly onMessage = (event: MessageEvent<TranscriptPanelFrameMessage>): void => {
    if (event.source !== this.frame.contentWindow || panelOrigin(event.origin) !== this.extensionOrigin) return;
    const message = event.data;
    if (message?.source !== "tubitle-panel") return;
    if (message.type === "PANEL_READY") {
      this.frameReady = true;
      if (this.snapshot) this.post({ source: "tubitle-host", type: "TRANSCRIPT_STATE", state: this.snapshot });
      this.post({ source: "tubitle-host", type: "PANEL_PLAYBACK", playing: this.playbackActive });
      if (this.pendingTab) {
        this.post(this.pendingTab);
        this.pendingTab = undefined;
      }
      if (this.pendingLookup) {
        this.post(this.pendingLookup);
        this.pendingLookup = undefined;
      }
    } else if (message.type === "TOGGLE_AI_SUBTITLES") {
      this.handlers.onAiSubtitles?.();
    } else if (message.type === "SET_SUBTITLE_MODE" && ["hidden", "bilingual", "source"].includes(message.mode)) {
      this.handlers.onSubtitleMode?.(message.mode);
    } else if (message.type === "SEEK_HISTORY") {
      this.handlers.onHistorySeek(message.videoId, message.startMs);
    } else if (message.type === "SEEK_TO_CAPTION" && Number.isInteger(message.index)) {
      this.handlers.onSeek(message.index, message.play);
    } else if (message.type === "PLAYBACK_SHORTCUT" && typeof message.shortcut === "string" && message.shortcut.length > 0) {
      if (this.voicePttEnabled && message.shortcut === "Space") return;
      this.handlers.onShortcut(message.shortcut);
    } else if (message.type === "ASK_CURRENT_CAPTION") {
      if (!this.handlers.onAskCurrentVoice()) this.post({ source: "tubitle-host", type: "VOICE_NO_CURRENT_CAPTION" });
    } else if (message.type === "PAUSE_FOR_VOICE") {
      const paused = this.pauseForVoice(message.videoId);
      this.post({ source: "tubitle-host", type: "VOICE_PLAYBACK_PAUSED", paused, requestId: message.requestId });
    } else if (message.type === "PLAY_VOICE_CLIP") {
      this.voiceClip?.cancel();
      const { requestId, videoId, startMs, endMs } = message;
      const clip = { requestId, cancel: () => {} };
      this.voiceClip = clip;
      this.setPlaybackActive(false);
      clip.cancel = this.handlers.onVoiceClip(videoId, startMs, endMs, (status) => {
        if (this.voiceClip !== clip) return;
        if (status !== "playing" && status !== "waiting") this.voiceClip = undefined;
        this.post({ source: "tubitle-host", type: "VOICE_CLIP_STATUS", requestId, status });
      });
    } else if (message.type === "STOP_VOICE_CLIP") {
      if (message.requestId === this.voiceClip?.requestId) this.voiceClip.cancel();
    } else if (message.type === "VOICE_PLAYER_STATE") {
      if (!message.visible) {
        this.voicePttEnabled = false;
        this.voicePttHeld = false;
        this.handlers.onVoiceState(undefined, 0);
      } else if (this.visible && !this.host.hasAttribute("data-collapsed") && Number.isFinite(message.input)) {
        this.voicePttEnabled = Boolean(message.pushToTalk);
        if (!this.voicePttEnabled) this.voicePttHeld = false;
        this.handlers.onVoiceState(message.videoId, Math.max(0, Math.min(1, message.input)));
      }
    } else if (message.type === "STUDY_CAPTION") {
      this.handlers.onStudy(message.videoId, message.sentenceId);
    } else if (message.type === "PREFETCH_CAPTIONS" && Array.isArray(message.indexes)) {
      this.handlers.onPrefetch(message.indexes.filter(Number.isInteger));
    } else if (message.type === "COLLAPSE_PANEL") {
      this.setCollapsed(true);
      this.launcher.focus();
    }
  };

  private post(message: TranscriptPanelHostMessage): void {
    if (!this.frameReady) return;
    if (message.type === "OPEN_PANEL_TAB" && message.tab === "voice" && message.sentence) {
      void chrome.runtime.sendMessage({
        type: "START_VOICE_FROM_CAPTION", panelId: this.analysisPanelId, sentence: message.sentence
      }).catch(() => undefined);
      return;
    }
    this.frame.contentWindow?.postMessage(message, this.extensionOrigin);
  }

  private setCollapsed(collapsed: boolean): void {
    this.host.toggleAttribute("data-collapsed", collapsed);
    this.launcher.setAttribute("aria-expanded", String(!collapsed));
    if (collapsed) {
      this.voiceClip?.cancel();
      this.setPlaybackActive(false);
      this.handlers.onVoiceState(undefined, 0);
      this.post({ source: "tubitle-host", type: "PANEL_HIDDEN" });
    }
  }
}
