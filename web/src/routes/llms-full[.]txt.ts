import { createFileRoute } from '@tanstack/react-router';

import { envConfigs } from '@/config';
import {
  ANALYSIS_DAILY_LIMITS,
  LEARNING_FREE_LIMITS,
  MEMBERSHIP_CREDIT_COSTS,
  MONTHLY_MEMBERSHIP_CREDITS,
  MONTHLY_PODCAST_LIMITS,
} from '@/config/learning-plans';
import {
  getPricingProduct,
  listCreditTopupPackages,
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
      'Dedicated landing page for practicing real-time English speaking and Live pronunciation coaching right beside any captioned YouTube video.',
  },
  {
    path: '/pricing',
    title: 'Pricing',
    description:
      'Free plan, 7-day no-card Pro trial, Early Bird Pro monthly/yearly pricing, credit breakdown, and top-up packs.',
  },
  {
    path: '/offline-dictionary',
    title: 'Offline MDict / MDX Dictionary Guide',
    description:
      'Import local MDict / MDX and MDD dictionaries for offline word lookup and audio playback in YouTube subtitles.',
  },
  {
    path: '/blog',
    title: 'Blog & Comparisons',
    description:
      'Comparisons against Language Reactor and Trancy, plus YouTube English learning workflows.',
  },
];

export const Route = createFileRoute('/llms-full.txt')({
  server: {
    handlers: {
      GET: async () => {
        const { app_url, app_name } = envConfigs;
        const baseUrl = app_url.replace(/\/+$/, '');
        const monthly = getPricingProduct(PRO_MONTHLY_PRODUCT_ID)!;
        const yearly = getPricingProduct(PRO_YEARLY_PRODUCT_ID)!;
        const topups = listCreditTopupPackages();

        const lines: string[] = [
          `# ${app_name}`,
          '',
          '> Tubitle is a desktop Chrome extension that turns any captioned YouTube video into an AI English speaking lesson and deep study workspace.',
          '',
          '## Product Overview',
          '',
          '- Platform: Desktop Chrome extension (15 UI languages) + synced Web Learning Library (en, ja, ko, zh-TW, zh).',
          `- Chrome Web Store: ${CHROME_STORE_URL}`,
          '- Core differentiator: Instead of stopping at passive bilingual subtitles, Tubitle lets learners pause any YouTube video and immediately speak with a context-aware AI English tutor right beside the player.',
          '',
          '## Key Features',
          '',
          '1. **Dual-Mode AI Voice Speaking Tutor**:',
          '   - **Standard Voice Mode (4 credits/min)**: Available to all signed-in users. Built for daily high-frequency speaking practice, sentence building, paraphrasing, and role-play. Supports multilingual ASR and code-switching (ask in your native language while practicing English).',
          '   - **Live Voice Mode (20 credits/min)**: Available to Pro members and 7-day trial users. Native end-to-end audio understanding that listens directly to your voice to coach pronunciation, stress, linking, and intonation, with natural real-time interruption.',
          '   - **Learner-friendly controls**: Generous pause tolerance and optional Push-to-Talk (hold Space to speak).',
          '2. **Real-Time Bilingual Subtitles & Shadowing**:',
          '   - Side-by-side original and translated subtitles with hide-translation listening mode.',
          `   - Context-aware AI subtitle translation (${MEMBERSHIP_CREDIT_COSTS.subtitle} credits per 1,000 source characters).`,
          '   - Keyboard shortcuts: replay line (S), previous/next line (A/D), speed (Q/W/E), Auto-Pause after each line (AP).',
          '3. **AI Sentence Analysis & Margin-Annotated PDFs**:',
          `   - One-click streaming breakdown of grammar, clauses, idioms, slang, and cultural context (${MEMBERSHIP_CREDIT_COSTS.analysis} credit per new sentence).`,
          `   - Export full subtitles with highlighted lookups and margin notes to PDF (${MEMBERSHIP_CREDIT_COSTS.pdf} credit).`,
          '4. **Instant Word Lookup & Offline MDict (MDX/MDD) Dictionaries**:',
          '   - Double-click any word in subtitles or YouTube comments for definitions.',
          '   - Import local MDict / MDX dictionaries (e.g., Longman, Oxford, Collins) and companion MDD audio for free offline lookup.',
          '5. **Timestamped Learning Library, Flashcards, Anki & Personalized Podcasts**:',
          '   - Every lookup and analysis saves the source video and exact timestamp to replay native audio in context.',
          `   - Generate narrated review podcasts from your own saved words and sentences (${MEMBERSHIP_CREDIT_COSTS.podcast} credits/episode; Free: ${MONTHLY_PODCAST_LIMITS.free}/month, Pro: up to ${MONTHLY_PODCAST_LIMITS.pro}/month with optional auto-generation).`,
          '',
          '## Pricing & Credits',
          '',
          `- **Guest (No Login)**: Basic bilingual subtitles, instant & offline MDict / MDX lookup, 2 AI sentence analyses/day.`,
          `- **Free Account**: US$0. ${MONTHLY_MEMBERSHIP_CREDITS.free} credits/month, 1 Standard AI voice session/day (up to 3 min), ${ANALYSIS_DAILY_LIMITS.free} AI sentence analyses/day, up to ${LEARNING_FREE_LIMITS.daily} library records/day (${LEARNING_FREE_LIMITS.total} total), ${MONTHLY_PODCAST_LIMITS.free} podcast/month.`,
          '- **7-Day Pro Free Trial**: Eligible free users can claim 7 days of Pro with 300 credits and no credit card required. Returns automatically to Free with no auto-charge.',
          `- **Tubitle Pro**: Early Bird US$${(monthly.priceInCents / 100).toFixed(2)}/month (list US$${((monthly.originalPriceInCents ?? monthly.priceInCents) / 100).toFixed(2)}/month) or US$${(yearly.priceInCents / 100).toFixed(2)}/year (list US$${((yearly.originalPriceInCents ?? yearly.priceInCents) / 100).toFixed(2)}/year). Includes ${MONTHLY_MEMBERSHIP_CREDITS.pro.toLocaleString('en-US')} credits/month, Live voice pronunciation coaching, unlimited library records, and automatic review podcasts.`,
          `- **Pro Credit Top-ups** (valid 180 days): ${topups.map((p) => `${p.credits.toLocaleString('en-US')} credits for US$${(p.priceInCents / 100).toFixed(2)}`).join('; ')}.`,
          '',
          '## Pages',
          '',
          ...STATIC_PAGES.map(
            (p) => `- [${p.title}](${baseUrl}${p.path}): ${p.description}`
          ),
        ];

        let posts = getLocalPosts(baseLocale);
        try {
          const { listPublishedArticles, findPublishedBySlug } =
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

          if (posts.length > 0) {
            lines.push('', '## Blog Posts & Comparisons', '');

            for (const post of posts) {
              lines.push(`### ${post.title}`, '');
              lines.push(`URL: ${baseUrl}/blog/${post.slug}`);
              if (post.description)
                lines.push(`Description: ${post.description}`);
              lines.push('');

              if (post.source === 'db') {
                const detail = await findPublishedBySlug(post.slug).catch(
                  () => null
                );
                if (detail?.content) {
                  lines.push(detail.content, '');
                }
              }

              lines.push('---', '');
            }
          }
        } catch {
          // Database unreachable — list local posts without content.
          if (posts.length > 0) {
            lines.push('', '## Blog Posts & Comparisons', '');
            for (const post of posts) {
              lines.push(`### ${post.title}`, '');
              lines.push(`URL: ${baseUrl}/blog/${post.slug}`);
              if (post.description)
                lines.push(`Description: ${post.description}`);
              lines.push('', '---', '');
            }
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
