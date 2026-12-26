import { envConfigs } from '@/config';
import { applicationLocales } from '@/config/locale';
import {
  getPricingProduct,
  PRO_MONTHLY_PRODUCT_ID,
  PRO_YEARLY_PRODUCT_ID,
} from '@/config/pricing';
import { m } from '@/paraglide/messages.js';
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
  path:
    | '/pricing'
    | '/offline-dictionary'
    | '/tools/dictionary'
    | '/tools/epub-reader',
  locale: Locale,
  title: string,
  description: string,
  availableLocales: readonly Locale[] = applicationLocales,
  imagePath = '/images/product/workspace-bbc-earth.jpg'
) {
  const { canonical, alternates } = localizedPageLinks(
    path,
    locale,
    availableLocales
  );
  const image = new URL(imagePath, envConfigs.app_url).href;

  return {
    meta: [
      { title },
      { name: 'description', content: description },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: envConfigs.app_name },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { property: 'og:url', content: canonical },
      { property: 'og:image', content: image },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: title },
      { name: 'twitter:description', content: description },
      { name: 'twitter:image', content: image },
    ],
    links: [{ rel: 'canonical', href: canonical }, ...alternates],
  };
}

export function buildSoftwareApplicationJsonLd(
  locale: string,
  description: string,
  pageUrl?: string
) {
  const monthly = getPricingProduct(PRO_MONTHLY_PRODUCT_ID)!;
  const yearly = getPricingProduct(PRO_YEARLY_PRODUCT_ID)!;
  const baseUrl = envConfigs.app_url.replace(/\/+$/, '');
  const opts = { locale: locale as any };

  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: envConfigs.app_name,
    applicationCategory: 'EducationalApplication',
    operatingSystem: 'Chrome',
    url: pageUrl ?? baseUrl,
    image: new URL('/images/product/workspace-bbc-earth.jpg', `${baseUrl}/`)
      .href,
    description,
    offers: [
      {
        '@type': 'Offer',
        name: m['tubitle.pricing.free']({}, opts),
        price: '0',
        priceCurrency: 'USD',
        availability: 'https://schema.org/InStock',
      },
      {
        '@type': 'Offer',
        name: `${m['tubitle.pricing.pro']({}, opts)} (${m['tubitle.pricing.billingMonthly']({}, opts)})`,
        price: (monthly.priceInCents / 100).toFixed(2),
        priceCurrency: 'USD',
        availability: 'https://schema.org/InStock',
      },
      {
        '@type': 'Offer',
        name: `${m['tubitle.pricing.pro']({}, opts)} (${m['tubitle.pricing.billingYearly']({}, opts)})`,
        price: (yearly.priceInCents / 100).toFixed(2),
        priceCurrency: 'USD',
        availability: 'https://schema.org/InStock',
      },
    ],
  };
}

export function buildWebApplicationJsonLd(
  name: string,
  description: string,
  pageUrl: string,
  locale: string
) {
  const baseUrl = envConfigs.app_url.replace(/\/+$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name,
    url: pageUrl,
    inLanguage: locale,
    applicationCategory: 'EducationalApplication',
    operatingSystem: 'Any',
    browserRequirements: 'Requires JavaScript',
    isAccessibleForFree: true,
    image: new URL('/images/product/workspace-bbc-earth.jpg', `${baseUrl}/`)
      .href,
    description,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
    },
    publisher: {
      '@type': 'Organization',
      name: envConfigs.app_name,
      url: baseUrl,
    },
  };
}

export function buildFaqPageJsonLd(items: readonly { q: string; a: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a,
      },
    })),
  };
}

export function buildArticleJsonLd(params: {
  title: string;
  description: string;
  url: string;
  image?: string;
  datePublished: string;
  inLanguage: string;
  authorName?: string;
}) {
  const baseUrl = envConfigs.app_url.replace(/\/+$/, '');
  const imageUrl = new URL(
    params.image || '/images/product/workspace-bbc-earth.jpg',
    `${baseUrl}/`
  ).href;

  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: params.title,
    description: params.description,
    datePublished: params.datePublished,
    inLanguage: params.inLanguage,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': params.url,
    },
    image: [imageUrl],
    author: params.authorName
      ? { '@type': 'Person', name: params.authorName }
      : { '@type': 'Organization', name: envConfigs.app_name, url: baseUrl },
    publisher: {
      '@type': 'Organization',
      name: envConfigs.app_name,
      url: baseUrl,
      logo: {
        '@type': 'ImageObject',
        url: new URL('/logo.svg', `${baseUrl}/`).href,
      },
    },
  };
}
