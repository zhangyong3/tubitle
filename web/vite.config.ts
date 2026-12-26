import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import mdx from '@mdx-js/rollup';
import tailwindcss from '@tailwindcss/vite';
import viteReact from '@vitejs/plugin-react';
import { nitro } from 'nitro/vite';
import { defineConfig } from 'vite';

import { buildIOSWebAssets } from '../ios/build-web-assets.mjs';
import { copyPdfFontAssets } from './scripts/pdf-font-assets.mjs';
import { loadEnvFiles } from './src/lib/env.ts';

// Populate process.env from .env.local / .env.{NODE_ENV} / .env for the
// dev server and build process (Vite only exposes VITE_* via import.meta.env;
// server code reads secrets from process.env). In production, env comes
// from the actual host/container environment.
loadEnvFiles();

// Cloudflare Workers build (pnpm cf:build / cf:deploy): stub out unused DB
// drivers — mysql2 crashes workerd at module evaluation (node:net,
// node:process requires); postgres.js runs fine under nodejs_compat but is
// dead weight when the backend is D1. Which driver the bundle keeps follows
// wrangler.jsonc `vars.DATABASE_PROVIDER` (the runtime truth on workerd) —
// d1 stubs both, postgresql keeps postgres.js for the Hyperdrive binding.
const isCloudflareBuild = (process.env.NITRO_PRESET || '').includes(
  'cloudflare'
);
const driverStub = new URL('./src/core/db/driver-stub.ts', import.meta.url)
  .pathname;

// Prefer wrangler.jsonc over the build-time env, which can be polluted by
// .env.local (e.g. DATABASE_PROVIDER=sqlite for local dev).
function workersDbProvider(): string {
  try {
    const raw = readFileSync(
      new URL('./wrangler.jsonc', import.meta.url),
      'utf8'
    );
    const m = raw.match(/"DATABASE_PROVIDER"\s*:\s*"([^"]+)"/);
    if (m) return m[1];
  } catch {
    // no wrangler.jsonc yet (fresh clone) — fall through
  }
  return process.env.DATABASE_PROVIDER || 'd1';
}

const workersDb = isCloudflareBuild ? workersDbProvider() : '';
const keepPostgres = workersDb === 'postgresql' || workersDb === 'postgres';

export default defineConfig({
  server: {
    // Managed worktrees can share a dependency directory outside the checkout.
    fs: {
      allow: ['..', realpathSync(new URL('./node_modules', import.meta.url))],
    },
    port: 3000,
    // Cloud sandboxes (ShipAny Code / e2b) proxy the dev server through a
    // per-sandbox subdomain; without this Vite's host check blocks the
    // preview with "Blocked request. This host is not allowed."
    allowedHosts: [
      '.e2b.app',
      '.trycloudflare.com',
      '.ngrok-free.app',
      '.ngrok.io',
    ],
  },
  resolve: {
    tsconfigPaths: true,
    alias: isCloudflareBuild
      ? {
          mysql2: driverStub,
          ...(keepPostgres ? {} : { postgres: driverStub }),
        }
      : {},
  },
  plugins: [
    {
      name: 'tubitle-pdf-fonts',
      async configResolved({ root, publicDir }) {
        await copyPdfFontAssets(root, resolve(publicDir, 'pdf-fonts'), null);
      },
    },
    {
      name: 'tubitle-ios-assets',
      async configResolved({ publicDir }) {
        await buildIOSWebAssets(resolve(publicDir, '_ios'));
      },
    },
    // MDX must run before the react plugin so JSX in compiled MDX gets transformed.
    // .claude/ holds agent skills served verbatim (`?raw`) — never compile them.
    {
      enforce: 'pre',
      ...mdx({
        providerImportSource: '@mdx-js/react',
        exclude: /\/\.claude\//,
      }),
    },
    tailwindcss(),
    paraglideVitePlugin({
      project: './project.inlang',
      outdir: './src/paraglide',
      outputStructure: 'message-modules',
      cookieName: 'PARAGLIDE_LOCALE',
      strategy: ['url', 'cookie', 'baseLocale'],
      urlPatterns: [
        // API endpoints are never locale-prefixed.
        {
          pattern: '/api/:path(.*)?',
          localized: [
            ['en', '/api/:path(.*)?'],
            ['ko', '/api/:path(.*)?'],
            ['ja', '/api/:path(.*)?'],
            ['zh-TW', '/api/:path(.*)?'],
            ['zh', '/api/:path(.*)?'],
          ],
        },
        // Published localized marketing pages.
        {
          pattern: '/',
          localized: [
            ['ko', '/ko'],
            ['ja', '/ja'],
            ['zh-TW', '/zh-tw'],
            ['zh', '/zh'],
            ['en', '/'],
          ],
        },
        // Recognize trailing-slash locale roots.
        {
          pattern: '/',
          localized: [
            ['ko', '/ko/'],
            ['ja', '/ja/'],
            ['zh-TW', '/zh-tw/'],
            ['zh', '/zh/'],
            ['en', '/'],
          ],
        },
        {
          pattern: '/pricing',
          localized: [
            ['ko', '/ko/pricing'],
            ['ja', '/ja/pricing'],
            ['zh-TW', '/zh-tw/pricing'],
            ['zh', '/zh/pricing'],
            ['en', '/pricing'],
          ],
        },
        {
          pattern: '/youtube-ai-speaking',
          localized: [
            ['ko', '/ko/youtube-ai-speaking'],
            ['ja', '/ja/youtube-ai-speaking'],
            ['zh-TW', '/zh-tw/youtube-ai-speaking'],
            ['zh', '/zh/youtube-ai-speaking'],
            ['en', '/youtube-ai-speaking'],
          ],
        },
        {
          pattern: '/youtube-bilingual-subtitles',
          localized: [
            ['ko', '/ko/youtube-bilingual-subtitles'],
            ['ja', '/ja/youtube-bilingual-subtitles'],
            ['zh-TW', '/zh-tw/youtube-bilingual-subtitles'],
            ['zh', '/zh/youtube-bilingual-subtitles'],
            ['en', '/youtube-bilingual-subtitles'],
          ],
        },
        {
          pattern: '/learn-english-with-youtube',
          localized: [
            ['ko', '/ko/learn-english-with-youtube'],
            ['ja', '/ja/learn-english-with-youtube'],
            ['zh-TW', '/zh-tw/learn-english-with-youtube'],
            ['zh', '/zh/learn-english-with-youtube'],
            ['en', '/learn-english-with-youtube'],
          ],
        },
        {
          pattern: '/youtube-to-anki',
          localized: [
            ['ko', '/ko/youtube-to-anki'],
            ['ja', '/ja/youtube-to-anki'],
            ['zh-TW', '/zh-tw/youtube-to-anki'],
            ['zh', '/zh/youtube-to-anki'],
            ['en', '/youtube-to-anki'],
          ],
        },
        {
          pattern: '/ai-review-podcast',
          localized: [
            ['ko', '/ko/ai-review-podcast'],
            ['ja', '/ja/ai-review-podcast'],
            ['zh-TW', '/zh-tw/ai-review-podcast'],
            ['zh', '/zh/ai-review-podcast'],
            ['en', '/ai-review-podcast'],
          ],
        },
        {
          pattern: '/tools/dictionary',
          localized: [
            ['ko', '/ko/tools/dictionary'],
            ['ja', '/ja/tools/dictionary'],
            ['zh-TW', '/zh-tw/tools/dictionary'],
            ['zh', '/zh/tools/dictionary'],
            ['en', '/tools/dictionary'],
          ],
        },
        {
          pattern: '/tools/epub-reader',
          localized: [
            ['ko', '/ko/tools/epub-reader'],
            ['ja', '/ja/tools/epub-reader'],
            ['zh-TW', '/zh-tw/tools/epub-reader'],
            ['zh', '/zh/tools/epub-reader'],
            ['en', '/tools/epub-reader'],
          ],
        },
        {
          pattern: '/blog',
          localized: [
            ['ko', '/ko/blog'],
            ['ja', '/ja/blog'],
            ['zh-TW', '/zh-tw/blog'],
            ['zh', '/zh/blog'],
            ['en', '/blog'],
          ],
        },
        {
          pattern: '/blog/:slug',
          localized: [
            ['ko', '/ko/blog/:slug'],
            ['ja', '/ja/blog/:slug'],
            ['zh-TW', '/zh-tw/blog/:slug'],
            ['zh', '/zh/blog/:slug'],
            ['en', '/blog/:slug'],
          ],
        },
        ...[
          '/learning-library',
          '/settings/:path(.*)?',
          '/sign-in',
          '/sign-up',
          '/forgot-password',
          '/reset-password',
          '/verify-email',
          '/redeem-invite',
          '/auth-callback',
        ].map((path) => ({
          pattern: path,
          localized: [
            ['ko', `/ko${path}`],
            ['ja', `/ja${path}`],
            ['zh-TW', `/zh-tw${path}`],
            ['zh', `/zh${path}`],
            ['en', path],
          ] as [string, string][],
        })),
        // "as-needed" prefix: ko/zh-TW/zh prefixed, en (default) unprefixed.
        {
          pattern: '/:path(.*)?',
          localized: [
            ['ko', '/ko/:path(.*)?'],
            ['zh-TW', '/zh-tw/:path(.*)?'],
            ['zh', '/zh/:path(.*)?'],
            ['en', '/:path(.*)?'],
          ],
        },
      ],
    }),
    tanstackStart({
      srcDirectory: 'src',
    }),
    viteReact(),
    nitro({
      features: { websocket: true },
      handlers: [{
        route: '/api/extension/voice/socket',
        handler: new URL('./src/server/voice/socket.ts', import.meta.url).pathname,
      }],
    }),
  ],
});
