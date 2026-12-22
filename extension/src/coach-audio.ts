import type { CoachUpdate } from "../../web/src/lib/coach-protocol";
import type { TranscriptPanelSnapshot } from "./shared/types";

export function recentClip(snapshot: TranscriptPanelSnapshot) {
  const end = snapshot.currentTimeMs;
  const sentences = snapshot.sentences
    .filter((s) => s.endMs <= end && s.endMs > end - 90000)
    .slice(-100);
  let cut = 0;
  for (let i = 1; i < sentences.length; i++)
    if (sentences[i]!.startMs - sentences[i - 1]!.endMs > 12000) cut = i;
  const recent = sentences.slice(Math.max(0, cut));
  const words = recent.flatMap(
    (s) => s.text.toLowerCase().match(/[a-z]{5,}/g) ?? [],
  );
  const hints = [
    ...new Set(
      words.filter(
        (w) =>
          ![
            "there",
            "their",
            "these",
            "going",
            "about",
            "which",
            "would",
            "could",
            "think",
            "really",
            "because",
            "should",
            "right",
            "something",
            "people",
            "being",
            "where",
            "thing",
            "actually",
          ].includes(w),
      ),
    ),
  ].slice(-3);
  return {
    recent,
    hints,
    video: {
      videoId: snapshot.videoId,
      title: snapshot.videoTitle.slice(0, 300),
      partialTranscript: true,
      subtitles: recent.map((s) => ({
        timeSeconds: Math.round(s.startMs / 1000),
        text: s.text.slice(0, 160),
      })),
    },
  };
}

function join(frames: Int16Array[]) {
  const samples = new Int16Array(
    frames.reduce((count, f) => count + f.length, 0),
  );
  let offset = 0;
  for (const frame of frames) {
    samples.set(frame, offset);
    offset += frame.length;
  }
  return samples;
}

export class CoachAudio {
  original: Int16Array[] = [];
  demo: Int16Array[] = [];
  retry: Int16Array[] = [];
  target?: CoachUpdate["target"];
  clip(kind: "original" | "demo" | "retry") {
    const pcm = join(this[kind]);
    if (
      kind === "original" &&
      this.target?.startMs !== undefined &&
      this.target.endMs !== undefined
    )
      return pcm.slice(this.target.startMs * 16, this.target.endMs * 16);
    return pcm;
  }
}
