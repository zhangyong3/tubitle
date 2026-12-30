import type { WordNetSense } from "./wordnet";

export interface NoteParagraph { text: string; kind?: "heading" | "example"; href?: string }
export interface NoteSection { paragraphs: NoteParagraph[]; wordKey?: string }
export interface TranscriptNoteWord {
  word: string;
  senses: Array<WordNetSense & { definitionTranslations?: Array<string | null> }>;
  source?: { name: string; entryUrl: string; licenseUrl: string };
  translationLanguage?: string;
}
export interface TranscriptNoteRow {
  startMs: number;
  text: string;
  highlights: Array<{ start: number; end: number }>;
  words: TranscriptNoteWord[];
  translation?: string;
  explanation?: string;
  contextBackground?: string;
  notes?: NoteSection[];
  hasWordNet?: boolean;
  hasWiktionary?: boolean;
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

