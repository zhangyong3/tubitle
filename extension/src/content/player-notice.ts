import { t } from '../shared/i18n';

// Independent of subtitle positioning: notices stay centered in the actual video.
export class PlayerNotice {
  private readonly host = document.createElement('div');
  private readonly text = document.createElement('div');
  private message = '';
  private timer?: number;
  constructor() {
    this.host.id = 'tubitle-player-notice';
    this.host.hidden = true;
    const root = this.host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `
      :host{all:initial;position:fixed;z-index:2147483647;transform:translate(-50%,-50%);pointer-events:none;width:max-content;max-width:80vw;font-family:Inter,system-ui,-apple-system,"PingFang SC",sans-serif}
      :host([hidden]){display:none}
      .notice{box-sizing:border-box;padding:12px 20px;border-radius:9px;background:rgba(0,0,0,.72);color:#fff;text-align:center;font-size:clamp(16px,2.2vw,24px);line-height:1.5;overflow-wrap:anywhere;text-shadow:0 1px 2px #0005;box-shadow:0 4px 20px #0002}
      .error{color:#ffd2d2}
    `;
    this.text.className = 'notice';
    this.text.setAttribute('role', 'status');
    this.text.setAttribute('aria-live', 'polite');
    this.text.setAttribute('aria-atomic', 'true');
    root.append(style, this.text);
    document.documentElement.append(this.host);
  }
  attachTo(parent: Element) {
    if (this.host.parentElement !== parent) parent.append(this.host);
  }
  updateVideoBounds(bounds: DOMRect) {
    this.host.style.left = `${bounds.left + bounds.width / 2}px`;
    this.host.style.top = `${bounds.top + bounds.height / 2}px`;
    this.host.style.maxWidth = `${Math.max(0, bounds.width * .8)}px`;
    this.host.hidden = !this.message || bounds.width <= 0 || bounds.height <= 0;
  }
  show(message: string, error = false, durationMs = 6500) {
    window.clearTimeout(this.timer);
    this.message = message;
    this.text.className = `notice${error ? ' error' : ''}`;
    this.localize();
    this.host.hidden = false;
    this.timer = window.setTimeout(() => this.clear(), durationMs);
  }
  localize() { this.text.textContent = this.message ? t(this.message) : ''; }
  clear() {
    window.clearTimeout(this.timer);
    this.message = '';
    this.text.textContent = '';
    this.host.hidden = true;
  }
  destroy() { this.clear(); this.host.remove(); }
}
