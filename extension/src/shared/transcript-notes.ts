import { normalizeDictionaryWord } from "./dictionary-lookup";
import { FREE_DICTIONARY_LICENSE, FREE_DICTIONARY_NAME, wiktionarySourceUrl } from "./free-dictionary";
import type { DictionaryHistoryEntry, SidebarHistoryEntry } from "./sidebar-history";
import type { TranscriptPanelSnapshot } from "./types";
import type { TranscriptNoteRow } from "../../../web/src/lib/notes-pdf-row";

export type { TranscriptNoteRow } from "../../../web/src/lib/notes-pdf-row";
export { formatCaptionTime } from "../../../web/src/lib/notes-pdf-row";

export function captionWords(text: string) {
  return text.matchAll(/\p{L}+(?:['’-]\p{L}+)*/gu);
}
const normalizeSentence = (text: string) => text.trim().replace(/\s+/g, " ").replace(/[‘’]/g, "'").toLowerCase();

function parseAnalysis(result: string): Pick<TranscriptNoteRow, "translation" | "explanation" | "contextBackground"> {
  const translation: string[] = [];
  const explanation: string[] = [];
  const contextBackground: string[] = [];
  let destination = explanation;
  for (const raw of result.split("\n")) {
    const line = raw.trim().replace(/^#{1,6}\s+/, "").replace(/\*\*/g, "");
    const heading = /^(原句|翻译|结构|词汇|短语|语境背景)\s*[：:]\s*(.*)$/.exec(line);
    if (heading) {
      destination = heading[1] === "翻译" ? translation : heading[1] === "语境背景" ? contextBackground : explanation;
      if (heading[1] === "原句") continue;
    }
    const content = heading && destination !== explanation ? heading[2] : line;
    if (content) destination.push(content);
  }
  return {
    translation: translation.join(" ").trim() || undefined,
    explanation: explanation.join("\n") || undefined,
    contextBackground: contextBackground.join("\n") || undefined,
  };
}

export function buildTranscriptNotes(snapshot: TranscriptPanelSnapshot, history: SidebarHistoryEntry[]) {
  const dictionary = new Map<string, DictionaryHistoryEntry>();
  let maxWords = 1;
  for (const entry of history) {
    if (entry.type !== "dictionary") continue;
    const key = normalizeDictionaryWord(entry.word);
    if (!key || dictionary.has(key)) continue;
    dictionary.set(key, entry);
    maxWords = Math.max(maxWords, key.split(" ").length);
  }

  const rows = snapshot.sentences.map((sentence): TranscriptNoteRow => {
    const highlights: TranscriptNoteRow["highlights"] = [];
    const words = new Map<string, TranscriptNoteRow["words"][number]>();
    const tokens = [...captionWords(sentence.text)];
    for (let i = 0; i < tokens.length; i++) {
      const start = tokens[i]!.index;
      for (let j = i; j < Math.min(tokens.length, i + maxWords); j++) {
        if (j > i && !/^\s+$/.test(sentence.text.slice(tokens[j - 1]!.index + tokens[j - 1]![0].length, tokens[j]!.index))) break;
        const end = tokens[j]!.index + tokens[j]![0].length;
        const key = normalizeDictionaryWord(sentence.text.slice(start, end));
        const entry = dictionary.get(key);
        if (!entry) continue;
        const previous = highlights.at(-1);
        if (previous && previous.end >= start) previous.end = Math.max(previous.end, end);
        else highlights.push({ start, end });
        if (!words.has(key)) {
          const freeDictionary = entry.dictionarySnapshots?.find(item => item.provider === "free-dictionary" && item.senses.length);
          if (freeDictionary) words.set(key, {
            word: entry.word,
            senses: freeDictionary.senses.slice(0, 6).map(sense => ({ ...sense, examples: [] })),
            translationLanguage: freeDictionary.translationLanguage,
            source: {
              name: FREE_DICTIONARY_NAME,
              entryUrl: wiktionarySourceUrl(freeDictionary.sourceUrl, freeDictionary.lemma || entry.word),
              licenseUrl: FREE_DICTIONARY_LICENSE,
            },
          });
          else if (entry.wordNet?.length) words.set(key, { word: entry.word, senses: entry.wordNet });
        }
      }
    }
    return { startMs: sentence.startMs, text: sentence.text, highlights, words: [...words.values()] };
  });

  const originals = rows.map((row) => normalizeSentence(row.text));
  const exact = new Map<string, number[]>();
  originals.forEach((original, index) => {
    const matches = exact.get(original);
    if (matches) matches.push(index);
    else exact.set(original, [index]);
  });
  const analysed = new Set<number>();
  const analysisCoverage = new Set<number>();
  const translatedAnalysisCoverage = new Set<number>();
  const savedTranslations = new Map<number, string>();
  for (const entry of history) {
    if (entry.type === "dictionary" || (entry.videoId && entry.videoId !== snapshot.videoId)) continue;
    const original = normalizeSentence(entry.sentence);
    let matches = (exact.get(original) ?? []).map((index) => ({ start: index, end: index }));
    if (!matches.length) {
      // Older explanations can span rows after the caption segmentation changes.
      matches = originals.flatMap((text, index) => {
        if (!original.startsWith(text + " ")) return [];
        let joined = text;
        for (let end = index + 1; end < originals.length; end++) {
          joined += " " + originals[end];
          if (joined === original) return [{ start: index, end }];
          if (!original.startsWith(joined + " ")) break;
        }
        return [];
      });
    }
    const time = entry.startMs;
    const match = (typeof time === "number" && matches.find(({ start }) => Math.abs(rows[start]!.startMs - time) < 20)) ||
      (matches.length === 1 ? matches[0] : undefined);
    if (!match) continue;
    const row = rows[match.start]!;
    if (entry.type === "translation") {
      if (!savedTranslations.has(match.start)) savedTranslations.set(match.start, entry.result);
    } else if (!analysed.has(match.start)) {
      analysed.add(match.start);
      const analysis = parseAnalysis(entry.result);
      for (let index = match.start; index <= match.end; index++) {
        analysisCoverage.add(index);
        if (analysis.translation) translatedAnalysisCoverage.add(index);
      }
      row.translation = analysis.translation;
      if (analysis.contextBackground) row.contextBackground = analysis.contextBackground;
      row.explanation = match.start === match.end ? analysis.explanation
        : [`解析对应第 ${match.start + 1} 至 ${match.end + 1} 段`, analysis.explanation].filter(Boolean).join("\n");
    }
  }

  rows.forEach((row, index) => {
    if (analysisCoverage.has(index)) return;
    row.translation = snapshot.sentences[index]!.translation?.trim() || savedTranslations.get(index);
  });
  const hasMissingTranslations = rows.some((row, index) =>
    !snapshot.sentences[index]!.translationSkipped &&
    !row.translation?.trim() &&
    !translatedAnalysisCoverage.has(index)
  );
  return { rows, hasMissingTranslations };
}
