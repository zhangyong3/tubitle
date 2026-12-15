import {
  captionTracksForVideo,
  selectSourceTrack,
  type YouTubePlayerResponse,
} from "../../extension/src/shared/caption-tracks";
import {
  cuesToSentences,
  parseCaptionTrack,
} from "../../extension/src/content/captions";
import {
  languageFamily,
  sourceLanguage,
} from "../../extension/src/shared/languages";
import {
  findSearchableTranscriptParams,
  findTranscriptParams,
  findTranscriptPanelRequest,
  transcriptCuesFromResponse,
  transcriptCuesFromRows,
} from "../../extension/src/shared/youtube-transcript";

interface WatchPage extends Window {
  ytInitialPlayerResponse?: YouTubePlayerResponse;
  ytInitialData?: unknown;
  ytcfg?: { get?: (key: string) => unknown };
}

const page = window as WatchPage;
const watchHosts = ["www.youtube.com", "m.youtube.com"];
const transcriptSections = [
  "ytd-video-description-transcript-section-renderer",
  "ytm-video-description-transcript-section-renderer",
  "yt-video-description-transcript-section-view-model",
];
const delay = (ms: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, ms));

function assertWatchPage(videoId: string) {
  if (
    !watchHosts.includes(location.hostname) ||
    location.pathname !== "/watch" ||
    new URLSearchParams(location.search).get("v") !== videoId
  ) {
    throw new Error("VIDEO_CHANGED");
  }
}

function playerResponse(videoId: string) {
  const player = document.getElementById("movie_player") as
    | (HTMLElement & {
        getPlayerResponse?: () => YouTubePlayerResponse;
      })
    | null;
  try {
    const live = player?.getPlayerResponse?.();
    if (live?.videoDetails?.videoId === videoId) return live;
  } catch {
    /* The initial response may already be available. */
  }
  if (page.ytInitialPlayerResponse?.videoDetails?.videoId === videoId)
    return page.ytInitialPlayerResponse;
}

function captionFetch(timeoutMs: number, signal?: AbortSignal) {
  return async (url: string, options: RequestInit = {}) => {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    const timeout = window.setTimeout(abort, timeoutMs);
    try {
      const result = await fetch(url, {
        ...options,
        credentials: "omit",
        signal: controller.signal,
      });
      if (!result.ok) throw new Error("CAPTION_REQUEST_FAILED");
      return await result.text();
    } finally {
      window.clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
    }
  };
}

type CaptionFetch = ReturnType<typeof captionFetch>;

async function readTrack(baseUrl: string, response: CaptionFetch) {
  const url = new URL(baseUrl, location.origin);
  if (
    url.protocol !== "https:" ||
    !watchHosts.includes(url.hostname) ||
    url.pathname !== "/api/timedtext"
  )
    return [];
  for (const format of ["json3", null]) {
    const candidate = new URL(url);
    if (format) candidate.searchParams.set("fmt", format);
    try {
      const cues = parseCaptionTrack(await response(candidate.href));
      if (cues.length) return cues;
    } catch {
      /* The watch page transcript is the next source. */
    }
  }
  return [];
}

async function readWatchTranscript(videoId: string, language: string | undefined, response: CaptionFetch, tryPageFirst: boolean) {
  const watch = document.querySelector("ytd-watch-flexy") as
    (Element & { data?: unknown }) | null;
  const config = page.ytcfg;
  const key = config?.get?.("INNERTUBE_API_KEY");
  const context = config?.get?.("INNERTUBE_CONTEXT") as
    { client?: { hl?: string; clientVersion?: string; visitorData?: string } } | undefined;
  if (typeof key !== "string" || !context?.client) return [];
  const requestContext = language
    ? { ...context, client: { ...context.client, hl: language } }
    : context;
  const query = new URLSearchParams({ key, prettyPrint: "false" });
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const clientName = config?.get?.("INNERTUBE_CONTEXT_CLIENT_NAME");
  if (clientName) headers["X-Youtube-Client-Name"] = String(clientName);
  if (context.client.clientVersion)
    headers["X-Youtube-Client-Version"] = context.client.clientVersion;
  if (context.client.visitorData)
    headers["X-Goog-Visitor-Id"] = context.client.visitorData;
  const request = async (endpoint: string, payload: object) =>
    JSON.parse(await response("/youtubei/v1/" + endpoint + "?" + query, {
      method: "POST",
      headers,
      body: JSON.stringify({ context: requestContext, ...payload }),
    })) as unknown;

  const pageSources = [watch?.data, page.ytInitialData];
  const attempted = new Set<string>();
  async function readSources(sources: unknown[]) {
    const panel = sources.map((value) => findTranscriptPanelRequest(value)).find(Boolean);
    const params = panel?.params
      ?? sources.map((value) => findSearchableTranscriptParams(value) ?? findTranscriptParams(value)).find(Boolean);
    if (!params) return [];
    const id = JSON.stringify([panel?.panelId, params]);
    if (attempted.has(id)) return [];
    attempted.add(id);
    try {
      return transcriptCuesFromResponse(await request(panel ? "get_panel" : "get_transcript", {
        params,
        ...(panel ? { panelId: panel.panelId } : {}),
      }));
    } catch {
      return [];
    }
  }

  if (tryPageFirst) {
    const cues = await readSources(pageSources);
    if (cues.length) return cues;
  }
  try {
    const next = await request("next", { videoId }) as {
      currentVideoEndpoint?: { watchEndpoint?: { videoId?: string } };
    } | null;
    const returnedVideo = next?.currentVideoEndpoint?.watchEndpoint?.videoId;
    if (!returnedVideo || returnedVideo === videoId)
      return await readSources([next, ...pageSources]);
  } catch {
    /* The watch page may already have the current video's transcript entry. */
  }
  return readSources(pageSources);
}

function inlineJSON(html: string, start: number) {
  let depth = 0;
  let quoted = false;
  for (let index = start; index < html.length; index++) {
    const character = html[index];
    if (quoted) {
      if (character === "\\") index++;
      else if (character === '"') quoted = false;
    } else if (character === '"') quoted = true;
    else if (character === "{") depth++;
    else if (character === "}" && --depth === 0) {
      try { return JSON.parse(html.slice(start, index + 1)); }
      catch { return undefined; }
    }
  }
}

export function publicTranscriptRequest(html: string, videoId: string, preference: string) {
  const playerStart = /\bytInitialPlayerResponse(?:"\])?\s*=\s*(?=\{)/.exec(html);
  const watchStart = /\bytInitialData(?:"\])?\s*=\s*(?=\{)/.exec(html);
  if (!playerStart || !watchStart) return null;
  const player = inlineJSON(html, playerStart.index + playerStart[0].length) as YouTubePlayerResponse | undefined;
  if (player?.videoDetails?.videoId !== videoId) return null;
  const watchData = inlineJSON(html, watchStart.index + watchStart[0].length);
  const panel = findTranscriptPanelRequest(watchData);
  const params = panel?.params ?? findSearchableTranscriptParams(watchData) ?? findTranscriptParams(watchData);
  if (!params) return null;

  for (const match of html.matchAll(/\bytcfg\.set\(\s*(?=\{)/g)) {
    const config = inlineJSON(html, match.index + match[0].length);
    const context = config?.INNERTUBE_CONTEXT;
    const key = config?.INNERTUBE_API_KEY;
    if (typeof key !== "string" || !context?.client) continue;
    const language = selectSourceTrack(captionTracksForVideo(player, videoId), preference)?.languageCode;
    const requestContext = language ? { ...context, client: { ...context.client, hl: language } } : context;
    return {
      endpoint: panel ? "get_panel" : "get_transcript",
      key,
      language: language || preference,
      clientName: String(config.INNERTUBE_CONTEXT_CLIENT_NAME || "1"),
      clientVersion: context.client.clientVersion,
      visitorId: context.client.visitorData,
      body: JSON.stringify({ context: requestContext, params, ...(panel ? { panelId: panel.panelId } : {}) }),
    };
  }
  return null;
}

export function publicTranscriptResult(body: string, language: string) {
  const cues = transcriptCuesFromResponse(JSON.parse(body));
  return captionResult(cues, transcriptLanguage(cues, language) || language);
}

function findTranscriptButton() {
  const sections = document.querySelectorAll(transcriptSections.join(","));
  for (const section of sections) {
    const button = section.querySelector<HTMLButtonElement>(
      "button:not([disabled])",
    );
    if (button) return button;
  }
  return undefined;
}

function visibleTranscript() {
  const rows = document.querySelectorAll(
    "transcript-segment-view-model, ytd-transcript-segment-renderer, ytm-transcript-segment-renderer",
  );
  return transcriptCuesFromRows(
    Array.from(rows, (item) => ({
      timestamp:
        item.querySelector(
          ".ytwTranscriptSegmentViewModelTimestamp, .segment-timestamp, .transcript-segment-timestamp",
        )?.textContent ?? "",
      text:
        item.querySelector(
          ".segment-text, .transcript-segment-text, span.ytAttributedStringHost",
        )?.textContent ?? "",
    })).filter((row) => row.timestamp.trim() && row.text.trim()),
  );
}

async function readVisibleTranscript(videoId: string, signal?: AbortSignal) {
  const current = visibleTranscript();
  if (current.length) return current;
  const deadline = Date.now() + (signal ? 8000 : 800);
  let expanded = false;
  let button = findTranscriptButton();
  while (!button && !signal?.aborted && Date.now() < deadline) {
    if (!expanded) {
      const expand = document.querySelector<HTMLElement>(
        "ytd-watch-metadata #description #expand, ytm-slim-video-metadata-section-renderer .slim-video-metadata-header",
      );
      if (expand) {
        expanded = true;
        expand.click();
      }
    }
    await delay(160);
    assertWatchPage(videoId);
    button = findTranscriptButton();
  }
  if (!button || signal?.aborted) return [];
  button.click();
  const attempts = signal ? 40 : 16;
  for (let attempt = 0; attempt < attempts && !signal?.aborted; attempt++) {
    assertWatchPage(videoId);
    const cues = visibleTranscript();
    if (cues.length) return cues;
    await delay(180);
  }
  return [];
}

type CaptionCues = Awaited<ReturnType<typeof readTrack>>;

async function firstCaptions<T extends { cues: CaptionCues }>(reads: Promise<T>[]) {
  try {
    return await Promise.any(reads.map(async (read) => {
      const result = await read;
      if (!result.cues.length) throw new Error("EMPTY_CAPTIONS");
      return result;
    }));
  } catch {
    return { cues: [] as CaptionCues, fromTrack: false };
  }
}

export async function load(videoId: string, preference: string, tablet = false) {
  const controller = new AbortController();
  const signal = controller.signal;
  const deadline = Date.now() + (tablet ? 16000 : 5200);
  let recording: YouTubePlayerResponse | undefined;
  let track: ReturnType<typeof selectSourceTrack>;
  async function readNetwork() {
    do {
      assertWatchPage(videoId);
      recording = playerResponse(videoId);
      track = selectSourceTrack(captionTracksForVideo(recording, videoId), preference);
      if (track) break;
      await delay(200);
    } while (!signal.aborted && Date.now() < deadline);
    if (signal.aborted) return { cues: [], fromTrack: false };

    const response = captionFetch(tablet ? 10000 : 3200, signal);
    const readTranscript = () => readWatchTranscript(videoId, track?.languageCode, response, tablet);
    if (tablet && track) {
      return firstCaptions([
        readTrack(track.baseUrl, response).then((cues) => ({ cues, fromTrack: true })),
        readTranscript().then((cues) => ({ cues, fromTrack: false })),
      ]);
    }
    const cues = track ? await readTrack(track.baseUrl, response) : [];
    return cues.length
      ? { cues, fromTrack: true }
      : { cues: await readTranscript(), fromTrack: false };
  }
  async function readTabletTranscript() {
    let cues = await readVisibleTranscript(videoId, signal);
    if (!cues.length && !signal.aborted) cues = await readVisibleTranscript(videoId, signal);
    return { cues, fromTrack: false };
  }
  let { cues, fromTrack } = tablet
    ? await firstCaptions([readNetwork(), readTabletTranscript()])
    : await readNetwork();
  controller.abort();
  let language = track?.languageCode;
  if (!fromTrack) {
    if (!tablet && !cues.length) cues = await readVisibleTranscript(videoId);
    language = transcriptLanguage(cues, language);
  }
  assertWatchPage(videoId);
  if (!cues.length)
    return {
      error: recording && !track ? "NO_CAPTIONS" : "CAPTIONS_UNAVAILABLE",
      diagnostic: `player=${Boolean(recording)}, track=${Boolean(track)}, config=${Boolean(page.ytcfg?.get)}, data=${Boolean(page.ytInitialData)}`,
    };
  return captionResult(cues, language || preference);
}

function transcriptLanguage(cues: CaptionCues, language?: string) {
  const detected = sourceLanguage(cues.slice(0, 100).map((cue) => cue.text).join(" "));
  return detected && (!language || languageFamily(detected) !== languageFamily(language)) ? detected : language;
}

function captionResult(cues: CaptionCues, language: string) {
  const valid = cues.filter(
    (cue) =>
      Number.isFinite(cue.startMs) &&
      Number.isFinite(cue.endMs) &&
      cue.startMs >= 0 &&
      cue.endMs > cue.startMs &&
      cue.endMs <= 604800000 &&
      cue.text.trim(),
  );
  const sentences = cuesToSentences(valid).slice(0, 12000);
  if (!sentences.length) return { error: "CAPTIONS_UNAVAILABLE" };
  return {
    language,
    cues: sentences.map((sentence) => ({
      start: sentence.startMs / 1000,
      end: sentence.endMs / 1000,
      text: sentence.text,
    })),
  };
}
