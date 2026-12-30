type AnalysisHeading = '翻译' | '结构' | '词汇' | '短语' | '语境背景';

export function localizeAnalysisHeadings(
  text: string,
  labels: Record<AnalysisHeading, string>,
): string {
  return text.replace(/(?:^|\r?\n)[ \t]*(?:#{1,6}[ \t]+)?(?:\*\*)?语境背景(?:\*\*)?(?:[ \t]*[：:](?:\*\*)?)?\s*$/u, '').replace(
    /^([ \t]*)(?:#{1,6}[ \t]+)?(\*\*)?(翻译|结构|词汇|短语|语境背景)(?:\2[ \t]*[：:]|[ \t]*[：:]\2)([ \t]*)/gmu,
    (marker: string, indent: string, _bold: string | undefined, heading: AnalysisHeading, gap: string, offset: number) => {
      const next = text[offset + marker.length];
      const label = labels[heading];
      const space = next && !/[\r\n]/u.test(next) && label.endsWith(':') ? ' ' : '';
      return indent + label + (gap || space);
    },
  );
}

export function localizeLearningNote(
  note: string,
  formatContextTranslation: (text: string) => string,
): string {
  const match = note.match(/^语境译文[：:]\s*([\s\S]+)$/u);
  return match ? formatContextTranslation(match[1].trim()) : note;
}
