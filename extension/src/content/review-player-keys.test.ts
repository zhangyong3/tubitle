import { afterEach, expect, it, vi } from "vitest";
import { REVIEW_PLAYER_ACTION, REVIEW_PLAYER_ENABLE, REVIEW_PLAYER_READY } from "../shared/review-messages";
import { getSettings } from "../shared/settings";

vi.mock("../shared/settings", () => ({ getSettings: vi.fn() }));

afterEach(() => vi.unstubAllGlobals());

it("forwards configured shortcuts from the video only after the learning library opts in", async () => {
  vi.resetModules();
  const origin = "https://tubitle.com";
  const postMessage = vi.fn();
  const parent = { postMessage };
  const player = Object.assign(new EventTarget(), { parent, top: parent });
  vi.stubGlobal("window", player);
  vi.stubGlobal("location", { ancestorOrigins: [origin] });
  vi.stubGlobal("chrome", { storage: { onChanged: { addListener: vi.fn() } } });
  vi.mocked(getSettings).mockResolvedValue({ shortcuts: {
    previous: "Alt+A",
    next: "",
    repeat: "S",
    slower: "Q",
    normalSpeed: "W",
    faster: "E",
  } } as Awaited<ReturnType<typeof getSettings>>);

  await import("./review-player-keys");
  expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: REVIEW_PLAYER_READY }, origin);
  postMessage.mockClear();
  const enable = (sender: unknown, eventOrigin: string) => {
    player.dispatchEvent(Object.assign(new Event("message"), {
      source: sender, origin: eventOrigin, data: { type: REVIEW_PLAYER_ENABLE },
    }));
  };
  const press = (key: string, altKey = false) => {
    const event = Object.assign(new Event("keydown", { cancelable: true }), {
      key, code: `Key${key.toUpperCase()}`, altKey,
    });
    player.dispatchEvent(event);
    return event.defaultPrevented;
  };

  enable({}, origin);
  enable(parent, "https://unrelated.example");
  expect(press("a", true)).toBe(false);
  expect(postMessage).not.toHaveBeenCalled();

  enable(parent, origin);
  await Promise.resolve();
  expect(press("a")).toBe(false);
  expect(press("d")).toBe(false);
  expect(press("a", true)).toBe(true);
  expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: REVIEW_PLAYER_ACTION, action: "previous" }, origin);
});
