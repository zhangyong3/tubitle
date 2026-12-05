import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { copyFile } from "node:fs/promises";

const assetRoot = process.argv[2];
if (!assetRoot)
  throw new Error("Provide the generated Android assets directory");
await build({
  entryPoints: [fileURLToPath(new URL("./shared-panel.ts", import.meta.url))],
  outfile: assetRoot + "/shared-panel.js",
  bundle: true,
  format: "iife",
  globalName: "TubitlePanel",
  target: "chrome100",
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
  target: "chrome100",
  legalComments: "inline",
});
