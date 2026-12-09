import { createFileRoute } from '@tanstack/react-router';

import { envConfigs } from '@/config';
import { applicationLocales } from '@/config/locale';
import { RESOURCE_HOME } from '@/lib/resources';
import { baseLocale, locales, localizeUrl } from '@/paraglide/runtime.js';
import { resourceChannelLocales } from '@/components/resources/seo';
import { getLocalPosts, mergePosts } from '@/content/posts';

const STATIC_PATHS = [
  '',
  '/pricing',
  '/offline-dictionary',
  '/blog',
  '/privacy-policy',
  '/terms-of-service',
];

type Entry = {
  path: string;
  lastModified?: string;
  changeFrequency: string;
  priority: number;
  resourceLocales?: readonly (typeof locales)[number][];
};

function urlFor(path: string, locale: (typeof locales)[number]): string {
  return localizeUrl(new URL(path || '/', envConfigs.app_url), { locale }).href;
}

function entryXml(e: Entry, locale: (typeof locales)[number]): string {
  const availableLocales =
    e.resourceLocales ?? (e.path === '' ? locales : applicationLocales);
  const alternates = availableLocales
    .map(
      (loc) =>
        `    <xhtml:link rel="alternate" hreflang="${loc}" href="${urlFor(e.path, loc)}"/>`
    )
    .join('\n');
  return [
    '  <url>',
    `    <loc>${urlFor(e.path, locale)}</loc>`,
    alternates,
    e.path === ''
      ? `    <xhtml:link rel="alternate" hreflang="x-default" href="${urlFor(e.path, baseLocale)}"/>`
      : null,
    e.lastModified ? `    <lastmod>${e.lastModified}</lastmod>` : null,
    `    <changefreq>${e.changeFrequency}</changefreq>`,
    `    <priority>${e.priority}</priority>`,
    '  </url>',
  ]
    .filter(Boolean)
    .join('\n');
}

export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: async () => {
        const entries: Entry[] = STATIC_PATHS.map((path) => ({
          path,
          changeFrequency: path === '/blog' ? 'daily' : 'weekly',
          priority: path === '' ? 1 : 0.8,
        }));

        // Blog posts: db posts merged with local MDX posts.
        try {
          const { listPublishedArticles } =
            await import('@/modules/posts/service');
          const rows = await listPublishedArticles().catch(() => []);
          const dbPosts = rows.map((row) => ({
            slug: row.slug,
            title: row.title || row.slug,
            description: row.description || '',
            createdAt: new Date(row.createdAt).toISOString(),
            source: 'db' as const,
          }));
          const posts = mergePosts(dbPosts, getLocalPosts(baseLocale));
          for (const post of posts) {
            entries.push({
              path: `/blog/${post.slug}`,
              lastModified: post.createdAt,
              changeFrequency: 'monthly',
              priority: 0.6,
            });
          }
        } catch {
          // Database unreachable — static paths + local posts still listed.
          for (const post of getLocalPosts(baseLocale)) {
            entries.push({
              path: `/blog/${post.slug}`,
              lastModified: post.createdAt,
              changeFrequency: 'monthly',
              priority: 0.6,
            });
          }
        }

        try {
          const { listPublicResources } =
            await import('@/modules/resources/service');
          const { channels, videos } = await listPublicResources();
          for (const path of [
            ...(channels.length
              ? [RESOURCE_HOME, `${RESOURCE_HOME}/channels`]
              : []),
            ...(videos.length ? [`${RESOURCE_HOME}/videos`] : []),
          ]) {
            entries.push({
              path,
              changeFrequency: 'weekly',
              priority: 0.8,
              resourceLocales: applicationLocales,
            });
          }
          for (const channel of channels) {
            const resourceLocales = resourceChannelLocales(channel);
            if (!resourceLocales.length) continue;
            entries.push({
              path: `${RESOURCE_HOME}/channels/${channel.slug}`,
              changeFrequency: 'monthly',
              priority: 0.6,
              resourceLocales,
            });
          }
        } catch (error) {
          console.warn(
            'Unable to include the resource catalog in the sitemap',
            error
          );
        }

        const xml = [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
          ...entries.flatMap((entry) =>
            (
              entry.resourceLocales ??
              (entry.path === '' ? locales : ([baseLocale] as const))
            ).map((locale) => entryXml(entry, locale))
          ),
          '</urlset>',
          '',
        ].join('\n');

        return new Response(xml, {
          headers: { 'Content-Type': 'application/xml' },
        });
      },
    },
  },
});
