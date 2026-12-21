import { build, context } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { copyPdfFontAssets } from "./pdf-font-assets.mjs";

const root = resolve(import.meta.dirname, "..");
const app = resolve(root, "extension");
const localDist = resolve(app, "dist");
const productionOrigin = "https://tubitle.com";

function serviceUrl(variable, fallback, release) {
  const url = new URL(release ? productionOrigin : process.env[variable] || fallback);
  const loopback = ['localhost', '127.0.0.1'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error(`${variable} must be an HTTPS origin (loopback HTTP allowed for development)`);
  }
  if (!release && ['tubitle.com', 'www.tubitle.com'].includes(url.hostname.replace(/\.$/, ''))) {
    throw new Error(`${variable} cannot use the production host in a local build. Use npm run package:chrome for production.`);
  }
  return url;
}

export async function buildExtension({ outdir = localDist, watch = false, release = false } = {}) {
  if (release && outdir === localDist) throw new Error("Chrome release builds require a separate directory");
  const site = serviceUrl('TUBITLE_SITE_URL', 'http://127.0.0.1:3100', release);
  const translation = serviceUrl('TUBITLE_TRANSLATION_URL', 'http://127.0.0.1:18081', release);
  if (outdir === localDist) await rm(outdir, { recursive: true, force: true });
  await mkdir(outdir, { recursive: true });
  await cp(resolve(app, "public"), outdir, { recursive: true });
  const manifestPath = resolve(outdir, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.host_permissions = [...new Set([...manifest.host_permissions, `${site.origin}/*`, `${translation.origin}/*`])];
  if (release && manifest.externally_connectable?.matches) {
    // Local pages may connect to the extension only in development builds.
    manifest.externally_connectable.matches = manifest.externally_connectable.matches.filter(
      (pattern) => pattern === "https://tubitle.com/*" || pattern === "https://www.tubitle.com/*"
    );
    const reviewDictionary = manifest.web_accessible_resources.find(entry => entry.resources.includes("learning-dictionary.html"));
    reviewDictionary.matches = manifest.externally_connectable.matches;
    const reviewLibrary = manifest.content_scripts.find(entry => entry.js.includes("review-library.js"));
    reviewLibrary.matches = manifest.externally_connectable.matches;
  }
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');

  await copyPdfFontAssets(app, resolve(outdir, "pdf-fonts"));

  const options = {
    bundle: true,
    outdir,
    entryNames: "[name]",
    jsx: "automatic",
    target: "chrome120",
    sourcemap: watch,
    minify: !watch,
    define: { __TUBITLE_TRANSLATION_URL__: JSON.stringify(translation.origin), __TUBITLE_SITE_URL__: JSON.stringify(site.origin), "process.env.NODE_ENV": JSON.stringify(watch ? "development" : "production") }
  };

  // Manifest entry points stay classic scripts. Extension pages share modules.
  const classicScripts = {
    ...options,
    format: "iife",
    entryPoints: {
      background: resolve(app, "src/background.ts"),
      content: resolve(app, "src/content/index.ts"),
      "review-library": resolve(app, "src/content/review-library.ts"),
      "review-player-keys": resolve(app, "src/content/review-player-keys.ts"),
      "page-bridge": resolve(app, "src/page-bridge.ts")
    }
  };
  const extensionPages = {
    ...options,
    format: "esm",
    splitting: true,
    chunkNames: "chunks/[name]-[hash]",
    entryPoints: {
      popup: resolve(app, "src/popup.tsx"),
      options: resolve(app, "src/options.tsx"),
      welcome: resolve(app, "src/welcome.tsx"),
      sidepanel: resolve(app, "src/sidepanel.tsx"),
      "learning-dictionary": resolve(app, "src/learning-dictionary.tsx")
    }
  };

  if (watch) {
    const contexts = await Promise.all([context(classicScripts), context(extensionPages)]);
    await Promise.all(contexts.map((ctx) => ctx.watch()));
    console.log(`Watching ${app}`);
  } else {
    await Promise.all([build(classicScripts), build(extensionPages)]);
  }
}

if (resolve(process.argv[1] || ".") === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--release")) throw new Error("Use npm run package:chrome for production");
  await buildExtension({ watch: process.argv.includes("--watch") });
}
