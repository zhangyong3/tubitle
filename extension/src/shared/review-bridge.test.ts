import { afterEach, expect, it, vi } from "vitest";
import {
  handleProfileLanguage,
  handleReviewSettings,
  handleToolDictionaryBridge,
  isProfileSettingsPage,
  isReviewLibrary,
  isToolPage,
} from "./review-bridge";
import {
  OPEN_DICTIONARY_SETTINGS_REQUEST,
  OPEN_DICTIONARY_SETTINGS_RESPONSE,
  OPEN_LANGUAGE_SETTINGS_REQUEST,
  OPEN_LANGUAGE_SETTINGS_RESPONSE,
  PROFILE_LANGUAGE_REQUEST,
  PROFILE_LANGUAGE_RESPONSE,
  REVIEW_SETTINGS_REQUEST,
  REVIEW_SETTINGS_RESPONSE,
  TOOL_DICTIONARY_STATE_REQUEST,
  TOOL_DICTIONARY_STATE_RESPONSE,
} from "./review-messages";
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

it.each([
  "https://tubitle.com/settings/profile",
  "https://www.tubitle.com/zh/settings/profile",
  "https://tubitle.com/zh-tw/settings/profile",
  "https://tubitle.com/ja/settings/profile",
  "https://tubitle.com/ko/settings/profile",
  "http://127.0.0.1:3100/settings/profile",
])("recognizes the profile settings page at %s", url => {
  expect(isProfileSettingsPage(new URL(url))).toBe(true);
});

it.each([
  "https://tubitle.com.evil.test/settings/profile",
  "https://tubitle.com/settings/billing",
  "http://tubitle.com/settings/profile",
])("ignores non-profile pages at %s", url => {
  expect(isProfileSettingsPage(new URL(url))).toBe(false);
});

it("returns only language profile fields for settings/profile", async () => {
  vi.mocked(getSettings).mockResolvedValue({
    learningLanguage: "en",
    targetLanguage: "zh",
    proficiencyLevel: "B",
    googleTranslateApiKey: "secret-key",
  } as Awaited<ReturnType<typeof getSettings>>);
  const reply = vi.fn();
  handleProfileLanguage({ type: PROFILE_LANGUAGE_REQUEST, requestId: "lang-1" }, reply);
  await vi.waitFor(() => expect(reply).toHaveBeenCalledExactlyOnceWith({
    type: PROFILE_LANGUAGE_RESPONSE,
    requestId: "lang-1",
    settings: { learningLanguage: "en", targetLanguage: "zh", proficiencyLevel: "B" },
  }));
});

it("asks background to open extension language settings", async () => {
  const sendMessage = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("chrome", { runtime: { sendMessage } });
  const reply = vi.fn();
  handleProfileLanguage({ type: OPEN_LANGUAGE_SETTINGS_REQUEST, requestId: "open-1" }, reply);
  await vi.waitFor(() => expect(reply).toHaveBeenCalledExactlyOnceWith({
    type: OPEN_LANGUAGE_SETTINGS_RESPONSE,
    requestId: "open-1",
    ok: true,
  }));
  expect(sendMessage).toHaveBeenCalledExactlyOnceWith({ type: "OPEN_LANGUAGE_SETTINGS" });
});

it.each([
  "https://tubitle.com/tools/dictionary",
  "https://tubitle.com/ja/tools/dictionary",
  "https://tubitle.com/ko/tools/epub-reader",
  "https://tubitle.com/zh-tw/tools/epub-reader",
  "https://www.tubitle.com/zh/tools/dictionary",
  "http://127.0.0.1:3100/tools/epub-reader",
])("recognizes tool pages at %s", url => {
  expect(isToolPage(new URL(url))).toBe(true);
});

it.each([
  "https://tubitle.com.evil.test/tools/dictionary",
  "https://tubitle.com/tools/other",
  "http://tubitle.com/tools/dictionary",
])("ignores non-tool pages at %s", url => {
  expect(isToolPage(new URL(url))).toBe(false);
});

it("exposes offline status, extra online providers, and sanitized custom dictionaries to tool pages", async () => {
  const extOrigin = "chrome-extension://cfekeedlpbmhkkbooacbhjcekgfklead";
  vi.stubGlobal("chrome", { runtime: { getURL: (path: string) => `${extOrigin}/${path}` } });
  vi.mocked(getSettings).mockResolvedValue({
    offlineDictionary: { configured: false, name: "" },
    onlineDictionaries: ["free-dictionary", "bing", "youdao"],
    customDictionaries: [
      { id: "c1", name: "Cambridge", url: "https://dictionary.cambridge.org/dictionary/english/WORD" },
      { id: "bad", name: "Bad", url: "javascript:alert(1)" },
    ],
    googleTranslateApiKey: "secret",
  } as unknown as Awaited<ReturnType<typeof getSettings>>);

  const reply = vi.fn();
  handleToolDictionaryBridge({ type: TOOL_DICTIONARY_STATE_REQUEST, requestId: "tool-1" }, reply);
  await vi.waitFor(() => expect(reply).toHaveBeenCalledExactlyOnceWith({
    type: TOOL_DICTIONARY_STATE_RESPONSE,
    requestId: "tool-1",
    state: {
      offlineConfigured: false,
      dictionaryUrl: null,
      extraBridgeUrl: `${extOrigin}/learning-dictionary.html?mode=extra`,
      extraProviders: ["bing", "youdao"],
      customDictionaries: [
        { id: "c1", name: "Cambridge", url: "https://dictionary.cambridge.org/dictionary/english/WORD" },
      ],
    },
  }));
});

it("opens extension dictionary settings when requested by a tool page", async () => {
  const sendMessage = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("chrome", { runtime: { sendMessage } });
  const reply = vi.fn();
  handleToolDictionaryBridge({ type: OPEN_DICTIONARY_SETTINGS_REQUEST, requestId: "dict-open-1" }, reply);
  await vi.waitFor(() => expect(reply).toHaveBeenCalledExactlyOnceWith({
    type: OPEN_DICTIONARY_SETTINGS_RESPONSE,
    requestId: "dict-open-1",
    ok: true,
  }));
  expect(sendMessage).toHaveBeenCalledExactlyOnceWith({ type: "OPEN_DICTIONARY_SETTINGS" });
});
