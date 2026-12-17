import { mkdtemp, readFile, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { buildExtension } from "./build-extension.mjs";

const root = resolve(import.meta.dirname, "..");
const extension = resolve(root, "extension");
const release = process.argv.includes("--release");
const dist = release ? await mkdtemp(resolve(tmpdir(), "tubitle-chrome-")) : resolve(extension, "dist");

try {
  if (release) await buildExtension({ outdir: dist, release });
  const manifest = JSON.parse(await readFile(resolve(dist, "manifest.json"), "utf8"));
  const archive = resolve(extension, `tubitle-v${manifest.version}${release ? "" : "-local"}.zip`);

  const hosts = manifest.host_permissions;
  const sites = [
    ...hosts,
    ...manifest.externally_connectable.matches,
    ...manifest.content_scripts.flatMap(script => script.matches),
    ...manifest.web_accessible_resources.flatMap(resource => resource.matches ?? []),
  ];
  if (release && (!hosts.includes("https://tubitle.com/*") ||
      sites.some((site) => /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?=[:/])/.test(site)))) {
    throw new Error("发布包必须使用 https://tubitle.com，且不能声明本地服务权限");
  }

  await rm(archive, { force: true });

  await new Promise((resolvePromise, reject) => {
    const process = spawn("zip", ["-9", "-X", "-q", "-r", archive, ".", "-x", "*.DS_Store", "icons/tubetitle.svg"], {
      cwd: dist,
      stdio: "inherit"
    });
    process.on("error", (error) => reject(new Error(`无法启动 zip 命令：${error.message}`)));
    process.on("exit", (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`zip 打包失败，退出码：${code ?? "未知"}`));
    });
  });

  console.log(`扩展安装包已生成：${archive}`);
} finally {
  if (release) await rm(dist, { recursive: true, force: true });
}
