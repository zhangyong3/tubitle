import { t } from "../shared/i18n";

export class PlayerVoiceControl {
  private readonly host = document.createElement("div");
  private readonly dock = document.createElement("div");
  private readonly micWrap = document.createElement("div");
  private readonly mic = document.createElement("span");
  private readonly bars = document.createElement("div");
  private readonly hangUp = document.createElement("button");

  constructor(onEnd: () => void) {
    this.host.id = "tubitle-player-voice";
    const root = this.host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = `
      :host{
        all:initial;
        position:absolute;
        z-index:65;
        top:50%;
        left:50%;
        transform:translate(-50%,-50%);
        pointer-events:none;
        font-family:Inter,system-ui,-apple-system,sans-serif;
      }
      .dock{
        position:relative;
        display:flex;
        align-items:center;
        gap:14px;
        padding:10px 14px 10px 12px;
        border-radius:999px;
        background:rgba(13,15,26,0.74);
        backdrop-filter:blur(18px) saturate(165%);
        -webkit-backdrop-filter:blur(18px) saturate(165%);
        border:1px solid rgba(255,255,255,0.14);
        box-shadow:
          0 20px 50px rgba(0,0,0,0.55),
          0 0 calc(20px + var(--v,0) * 34px) rgba(124,92,255,calc(0.22 + var(--v,0) * 0.45)),
          inset 0 1px 0 rgba(255,255,255,0.16);
        transition:box-shadow 120ms ease-out,border-color 140ms ease-out;
      }
      .dock[data-speaking="true"]{
        border-color:rgba(167,139,250,0.52);
      }
      .mic-wrap{
        position:relative;
        width:56px;
        height:56px;
        display:grid;
        place-items:center;
        flex:0 0 56px;
      }
      .ring{
        position:absolute;
        inset:0;
        border-radius:50%;
        pointer-events:none;
        border:2px solid rgba(139,92,246,0.65);
        opacity:0;
        transform:scale(1);
      }
      .ring-1{
        border-color:rgba(56,189,248,0.75);
        opacity:calc(0.22 + var(--v,0) * 0.72);
        transform:scale(calc(1 + var(--v,0) * 0.42));
        transition:transform 75ms cubic-bezier(.22,1,.36,1),opacity 90ms ease-out;
      }
      .ring-2{
        border-color:rgba(167,139,250,0.72);
        opacity:calc(var(--v,0) * 0.62);
        transform:scale(calc(1.06 + var(--v,0) * 0.72));
        transition:transform 115ms cubic-bezier(.22,1,.36,1),opacity 120ms ease-out;
      }
      .ring-3{
        border-width:1.5px;
        border-color:rgba(192,132,252,0.55);
      }
      .dock[data-speaking="true"] .ring-3{
        animation:tubitle-sonar 1.05s cubic-bezier(0.12,0.72,0.28,1) infinite;
      }
      @keyframes tubitle-sonar{
        0%{transform:scale(1);opacity:0.78}
        100%{transform:scale(2.05);opacity:0}
      }
      .mic{
        position:relative;
        z-index:2;
        display:grid;
        place-items:center;
        width:52px;
        height:52px;
        border-radius:50%;
        color:#fff;
        overflow:hidden;
        isolation:isolate;
        background:radial-gradient(circle at 30% 25%, #8b5cf6 0%, #5b3fd4 58%, #34217d 100%);
        border:1px solid rgba(255,255,255,0.28);
        box-shadow:
          0 6px 20px rgba(91,63,212,0.55),
          0 0 calc(10px + var(--v,0) * 26px) rgba(56,189,248,calc(0.15 + var(--v,0) * 0.65)),
          inset 0 1px 1px rgba(255,255,255,0.35);
        transform:scale(calc(1 + var(--v,0) * 0.1));
        transition:transform 80ms cubic-bezier(.22,1,.36,1),box-shadow 90ms ease-out;
      }
      .mic::before{
        content:"";
        position:absolute;
        inset:-4px 0 0;
        background:linear-gradient(180deg, rgba(56,189,248,0.85) 0%, rgba(167,139,250,0.92) 55%, rgba(124,92,255,0.95) 100%);
        border-radius:52% 48% 0 0 / 10px 7px 0 0;
        transform:translateY(calc(100% - var(--mic-level,0%)));
        transition:transform 80ms cubic-bezier(.22,1,.36,1);
        opacity:0.82;
      }
      .mic svg{
        position:relative;
        z-index:1;
        width:24px;
        height:24px;
        stroke:currentColor;
        fill:none;
        stroke-width:1.9;
        stroke-linecap:round;
        stroke-linejoin:round;
        filter:drop-shadow(0 1px 4px rgba(0,0,0,0.35));
      }
      .bars{
        display:flex;
        align-items:center;
        gap:4px;
        height:34px;
        padding:0 4px;
      }
      .bar{
        width:3.5px;
        height:32px;
        border-radius:99px;
        background:linear-gradient(180deg, #38bdf8 0%, #a78bfa 55%, #c084fc 100%);
        transform-origin:center;
        transform:scaleY(var(--b,0.18));
        opacity:calc(0.45 + var(--v,0) * 0.55);
        box-shadow:0 0 calc(4px + var(--v,0) * 10px) rgba(125,211,252,calc(0.2 + var(--v,0) * 0.6));
        transition:transform 70ms cubic-bezier(.22,1,.36,1),opacity 100ms ease-out;
      }
      .dock[data-speaking="false"] .bar{
        animation:tubitle-idle-bar 1.8s ease-in-out infinite;
      }
      .dock[data-speaking="false"] .bar:nth-child(2){animation-delay:.18s}
      .dock[data-speaking="false"] .bar:nth-child(3){animation-delay:.36s}
      .dock[data-speaking="false"] .bar:nth-child(4){animation-delay:.54s}
      .dock[data-speaking="false"] .bar:nth-child(5){animation-delay:.72s}
      @keyframes tubitle-idle-bar{
        0%,100%{transform:scaleY(0.16)}
        50%{transform:scaleY(0.3)}
      }
      .divider{
        width:1px;
        height:26px;
        background:linear-gradient(180deg, transparent, rgba(255,255,255,0.2), transparent);
      }
      button{
        position:relative;
        display:grid;
        place-items:center;
        width:46px;
        height:46px;
        border-radius:50%;
        border:1px solid rgba(255,255,255,0.22);
        background:linear-gradient(145deg, #f43f5e 0%, #be123c 100%);
        color:#fff;
        cursor:pointer;
        padding:0;
        pointer-events:auto;
        box-shadow:
          0 6px 18px rgba(190,18,60,0.48),
          inset 0 1px 1px rgba(255,255,255,0.3);
        transition:transform 140ms cubic-bezier(.22,1,.36,1),box-shadow 140ms ease,filter 140ms ease;
      }
      button:hover{
        transform:scale(1.07);
        filter:brightness(1.08);
        box-shadow:
          0 8px 24px rgba(244,63,94,0.62),
          inset 0 1px 1px rgba(255,255,255,0.4);
      }
      button:active{
        transform:scale(0.94);
      }
      button:focus-visible{
        outline:2px solid #fff;
        outline-offset:3px;
      }
      button svg{
        width:22px;
        height:22px;
        stroke:currentColor;
        fill:none;
        stroke-width:2;
        stroke-linecap:round;
        stroke-linejoin:round;
      }
      @media(prefers-reduced-motion:reduce){
        .dock,.ring-1,.ring-2,.mic,.mic::before,.bar,button{transition:none}
        .dock[data-speaking="true"] .ring-3,.dock[data-speaking="false"] .bar{animation:none}
      }
    `;

    this.dock.className = "dock";
    this.dock.dataset.speaking = "false";

    this.micWrap.className = "mic-wrap";
    this.micWrap.setAttribute("aria-hidden", "true");
    const r1 = document.createElement("span");
    r1.className = "ring ring-1";
    const r2 = document.createElement("span");
    r2.className = "ring ring-2";
    const r3 = document.createElement("span");
    r3.className = "ring ring-3";

    this.mic.className = "mic";
    this.mic.innerHTML =
      '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5.5 11.5v.5a6.5 6.5 0 0 0 13 0v-.5M12 18.5V22m-3 0h6"/></svg>';
    this.micWrap.append(r1, r2, r3, this.mic);

    this.bars.className = "bars";
    this.bars.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 5; i++) {
      const bar = document.createElement("span");
      bar.className = "bar";
      this.bars.append(bar);
    }

    const divider = document.createElement("span");
    divider.className = "divider";
    divider.setAttribute("aria-hidden", "true");

    this.hangUp.type = "button";
    this.hangUp.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 13c4.5-4.6 13.5-4.6 18 0v3a1 1 0 0 1-1.3.9l-4-1.3a1 1 0 0 1-.7-1V12m-6 0v2.6a1 1 0 0 1-.7 1l-4 1.3A1 1 0 0 1 3 16z"/></svg>';
    this.hangUp.addEventListener("click", (event) => {
      event.stopPropagation();
      if (event.isTrusted) onEnd();
    });

    this.dock.append(this.micWrap, this.bars, divider, this.hangUp);
    root.append(style, this.dock);
    this.localize();
  }

  show(player: Element, input: number): void {
    if (this.host.parentElement !== player) player.append(this.host);
    const clamped = Math.min(1, Math.max(0, input));
    // Non-linear boost so normal conversational speech drives bold, energetic ripples & bars.
    const boosted = clamped > 0.025 ? Math.min(1, Math.pow(clamped, 0.58) * 1.15) : 0;
    const speaking = boosted > 0.08;
    this.dock.dataset.speaking = speaking ? "true" : "false";
    this.dock.style.setProperty("--v", boosted.toFixed(3));
    this.mic.style.setProperty("--mic-level", `${Math.round(boosted * 100)}%`);

    if (speaking) {
      const phase = performance.now() / 110;
      const weights = [0.58, 0.86, 1.0, 0.82, 0.54];
      const children = this.bars.children;
      for (let i = 0; i < children.length; i++) {
        const wave = 0.72 + 0.28 * Math.sin(phase + i * 1.25);
        const h = Math.min(1, Math.max(0.2, boosted * weights[i]! * wave));
        (children[i] as HTMLElement).style.setProperty("--b", h.toFixed(3));
      }
    }
  }

  localize(): void {
    this.hangUp.title = t("结束对话");
    this.hangUp.setAttribute("aria-label", this.hangUp.title);
  }

  hide(): void {
    this.host.remove();
  }
}
