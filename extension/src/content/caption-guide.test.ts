import { afterEach, expect, it, vi } from "vitest";
import { CAPTION_GUIDE_COMPLETE, CaptionGuide } from "./caption-guide";

class Element extends EventTarget {
  id = "";
  hidden = false;
  disabled = false;
  style: Record<string, string> = {};
  classList = { add: vi.fn(), remove: vi.fn() };
  append = vi.fn();
  remove = vi.fn();
  matches = vi.fn(() => false);
  getAttribute = vi.fn<(name: string) => string | null>(() => null);
  getBoundingClientRect = vi.fn();
  setAttribute() {}
  attachShadow() { return new Element(); }
}

async function setup(done = false) {
  const elements: Element[] = [];
  const document = Object.assign(new EventTarget(), {
    head: new Element(),
    body: new Element(),
    createElement: () => {
      const element = new Element();
      elements.push(element);
      return element;
    },
  });
  const save = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("document", document);
  vi.stubGlobal("window", { innerWidth: 1200, innerHeight: 800 });
  vi.stubGlobal("chrome", {
    storage: { local: { get: async () => ({ [CAPTION_GUIDE_COMPLETE]: done }), set: save } },
  });
  const guide = new CaptionGuide();
  await Promise.resolve();
  const player = new Element();
  player.getBoundingClientRect.mockReturnValue({ left: 100, top: 80, right: 900, bottom: 530, width: 800, height: 450 });
  const button = new Element();
  button.getBoundingClientRect.mockReturnValue({ left: 760, top: 484, right: 800, bottom: 524, width: 40, height: 40 });
  button.getAttribute.mockImplementation(name => name === "aria-pressed" ? "false" : null);
  const update = () => guide.update(player as unknown as HTMLElement, button as unknown as HTMLButtonElement);
  return { guide, elements, player, button, update, save, document };
}

afterEach(() => vi.unstubAllGlobals());

it("highlights the real CC button until the user turns on captions", async () => {
  const { elements, button, player, update, save } = await setup();
  update();
  expect(elements[0]).toMatchObject({ id: "tubitle-caption-guide", hidden: false });
  expect(elements[2]?.style).toMatchObject({ left: "658px", top: "402px", width: "44px" });
  expect(player.classList.add).toHaveBeenCalledWith("tubitle-caption-guide-active");
  expect(save).not.toHaveBeenCalled();

  button.getAttribute.mockImplementation(name => name === "aria-pressed" ? "true" : null);
  update();
  expect(elements[0]?.hidden).toBe(true);
  expect(player.classList.remove).toHaveBeenCalledWith("tubitle-caption-guide-active");
  expect(save).toHaveBeenCalledExactlyOnceWith({ [CAPTION_GUIDE_COMPLETE]: true });
});

it("suppresses the guide during ads, with disabled captions, and after it is skipped", async () => {
  const { elements, button, player, update, save } = await setup();
  player.matches.mockReturnValue(true);
  update();
  player.matches.mockReturnValue(false);
  button.disabled = true;
  update();
  expect(elements).toHaveLength(0);
  expect(save).not.toHaveBeenCalled();

  button.disabled = false;
  update();
  elements[5]?.dispatchEvent(new Event("click"));
  update();
  expect(elements[0]?.hidden).toBe(true);
  expect(save).toHaveBeenCalledExactlyOnceWith({ [CAPTION_GUIDE_COMPLETE]: true });
});

it("does not interrupt an existing caption session or re-show a completed guide", async () => {
  const first = await setup();
  first.button.getAttribute.mockImplementation(name => name === "aria-pressed" ? "true" : null);
  first.update();
  expect(first.elements).toHaveLength(0);
  expect(first.save).toHaveBeenCalledOnce();

  const next = await setup(true);
  next.update();
  expect(next.elements).toHaveLength(0);
  expect(next.save).not.toHaveBeenCalled();
});
