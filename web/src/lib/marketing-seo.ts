import { envConfigs } from '@/config';
import { applicationLocales } from '@/config/locale';
import { baseLocale, localizeUrl, type Locale } from '@/paraglide/runtime.js';

export function marketingPageHead(
  path: '/pricing' | '/offline-dictionary',
  locale: Locale,
  title: string,
  description: string
) {
  const url = new URL(path, envConfigs.app_url);
  const urlFor = (language: Locale) =>
    localizeUrl(url, { locale: language }).href;
  const canonical = urlFor(locale);

  return {
    meta: [
      { title },
      { name: 'description', content: description },
      { property: 'og:type', content: 'website' },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { property: 'og:url', content: canonical },
    ],
    links: [
      { rel: 'canonical', href: canonical },
      ...applicationLocales.map((language) => ({
        rel: 'alternate',
        hrefLang: language,
        href: urlFor(language),
      })),
      { rel: 'alternate', hrefLang: 'x-default', href: urlFor(baseLocale) },
    ],
  };
}
