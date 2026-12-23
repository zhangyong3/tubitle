export const UI_LANGUAGES = [
  ["en", "English"], ["zh-CN", "简体中文"], ["zh-TW", "繁體中文"],
  ["ja", "日本語"], ["ko", "한국어"], ["fr", "Français"], ["de", "Deutsch"],
  ["es", "Español"], ["pt", "Português"], ["ru", "Русский"], ["it", "Italiano"],
  ["ar", "العربية"], ["th", "ไทย"], ["vi", "Tiếng Việt"]
] as const;
export type UiLanguage = typeof UI_LANGUAGES[number][0];
export function getBrowserLanguage(): string {
  return globalThis.chrome?.i18n?.getUILanguage?.() || globalThis.navigator?.language || "en";
}

export function resolveUiLanguage(value?: string): UiLanguage {
  const normalized = typeof value === "string" ? value.trim().replace(/_/g, "-").toLowerCase() : "";
  const [base, ...variants] = normalized.split("-");
  if (base === "zh") return variants.some(part => ["tw", "hk", "mo", "hant"].includes(part)) ? "zh-TW" : "zh-CN";
  return UI_LANGUAGES.find(([code]) => code === base)?.[0] || "en";
}
