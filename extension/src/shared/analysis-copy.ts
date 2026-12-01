import { analysisSections } from "./analysis-layout";
import { t } from "./i18n";

export async function copyAnalysisToClipboard(
  sentence: string,
  analysis: string,
  { language, plain = false }: { language?: string; plain?: boolean } = {}
): Promise<void> {
  const original = t("原句：{0}\n{1}", sentence, "").trim();
  const sections = plain ? [analysis.trim()] : analysisSections(analysis, language).map(({ heading, lines, list }) => [
    ...(heading ? [t(heading)] : []),
    ...lines.map((line) => list ? `- ${line}` : line),
  ].join("\n"));
  const text = [original, ...sections.filter(Boolean)].join("\n\n");
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Embedded documents can have the async Clipboard API blocked.
    }
  }

  const previousFocus = document.activeElement as HTMLElement | null;
  const input = document.createElement("textarea");
  input.value = text;
  input.readOnly = true;
  input.style.cssText = "position:fixed;inset:0 auto auto 0;opacity:0;pointer-events:none";
  document.body.append(input);
  try {
    input.focus({ preventScroll: true });
    input.select();
    if (!document.execCommand("copy")) throw new Error("复制失败");
  } finally {
    input.remove();
    previousFocus?.focus?.({ preventScroll: true });
  }
}
