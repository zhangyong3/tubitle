import { baseLocale, isLocale, locales } from '@/paraglide/runtime.js';

// Locale display names for the language switcher UI.
// Locales themselves are defined in project.inlang/settings.json and
// exposed at runtime via @/paraglide/runtime.js (locales, baseLocale).
export const localeNames: Record<string, string> = {
  en: 'English',
  zh: '中文',
  ja: '日本語',
};

export const applicationLocales = locales.filter((locale) => locale !== 'ja');

export function accountMessageLocale(value: unknown) {
  const language =
    typeof value === 'string' ? value.trim().toLowerCase().split('-')[0] : '';
  return isLocale(language) ? language : baseLocale;
}
