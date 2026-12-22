import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { copyFile, mkdir } from "node:fs/promises";
import { copyPdfFontAssets } from "../../scripts/pdf-font-assets.mjs";

const assetRoot = process.argv[2];
const ios = process.argv.includes("--ios");
if (!assetRoot)
  throw new Error("Provide the generated Android assets directory");
await mkdir(assetRoot, { recursive: true });
await build({
  entryPoints: [fileURLToPath(new URL("./shared-panel.ts", import.meta.url))],
  outfile: assetRoot + "/shared-panel.js",
  bundle: true,
  format: "iife",
  globalName: "TubitlePanel",
  target: ios ? "safari16.4" : "chrome100",
  legalComments: "inline",
  alias: {
    "@tubetitle/mdict-browser": fileURLToPath(
      new URL(
        "../../extension/vendor/mdict-browser/dist/mdict/mdict.js",
        import.meta.url,
      ),
    ),
  },
});

await Promise.all([
  copyFile(
    new URL("../../web/public/logo.svg", import.meta.url),
    assetRoot + "/tubitle-logo.svg",
  ),
  copyFile(
    new URL("../../extension/vendor/mdict-browser/LICENSE", import.meta.url),
    assetRoot + "/MDICT-LICENSE.txt",
  ),
  copyFile(
    new URL("../../node_modules/pako/LICENSE", import.meta.url),
    assetRoot + "/PAKO-LICENSE.txt",
  ),
]);

await build({
  entryPoints: [
    fileURLToPath(new URL("./youtube-captions.ts", import.meta.url)),
  ],
  outfile: assetRoot + "/youtube-captions.js",
  bundle: true,
  format: "iife",
  globalName: "TubitleYouTubeCaptions",
  target: ios ? "safari16.4" : "chrome100",
  legalComments: "inline",
});

await Promise.all([
  build({
    entryPoints: [fileURLToPath(new URL("./watch-tools.ts", import.meta.url))],
    outfile: assetRoot + "/watch-tools.js",
    bundle: true,
    format: "iife",
    globalName: "TubitleWatchTools",
    target: ios ? "safari16.4" : "chrome100",
  }),
  build({
    entryPoints: [fileURLToPath(new URL("./voice-client.ts", import.meta.url))],
    outfile: assetRoot + "/voice-client.js",
    bundle: true,
    format: "iife",
    globalName: "TubitleVoice",
    target: ios ? "safari16.4" : "chrome100",
  }),
  build({
    stdin: {
      contents: 'export { createTranscriptPdf } from "../../extension/src/shared/transcript-pdf";',
      resolveDir: fileURLToPath(new URL(".", import.meta.url)),
    },
    outfile: assetRoot + "/transcript-pdf.js",
    bundle: true,
    minify: true,
    format: "iife",
    globalName: "TubitleTranscriptPdf",
    target: ios ? "safari16.4" : "chrome100",
  }),
  copyPdfFontAssets(fileURLToPath(new URL("../../", import.meta.url)), assetRoot + "/pdf-fonts",
    fileURLToPath(new URL("../../extension/public/icons/icon-128.png", import.meta.url))),
]);
