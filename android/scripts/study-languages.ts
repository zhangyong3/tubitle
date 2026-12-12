import { LANGUAGES } from "../../extension/src/shared/languages";
import { catalogs } from "../../extension/src/shared/locales/catalogs";
import { resolveUiLanguage, UI_LANGUAGES, type UiLanguage } from "../../extension/src/shared/ui-language";
import zh from "../../web/messages/zh.json";
import en from "../../web/messages/en.json";
import ja from "../../web/messages/ja.json";
import android from "./study-locales.json";

export { resolveUiLanguage as resolveAndroidLanguage };
export const androidLanguages = { ui: UI_LANGUAGES };

type Messages = Record<string, string>;
const androidCatalogs: Record<string, Messages> = android;
const webCatalogs: Record<string, Messages> = { en, ja };
const webLabels = new Map(Object.entries(zh)
  .filter(([key]) => /^(podcast\.|tubitle\.|settings\.|auth\.|common\.)/.test(key))
  .map(([key, label]) => [label, key]));

function translation(locale: UiLanguage, label: string) {
  const webKey = webLabels.get(label);
  return androidCatalogs[locale]?.[label] || catalogs[locale]?.[label] ||
    (webKey && webCatalogs[locale]?.[webKey]);
}

export function translateAndroidLabel(locale: UiLanguage, label: string, ...values: unknown[]): string {
  const translated = locale === "zh-CN" ? label : translation(locale, label) || translation("en", label) || label;
  return translated.replace(/\{(\d+)\}/g, (placeholder, index: string) => String(values[Number(index)] ?? placeholder));
}

export function androidQuantity(locale: UiLanguage, label: string, value: string) {
  return translateAndroidLabel(locale, label).split(/(\{0\})/u)
    .filter(Boolean)
    .map((part) => ({ quantity: part === "{0}", value: part === "{0}" ? value : part }));
}

const studyLanguageNames = new Map<UiLanguage, Array<readonly [string, string]>>();

export function androidStudyLanguages(locale: UiLanguage) {
  if (locale === "zh-CN") return LANGUAGES;
  let names = studyLanguageNames.get(locale);
  if (!names) {
    const display = new Intl.DisplayNames([locale], { type: "language" });
    names = LANGUAGES.map(([id, fallback]) =>
      [id, display.of(id === "zh" ? "zh-Hans" : id === "zh-TW" ? "zh-Hant" : id) || fallback] as const);
    studyLanguageNames.set(locale, names);
  }
  return names;
}
