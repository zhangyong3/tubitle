import { browseResourcesFn } from '@/server/resources/catalog';

import { envConfigs } from '@/config';
import { applicationLocales } from '@/config/locale';
import {
  RESOURCE_HOME,
  type PublicResource,
  type ResourceSearch,
} from '@/lib/resources';
import { m } from '@/paraglide/messages.js';
import { getLocale, localizeUrl } from '@/paraglide/runtime.js';

import type { Crumb } from './public';

export type ResourcePage = 'home' | 'channels' | 'videos';

export function resourceChannelLocales(channel: PublicResource) {
  return applicationLocales.filter((locale) => {
    const description =
      locale === 'zh' ? channel.descriptionZh : channel.description;
    const practice = locale === 'zh' ? channel.practiceZh : channel.practice;
    return description.length >= 30 && practice.length >= 40;
  });
}

export function homeResourceCrumb(locale: ReturnType<typeof getLocale>) {
  return {
    title: m['resources.home_title']({}, { locale }),
    path: RESOURCE_HOME,
  };
}
export function siteCrumb(locale: ReturnType<typeof getLocale>) {
  return { title: m['resources.home']({}, { locale }), path: '/' };
}
export function channelsCrumb(locale: ReturnType<typeof getLocale>) {
  return {
    title: m['resources.channels']({}, { locale }),
    path: `${RESOURCE_HOME}/channels`,
  };
}

export async function loadResourceBrowse(
  page: ResourcePage,
  search: ResourceSearch,
  filtered: boolean
) {
  const locale = getLocale();
  const options = { locale };
  const pageCopy = {
    home: [
      m['resources.home_title']({}, options),
      m['resources.home_description']({}, options),
    ],
    channels: [
      m['resources.channels_title']({}, options),
      m['resources.channels_description']({}, options),
    ],
    videos: [
      m['resources.videos_title']({}, options),
      m['resources.videos_description']({}, options),
    ],
  };
  const [title, description] = pageCopy[page];
  const path = page === 'home' ? RESOURCE_HOME : `${RESOURCE_HOME}/${page}`;
  const crumbs = [siteCrumb(locale), homeResourceCrumb(locale)];
  if (page !== 'home') crumbs.push({ title, path });
  return {
    ...(await browseResourcesFn({ data: { page, search } })),
    locale,
    title,
    description,
    path,
    crumbs,
    search,
    filtered,
  };
}

export function resourceHead(data?: {
  locale: ReturnType<typeof getLocale>;
  title: string;
  description: string;
  path: string;
  crumbs: Crumb[];
  filtered?: boolean;
  populated?: boolean;
  indexLocales?: ReturnType<typeof resourceChannelLocales>;
}) {
  if (!data) return {};
  const {
    locale,
    title,
    description,
    path,
    crumbs,
    filtered,
    populated = true,
    indexLocales = applicationLocales,
  } = data;
  const origin = envConfigs.app_url;
  const urlFor = (p: string, lang: typeof locale) =>
    localizeUrl(new URL(p, origin), { locale: lang }).href;
  const canonicalLocale = applicationLocales.includes(locale as 'en' | 'zh')
    ? locale
    : 'en';
  const indexable =
    !filtered && populated && indexLocales.some((lang) => lang === locale);
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: crumb.title,
      item: urlFor(crumb.path, canonicalLocale),
    })),
  };
  return {
    meta: [
      { title: `${title} | ${envConfigs.app_name}` },
      { name: 'description', content: description },
      ...(!indexable ? [{ name: 'robots', content: 'noindex, follow' }] : []),
    ],
    links: [
      { rel: 'canonical', href: urlFor(path, canonicalLocale) },
      ...(indexable
        ? indexLocales.map((lang) => ({
            rel: 'alternate',
            hrefLang: lang,
            href: urlFor(path, lang),
          }))
        : []),
    ],
    scripts: [
      {
        type: 'application/ld+json',
        children: JSON.stringify(breadcrumb).replace(/</g, '\\u003c'),
      },
    ],
  };
}
