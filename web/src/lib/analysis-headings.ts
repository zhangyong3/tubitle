type AnalysisHeading = '翻译' | '结构' | '词汇' | '短语';

export function localizeAnalysisHeadings(
  text: string,
  labels: Record<AnalysisHeading, string>,
): string {
  return text.replace(
    /^([ \t]*)(?:#{1,6}[ \t]+)?(\*\*)?(翻译|结构|词汇|短语)(?:\2[ \t]*[：:]|[ \t]*[：:]\2)([ \t]*)/gmu,
    (marker: string, indent: string, _bold: string | undefined, heading: AnalysisHeading, gap: string, offset: number) => {
      const next = text[offset + marker.length];
      const label = labels[heading];
      const space = next && !/[\r\n]/u.test(next) && label.endsWith(':') ? ' ' : '';
      return indent + label + (gap || space);
    },
  );
}
