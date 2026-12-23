import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, getSettings, updateSettings } from "./settings";

afterEach(() => vi.unstubAllGlobals());

describe("persisted interface language", () => {
  it.each([["ja-JP", "ja"], ["zh-Hant-HK", "zh-TW"], ["nl-NL", "en"]])(
    "persists the first-install interface language for Chrome locale %s",
    async (browserLanguage, expected) => {
      const set = vi.fn();
      vi.stubGlobal("navigator", { language: "zh-CN" });
      vi.stubGlobal("chrome", {
        i18n: { getUILanguage: () => browserLanguage },
        storage: { local: { get: async () => ({}), set } },
      });
      expect((await getSettings()).uiLanguage).toBe(expected);
      expect(set).toHaveBeenCalledWith({ settings: expect.objectContaining({ uiLanguage: expected }) });
    }
  );

  it("migrates existing settings without changing subtitle language or API keys", async () => {
    const saved = { ...DEFAULT_SETTINGS, settingsVersion: 9, targetLanguage: "de", googleTranslateApiKey: "local-key" };
    delete (saved as Partial<typeof saved>).uiLanguage;
    const set = vi.fn();
    vi.stubGlobal("chrome", { storage: { local: { get: async () => ({ settings: saved }), set } } });
    const migrated = await getSettings();
    expect(migrated).toMatchObject({ uiLanguage: DEFAULT_SETTINGS.uiLanguage, targetLanguage: "de", googleTranslateApiKey: "local-key", settingsVersion: DEFAULT_SETTINGS.settingsVersion });
    expect(set).toHaveBeenCalledOnce();
  });

  it("saves interface language independently and restores it after reopening", async () => {
    let settings = { ...DEFAULT_SETTINGS, targetLanguage: "fr" };
    vi.stubGlobal("chrome", { storage: { local: {
      get: async () => ({ settings }),
      set: async (value: { settings: typeof settings }) => { settings = value.settings; }
    } } });
    await updateSettings({ uiLanguage: "ja" });
    expect(await getSettings()).toMatchObject({ uiLanguage: "ja", targetLanguage: "fr" });
  });
});

it("migrates stock navigation keys and preserves edited bindings", async () => {
  const set = vi.fn();
  const shortcuts = { previous: "Alt+ArrowLeft", next: "J", repeat: "Alt+R", toggleTranslation: "Q", analyze: "" };
  vi.stubGlobal("chrome", { storage: { local: { get: async () => ({ settings: { settingsVersion: 12, shortcuts } }), set } } });
  const settings = await getSettings();
  expect(settings.shortcuts).toEqual({
    previous: "A", next: "J", repeat: "S", slower: "", normalSpeed: "W", faster: "E",
    togglePlayback: "Space", toggleTranslation: "Q", analyze: "", askVoice: "Alt+V"
  });
  expect(set).toHaveBeenCalledWith({ settings });
});
