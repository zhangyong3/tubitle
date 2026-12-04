import { renderNotesPdf } from "../../../web/src/lib/notes-pdf";
import type { TranscriptNoteRow } from "../../../web/src/lib/notes-pdf-row";
import { translateForLanguage } from "./i18n";
import { resolveUiLanguage } from "./ui-language";
import { getSettings } from "./settings";

export function createTranscriptPdf(
  title: string,
  rows: TranscriptNoteRow[],
  readAsset: (name: string) => Promise<ArrayBuffer>,
  targetLanguage = "zh"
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
    wordNetCredit: (source) => translate("词义来源：{0} · CC BY 4.0", source),
    wordNetAdaptation: translate("节选释义和例句，重新排版。")
  });
}

export async function downloadTranscriptPdf(title: string, rows: TranscriptNoteRow[]): Promise<void> {
  const settings = await getSettings();
  const bytes = await createTranscriptPdf(title, rows, async (name) => {
    const response = await fetch(chrome.runtime.getURL(`pdf-fonts/${name}`));
    if (!response.ok) throw new Error("无法读取 PDF 字体");
    return response.arrayBuffer();
  }, settings.targetLanguage);
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${title.replace(/[\\/:*?"<>|\u0000-\u001F]/g, "_").slice(0, 100).trim() || "Tubitle"} - tubitle.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
