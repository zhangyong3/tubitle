import { afterEach, expect, it, vi } from "vitest";
import { customDictionaryUrl, parseCustomDictionaryUrl } from "./custom-dictionaries";
import { getSettings } from "./settings";

afterEach(() => vi.unstubAllGlobals());

it("rejects unsupported URL templates and safely encodes lookup text", () => {
  for (const url of [
    "javascript:alert(WORD)",
    "https://WORD.example.com/",
    "https://user:password@example.com/?q=WORD",
    "https://dictionary.example/?q=word"
  ]) expect(parseCustomDictionaryUrl(url)).toBeUndefined();
  const url = parseCustomDictionaryUrl("https://example.com/WORD?copy=WORD")!;
  expect(customDictionaryUrl(url, "日 & /")).toBe("https://example.com/%E6%97%A5%20%26%20%2F?copy=%E6%97%A5%20%26%20%2F");
  const hashUrl = parseCustomDictionaryUrl("https://dictionary.example/#/lookup/WORD")!;
  expect(customDictionaryUrl(hashUrl, "test")).toBe("https://dictionary.example/#/lookup/test");
});

it("migrates existing URLs to named rows and keeps invalid drafts editable", async () => {
  const prior = { settingsVersion: 14, customDictionaryUrls: "https://example.com/?q=WORD\r\n\r\nhttps://second.example/WORD\ninvalid" };
  const set = vi.fn();
  vi.stubGlobal("chrome", { storage: { local: { get: async () => ({ settings: prior }), set } } });
  const settings = await getSettings();
  expect(settings.customDictionaries).toEqual([
    { id: "legacy-0", name: "example.com", url: "https://example.com/?q=WORD" },
    { id: "legacy-1", name: "second.example", url: "https://second.example/WORD" },
    { id: "legacy-2", name: "", url: "invalid" }
  ]);
  expect(settings).not.toHaveProperty("customDictionaryUrls");
  expect(set).toHaveBeenCalledWith({ settings });
});
