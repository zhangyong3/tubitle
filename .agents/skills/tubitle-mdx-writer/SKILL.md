---
name: tubitle-mdx-writer
description: Write or localize Tubitle SEO/marketing MDX blog posts in web/src/content/posts/ with exact MDX exports, accurate pricing, internal link loops, and native localization for en, ja, ko, and zh-TW.
---

# Tubitle MDX Writer

Use this skill whenever creating, updating, or localizing local blog posts in `web/src/content/posts/`.

## 1. File Naming & Registration
- Path: `web/src/content/posts/<slug>.<locale>.mdx`
- Target locales (priority order): `en`, `ja`, `ko`, `zh-TW`, `zh`.
- **Mandatory**: Register every new `<slug>` in `BLOG_POST_SLUGS` inside `web/src/content/posts/index.ts` (drives routing and `sitemap.xml`).

## 2. Required MDX Structure
Follow `web/src/content/posts/speak-vs-tubitle.en.mdx`:
- Imports:
  - `import { ChromeInstallButton } from '../../components/chrome-install-button';`
  - Import `Table, TableBody, TableCell, TableHead, TableHeader, TableRow` from `'../../components/ui/table'` when using comparison/summary tables.
- Exports:
  ```tsx
  export const meta = {
    title: '...',
    seo_title: '...', // Do NOT append "| Tubitle" — the route layout appends it automatically
    description: '...', // 120-160 chars, includes primary keyword + no-card trial hook
    created_at: 'YYYY-MM-DDTHH:mm:ss+08:00',
    image: '/images/...', // must exist under web/public/images/
  };

  export const installUtm = { source: 'website', medium: '<slug>_<locale>' };
  ```
- Above the fold: 1-paragraph direct takeaway + `<ChromeInstallButton utm={installUtm} />` + anchor link to main section.
- End of post: 3–5 concise FAQ items (`### ...`) + closing `<ChromeInstallButton utm={installUtm} />`.

## 3. Authoritative Product & Pricing Facts
Always verify against `web/src/config/pricing.ts` if pricing may have changed. Current baseline:
- **Core differentiator**: Turn any captioned YouTube video into an active English learning & AI speaking workspace (bilingual subtitles + double-click dictionary / offline MDX + AI sentence breakdown + Dual-Mode AI Voice Tutor + timestamped review / Anki `.tsv` / personalized review podcasts).
- **AI Voice Tutor**:
  - Standard Mode: `4 credits/min`, supports native-language code-switching, generous pause tolerance, Push-to-Talk (Space).
  - Live Mode: `20 credits/min`, direct audio pronunciation, stress, linking, and intonation coaching.
- **Trial & Pricing**:
  - Free plan on desktop Chrome (no login required to start; 1 Standard AI voice session/day after login).
  - **7-day Pro free trial**: 300 credits, **no credit card required**, no auto-charge.
  - **Early Bird Pro**: `US$6.90/month` (list `US$9.90`) or `US$59/year` (list `US$79`).
  - **Credit top-ups (Pro only)**: 1,000 credits (`US$6.90`) / 3,000 credits (`US$16.90`), valid 180 days.
- Never mention obsolete `$5/month` pricing.

## 4. Mandatory Internal Links
Every post must naturally include links to relevant core pages (use unprefixed paths for `en`, and locale-prefixed paths `/ja/...`, `/ko/...`, `/zh-tw/...` for localized MDX files so readers stay in their locale):
- `/youtube-ai-speaking` (AI speaking feature landing page)
- `/pricing` (plans & local currency reference)
- `/offline-dictionary` (when mentioning lookup/vocabulary/MDX)
- At least 1 related comparison post (`/blog/language-reactor-alternative`, `/blog/trancy-alternative`, `/blog/speak-vs-tubitle`) where relevant.

## 5. Localization & Tone Rules
- **Localize, do not translate literally**:
  - `en`: Concrete, practical, ESL/real-world YouTube learner framing.
  - `ja`: Natural Japanese search terms (`YouTube 英語学習`, `日英字幕`, `AI英会話`, `シャドーイング`, `TOEIC`). Avoid stiff translated English syntax.
  - `ko`: Natural Korean learner terms (`유튜브 영어 회화`, `쉐도잉`, `오픽`, `AI 영어 스피킹`, `이중 자막`).
  - `zh-TW`: Taiwan Traditional Chinese vocabulary (`口說`, `字幕`, `離線字典`, `影子跟讀`, `免綁卡試用`), not Mainland phrasing.
- **Cut AI fluff**: No "In today's fast-paced world", no generic cheerleading, no empty adjectives. Anchor every claim in concrete YouTube study actions.

## 6. Visual Assets
- Reuse existing verified assets in `web/public/images/product/` when appropriate, or generate new cover/OG images into `web/public/images/blog/<slug>.jpg` (or `.png`) and confirm the file exists before referencing it in `meta.image`.

## 7. Pre-Finish Check
- Confirm `<slug>` is listed in `web/src/content/posts/index.ts`.
- Run `cd web && pnpm build` (or at least verify MDX compiles cleanly with no broken imports).
