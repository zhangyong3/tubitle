import { expect, it } from "vitest";
import { alignBilingualTranscript } from "./transcript-alignment";
import type { TranscriptCue } from "./youtube-transcript";

const cue = (text: string, startMs: number, endMs: number): TranscriptCue => ({ text, startMs, endMs });
const pair = (source: string, translation: string, startMs: number): TranscriptCue[] => [
  cue(source, startMs, startMs + 600),
  cue(translation, startMs, startMs + 600)
];

it("preserves the text outside a reliably aligned bilingual section", () => {
  const transcript = [cue("Preface. Abre el libro. Open the book. Lee la pregunta. Read the question. Busca la respuesta. Find the answer.", 0, 5000)];
  const native = [
    ...pair("Abre el libro.", "Öffne das Buch.", 1000),
    ...pair("Lee la pregunta.", "Lies die Frage.", 2200),
    ...pair("Busca la respuesta.", "Finde die Antwort.", 3400)
  ];
  expect(alignBilingualTranscript(transcript, native)).toEqual([
    cue("Preface.", 0, 1000),
    { ...cue("Abre el libro.\nOpen the book.", 1000, 1600), preserveLines: true },
    { ...cue("Lee la pregunta.\nRead the question.", 2200, 2800), preserveLines: true },
    cue("Busca la respuesta. Find the answer.", 2800, 5000)
  ]);
});

it("leaves the transcript alone when timed cues do not share enough consecutive source lines", () => {
  const transcript = [cue("Abre el libro. Open the book. Busca la respuesta. Find the answer.", 0, 5000)];
  const native = [
    ...pair("Abre el libro.", "Öffne das Buch.", 1000),
    ...pair("Lee la pregunta.", "Lies die Frage.", 2200),
    ...pair("Busca la respuesta.", "Finde die Antwort.", 3400)
  ];
  expect(alignBilingualTranscript(transcript, native)).toBe(transcript);
});
