"use strict";

const isIPad = window.TubitleIsPad === true;
document.documentElement.classList.toggle("ios-ipad", isIPad);

window.TubitleIOS = Object.freeze({
  isIPad,
  bundled: document.head.dataset.bundledAssets === "true",
  googleMark: document.head.dataset.googleMark,
  logo: document.head.dataset.logo || "tubitle-logo.svg",
  async readAsset(name) {
    if (!this.bundled) {
      const response = await fetch(name);
      if (!response.ok) throw new Error("无法读取应用资源");
      return response.arrayBuffer();
    }
    const response = await this.fetch("read-asset?" + new URLSearchParams({ name }));
    if (!response.ok) throw new Error("无法读取应用资源");
    const { base64 } = await response.json();
    return Uint8Array.from(atob(base64), (value) => value.charCodeAt(0)).buffer;
  },
  async playerHTML(params) {
    const html = new TextDecoder().decode(await this.readAsset("player.html"));
    return html.replace('data-query=""',
      'data-query="' + params.toString().replaceAll("&", "&amp;") + '"');
  },
  async fetch(path, { headers = {}, signal } = {}) {
    signal?.throwIfAborted();
    const handler = window.webkit?.messageHandlers?.tubitle;
    if (!handler) throw new Error("请在 Tubitle iOS 中打开");
    const request = handler.postMessage({ path, headers });
    let onAbort;
    try {
      const result = await (signal ? Promise.race([request, new Promise((_, reject) => {
        onAbort = () => reject(signal.reason);
        signal.addEventListener("abort", onAbort, { once: true });
      })]) : request);
      return new Response(result.body, {
        status: result.status,
        headers: { "Content-Type": result.contentType },
      });
    } finally {
      if (onAbort) signal.removeEventListener("abort", onAbort);
    }
  },
});
