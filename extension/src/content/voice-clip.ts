import { MAX_GUIDED_CLIP_MS, type GuidedPlaybackStatus } from "../../../web/src/lib/voice-protocol";

type TerminalStatus = Extract<GuidedPlaybackStatus, "completed" | "skipped" | "failed">;

export function playVoiceClip(
  video: HTMLVideoElement,
  startMs: number,
  endMs: number,
  isCurrent: () => boolean,
  report: (status: GuidedPlaybackStatus) => void
): (status?: TerminalStatus) => void {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0 ||
      endMs <= startMs || endMs - startMs > MAX_GUIDED_CLIP_MS ||
      !Number.isFinite(video.duration) || endMs > video.duration * 1000 + 50 || !isCurrent()) {
    queueMicrotask(() => report("failed"));
    return () => {};
  }

  const controller = new AbortController();
  const { signal } = controller;
  const originalRate = video.playbackRate;
  let hasPlayed = false;
  let playing = false;
  let finished = false;
  let lastPosition = startMs;
  let lastProgressAt = performance.now();
  const cleanup = (status: TerminalStatus = "skipped") => {
    if (finished) return;
    finished = true;
    controller.abort();
    clearInterval(checkTimer);
    clearTimeout(timeout);
    // A player replaced by navigation or an ad belongs to the page again.
    if (isCurrent()) {
      video.pause();
      if (video.playbackRate === 1 && originalRate !== 1) video.playbackRate = originalRate;
    }
    report(status);
  };
  const setPlaying = (active: boolean) => {
    if (finished || active === playing) return;
    playing = active;
    if (active) hasPlayed = true;
    report(active ? "playing" : "waiting");
  };
  const check = () => {
    if (finished) return;
    if (!isCurrent() || video.playbackRate !== 1) return cleanup("failed");
    const position = video.currentTime * 1000;
    if (position < startMs - 250 || (hasPlayed && video.seeking))
      return cleanup("skipped");
    if (hasPlayed && position >= endMs - (video.ended ? 60 : 0)) return cleanup("completed");
    if (hasPlayed && video.paused) return cleanup("skipped");
    const advancing = position > lastPosition + 1;
    if (advancing) lastProgressAt = performance.now();
    lastPosition = position;
    if (video.seeking || video.paused || video.readyState < 3 ||
        performance.now() - lastProgressAt > 300) setPlaying(false);
    else if (advancing) setPlaying(true);
  };
  const checkTimer = setInterval(check, 40);
  const timeout = setTimeout(() => cleanup("failed"), MAX_GUIDED_CLIP_MS + 8_000);
  video.addEventListener("playing", () => {
    if (isCurrent() && !video.seeking) {
      lastProgressAt = performance.now();
      setPlaying(true);
    }
  }, { signal });
  video.addEventListener("waiting", () => setPlaying(false), { signal });
  for (const event of ["pause", "timeupdate", "seeking", "ended", "ratechange"]) {
    video.addEventListener(event, check, { signal });
  }
  video.addEventListener("error", () => cleanup("failed"), { signal });
  try {
    video.playbackRate = 1;
    video.currentTime = startMs / 1000;
    void video.play().catch(() => cleanup("failed"));
  } catch {
    queueMicrotask(() => cleanup("failed"));
  }
  return cleanup;
}
