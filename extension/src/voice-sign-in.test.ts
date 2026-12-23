import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { refreshAccount } from "./learning-sync";
import { openVoiceSignIn, returnToVoice } from "./voice-sign-in";

vi.mock("./learning-sync", () => ({ refreshAccount: vi.fn() }));

const videoId = "arj7oStGLkU";
const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
const sender = {
  id: "test",
  url: "chrome-extension://test/sidepanel.html?embedded=1",
  tab: { id: 7, windowId: 2, url: videoUrl },
} as chrome.runtime.MessageSender;
const records = new Map<string, unknown>();
const create = vi.fn();
const get = vi.fn();
const update = vi.fn();
const focus = vi.fn();

beforeEach(() => {
  records.clear();
  vi.resetAllMocks();
  get.mockResolvedValue(sender.tab);
  vi.stubGlobal("chrome", {
    runtime: { id: "test", getURL: (path: string) => `chrome-extension://test/${path}` },
    tabs: { create, get, update },
    windows: { update: focus },
    storage: {
      session: {
        async set(values: Record<string, unknown>) {
          for (const [key, value] of Object.entries(values)) records.set(key, value);
        },
        async get(key: string) { return { [key]: records.get(key) }; },
        async remove(key: string) { records.delete(key); },
      },
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

async function openSignIn() {
  await openVoiceSignIn(sender, videoId, "zh-CN");
  const signIn = new URL(create.mock.calls.at(-1)![0].url);
  expect(signIn.pathname).toBe("/zh/sign-in");
  expect(create).toHaveBeenCalledWith({ url: signIn.href, openerTabId: 7, windowId: 2 });
  return new URL("/zh" + signIn.searchParams.get("callbackUrl"), signIn).href;
}

it("keeps the original video tab and returns once after a verified session", async () => {
  const callback = await openSignIn();
  await returnToVoice(9, callback);
  expect(update).not.toHaveBeenCalled();

  vi.mocked(refreshAccount).mockResolvedValue({ userId: "new-user", name: "Learner" });
  await returnToVoice(9, callback);
  expect(refreshAccount).toHaveBeenLastCalledWith(true);
  expect(update).toHaveBeenCalledWith(7, { active: true });
  expect(focus).toHaveBeenCalledWith(2, { focused: true });
  await returnToVoice(9, callback);
  expect(update).toHaveBeenCalledTimes(1);
});

it("ignores forged callbacks, superseded flows and a tab that has left the video", async () => {
  const first = await openSignIn();
  const callback = await openSignIn();
  await returnToVoice(9, first);
  await returnToVoice(9, callback.replace("http://127.0.0.1:3100", "https://elsewhere.test"));
  expect(refreshAccount).not.toHaveBeenCalled();

  vi.mocked(refreshAccount).mockResolvedValue({ userId: "new-user", name: "Learner" });
  get.mockResolvedValueOnce({ ...sender.tab, pendingUrl: "https://www.youtube.com/watch?v=eIho2S0ZahI" });
  await returnToVoice(9, callback);
  expect(update).not.toHaveBeenCalled();
});
