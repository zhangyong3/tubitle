import { t } from "../shared/i18n";

export class PlayerVoiceControl {
  private readonly host = document.createElement("div");
  private readonly mic = document.createElement("span");
  private readonly hangUp = document.createElement("button");

  constructor(onEnd: () => void) {
    this.host.id = "tubitle-player-voice";
    const root = this.host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = `
      :host{all:initial;position:absolute;z-index:65;top:50%;left:50%;transform:translate(-50%,-50%);font-family:Inter,system-ui,sans-serif}
      .controls{display:flex;align-items:center;gap:14px;padding:7px 8px 7px 12px;border-radius:30px;background:#16121ee8;color:#fff;box-shadow:0 2px 12px #0006}
      .mic,button{position:relative;display:grid;place-items:center;width:36px;height:36px;border-radius:50%}
      .mic{background:#39285b;color:#e3d5ff}
      .mic::before{content:"";position:absolute;inset:0;border-radius:inherit;background:#a381fa;opacity:var(--mic-glow,0);transform:scale(var(--mic-scale,1));transition:transform 90ms ease-out,opacity 120ms ease-out}
      svg{position:relative;width:19px;height:19px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
      button{border:0;background:#b52b42;color:#fff;cursor:pointer;padding:0}
      button:hover{background:#d93c53}button:focus-visible{outline:2px solid #fff;outline-offset:2px}
      @media(prefers-reduced-motion:reduce){.mic::before{transform:none;transition:none}}
    `;
    const controls = document.createElement("div");
    controls.className = "controls";
    this.mic.className = "mic";
    this.mic.setAttribute("aria-hidden", "true");
    this.mic.innerHTML = '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5.5 11.5v.5a6.5 6.5 0 0 0 13 0v-.5M12 18.5V22m-3 0h6"/></svg>';
    this.hangUp.type = "button";
    this.hangUp.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 13c4.5-4.6 13.5-4.6 18 0v3a1 1 0 0 1-1.3.9l-4-1.3a1 1 0 0 1-.7-1V12m-6 0v2.6a1 1 0 0 1-.7 1l-4 1.3A1 1 0 0 1 3 16z"/></svg>';
    this.hangUp.addEventListener("click", (event) => {
      event.stopPropagation();
      if (event.isTrusted) onEnd();
    });
    controls.append(this.mic, this.hangUp);
    root.append(style, controls);
    this.localize();
  }

  show(player: Element, input: number): void {
    if (this.host.parentElement !== player) player.append(this.host);
    this.mic.style.setProperty("--mic-scale", String(1 + input * 0.42));
    this.mic.style.setProperty("--mic-glow", String(input * 0.48));
  }

  localize(): void {
    this.hangUp.title = t("结束对话");
    this.hangUp.setAttribute("aria-label", this.hangUp.title);
  }

  hide(): void {
    this.host.remove();
  }
}
