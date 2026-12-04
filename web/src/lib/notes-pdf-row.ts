import type { WordNetSense } from "./wordnet";

export interface NoteParagraph { text: string; kind?: "heading" | "example" }
export interface NoteSection { paragraphs: NoteParagraph[]; wordKey?: string }
export interface TranscriptNoteRow {
  startMs: number;
  text: string;
  highlights: Array<{ start: number; end: number }>;
  words: Array<{ word: string; senses: WordNetSense[] }>;
  translation?: string;
  explanation?: string;
  contextBackground?: string;
  notes?: NoteSection[];
  hasWordNet?: boolean;
}

export function formatCaptionTime(valueMs: number): string {
  if (!Number.isFinite(valueMs) || valueMs < 0) return "00:00";
  const seconds = Math.floor(valueMs / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  const remainder = seconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return hours ? `${hours}:${pad(minutes)}:${pad(remainder)}` : `${pad(minutes)}:${pad(remainder)}`;
}

