import { expect, it } from "vitest";
import { guidedClipBounds, voiceReference } from "./voice-context";

it("preserves a selected subtitle in a bounded sample of the current video's original subtitles", () => {
  const sentences = Array.from({ length: 700 }, (_, index) => ({
    id: "cue-" + index, text: "Subtitle " + index, translation: "Translated text", startMs: 1000 * index, endMs: 1000 * (index + 1)
  }));
  const reference = voiceReference({
    videoId: "video-a", videoTitle: "An example", sourceLanguage: "en", loading: false,
    activeIndex: 304, currentTimeMs: 304_000, durationMs: 700_000, sentences
  }, "cue-304");
  expect(reference).toMatchObject({ title: "An example", focusSentence: "Subtitle 304", partialTranscript: true });
  expect(reference.subtitles).toContainEqual({
    timeSeconds: 304, text: "Subtitle 304", clipId: 304, clipDurationMs: 1300
  });
  expect(reference.subtitles.length).toBeLessThanOrEqual(240);
  expect(reference.subtitles.length).toBeGreaterThan(130);
  expect(JSON.stringify(reference)).not.toContain("Translated text");
});

it("keeps every subtitle of a shorter transcript and only marks playable speech as a clip", () => {
  const sentences = Array.from({ length: 120 }, (_, index) => ({
    id: "cue-" + index, text: index === 1 ? "[Music]" : "Line " + index,
    startMs: index * 1_000, endMs: (index + 1) * 1_000,
  }));
  const snapshot = {
    videoId: "abcdefghijk", videoTitle: "Example", sourceLanguage: "en", loading: false,
    activeIndex: 0, currentTimeMs: 0, durationMs: 120_000, sentences,
  };
  const reference = voiceReference(snapshot);
  expect(reference.partialTranscript).toBe(false);
  expect(reference.subtitles).toHaveLength(120);
  expect(reference.subtitles[1]?.clipId).toBeUndefined();
  expect(guidedClipBounds(snapshot, 119)).toEqual({ startMs: 118850, endMs: 120000 });
});

it("keeps the exact clicked caption when the panel still carries an older cue", () => {
  const old = { id: "26s", text: "Dust off my crystal ball.", startMs: 26000, endMs: 28000 };
  const clicked = { id: "163s", text: "You do not need to build a doomsday bunker.", startMs: 163000, endMs: 167000 };
  const snapshot = {
    videoId: "abcdefghijk", videoTitle: "Example", loading: false,
    activeIndex: 0, currentTimeMs: 26000, durationMs: 969000, sentences: [old]
  };
  const reference = voiceReference(snapshot, clicked);
  expect(reference.focusSentence).toBe(clicked.text);
  expect(reference.subtitles[0]?.text).toBe(old.text);
});
