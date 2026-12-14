import { envConfigs } from '@/config';
import { applicationLocales } from '@/config/locale';
import { baseLocale, localizeUrl, type Locale } from '@/paraglide/runtime.js';

export function localizedPageLinks(
  path: string,
  locale: Locale,
  availableLocales: readonly Locale[]
) {
  const url = new URL(path, envConfigs.app_url);
  const urlFor = (language: Locale) =>
    localizeUrl(url, { locale: language }).href;
  const defaultLocale = availableLocales.includes(baseLocale)
    ? baseLocale
    : (availableLocales[0] ?? baseLocale);
  return {
    canonical: urlFor(
      availableLocales.includes(locale) ? locale : defaultLocale
    ),
    alternates: [...availableLocales, 'x-default' as const].map((language) => ({
      rel: 'alternate',
      hrefLang: language,
      href: urlFor(language === 'x-default' ? defaultLocale : language),
    })),
  };
}

export function marketingPageHead(
  path: '/pricing' | '/offline-dictionary',
  locale: Locale,
  title: string,
  description: string,
  availableLocales: readonly Locale[] = applicationLocales
) {
  const { canonical, alternates } = localizedPageLinks(
    path,
    locale,
    availableLocales
  );

  return {
    meta: [
      { title },
      { name: 'description', content: description },
      { property: 'og:type', content: 'website' },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { property: 'og:url', content: canonical },
    ],
    links: [{ rel: 'canonical', href: canonical }, ...alternates],
  };
}
