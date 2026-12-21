import { VOICE_LEARNING_RECORD_PREFIX } from "../../../web/src/lib/voice-learning";
import { learningPlaybackPosition, type SyncRecord } from "./learning-sync";
import type { TranscriptPanelSentence, TranscriptPanelSnapshot } from "./types";
import type { VoiceLine } from "./voice-transcripts";

export function appendVoiceLine(lines: VoiceLine[], speaker: VoiceLine["speaker"], text: string, newLine: boolean): VoiceLine[] {
  let index = newLine ? -1 : lines.length - 1;
  while (index >= 0 && lines[index]?.speaker !== speaker) index--;
  return index < 0 ? [...lines, { speaker, text }]
    : lines.map((line, i) => i === index ? { speaker, text: line.text + text } : line);
}

export function voiceLearningRecord(
  id: string,
  snapshot: TranscriptPanelSnapshot,
  sentence: TranscriptPanelSentence,
  lines: VoiceLine[]
): SyncRecord | undefined {
  const analysis = lines.filter(({ text }) => text.trim()).map(({ speaker, text }) =>
    `${speaker === "user" ? "You" : "AI"}: ${text.trim()}`
  ).join("\n\n").slice(0, 50_000).replace(/[\uD800-\uDBFF]$/u, "");
  if (!analysis || !sentence.text.trim()) return undefined;
  const language = snapshot.sourceLanguage;
  return {
    clientRecordId: VOICE_LEARNING_RECORD_PREFIX + id,
    kind: "sentence",
    text: sentence.text.slice(0, 2000),
    sourceLanguage: language && /^[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,2}$/i.test(language) ? language : undefined,
    analysis,
    videoId: snapshot.videoId,
    videoTitle: snapshot.videoTitle.slice(0, 300),
    ...learningPlaybackPosition(sentence.startMs, sentence.endMs)
  };
}
