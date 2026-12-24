import type { CaptionSentence, TranscriptPanelSnapshot } from "./types";
import { MAX_GUIDED_CLIP_MS, type VoiceReference } from "../../../web/src/lib/voice-protocol";

export function guidedClipBounds(snapshot: TranscriptPanelSnapshot, clipId: number) {
  const sentence = snapshot.sentences[clipId];
  if (!sentence || !sentence.text.replace(/\[[^\]]*\]|\([^)]*\)|【[^】]*】|[♪♫]/gu, "").trim()) return;
  const startMs = Math.max(0, Math.round(sentence.startMs) - 150);
  const endMs = Math.min(
    snapshot.durationMs > 0 ? Math.floor(snapshot.durationMs) : Infinity,
    Math.round(sentence.endMs) + 150
  );
  const duration = endMs - startMs;
  if (!Number.isFinite(duration) || duration < 500 || duration > MAX_GUIDED_CLIP_MS) return;
  return { startMs, endMs };
}

export function voiceReference(snapshot: TranscriptPanelSnapshot, selected?: CaptionSentence | string): VoiceReference {
  const sentences = snapshot.sentences;
  const sentenceId = typeof selected === "string" ? selected : selected?.id;
  const focus = sentences.findIndex((sentence) => sentence.id === sentenceId);
  const anchor = focus >= 0 ? focus : Math.max(0, snapshot.activeIndex);
  // Include the nearby lines and sample more distant lines across long videos.
  const indexes = new Set<number>();
  for (let index = Math.max(0, anchor - 18); index < Math.min(sentences.length, anchor + 19); index++) indexes.add(index);
  const stride = sentences.length <= 130 ? 1 : Math.ceil(sentences.length / 90);
  for (let index = 0; index < sentences.length; index += stride) indexes.add(index);
  const subtitles = [...indexes].sort((a, b) => a - b).flatMap((index) => {
    const sentence = sentences[index];
    if (!sentence) return [];
    const bounds = guidedClipBounds(snapshot, index);
    return [{
      timeSeconds: Math.round(sentence.startMs / 1000),
      text: sentence.text.slice(0, 160),
      ...(bounds ? { clipId: index, clipDurationMs: bounds.endMs - bounds.startMs } : {})
    }];
  });
  const focusedSentence = typeof selected === "object" ? selected : sentences[focus];
  const focusSentence = focusedSentence?.text.trim().slice(0, 1600);

  return {
    videoId: snapshot.videoId,
    title: snapshot.videoTitle.slice(0, 300),
    subtitleLanguage: snapshot.sourceLanguage?.slice(0, 40),
    focusSentence,
    subtitles,
    partialTranscript: indexes.size < sentences.length || sentences.some((sentence) => sentence.text.length > 160)
  };
}
