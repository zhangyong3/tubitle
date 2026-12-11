import { afterEach, expect, it, vi } from "vitest";
import { CommentDictionary } from "./comment-dictionary";

afterEach(() => vi.unstubAllGlobals());

it("keeps the comment lookup open during scrolling and closes from the popup frame", () => {
  const origin = "chrome-extension://test-extension";
  const browserWindow = Object.assign(new EventTarget(), { innerWidth: 1024, innerHeight: 768 });
  const host = {
    setAttribute: vi.fn(),
    attachShadow: () => ({ append: vi.fn() }),
    getBoundingClientRect: () => ({ width: 468, height: 720 }),
    remove: vi.fn(),
    style: {}
  };
  const frame = { contentWindow: { postMessage: vi.fn() } };
  const document = Object.assign(new EventTarget(), {
    createElement: (tag: string) => tag === "div" ? host : tag === "iframe" ? frame : {},
    documentElement: { append: vi.fn() }
  });
  vi.stubGlobal("window", browserWindow);
  vi.stubGlobal("document", document);
  vi.stubGlobal("chrome", { runtime: { getURL: (path: string) => `${origin}/${path}` } });

  const popup = new CommentDictionary();
  popup.open("permanently", { left: 20, top: 30, bottom: 42 } as DOMRectReadOnly);

  browserWindow.dispatchEvent(new Event("scroll"));
  document.dispatchEvent(new Event("pointerdown"));
  document.dispatchEvent(Object.assign(new Event("keydown"), { key: "Escape" }));
  expect(host.remove).not.toHaveBeenCalled();

  const collapse = { source: "tubitle-panel", type: "COLLAPSE_PANEL" };
  browserWindow.dispatchEvent(Object.assign(new Event("message"), { data: collapse, origin, source: {} }));
  expect(host.remove).not.toHaveBeenCalled();
  browserWindow.dispatchEvent(Object.assign(new Event("message"), { data: collapse, origin, source: frame.contentWindow }));
  expect(host.remove).toHaveBeenCalledOnce();
});
