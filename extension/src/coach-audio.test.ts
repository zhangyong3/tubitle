import { expect, it } from "vitest";
import { CoachAudio, recentClip } from "./coach-audio";
import type { TranscriptPanelSnapshot } from "./shared/types";

it("limits questions to completed nearby captions", () => {
  const sentences = [0, 30000, 52000, 54000, 56000].map((startMs) => ({
    id: String(startMs),
    startMs,
    endMs: startMs + 1500,
    text: "camera " + startMs,
  }));
  const snapshot = {
    currentTimeMs: 55000,
    sentences,
    videoTitle: "Test",
  } as TranscriptPanelSnapshot;
  expect(
    recentClip(snapshot).video.subtitles.map((s) => s.timeSeconds),
  ).toEqual([52]);
});
it("clips the original at sample offsets across frame boundaries", () => {
  const audio = new CoachAudio();
  audio.original = [new Int16Array(640).fill(1), new Int16Array(640).fill(2)];
  audio.target = { text: "check it", cue: "", startMs: 39, endMs: 41 };
  expect(Array.from(audio.clip("original"))).toEqual([
    ...Array(16).fill(1),
    ...Array(16).fill(2),
  ]);
});
