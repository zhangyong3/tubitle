import { t } from "../shared/i18n";

export const CAPTION_GUIDE_COMPLETE = "captionGuideComplete";
const playerClass = "tubitle-caption-guide-active";

export class CaptionGuide {
  private ready = false;
  private complete = false;
  private player?: HTMLElement;
  private host?: HTMLElement;
  private controlsStyle?: HTMLStyleElement;
  private spotlight?: HTMLElement;
  private hint?: HTMLElement;
  private message?: HTMLElement;
  private dismissButton?: HTMLButtonElement;

  constructor() {
    void chrome.storage.local.get(CAPTION_GUIDE_COMPLETE).then((stored) => {
      this.complete ||= stored[CAPTION_GUIDE_COMPLETE] === true;
      this.ready = true;
    }).catch(() => undefined);
  }

  update(player: HTMLElement | null, button: HTMLButtonElement | null): void {
    if (!this.ready || this.complete || !player || !button ||
        player.matches(".ad-showing, .ad-interrupting, .ytp-player-minimized") ||
        button.disabled || button.getAttribute("aria-disabled") === "true") {
      this.hide();
      return;
    }

    const pressed = button.getAttribute("aria-pressed");
    if (pressed === "true") {
      this.finish();
      return;
    }
    if (pressed !== "false") {
      this.hide();
      return;
    }

    const frame = player.getBoundingClientRect();
    const target = button.getBoundingClientRect();
    if (!target.width || !target.height || frame.width < 120 || frame.height < 95 ||
        target.bottom > window.innerHeight || target.top < 0 ||
        target.left < 0 || target.right > window.innerWidth ||
        target.left < frame.left || target.right > frame.right || target.top < frame.top) {
      this.hide();
      return;
    }

    const { host, spotlight, hint } = this.layer();
    if (this.player !== player) {
      this.hide();
      this.player = player;
      player.classList.add(playerClass);
      document.addEventListener("keydown", this.onKeydown);
    }
    host.hidden = false;
    Object.assign(host.style, {
      left: `${frame.left}px`, top: `${frame.top}px`,
      width: `${frame.width}px`, height: `${frame.height}px`,
    });
    Object.assign(spotlight.style, {
      left: `${target.left - frame.left - 2}px`, top: `${target.top - frame.top - 2}px`,
      width: `${target.width + 4}px`, height: `${target.height + 4}px`,
    });
    const center = target.left - frame.left + target.width / 2;
    const inset = Math.min(148, frame.width / 2);
    hint.style.left = `${Math.max(inset, Math.min(frame.width - inset, center))}px`;
    hint.style.bottom = `${frame.bottom - target.top + 12}px`;
  }

  localize(): void {
    if (this.message) this.message.textContent = t("点击 CC 打开字幕，即可使用 Tubitle 双语字幕。");
    if (this.dismissButton) this.dismissButton.textContent = t("跳过引导");
  }

  hide(): void {
    if (!this.player) return;
    this.player.classList.remove(playerClass);
    this.player = undefined;
    document.removeEventListener("keydown", this.onKeydown);
    if (this.host) this.host.hidden = true;
  }

  markComplete(): void {
    this.complete = true;
    this.hide();
  }

  destroy(): void {
    this.markComplete();
    this.host?.remove();
    this.controlsStyle?.remove();
  }

  private finish = (): void => {
    this.markComplete();
    void chrome.storage.local.set({ [CAPTION_GUIDE_COMPLETE]: true }).catch(() => undefined);
  };

  private onKeydown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") this.finish();
  };

  private layer() {
    if (this.host && this.spotlight && this.hint) {
      return { host: this.host, spotlight: this.spotlight, hint: this.hint };
    }
    const host = this.host = document.createElement("div");
    host.id = "tubitle-caption-guide";
    const root = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = `
      :host{all:initial;position:fixed;z-index:2147483647;display:block;overflow:hidden;pointer-events:none;color:#fff;font:14px/1.45 system-ui,sans-serif}
      :host([hidden]){display:none}
      .spotlight{position:absolute;box-sizing:border-box;border:2px solid #c6b6ff;border-radius:8px;box-shadow:0 0 0 200vmax #0008}
      .hint{position:absolute;box-sizing:border-box;width:max-content;max-width:min(280px,calc(100% - 16px));transform:translateX(-50%);border-radius:10px;background:#211938;padding:10px 12px;box-shadow:0 4px 20px #0006}
      p{margin:0 0 6px}
      button{pointer-events:auto;border:0;border-radius:4px;background:transparent;color:#eee4ff;font:inherit;padding:2px 4px;cursor:pointer;text-decoration:underline}
      button:focus-visible{outline:2px solid #c6b6ff}
    `;
    const spotlight = this.spotlight = document.createElement("div");
    spotlight.className = "spotlight";
    const hint = this.hint = document.createElement("div");
    hint.className = "hint";
    hint.dir = "auto";
    const message = this.message = document.createElement("p");
    message.setAttribute("role", "status");
    const dismiss = this.dismissButton = document.createElement("button");
    dismiss.type = "button";
    dismiss.addEventListener("click", this.finish);
    hint.append(message, dismiss);
    root.append(style, spotlight, hint);
    this.localize();

    const controlsStyle = this.controlsStyle = document.createElement("style");
    controlsStyle.textContent = `.${playerClass} .ytp-chrome-bottom{opacity:1!important;visibility:visible!important;pointer-events:auto!important}`;
    document.head.append(controlsStyle);
    document.body.append(host);
    return { host, spotlight, hint };
  }
}
