import { t } from "../shared/i18n";
import type { CaptionSentence } from "../shared/types";
import { findSentenceIndex } from "./navigation";

type Playback = Pick<HTMLVideoElement, "currentTime" | "paused" | "pause">;

export class CaptionAutoPause {
  enabled = false;
  private playingTime?: number;
  private held?: { time: number; index: number };

  reset(): void {
    this.playingTime = this.held = undefined;
  }

  heldIndex(video: Playback): number | undefined {
    return video.paused && this.held?.time === video.currentTime * 1000 ? this.held.index : undefined;
  }

  update(video: Playback, sentences: CaptionSentence[], replayingVoiceClip = false): number {
    const time = video.currentTime * 1000;
    const current = findSentenceIndex(sentences, time);
    // The clip controller owns the stop point, but captions must still track the player.
    if (replayingVoiceClip) {
      this.reset();
      return current;
    }
    if (!this.enabled) return current;
    const held = this.heldIndex(video);
    if (held !== undefined) return held;
    this.held = undefined;
    const previousTime = this.playingTime;
    this.playingTime = video.paused ? undefined : time;
    if (video.paused || previousTime === undefined) return current;
    const previous = findSentenceIndex(sentences, previousTime);
    const sentence = sentences[previous];
    if (!sentence) return current;
    // If captions overlap, stop at the start of the next one.
    const end = Math.min(sentence.endMs, sentences[previous + 1]?.startMs ?? Infinity);
    if (previousTime >= end || time < end) return current;
    video.pause();
    this.playingTime = undefined;
    this.held = { time, index: previous };
    return previous;
  }
}

const CONTROL_STYLE = `
  :host{all:initial;position:absolute;top:12px;right:12px;z-index:70;display:block;font:600 11px/1.2 Inter,system-ui,sans-serif}
  button{display:grid;justify-items:center;gap:4px;min-width:48px;padding:6px 8px;border:0;background:transparent;color:#eceef5;font:inherit;cursor:pointer}
  button:focus-visible{outline:none}button:focus-visible .track{outline:2px solid #a999ff;outline-offset:2px}
  .track{position:relative;width:29px;height:14px;border-radius:99px;background:#615b70}
  .track::before{content:"";position:absolute;top:2px;left:2px;width:10px;height:10px;border-radius:50%;background:#fff}
  [aria-checked="true"] .track{background:#8d70ff}[aria-checked="true"] .track::before{left:17px}
  .hint{display:none;position:absolute;top:calc(100% + 6px);right:0;width:max-content;max-width:min(240px,60vw);padding:7px 9px;border:1px solid #464a5b;border-radius:6px;background:#242735;color:#eceef5;font-size:12px;line-height:1.45;pointer-events:none}
  button:hover + .hint,button:focus-visible + .hint{display:block}
`;

export class AutoPauseControl {
  private readonly host = document.createElement("div");
  private readonly button: HTMLButtonElement;
  private readonly hint: HTMLSpanElement;

  constructor(onToggle: () => boolean) {
    this.host.id = "tubetitle-auto-pause";
    const root = this.host.attachShadow({ mode: "closed" });
    root.innerHTML = `<style>${CONTROL_STYLE}</style>
      <button type="button" role="switch" aria-checked="false" aria-describedby="ap-hint"><span class="track" aria-hidden="true"></span>AP</button>
      <span class="hint" id="ap-hint" role="tooltip" dir="auto"></span>`;
    this.button = root.querySelector("button")!;
    this.hint = root.querySelector(".hint")!;
    this.button.addEventListener("click", (event) => {
      event.stopPropagation();
      this.button.setAttribute("aria-checked", String(onToggle()));
    });
    this.localize();
  }

  localize(): void {
    this.button.setAttribute("aria-label", t("自动暂停"));
    this.hint.textContent = t("每条字幕播放完自动暂停");
  }

  attachTo(player: Element): void {
    if (this.host.parentElement !== player) player.append(this.host);
  }

  hide(): void {
    this.host.remove();
  }
}
