type Heading = "翻译" | "结构" | "词汇" | "短语" | "语境背景";
const listMarker = /^(?:[-*•]\s+|\d+[.)、]\s*)/u;
const entryHeading = /^[\p{L}\p{M}](?:[\p{L}\p{M}\p{N}\p{Zs}'’‘-]|…|\.{2,3}){0,80}(?:[（(][^/／)）]{1,80}[)）]\s*)?[:：]/u;
const exampleEnding = /[.!?。！？؟…]["”’»」』）)]?$/u;

function sectionsOf(value: string) {
  const sections: Array<{ heading?: Heading; lines: string[] }> = [];
  let current: (typeof sections)[number] = { lines: [] };
  function finishSection() {
    if (!current.heading && !current.lines.length) return;
    const existing = current.heading && sections.find((section) => section.heading === current.heading);
    if (existing) existing.lines.push(...current.lines);
    else sections.push(current);
  }
  for (const raw of value.split(/\r?\n/)) {
    const line = raw.trim();
    const heading = /^(?:#{1,6}\s+)?(?:\*\*)?(翻译|结构|词汇|短语|语境背景)(?:\*\*)?(?:\s*[：:](?:\*\*)?\s*(.*))?$/u.exec(line);
    if (heading) {
      finishSection();
      current = { heading: heading[1] as Heading, lines: heading[2] ? [heading[2]] : [] };
    } else if (line) {
      current.lines.push(line);
    }
  }
  finishSection();
  return sections;
}

function entriesOf(lines: string[]): string[] {
  return lines.flatMap((line) => {
    const entries: string[] = [];
    let start = 0;
    for (const { index } of line.matchAll(/[/／]/gu)) {
      const leading = line.slice(start, index);
      const trailing = line.slice(index + 1);
      // An entry label is stronger evidence than spaces around the separator.
      // Keep ordinary slashes in definitions and examples unless there is a boundary.
      const startsEntry = entryHeading.test(trailing.trimStart().replace(listMarker, ""));
      const followsExample = /\s$/u.test(leading) && /^\s/u.test(trailing) && exampleEnding.test(leading.trimEnd());
      if (!leading.trim() || !trailing.trim() || (!startsEntry && !followsExample)) continue;
      entries.push(leading);
      start = index + 1;
    }
    entries.push(line.slice(start));
    return entries.map((entry) => entry.trim().replace(listMarker, "")).filter(Boolean);
  });
}

const closingMark: Readonly<Record<string, string>> = {
  '"': '"', "“": "”", "‘": "’", "«": "»", "「": "」", "『": "』",
  "(": ")", "（": "）", "[": "]", "【": "】",
};

function structurePoints(lines: string[], language?: string): string[] {
  const locale = language && /^[a-z]{2}(?:-[A-Z]{2})?$/u.test(language) ? language : undefined;
  const segmenter = new Intl.Segmenter(locale, { granularity: "sentence" });
  return lines.flatMap((line) => {
    if (listMarker.test(line)) return [line.replace(listMarker, "")];
    const closers: string[] = [];
    // Protect punctuation within quotes or parentheses. Keep offsets so the
    // displayed points can use the original, unmodified text.
    const text = Array.from(line, (character) => {
      if (character === closers.at(-1)) closers.pop();
      else if (closingMark[character]) closers.push(closingMark[character]);
      if (closers.length && /[.!?。！？؟…;；؛]/u.test(character)) return " ";
      return /[;；؛]/u.test(character) ? "。" : character;
    }).join("");
    return Array.from(segmenter.segment(text), ({ index, segment }) =>
      line.slice(index, index + segment.length).trim()
    ).filter(Boolean);
  });
}

export function analysisSections(value: string, language?: string) {
  return sectionsOf(value).filter(({ heading, lines }) => heading !== "语境背景" || lines.length > 0).map(({ heading, lines }) => {
    const entries = heading === "结构" ? structurePoints(lines, language)
      : heading === "词汇" || heading === "短语" ? entriesOf(lines) : [];
    return {
      heading,
      lines: entries.length ? entries : lines,
      list: entries.length > 1 || (entries.length === 1 && listMarker.test(lines[0] ?? "")),
    };
  });
}
