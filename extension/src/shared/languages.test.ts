import { describe, expect, it } from "vitest";
import { languageName, providerLanguage, shouldSkipTranslation, sourceLanguage } from "./languages";
import { DEFAULT_SETTINGS } from "./settings";

describe("translation language policy", () => {
  it("formats Simplified and Traditional Chinese as script names rather than region names", () => {
    expect(languageName("zh", "zh-CN")).toBe("简体中文");
    expect(languageName("zh-TW", "zh-CN")).toBe("繁体中文");
    expect(languageName("zh-TW", "zh-TW")).toBe("繁體中文");
    expect(languageName("zh-TW", "en")).toBe("Traditional Chinese");
  });
  it("skips Chinese transcripts even when the track is missing or labelled English", () => {
    for (const track of ["", "en"]) {
      expect(shouldSkipTranslation(sourceLanguage("这个视频介绍如何学习英语。", track), DEFAULT_SETTINGS)).toBe(true);
    }
  });
  it("translates only the learning language and accepts its regional variants", () => {
    const settings = { targetLanguage: "fr", learningLanguage: "ja" };
    for (const language of ["", "zh-Hant", "fr-CA", "en-US"]) expect(shouldSkipTranslation(language, settings)).toBe(true);
    expect(shouldSkipTranslation("ja-JP", settings)).toBe(false);
  });
  it("allows Chinese to be a learning language and skips matching targets", () => {
    expect(shouldSkipTranslation("zh-CN", { targetLanguage: "en", learningLanguage: "zh" })).toBe(false);
    expect(shouldSkipTranslation("zh-CN", { targetLanguage: "zh", learningLanguage: "zh" })).toBe(true);
  });
  it("does not confuse Japanese or Korean with Chinese", () => {
    expect(sourceLanguage("今日は日本語を勉強します", "")).toBe("ja");
    expect(sourceLanguage("日本語", "ja-JP")).toBe("ja-JP");
    expect(sourceLanguage("한국어 자막", "")).toBe("ko");
    expect(sourceLanguage("This is an English sentence.", "en-US")).toBe("en-US");
  });
  it("maps Chinese variants to each provider", () => {
    expect(providerLanguage("zh", "microsoft")).toBe("zh-Hans");
    expect(providerLanguage("zh-TW", "google")).toBe("zh-TW");
    expect(providerLanguage("zh-Hant", "google")).toBe("zh-TW");
    expect(providerLanguage("zh-TW", "hy-mt-local")).toBe("zh-Hant");
    expect(providerLanguage("zh-CN", "hy-mt-local")).toBe("zh");
  });
});
