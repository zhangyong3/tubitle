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

async function response(url: string, options: RequestInit = {}) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 3200);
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
  }
}

async function readTrack(baseUrl: string) {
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

async function readWatchTranscript(videoId: string, language?: string) {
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

  const sources = [watch?.data, page.ytInitialData];
  try {
    const next = await request("next", { videoId }) as {
      currentVideoEndpoint?: { watchEndpoint?: { videoId?: string } };
    } | null;
    const returnedVideo = next?.currentVideoEndpoint?.watchEndpoint?.videoId;
    if (!returnedVideo || returnedVideo === videoId) sources.unshift(next);
  } catch {
    /* The watch page may already have the current video's transcript entry. */
  }
  const panel = sources
    .map((value) => findTranscriptPanelRequest(value))
    .find(Boolean);
  const params =
    panel?.params ??
    sources
      .map(
        (value) =>
          findSearchableTranscriptParams(value) ?? findTranscriptParams(value),
      )
      .find(Boolean);
  if (!params) return [];
  try {
    return transcriptCuesFromResponse(await request(panel ? "get_panel" : "get_transcript", {
      params,
      ...(panel ? { panelId: panel.panelId } : {}),
    }));
  } catch {
    return [];
  }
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

async function readVisibleTranscript(videoId: string) {
  const current = visibleTranscript();
  if (current.length) return current;
  let button = findTranscriptButton();
  if (!button) {
    document
      .querySelector<HTMLElement>(
        "ytd-watch-metadata #description #expand, ytm-slim-video-metadata-section-renderer .slim-video-metadata-header",
      )
      ?.click();
    for (let attempt = 0; attempt < 5 && !button; attempt++) {
      await delay(160);
      assertWatchPage(videoId);
      button = findTranscriptButton();
    }
  }
  if (!button) return [];
  button.click();
  for (let attempt = 0; attempt < 16; attempt++) {
    assertWatchPage(videoId);
    const cues = visibleTranscript();
    if (cues.length) return cues;
    await delay(180);
  }
  return [];
}

export async function load(videoId: string, preference: string) {
  const deadline = Date.now() + 5200;
  let recording: YouTubePlayerResponse | undefined;
  let track;
  do {
    assertWatchPage(videoId);
    recording = playerResponse(videoId);
    track = selectSourceTrack(
      captionTracksForVideo(recording, videoId),
      preference,
    );
    if (track) break;
    await delay(200);
  } while (Date.now() < deadline);

  let cues = track ? await readTrack(track.baseUrl) : [];
  let language = track?.languageCode;
  if (!cues.length) {
    cues = await readWatchTranscript(videoId, language);
    if (!cues.length) cues = await readVisibleTranscript(videoId);
    const detected = sourceLanguage(
      cues
        .slice(0, 100)
        .map((cue) => cue.text)
        .join(" "),
    );
    if (
      detected &&
      language &&
      languageFamily(detected) !== languageFamily(language)
    )
      language = detected;
    language ||= detected || undefined;
  }
  assertWatchPage(videoId);
  if (!cues.length)
    return {
      error: recording && !track ? "NO_CAPTIONS" : "CAPTIONS_UNAVAILABLE",
      diagnostic: `player=${Boolean(recording)}, track=${Boolean(track)}, config=${Boolean(page.ytcfg?.get)}, data=${Boolean(page.ytInitialData)}`,
    };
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
    language: language || preference,
    cues: sentences.map((sentence) => ({
      start: sentence.startMs / 1000,
      end: sentence.endMs / 1000,
      text: sentence.text,
    })),
  };
}
