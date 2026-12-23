import { refreshAccount } from "./learning-sync";
import { learningPageUrl, TUBITLE_SITE_URL } from "./shared/learning-sync";

const pendingKey = (tabId: number) => `voiceSignIn:${tabId}`;
const validVideoId = /^[a-zA-Z0-9_-]{11}$/;
const returnPath = /^(?:\/(?:zh|zh-TW|ja|ko))?\/settings\/membership\/?$/;
const returnMarker = /^(\d+)\.([a-f0-9-]{36})$/;
const returnWindowMs = 60 * 60_000;

function isVideo(url: string | undefined, videoId: string): boolean {
  const page = url && URL.canParse(url) ? new URL(url) : undefined;
  return page?.origin === "https://www.youtube.com" &&
    page.pathname === "/watch" && page.searchParams.get("v") === videoId;
}

export async function openVoiceSignIn(
  sender: chrome.runtime.MessageSender,
  videoId: string,
  language: string,
) {
  const tabId = sender.tab?.id;
  if (sender.id !== chrome.runtime.id ||
    sender.url?.split("?")[0] !== chrome.runtime.getURL("sidepanel.html") ||
    tabId === undefined || !validVideoId.test(videoId) || !isVideo(sender.tab?.url, videoId)) {
    throw new Error("无法打开登录页面，请重试");
  }
  const nonce = crypto.randomUUID();
  const key = pendingKey(tabId);
  const signIn = new URL(learningPageUrl("sign-in", language));
  signIn.searchParams.set("callbackUrl", `/settings/membership?voiceReturn=${tabId}.${nonce}`);
  await chrome.storage.session.set({ [key]: { nonce, videoId, expiresAt: Date.now() + returnWindowMs } });
  await chrome.tabs.create({ url: signIn.href, openerTabId: tabId, windowId: sender.tab?.windowId });
}

export async function returnToVoice(authTabId: number, url: string) {
  const page = new URL(url);
  if (page.origin !== TUBITLE_SITE_URL || !returnPath.test(page.pathname)) return;
  const match = returnMarker.exec(page.searchParams.get("voiceReturn") || "");
  if (!match) return;
  const tabId = Number(match[1]);
  if (!Number.isSafeInteger(tabId) || tabId === authTabId) return;
  const key = pendingKey(tabId);
  const pending = (await chrome.storage.session.get(key))[key];
  if (!pending || pending.nonce !== match[2] || pending.expiresAt <= Date.now()) return;
  if (!await refreshAccount(true)) return;

  // Check again after the network request so a newer sign-in or navigation wins.
  const current = (await chrome.storage.session.get(key))[key];
  if (current?.nonce !== pending.nonce) return;
  const original = await chrome.tabs.get(tabId).catch(() => undefined);
  if (!original || !isVideo(original.url, pending.videoId) ||
    (original.pendingUrl && !isVideo(original.pendingUrl, pending.videoId))) return;
  await chrome.tabs.update(tabId, { active: true });
  await chrome.windows.update(original.windowId, { focused: true });
  const completed = (await chrome.storage.session.get(key))[key];
  if (completed?.nonce === pending.nonce) await chrome.storage.session.remove(key);
}
