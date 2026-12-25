import { translateInChrome } from "./shared/chrome-translator";
import { captionTracksForVideo, selectSourceTrack, type YouTubePlayerResponse } from "./shared/caption-tracks";
import { languageFamily, sourceLanguage } from "./shared/languages";
import { parseCaptionTrack } from "./content/captions";
import { alignBilingualTranscript, hasSimultaneousCues } from "./shared/transcript-alignment";
import {
  findTranscriptPanelRequest,
  findSearchableTranscriptParams,
  findTranscriptParams,
  transcriptCuesFromResponse,
  transcriptCuesFromRows,
  type TranscriptCue
} from "./shared/youtube-transcript";

declare global {
  interface Window {
    ytInitialPlayerResponse?: YouTubePlayerResponse;
    ytInitialData?: unknown;
    ytcfg?: { get?: (name: string) => unknown };
  }
}

function getPlayerResponse(expectedVideoId: string | null): YouTubePlayerResponse | undefined {
  const player = document.getElementById("movie_player") as
    | (HTMLElement & { getPlayerResponse?: () => YouTubePlayerResponse })
    | null;
  try {
    const live = player?.getPlayerResponse?.();
    if (!expectedVideoId || live?.videoDetails?.videoId === expectedVideoId) return live ?? window.ytInitialPlayerResponse;
    if (window.ytInitialPlayerResponse?.videoDetails?.videoId === expectedVideoId) return window.ytInitialPlayerResponse;
    return live;
  } catch {
    return window.ytInitialPlayerResponse;
  }
}

function readTracks() {
  const videoId = new URL(location.href).searchParams.get("v");
  return captionTracksForVideo(getPlayerResponse(videoId), videoId);
}

function readCookie(name: string): string | undefined {
  const encodedName = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const cookie = part.trim();
    if (cookie.startsWith(encodedName)) return cookie.slice(encodedName.length);
  }
  return undefined;
}

async function addYouTubeSessionHeaders(headers: Record<string, string>): Promise<void> {
  if (window.ytcfg?.get?.("LOGGED_IN") !== true) return;
  headers["X-Youtube-Bootstrap-Logged-In"] = "true";
  headers["X-Goog-Authuser"] = String(window.ytcfg?.get?.("SESSION_INDEX") ?? 0);
  const delegatedSessionId = window.ytcfg?.get?.("DELEGATED_SESSION_ID");
  if (typeof delegatedSessionId === "string" && delegatedSessionId) {
    headers["X-Goog-PageId"] = delegatedSessionId;
  }

  const sapisid = readCookie("SAPISID");
  if (!sapisid || !crypto.subtle) return;
  const timestamp = Math.floor(Date.now() / 1000);
  const input = `${timestamp} ${sapisid} ${location.origin}`;
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(input));
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  headers.Authorization = `SAPISIDHASH ${timestamp}_${hash}`;
}

async function youtubeResponseError(response: Response): Promise<Error> {
  let detail = "";
  try {
    const value = await response.json() as { error?: { message?: unknown } };
    if (typeof value.error?.message === "string") detail = value.error.message.trim();
  } catch {
    // YouTube sometimes returns an empty or non-JSON error body.
  }
  const suffix = detail ? `：${detail.slice(0, 160)}` : "";
  return new Error(`读取 YouTube 文字稿失败 (${response.status})${suffix}`);
}

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timeout);
  }
}

let lastSignature = "";
let playerCaptionVideoId = "";
const playerCaptionCues = new Map<string, TranscriptCue[]>();
let playerCaptionFallbackVideoId = "";
const playerCaptionFallbackLanguages = new Set<string>();

function publishTracks(): void {
  const tracks = readTracks();
  const page = new URL(location.href);
  const signature = `${page.pathname}|${page.searchParams.get("v")}|${JSON.stringify(tracks)}`;
  if (signature === lastSignature) return;
  lastSignature = signature;
  document.dispatchEvent(
    new CustomEvent("tubetitle:tracks", { detail: { tracks, url: location.href } })
  );
}

document.addEventListener("yt-navigate-finish", () => {
  window.setTimeout(publishTracks, 250);
  window.setTimeout(publishTracks, 1200);
  window.setTimeout(publishTracks, 3000);
});
document.addEventListener("DOMContentLoaded", publishTracks);
document.addEventListener("tubetitle:request-tracks", () => {
  lastSignature = "";
  publishTracks();
});

function watchDataVideoId(data: unknown): string | undefined {
  return (data as { currentVideoEndpoint?: { watchEndpoint?: { videoId?: string } } } | null | undefined)
    ?.currentVideoEndpoint?.watchEndpoint?.videoId;
}

function transcriptMatchesLanguage(cues: TranscriptCue[], expected?: string): boolean {
  if (!expected) return true;
  const detected = sourceLanguage(cues.map((cue) => cue.text).join(" "));
  const family = languageFamily(expected);
  // Script detection can reliably reject a localized CJK fallback. For Latin
  // languages we rely on the language explicitly requested from YouTube.
  return detected ? languageFamily(detected) === family : !["zh", "ja", "ko"].includes(family);
}

async function fetchTranscriptFromApi(videoId: string, languageCode?: string) {
  if (new URL(location.href).searchParams.get("v") !== videoId) throw new Error("视频已经切换");
  const watchData = (document.querySelector("ytd-watch-flexy") as (HTMLElement & { data?: unknown }) | null)?.data;
  const apiKey = window.ytcfg?.get?.("INNERTUBE_API_KEY");
  const pageContext = window.ytcfg?.get?.("INNERTUBE_CONTEXT");
  if (typeof apiKey !== "string" || !pageContext || typeof pageContext !== "object") {
    throw new Error("YouTube 没有提供可读取的文字稿入口");
  }
  // Transcript defaults follow the interface locale, independently of the
  // player's selected captions. Request metadata in the source track language.
  const tracks = readTracks();
  const source = languageCode ? tracks.find((track) => track.languageCode === languageCode) : selectSourceTrack(tracks);
  if (languageCode && !source) throw new Error("视频没有提供所选语言的字幕轨道");
  const originalContext = pageContext as { client?: { hl?: string } };
  const context = source ? { ...pageContext, client: { ...originalContext.client, hl: source.languageCode } } : pageContext;
  const client = (context as { client?: {
    clientVersion?: string;
    visitorData?: string;
  } }).client;
  const clientName = window.ytcfg?.get?.("INNERTUBE_CONTEXT_CLIENT_NAME");
  const headers: Record<string, string> = {
    "Accept": "*/*",
    "Accept-Language": "*",
    "Content-Type": "application/json",
    "X-Origin": location.origin,
    "X-Youtube-Client-Name": String(clientName ?? 1),
    "X-Youtube-Client-Version": client?.clientVersion ?? ""
  };
  if (client?.visitorData) headers["X-Goog-Visitor-Id"] = client.visitorData;
  await addYouTubeSessionHeaders(headers);

  let nextData: unknown;
  try {
    const nextResponse = await fetchWithTimeout(`/youtubei/v1/next?key=${encodeURIComponent(apiKey)}&prettyPrint=false`, {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify({ context, videoId, contentCheckOk: true, racyCheckOk: true })
    }, 2500);
    if (nextResponse.ok) nextData = await nextResponse.json();
  } catch {
    // Use page data only if it explicitly identifies the requested video.
  }
  const nextVideoId = watchDataVideoId(nextData);
  const sources = [
    nextVideoId && nextVideoId !== videoId ? undefined : nextData,
    ...[watchData, window.ytInitialData].filter((data) => watchDataVideoId(data) === videoId)
  ];
  const panel = sources.map((data) => findTranscriptPanelRequest(data)).find(Boolean);
  const params = panel?.params ?? sources.map((data) => findSearchableTranscriptParams(data) ?? findTranscriptParams(data)).find(Boolean);
  if (!params) throw new Error("YouTube 没有返回当前视频的文字稿入口");

  if (new URL(location.href).searchParams.get("v") !== videoId) throw new Error("视频已经切换");
  let response: Response;
  try {
    response = await fetchWithTimeout(`/youtubei/v1/${panel ? "get_panel" : "get_transcript"}?key=${encodeURIComponent(apiKey)}&prettyPrint=false`, {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify({ context, params, ...(panel ? { panelId: panel.panelId } : {}) })
    }, 2500);
  } catch {
    throw new Error("YouTube 文字稿接口响应超时");
  }
  if (!response.ok) throw await youtubeResponseError(response);
  const cues = transcriptCuesFromResponse(await response.json());
  if (cues.length === 0) throw new Error("YouTube 文字稿为空");
  if (!transcriptMatchesLanguage(cues, source?.languageCode)) throw new Error("YouTube 返回的文字稿语言与所选字幕不一致");
  if (new URL(location.href).searchParams.get("v") !== videoId) throw new Error("视频已经切换");
  return cues;
}

type WatchElement = HTMLElement & { data?: unknown };
const TRANSCRIPT_BUTTON = "ytd-video-description-transcript-section-renderer button:not([disabled])";

function currentNativeWatch(videoId: string): WatchElement | undefined {
  if (new URL(location.href).searchParams.get("v") !== videoId) return;
  const cc = document.querySelector<HTMLButtonElement>("#movie_player .ytp-subtitles-button");
  if (!cc || cc.disabled || cc.getAttribute("aria-disabled") === "true" || cc.getAttribute("aria-pressed") !== "true") return;
  const watch = document.querySelector<WatchElement>("ytd-watch-flexy[video-id]");
  const dataVideoId = watchDataVideoId(watch?.data);
  if (!watch || watch.getAttribute("video-id") !== videoId || (dataVideoId && dataVideoId !== videoId)) return;
  if (getPlayerResponse(videoId)?.videoDetails?.videoId !== videoId) return;
  return watch;
}

function readNativeTranscript(watch: WatchElement, expandedOnly = true): TranscriptCue[] {
  const panels = watch.querySelectorAll("ytd-engagement-panel-section-list-renderer" +
    (expandedOnly ? '[visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"]' : ""));
  const baseline: TranscriptCue[] = [];
  for (const panel of panels) {
    const modern = Array.from(panel.querySelectorAll("transcript-segment-view-model")).map((row) => ({
      timestamp: row.querySelector(".ytwTranscriptSegmentViewModelTimestamp")?.textContent ?? "",
      text: row.querySelector("span.ytAttributedStringHost")?.textContent ?? ""
    }));
    const rows = modern.length ? modern : Array.from(panel.querySelectorAll("ytd-transcript-segment-renderer")).map((row) => ({
      timestamp: row.querySelector(".segment-timestamp")?.textContent ?? "",
      text: row.querySelector(".segment-text")?.textContent ?? ""
    }));
    const cues = transcriptCuesFromRows(rows);
    if (expandedOnly && cues.length) return cues;
    baseline.push(...cues);
  }
  return baseline;
}

let nativeTranscript: { videoId: string; cues: TranscriptCue[] } | undefined;
const pendingNativeTranscripts = new Map<string, Promise<TranscriptCue[]>>();
const pause = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const cueKey = ({ startMs, text }: TranscriptCue) => `${startMs}\0${text}`;

async function fetchNativeTranscript(videoId: string): Promise<TranscriptCue[]> {
  const watch = currentNativeWatch(videoId);
  if (!watch) return [];
  if (nativeTranscript?.videoId === videoId) return nativeTranscript.cues;

  let button = watch.querySelector<HTMLButtonElement>(TRANSCRIPT_BUTTON);
  if (!button) {
    watch.querySelector<HTMLElement>("ytd-watch-metadata #description #expand")?.click();
    const deadline = Date.now() + 1500;
    while (!button && Date.now() < deadline) {
      await pause(100);
      if (currentNativeWatch(videoId) !== watch) return [];
      button = watch.querySelector<HTMLButtonElement>(TRANSCRIPT_BUTTON);
    }
  }
  if (!button) return [];

  // A SPA navigation can leave the previous video's expanded transcript in
  // the current watch element. A click alone does not make those rows current.
  const before = new Set(readNativeTranscript(watch, false).map(cueKey));
  button.click();
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline && currentNativeWatch(videoId) === watch) {
    const cues = readNativeTranscript(watch);
    if (cues.some((cue) => !before.has(cueKey(cue)))) {
      nativeTranscript = { videoId, cues };
      return cues;
    }
    await pause(120);
  }
  return [];
}

function rememberPlayerCaptions(xhr: XMLHttpRequest, videoId: string, languageCode: string): void {
  if (xhr.status < 200 || xhr.status >= 300 ||
      new URL(location.href).searchParams.get("v") !== videoId) return;
  const sameVideo = playerCaptionVideoId === videoId;
  const previous = sameVideo ? playerCaptionCues.get(languageCode) : undefined;
  if (previous && hasSimultaneousCues(previous)) return;
  try {
    const body = xhr.responseType === "json" ? JSON.stringify(xhr.response) : xhr.responseText;
    const cues = parseCaptionTrack(body);
    if (!cues.length) return;
    const paired = hasSimultaneousCues(cues);
    if (previous && !paired) return;
    if (!sameVideo) playerCaptionCues.clear();
    const firstReference = paired && ![...playerCaptionCues.values()].some(hasSimultaneousCues);
    playerCaptionVideoId = videoId;
    playerCaptionCues.set(languageCode, cues);
    if (playerCaptionFallbackVideoId === videoId &&
        (playerCaptionFallbackLanguages.delete(languageCode) || (firstReference && playerCaptionFallbackLanguages.size))) {
      lastSignature = "";
      publishTracks();
    }
  } catch {
    // Leave unsupported player response formats to the transcript fallback.
  }
}

if (typeof XMLHttpRequest !== "undefined") {
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (
    this: XMLHttpRequest, ...args: [string, string | URL, boolean?, (string | null)?, (string | null)?]
  ) {
    Reflect.apply(open, this, args);
    const url = new URL(args[1], location.href);
    if (url.origin !== location.origin || url.pathname !== "/api/timedtext" ||
        url.searchParams.get("fmt") !== "json3" || url.searchParams.has("tlang")) return;
    const videoId = url.searchParams.get("v");
    const languageCode = url.searchParams.get("lang");
    if (videoId && languageCode) {
      this.addEventListener("load", () => rememberPlayerCaptions(this, videoId, languageCode), { once: true });
    }
  };
}

function readPlayerCaptions(videoId: string, languageCode?: string): TranscriptCue[] | undefined {
  if (languageCode && playerCaptionVideoId === videoId && new URL(location.href).searchParams.get("v") === videoId) {
    return playerCaptionCues.get(languageCode);
  }
}

function usePlayerTiming(videoId: string, transcript: TranscriptCue[]): TranscriptCue[] {
  if (playerCaptionVideoId !== videoId || new URL(location.href).searchParams.get("v") !== videoId) return transcript;
  for (const reference of playerCaptionCues.values()) {
    const aligned = alignBilingualTranscript(transcript, reference);
    if (aligned !== transcript) return aligned;
  }
  return transcript;
}

async function fetchTranscript(videoId: string, languageCode?: string): Promise<TranscriptCue[]> {
  const playerCues = readPlayerCaptions(videoId, languageCode);
  if (playerCues) return playerCues;
  if (languageCode && new URL(location.href).searchParams.get("v") === videoId) {
    if (playerCaptionFallbackVideoId !== videoId) playerCaptionFallbackLanguages.clear();
    playerCaptionFallbackVideoId = videoId;
    playerCaptionFallbackLanguages.add(languageCode);
  }
  try {
    const transcript = await fetchTranscriptFromApi(videoId, languageCode);
    return readPlayerCaptions(videoId, languageCode) ?? usePlayerTiming(videoId, transcript);
  } catch (error) {
    const available = readPlayerCaptions(videoId, languageCode);
    if (available) return available;
    let pending = pendingNativeTranscripts.get(videoId);
    if (!pending) {
      pending = fetchNativeTranscript(videoId).finally(() => pendingNativeTranscripts.delete(videoId));
      pendingNativeTranscripts.set(videoId, pending);
    }
    const cues = await pending;
    const expected = languageCode ?? selectSourceTrack(readTracks())?.languageCode;
    if (cues.length && transcriptMatchesLanguage(cues, expected)) return usePlayerTiming(videoId, cues);
    throw error;
  }
}

document.addEventListener("tubitle:request-transcript", (event) => {
  const detail = (event as CustomEvent<{ requestId?: string; videoId?: string; languageCode?: string }>).detail;
  if (!detail?.requestId || !detail.videoId) return;
  void fetchTranscript(detail.videoId, detail.languageCode).then(
    (cues) => document.dispatchEvent(new CustomEvent("tubitle:transcript", {
      detail: { requestId: detail.requestId, videoId: detail.videoId, cues,
        languageCode: detail.languageCode ?? selectSourceTrack(readTracks())?.languageCode }
    })),
    (error: unknown) => document.dispatchEvent(new CustomEvent("tubitle:transcript", {
      detail: {
        requestId: detail.requestId,
        videoId: detail.videoId,
        error: error instanceof Error ? error.message : "读取 YouTube 文字稿失败"
      }
    }))
  );
});
window.setInterval(publishTracks, 1500);

// Only subtitle text and language codes cross the page bridge; never API keys.
const chromeTranslations = new Map<string, AbortController>();
document.addEventListener('tubitle:chrome-translate', (event) => {
  const value = (event as CustomEvent).detail;
  if (!value || typeof value.requestId !== 'string' || value.requestId.length > 100 ||
      typeof value.text !== 'string' || !value.text.trim() || value.text.length > 1200 ||
      typeof value.source !== 'string' || typeof value.target !== 'string' ||
      !/^[a-zA-Z-]{2,20}$/.test(value.source) || !/^[a-zA-Z-]{2,20}$/.test(value.target) ||
      chromeTranslations.size >= 8 || chromeTranslations.has(value.requestId)) return;
  const controller = new AbortController();
  chromeTranslations.set(value.requestId, controller);
  void translateInChrome(value.text, value.source, value.target, controller.signal).then(
    text => document.dispatchEvent(new CustomEvent('tubitle:chrome-translation', {detail:{requestId:value.requestId,text}})),
    error => document.dispatchEvent(new CustomEvent('tubitle:chrome-translation', {detail:{requestId:value.requestId,error:error instanceof Error ? error.message : 'Chrome 本地翻译失败'}}))
  ).finally(() => chromeTranslations.delete(value.requestId));
});
document.addEventListener('tubitle:chrome-cancel', (event) => {
  const id = (event as CustomEvent).detail?.requestId;
  chromeTranslations.get(id)?.abort(); chromeTranslations.delete(id);
});
