import type { TranscriptPanelSnapshot } from "./types";
import type { VoiceReference } from "../../../web/src/lib/voice-protocol";

export function voiceReference(snapshot: TranscriptPanelSnapshot, sentenceId?: string): VoiceReference {
  const sentences = snapshot.sentences;
  const focus = sentences.findIndex((sentence) => sentence.id === sentenceId);
  const anchor = focus >= 0 ? focus : Math.max(0, snapshot.activeIndex);
  // Include the nearby lines and sample more distant lines across long videos.
  const indexes = new Set<number>();
  for (let index = Math.max(0, anchor - 18); index < Math.min(sentences.length, anchor + 19); index++) indexes.add(index);
  const stride = Math.max(1, Math.ceil(sentences.length / 90));
  for (let index = 0; index < sentences.length; index += stride) indexes.add(index);
  const subtitles = [...indexes].sort((a, b) => a - b).flatMap((index) => {
    const sentence = sentences[index];
    return sentence ? [{ timeSeconds: Math.round(sentence.startMs / 1000), text: sentence.text.slice(0, 160) }] : [];
  });
  const focusSentence = sentences[focus]?.text.slice(0, 1600);

  return {
    videoId: snapshot.videoId,
    title: snapshot.videoTitle.slice(0, 300),
    subtitleLanguage: snapshot.sourceLanguage?.slice(0, 40),
    focusSentence,
    subtitles,
    partialTranscript: indexes.size < sentences.length || sentences.some((sentence) => sentence.text.length > 160)
  };
}
