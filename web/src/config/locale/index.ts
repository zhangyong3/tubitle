import { baseLocale, isLocale, locales } from '@/paraglide/runtime.js';

// Locale display names for the language switcher UI.
// Locales themselves are defined in project.inlang/settings.json and
// exposed at runtime via @/paraglide/runtime.js (locales, baseLocale).
export const localeNames: Record<string, string> = {
  en: 'English',
  ko: '한국어',
  ja: '日本語',
  'zh-TW': '繁體中文',
  zh: '简体中文',
};

export const applicationLocales = locales.filter((locale) => locale !== 'ja');

export function accountMessageLocale(value: unknown) {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!raw) return baseLocale;
  if (
    raw === 'zh-tw' ||
    raw === 'zh-hant' ||
    raw.startsWith('zh-hant-') ||
    raw === 'zh-hk' ||
    raw === 'zh-mo'
  ) {
    return isLocale('zh-TW') ? 'zh-TW' : baseLocale;
  }
  const language = raw.split('-')[0] ?? '';
  return isLocale(language) ? language : baseLocale;
}
