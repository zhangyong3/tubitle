import { renderNotesPdf } from "../../../web/src/lib/notes-pdf";
import type { TranscriptNoteRow } from "../../../web/src/lib/notes-pdf-row";
import { translateForLanguage } from "./i18n";
import { resolveUiLanguage } from "./ui-language";
import { getSettings } from "./settings";
import { translateDictionaryText, type DictionaryTranslator } from "./dictionary-translation";
import { languageFamily } from "./languages";

export function createTranscriptPdf(
  title: string,
  rows: TranscriptNoteRow[],
  readAsset: (name: string) => Promise<ArrayBuffer>,
  targetLanguage = "zh",
  videoUrl?: string
): Promise<Uint8Array<ArrayBuffer>> {
  const language = resolveUiLanguage(targetLanguage);
  const translate = (text: string, ...values: Array<string | number>) => translateForLanguage(language, text, ...values);
  return renderNotesPdf(title, rows, readAsset, language, {
    title: translate("字幕学习笔记"),
    source: translate("英文字幕"),
    notes: translate("学习旁批"),
    continued: translate("续"),
    analysis: translate("句子解析"),
    contextBackground: translate("语境背景"),
    wordNetAdaptation: translate("节选释义和例句，重新排版。")
  }, {
    disclaimer: translate("仅限个人学习使用，原视频内容版权归创作者所有。"),
    sources: videoUrl ? [{ title, url: videoUrl }] : []
  });
}

export async function translateTranscriptDictionaryNotes(
  rows: TranscriptNoteRow[],
  targetLanguage: string,
  translate: DictionaryTranslator = translateDictionaryText
): Promise<TranscriptNoteRow[]> {
  const signal = new AbortController().signal;
  const translations = new Map<string, string | null>();
  const translatedRows: TranscriptNoteRow[] = [];
  for (const row of rows) {
    const words: TranscriptNoteRow["words"] = [];
    for (const word of row.words) {
      if (!word.source) {
        words.push(word);
        continue;
      }
      const senses = [];
      for (const sense of word.senses) {
        const definitionTranslations: Array<string | null> = [];
        for (const [index, definition] of sense.definitions.entries()) {
          const saved = word.translationLanguage === targetLanguage ? sense.definitionTranslations?.[index] : null;
          if (saved) {
            definitionTranslations.push(saved);
            continue;
          }
          if (languageFamily(targetLanguage) !== "en" && !translations.has(definition)) {
            const value = await translate(definition, "en", targetLanguage, signal).catch(() => "");
            const translated = value.trim();
            translations.set(definition, translated && translated !== definition ? translated : null);
          }
          definitionTranslations.push(translations.get(definition) ?? null);
        }
        senses.push({ ...sense, definitionTranslations });
      }
      words.push({ ...word, senses, translationLanguage: targetLanguage });
    }
    translatedRows.push({ ...row, words });
  }
  return translatedRows;
}

export async function downloadTranscriptPdf(
  title: string,
  rows: TranscriptNoteRow[],
  authorizeDownload: () => Promise<unknown>,
  videoUrl?: string
): Promise<void> {
  const settings = await getSettings();
  const translated = await translateTranscriptDictionaryNotes(rows, settings.targetLanguage);
  const bytes = await createTranscriptPdf(title, translated, async (name) => {
    const response = await fetch(chrome.runtime.getURL(`pdf-fonts/${name}`));
    if (!response.ok) throw new Error("无法读取 PDF 字体");
    return response.arrayBuffer();
  }, settings.targetLanguage, videoUrl);
  await authorizeDownload();
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${title.replace(/[\\/:*?"<>|\u0000-\u001F]/g, "_").slice(0, 100).trim() || "Tubitle"} - tubitle.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
