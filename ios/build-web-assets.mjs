import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const android = new URL("../android/", import.meta.url);
const shared = new URL("app/src/main/assets/", android);
const scriptHash = (source) => "'sha256-" + createHash("sha256").update(source).digest("base64") + "'";

export async function buildIOSWebAssets(out, { embedded = false } = {}) {
  await mkdir(out, { recursive: true });
  await Promise.all([
    promisify(execFile)(process.execPath, [
      fileURLToPath(new URL("scripts/bundle-panels.mjs", android)), out, "--ios",
    ]),
    ...await readdir(shared).then((files) => files.filter((name) => !["index.html", "player.html"].includes(name)).map(
      (name) => copyFile(new URL(name, shared), join(out, name)),
    )),
    copyFile(new URL("./bridge.js", import.meta.url), join(out, "bridge.js")),
  ]);
  let html = (await readFile(new URL("index.html", shared), "utf8")).replace(" https://com.tubitle.android", "")
    .replace('<script src="shared-panel.js"', '<script src="bridge.js" defer></script>\n    <script src="shared-panel.js"');
  let player = (await readFile(new URL("player.html", shared), "utf8"))
    .replace('const parentOrigin = "https://tubitle.com";', 'const parentOrigin = window.origin;');

  if (embedded) {
    player = player.replace('<html lang="en">', '<html lang="en" data-query="">')
      .replace("location.search", "document.documentElement.dataset.query")
      .replace("origin: location.origin", "origin: window.origin");
    const playerScript = player.match(/<script>([\s\S]*?)<\/script>/)?.[1];
    if (playerScript == null) throw new Error("The shared player script is missing");

    const scripts = await Promise.all([...html.matchAll(/<script src="([^"]+)" defer><\/script>/g)]
      .map(([, path]) => readFile(join(out, path), "utf8")));
    if (scripts.some((source) => /<\/script/i.test(source))) throw new Error("Unsafe closing tag in the bundled scripts");
    const styles = await Promise.all([...html.matchAll(/<link rel="stylesheet" href="([^"]+)" \/>/g)]
      .map(([, path]) => readFile(join(out, path), "utf8")));
    const logo = await readFile(join(out, "tubitle-logo.svg"));
    const google = await readFile(join(out, "google.svg"));
    let nextStyle = 0;
    html = html.replace("<head>", `<head data-bundled-assets="true" data-logo="data:image/svg+xml;base64,${logo.toString("base64")}" data-google-mark="data:image/svg+xml;base64,${google.toString("base64")}">`)
      .replaceAll(/<link rel="stylesheet" href="[^"]+" \/>/g, () => `<style>${styles[nextStyle++]}</style>`)
      .replaceAll(/<script src="[^"]+" defer><\/script>\n?/g, "")
      .replace("</body>", () => scripts.map((source) => "<script>" + source + "</script>").join("\n") + "\n</body>")
      .replace("script-src 'self'", `script-src 'self' blob: https://www.youtube.com https://s.ytimg.com ${[...scripts, playerScript].map(scriptHash).join(" ")}`)
      .replace("frame-src 'self'", "frame-src 'self' https://www.youtube.com");
  }
  await Promise.all([writeFile(join(out, "index.html"), html), writeFile(join(out, "player.html"), player)]);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildIOSWebAssets(process.argv[2], { embedded: process.argv.includes("--embedded") });
}
