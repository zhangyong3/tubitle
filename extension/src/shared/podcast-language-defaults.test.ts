import { afterEach, expect, it, vi } from "vitest";
import { getSettings, DEFAULT_SETTINGS } from "./settings";
afterEach(() => vi.unstubAllGlobals());
function storage(initial: unknown, language: string) {
  let saved = initial;
  vi.stubGlobal("chrome", {
    i18n: { getUILanguage: () => language },
    storage: {
      local: {
        get: async () => ({ settings: saved }),
        set: async (data: any) => {
          saved = data.settings;
        },
      },
    },
  });
  return () => saved as any;
}
it("first install defaults translation to browser language and persists it", async () => {
  const saved = storage(undefined, "ja-JP");
  expect((await getSettings()).targetLanguage).toBe("ja");
  expect(saved().targetLanguage).toBe("ja");
});
it("keeps traditional Chinese variants", async () => {
  storage(undefined, "zh-Hant-TW");
  expect((await getSettings()).targetLanguage).toBe("zh-TW");
});
it("existing explicit target is never replaced by browser language", async () => {
  storage({ ...DEFAULT_SETTINGS, targetLanguage: "fr" }, "ja-JP");
  expect((await getSettings()).targetLanguage).toBe("fr");
});
it("unsupported browser language uses the existing supported fallback", async () => {
  storage(undefined, "xx-YY");
  expect((await getSettings()).targetLanguage).toBe(
    DEFAULT_SETTINGS.targetLanguage,
  );
});
