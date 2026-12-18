import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { loadVoiceTranscripts, saveVoiceTranscript } from "./voice-transcripts";

it("keeps each video's saved chats and updates a saved draft without duplicating it", async () => {
  const first = { id: "chat-1", videoId: "video-a", startedAt: 1, lines: [{ speaker: "user" as const, text: "What does this mean?" }] };
  const second = { ...first, id: "chat-2", startedAt: 2 };
  const otherVideo = { ...first, id: "chat-3", videoId: "video-b" };
  await Promise.all([saveVoiceTranscript(first), saveVoiceTranscript(second), saveVoiceTranscript(otherVideo)]);
  const updated = { ...first, lines: [...first.lines, { speaker: "assistant" as const, text: "It is a past habit." }] };
  await saveVoiceTranscript(updated);

  expect(await loadVoiceTranscripts("video-a")).toEqual([updated, second]);
  expect(await loadVoiceTranscripts("video-b")).toEqual([otherVideo]);
  expect(await loadVoiceTranscripts("video-c")).toEqual([]);
});

it("reopens a recording with its final text and preserves it across a late manual save", async () => {
  const draft = { id: "with-recording", videoId: "recorded-video", startedAt: 1, lines: [] };
  const recording = new Blob(["audio"], { type: "audio/webm" });
  const final = { ...draft, recording, lines: [{ speaker: "assistant" as const, text: "Goodbye." }] };
  await Promise.all([saveVoiceTranscript(final), saveVoiceTranscript(draft)]);
  const [saved] = await loadVoiceTranscripts(draft.videoId);
  expect(saved?.lines).toEqual(final.lines);
  expect(await saved?.recording?.text()).toBe("audio");
});
