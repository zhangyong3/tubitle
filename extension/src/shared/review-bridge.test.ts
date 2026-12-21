import { afterEach, expect, it, vi } from "vitest";
import { handleReviewSettings, isReviewLibrary } from "./review-bridge";
import { REVIEW_SETTINGS_REQUEST, REVIEW_SETTINGS_RESPONSE } from "./review-messages";
import { getSettings } from "./settings";

vi.mock("./settings", () => ({ getSettings: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());

it("discovers the running extension's offline dictionary URL and returns only review bindings", async () => {
  const shortcuts = { previous: "Alt+ArrowLeft", next: "", repeat: "R", slower: "Q", normalSpeed: "W", faster: "E" };
  const unpackedOrigin = "chrome-extension://cfekeedlpbmhkkbooacbhjcekgfklead";
  vi.stubGlobal("chrome", { runtime: { getURL: (path: string) => `${unpackedOrigin}/${path}` } });
  vi.mocked(getSettings).mockResolvedValue({
    shortcuts: { ...shortcuts, analyze: "Alt+A", toggleTranslation: "Alt+T", togglePlayback: "Space", askVoice: "Alt+V" },
    offlineDictionary: { configured: true, name: "local.mdx" },
    googleTranslateApiKey: "local-only",
  } as Awaited<ReturnType<typeof getSettings>>);
  const reply = vi.fn();
  handleReviewSettings({ type: REVIEW_SETTINGS_REQUEST, requestId: "request-1" }, reply);
  await vi.waitFor(() => expect(reply).toHaveBeenCalledExactlyOnceWith({
    type: REVIEW_SETTINGS_RESPONSE,
    requestId: "request-1",
    settings: { shortcuts, dictionaryUrl: `${unpackedOrigin}/learning-dictionary.html` },
  }));
});

it.each([
  "https://tubitle.com/learning-library",
  "https://www.tubitle.com/zh/learning-library",
  "http://127.0.0.1:3100/learning-library",
])("recognizes the learning library at %s", url => {
  expect(isReviewLibrary(new URL(url))).toBe(true);
});

it.each([
  "https://tubitle.com.evil.test/learning-library",
  "https://tubitle.com/learning-library-other",
  "http://tubitle.com/learning-library",
])("ignores other pages at %s", url => {
  expect(isReviewLibrary(new URL(url))).toBe(false);
});

it("does not expose a dictionary lookup message to websites", () => {
  const reply = vi.fn();
  handleReviewSettings({ type: "TUBITLE_REVIEW_WORD", word: "plane" }, reply);
  expect(reply).not.toHaveBeenCalled();
});
