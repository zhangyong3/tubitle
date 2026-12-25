# Tubitle Agent Rules

## 1. Repository Map
- `extension/`: Chrome MV3 extension (subtitles, lookup, AI voice panel, welcome onboarding).
- `web/`: Production site on Cloudflare Workers (`https://tubitle.com`, local `http://127.0.0.1:3100`).
- `web/src/content/posts/`: Local multi-locale MDX posts (`<slug>.<locale>.mdx`) registered in `index.ts`.
- `web/src/config/pricing.ts`: Single source of truth for subscription plans, Early Bird prices, and credit packs.
- `translation-service/`: Optional local Hunyuan inference service (`http://127.0.0.1:18081`).
- `docs/`: Product/pricing/SEO docs (`launch-todo.md`, `ai-membership-trial-plan.md`, `marketing/seo-cold-start-plan.md`).

## 2. Verification Commands
- Extension changes: `npm run typecheck && npm test && npm run build` (repo root).
- Web changes: `cd web && pnpm build` (runs `db-setup` + `vite build` + `verify-messages.mjs`).
- Targeted web tests: `cd web && pnpm test:learning` / `pnpm test:payment` / `pnpm test:translation` / `pnpm test:podcasts`.
- Multi-locale pages: inspect affected routes on `http://127.0.0.1:3100` across `/` (en), `/ja`, `/ko`, `/zh-tw`, `/zh`.

## 3. Model Routing & Skills
- Architecture / complex plans / master outlines: Gemini Neon (High).
- Feature coding / bug fixes / master MDX drafting: Gemini Neon (Medium).
- Repetitive edits / SOP-driven multi-locale fan-out: Orchestrator (Neon) or Hydrogen via `/swarm`.
- Large candidate list filtering (channels, keywords, outreach targets): Decisions API or lightweight JSON scoring first; only pass winners to Neon.
- Always read matching project skills in `.agents/skills/` before writing blog content or running locale QA.

## 4. Hard Safety Rules
- Never run remote Cloudflare D1 migrations or `pnpm run cf:deploy*` without explicit user approval.
- Never hardcode outdated prices (e.g., `$5/month`); verify numbers against `web/src/config/pricing.ts`.
- Never leave untranslated English fallbacks on `/ja`, `/ko`, `/zh-TW`, or `/zh` routes.
- Never add a new local MDX post without registering its slug in `web/src/content/posts/index.ts`.
- Never commit secrets or `.env.production` / local wrangler secret values.
