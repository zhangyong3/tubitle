import { expect, it } from "vitest";
import { appendVoiceLine, voiceLearningRecord } from "./voice-learning";
import type { TranscriptPanelSnapshot } from "./types";

it("saves a subtitle and the ordered dialogue as a timed sentence record", () => {
  const sentence = { id: "caption", text: "Put it off.", startMs: 12345, endMs: 14500 };
  const snapshot: TranscriptPanelSnapshot = {
    videoId: "abcdefghijk", videoTitle: "Lesson", sourceLanguage: "en", sentences: [sentence],
    activeIndex: 0, currentTimeMs: 12345, durationMs: 45000, loading: false, positionPending: false
  };
  const user = appendVoiceLine([], "user", "What does it mean?", true);
  const replied = appendVoiceLine(user, "assistant", "It means", true);
  const lines = appendVoiceLine(replied, "assistant", " postpone it.", false);
  expect(voiceLearningRecord("session", snapshot, sentence, lines)).toEqual({
    clientRecordId: "voice-chat-session", kind: "sentence", text: "Put it off.",
    sourceLanguage: "en", analysis: "You: What does it mean?\n\nAI: It means postpone it.",
    videoId: "abcdefghijk", videoTitle: "Lesson", startSeconds: 12, endSeconds: 15
  });
  expect(voiceLearningRecord("empty", snapshot, sentence, [])).toBeUndefined();
});
