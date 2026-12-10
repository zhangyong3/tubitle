import { afterEach, expect, it, vi } from 'vitest';
import { PlayerNotice } from './player-notice';

class Element {
  id = ''; hidden = false; className = ''; textContent = '';
  style: Record<string, string> = {};
  attributes: Record<string, string> = {};
  children: Element[] = [];
  parentElement?: Element;
  append(...children: Element[]) { children.forEach(child => { child.parentElement = this; this.children.push(child); }); }
  attachShadow() { const root = new Element(); this.children.push(root); return root; }
  setAttribute(key: string, value: string) { this.attributes[key] = value; }
  remove() { this.parentElement = undefined; }
}
function setup() {
  const root = new Element(), created: Element[] = [];
  vi.stubGlobal('document', { documentElement: root, createElement: () => { const element = new Element(); created.push(element); return element; } });
  vi.stubGlobal('window', { setTimeout, clearTimeout });
  return { notice: new PlayerNotice(), host: created[0]!, text: created[1]! };
}
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
it('centers notices in the player and follows resize/scroll without moving subtitles', () => {
  const { notice, host } = setup();
  notice.show('已应用 AI 智能翻译');
  notice.updateVideoBounds({ left: 100, top: 50, width: 800, height: 450 } as DOMRect);
  expect(host.style.left).toBe('500px');
  expect(host.style.top).toBe('275px');
  expect(host.style.maxWidth).toBe('640px');
  notice.updateVideoBounds({ left: 0, top: -50, width: 1200, height: 700 } as DOMRect);
  expect(host.style.left).toBe('600px');
  expect(host.style.top).toBe('300px');
  notice.destroy();
});
it('keeps a replacement notice visible for its full duration and clears old timers', () => {
  vi.useFakeTimers();
  const { notice, host, text } = setup();
  notice.show('已应用 AI 智能翻译');
  vi.advanceTimersByTime(6000);
  notice.show('AI 翻译失败，积分已退回', true);
  expect(text.className).toContain('error');
  expect(text.attributes['role']).toBe('status');
  vi.advanceTimersByTime(1000);
  expect(host.hidden).toBe(false);
  vi.advanceTimersByTime(5500);
  expect(host.hidden).toBe(true);
  expect(text.textContent).toBe('');
});
it('supports fullscreen reparenting and removes pending notices on navigation/destruction', () => {
  vi.useFakeTimers();
  const { notice, host } = setup();
  const fullscreen = new Element();
  notice.attachTo(fullscreen as unknown as HTMLElement);
  expect(host.parentElement).toBe(fullscreen);
  notice.show('已应用 AI 智能翻译');
  notice.clear();
  expect(host.hidden).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
  notice.show('已应用 AI 智能翻译');
  notice.destroy();
  expect(host.parentElement).toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
});
