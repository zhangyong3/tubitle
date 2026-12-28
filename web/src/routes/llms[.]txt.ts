import { createFileRoute } from '@tanstack/react-router';

import { envConfigs } from '@/config';
import {
  ANALYSIS_DAILY_LIMITS,
  MONTHLY_MEMBERSHIP_CREDITS,
} from '@/config/learning-plans';
import {
  getPricingProduct,
  PRO_MONTHLY_PRODUCT_ID,
  PRO_YEARLY_PRODUCT_ID,
} from '@/config/pricing';
import { baseLocale } from '@/paraglide/runtime.js';
import { getLocalPosts, mergePosts } from '@/content/posts';

const CHROME_STORE_URL =
  'https://chromewebstore.google.com/detail/tubitle-youtube-bilingual/njgmilmnklbdmmjnioaealhcolbmhfcn';

const STATIC_PAGES: { path: string; title: string; description: string }[] = [
  {
    path: '',
    title: 'Home',
    description:
      'AI English speaking tutor, bilingual subtitles, AI sentence analysis, offline MDict / MDX dictionary, and review podcasts for YouTube.',
  },
  {
    path: '/youtube-ai-speaking',
    title: 'YouTube AI Speaking Tutor',
    description:
      'Dedicated landing page for practicing real-time English speaking and Live real-time voice conversation right beside any captioned YouTube video.',
  },
  {
    path: '/youtube-bilingual-subtitles',
    title: 'YouTube Dual Subtitles Chrome Extension',
    description:
      'Dual subtitles overlay and synchronized transcript sidebar for YouTube with instant double-click lookup, free offline MDict / MDX dictionary support, and AI sentence breakdowns.',
  },
  {
    path: '/learn-english-with-youtube',
    title: 'Learn English with YouTube Videos Guide',
    description:
      'Structured Input → Output → Retention playbook and CEFR study routines for learning English with YouTube, Anki export, and review podcasts.',
  },
  {
    path: '/youtube-to-anki',
    title: 'YouTube to Anki Chrome Extension (.TSV Export)',
    description:
      'Double-click words while watching YouTube to save full sentences and video timestamps, then export clean Anki (.tsv) flashcards in one click.',
  },
  {
    path: '/ai-review-podcast',
    title: 'Personal AI Review Podcasts for YouTube Vocabulary',
    description:
      'Automatically turn your weekly YouTube lookups and saved sentences into a narrated 5-minute personal review podcast for hands-free commute listening.',
  },
  {
    path: '/pricing',
    title: 'Pricing',
    description:
      'Free plan, 7-day no-card Pro trial, Early Bird Pro monthly/yearly pricing, credit costs, and top-up packs.',
  },
  {
    path: '/offline-dictionary',
    title: 'Offline MDict / MDX Dictionary Guide',
    description:
      'How to import local MDict / MDX and MDD dictionaries for offline word lookup and audio playback in YouTube subtitles.',
  },
  {
    path: '/tools/dictionary',
    title: 'Free Online Dictionary & Local MDict / MDX Viewer',
    description:
      'Look up English words across Free Dictionary, WordNet, and local offline MDict (.mdx/.mdd) files directly in the browser with zero server upload.',
  },
  {
    path: '/tools/epub-reader',
    title: 'Free Local Privacy EPUB Reader',
    description:
      'Read English EPUB books locally in the browser without uploading files. Double-click words for dictionary lookup and select sentences for AI grammar analysis.',
  },
  {
    path: '/blog',
    title: 'Blog & Comparisons',
    description:
      'In-depth comparisons (Language Reactor, Trancy, Speak, SpeakBuddy, VoiceTube) and guides for studying English with YouTube.',
  },
];

export const Route = createFileRoute('/llms.txt')({
  server: {
    handlers: {
      GET: async () => {
        const { app_url, app_name } = envConfigs;
        const baseUrl = app_url.replace(/\/+$/, '');
        const monthly = getPricingProduct(PRO_MONTHLY_PRODUCT_ID)!;
        const yearly = getPricingProduct(PRO_YEARLY_PRODUCT_ID)!;
        const monthlyUsd = (monthly.priceInCents / 100).toFixed(2);
        const yearlyUsd = (yearly.priceInCents / 100).toFixed(2);

        let posts = getLocalPosts(baseLocale);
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
          posts = mergePosts(dbPosts, posts);
        } catch {
          // Database unreachable — local posts still listed.
        }

        const lines: string[] = [
          `# ${app_name}`,
          '',
          '> Tubitle is a Chrome extension that turns captioned YouTube videos into a context-aware AI English speaking tutor and deep study workspace.',
          '',
          '## Core Capabilities',
          '',
          '- Context-aware AI Voice Speaking Tutor (Dual Mode): Practice speaking right next to any YouTube video. Standard Mode (4 credits/min, supports multilingual code-switching) for daily sentence building and role-play; Live Mode (20 credits/min, Pro & 7-day trial) for low-latency real-time native voice conversation and phrasing feedback.',
          '- Real-Time Bilingual Subtitles & Shadowing: Context-aware AI subtitle translation, line replay (S), line navigation (A/D), speed control (Q/W/E), and Auto-Pause (AP).',
          '- AI Sentence Analysis & Annotated PDF Export: Streaming grammar, vocabulary, idiom, and cultural nuance breakdown, plus margin-annotated PDF transcripts.',
          '- Instant Lookup & Offline MDict (MDX/MDD) Dictionaries: Double-click any subtitle or comment word, or import your own local MDict (MDX/MDD) dictionaries.',
          '- Timestamped Learning Library & Personalized Review Podcasts: Sync lookups and analyses, jump back to the original YouTube timestamp, review with flashcards or Anki (.tsv), or generate narrated audio review podcasts.',
          '',
          '## Plans & Pricing',
          '',
          `- Free: Start without login (basic bilingual subtitles, lookup, 2 AI sentence analyses/day). Signed-in Free includes ${MONTHLY_MEMBERSHIP_CREDITS.free} credits/month, 1 Standard AI voice session/day (up to 3 min), and ${ANALYSIS_DAILY_LIMITS.free} AI sentence analyses/day.`,
          '- 7-Day Pro Free Trial: No credit card required, includes 300 credits and Live real-time voice conversation; returns automatically to Free with no auto-charge.',
          `- Pro Membership: US$${monthlyUsd}/month or US$${yearlyUsd}/year (Early Bird), includes ${MONTHLY_MEMBERSHIP_CREDITS.pro.toLocaleString('en-US')} credits/month, Live voice mode, unlimited library records, automatic review podcasts, and optional credit top-up packs.`,
          '',
          '## Links',
          '',
          `- [Chrome Web Store](${CHROME_STORE_URL}): Install Tubitle for desktop Chrome (15 UI languages)`,
          ...STATIC_PAGES.map(
            (p) => `- [${p.title}](${baseUrl}${p.path}): ${p.description}`
          ),
        ];

        if (posts.length > 0) {
          lines.push('', '## Blog Posts & Comparisons', '');
          for (const post of posts) {
            lines.push(
              `- [${post.title}](${baseUrl}/blog/${post.slug}): ${post.description}`
            );
          }
        }

        lines.push('');

        return new Response(lines.join('\n'), {
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      },
    },
  },
});
