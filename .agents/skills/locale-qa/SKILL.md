---
name: locale-qa
description: Automated browser QA checklist for Tubitle web pages across /en, /ja, /ko, /zh-TW, and /zh routes, verifying translations, JSON-LD, Open Graph images, internal links, and pricing consistency.
---

# Tubitle 5-Locale QA

Use this skill after adding or editing landing pages, pricing, i18n messages, or multi-locale blog posts in `web/`.

## 1. Target Base URL & Locales
- Local default: `http://127.0.0.1:3100` (start with `cd web && npm run dev:web` if not already running; stop only if you started it).
- Production (read-only checks only): `https://tubitle.com`.
- Required locales for core pages (`/`, `/pricing`, `/youtube-ai-speaking`, `/offline-dictionary`):
  - `/` (en, unprefixed), `/ja`, `/ko`, `/zh-tw` (lowercase), `/zh`
- Required locales for local MDX blog posts (`/blog/<slug>`):
  - `/blog/<slug>` (en), `/ja/blog/<slug>`, `/ko/blog/<slug>`, `/zh-tw/blog/<slug>` (plus `/zh/blog/<slug>` if a `.zh.mdx` file exists).

## 2. Per-Route Verification Checklist
Use the built-in browser agent (not `curl` alone) to inspect rendered DOM and network state on each target URL:

1. **HTTP & Runtime Health**
   - Page loads with HTTP 200 and non-empty main content.
   - Zero uncaught console errors or failed same-origin asset requests (`4xx`/`5xx`).
2. **Translation Integrity**
   - On `/ja`, `/ko`, `/zh-TW`, `/zh`: `<title>`, `<h1>`, primary CTA buttons, nav links, and main body sections are properly localized with no accidental English fallback blocks or raw i18n keys (e.g., `common.cta`).
3. **Structured Data (JSON-LD)**
   - Verify `<script type="application/ld+json">` exists and parses as valid JSON:
     - `/` and `/pricing` and `/youtube-ai-speaking`: `SoftwareApplication` + `FAQPage`.
     - `/blog/<slug>`: `Article`.
4. **Open Graph & Share Cards**
   - Confirm `meta[property="og:title"]`, `meta[property="og:description"]`, `meta[property="og:image"]`, and `meta[name="twitter:card"]` are present and non-empty.
   - Verify the `og:image` URL loads with HTTP 200 (and matches a real image, not an HTML fallback).
5. **Internal Links & Pricing Consistency**
   - Check key internal links (`/youtube-ai-speaking`, `/offline-dictionary`, `/pricing`, `/blog/...`) resolve without 404.
   - Confirm no stale pricing (`$5/month`, `$5/mo`) appears anywhere on the page; prices match `web/src/config/pricing.ts` (`$6.90/month`, `$59/year`, 7-day no-card Pro trial).

## 3. Output Format
Report results concisely—no filler prose:
1. Summary table: `Route | Status | Locale/Copy | JSON-LD | OG Image | Links/Pricing`
2. **Failures only**: list each failing route, exact issue, and the source file path to fix.
3. If all checks pass, state `ALL CHECKS PASSED` with the verified route count.
