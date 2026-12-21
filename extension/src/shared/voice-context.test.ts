import { expect, it } from "vitest";
import { voiceReference } from "./voice-context";

it("preserves a selected subtitle in a bounded sample of the current video's original subtitles", () => {
  const sentences = Array.from({ length: 700 }, (_, index) => ({
    id: "cue-" + index, text: "Subtitle " + index, translation: "Translated text", startMs: 1000 * index, endMs: 1000 * (index + 1)
  }));
  const reference = voiceReference({
    videoId: "video-a", videoTitle: "An example", sourceLanguage: "en", loading: false,
    activeIndex: 304, currentTimeMs: 304_000, durationMs: 700_000, sentences
  }, "cue-304");
  expect(reference).toMatchObject({ title: "An example", focusSentence: "Subtitle 304", partialTranscript: true });
  expect(reference.subtitles).toContainEqual({ timeSeconds: 304, text: "Subtitle 304" });
  expect(reference.subtitles.length).toBeLessThan(130);
  expect(JSON.stringify(reference)).not.toContain("Translated text");
});
