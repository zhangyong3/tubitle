import { createFileRoute } from '@tanstack/react-router';

import { applicationLocales } from '@/config/locale';
import { localizedPageLinks } from '@/lib/marketing-seo';
import { baseLocale, locales, type Locale } from '@/paraglide/runtime.js';
import {
  getBlogPostLocales,
  getLocalPosts,
  mergePosts,
  type BlogPost,
} from '@/content/posts';

const STATIC_PATHS = [
  '/',
  '/youtube-ai-speaking',
  '/youtube-bilingual-subtitles',
  '/learn-english-with-youtube',
  '/youtube-to-anki',
  '/ai-review-podcast',
  '/pricing',
  '/offline-dictionary',
  '/tools/dictionary',
  '/tools/epub-reader',
  '/blog',
];

type Entry = {
  path: string;
  locales: readonly Locale[];
  lastModified?: string;
  changeFrequency: string;
  priority: number;
};

function entryXml(entry: Entry): string[] {
  const { alternates } = localizedPageLinks(
    entry.path,
    baseLocale,
    entry.locales
  );
  const alternateXml = alternates.map(
    ({ hrefLang, href }) =>
      `    <xhtml:link rel="alternate" hreflang="${hrefLang}" href="${href}"/>`
  );
  return alternates
    .filter(({ hrefLang }) => hrefLang !== 'x-default')
    .map(({ href }) =>
      [
        '  <url>',
        `    <loc>${href}</loc>`,
        ...alternateXml,
        ...(entry.lastModified
          ? [`    <lastmod>${entry.lastModified}</lastmod>`]
          : []),
        `    <changefreq>${entry.changeFrequency}</changefreq>`,
        `    <priority>${entry.priority}</priority>`,
        '  </url>',
      ].join('\n')
    );
}

export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: async () => {
        const entries: Entry[] = STATIC_PATHS.map((path) => ({
          path,
          locales: path === '/offline-dictionary' ? applicationLocales : locales,
          changeFrequency: path === '/blog' ? 'daily' : 'weekly',
          priority:
            path === '/'
              ? 1
              : [
                    '/youtube-ai-speaking',
                    '/youtube-bilingual-subtitles',
                    '/learn-english-with-youtube',
                    '/youtube-to-anki',
                    '/ai-review-podcast',
                  ].includes(path)
                ? 0.9
                : 0.8,
        }));

        // Blog posts: db posts merged with local MDX posts.
        let dbPosts: BlogPost[] = [];
        try {
          const { listPublishedArticles } =
            await import('@/modules/posts/service');
          const rows = await listPublishedArticles();
          dbPosts = rows.map((row) => ({
            slug: row.slug,
            title: row.title || row.slug,
            description: row.description || '',
            createdAt: new Date(row.createdAt).toISOString(),
            source: 'db' as const,
          }));
        } catch {
          // Database unreachable — static paths + local posts still listed.
        }
        for (const post of mergePosts(dbPosts, getLocalPosts(baseLocale))) {
          entries.push({
            path: `/blog/${post.slug}`,
            locales: getBlogPostLocales(post),
            lastModified: post.createdAt,
            changeFrequency: 'monthly',
            priority: 0.6,
          });
        }

        const xml = [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
          ...entries.flatMap(entryXml),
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
