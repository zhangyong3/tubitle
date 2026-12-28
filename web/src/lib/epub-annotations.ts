export type EpubHighlightColor = 'yellow' | 'green' | 'blue' | 'pink';

export const EPUB_HIGHLIGHT_COLORS: readonly EpubHighlightColor[] = [
  'yellow',
  'green',
  'blue',
  'pink',
];

export interface EpubAnnotation {
  id: string;
  bookHash: string;
  bookTitle: string;
  chapterIndex: number;
  chapterLabel: string;
  paraId: string;
  cfi: string;
  startOffset: number;
  endOffset: number;
  quote: string;
  color: EpubHighlightColor;
  note: string;
  createdAt: number;
  updatedAt: number;
}

export interface EpubHistoryEntry {
  id: string;
  kind: 'word' | 'sentence';
  bookHash: string;
  bookTitle: string;
  chapterIndex: number;
  chapterLabel: string;
  paraId: string;
  cfi: string;
  startOffset: number;
  endOffset: number;
  text: string;
  preview: string;
  analysis?: string;
  createdAt: number;
}

export interface ParagraphSegment {
  start: number;
  end: number;
  text: string;
  annotation?: EpubAnnotation;
  wordMark?: EpubHistoryEntry;
  analysisMark?: EpubHistoryEntry;
  showNoteBadge?: boolean;
  showAnalysisSparkle?: boolean;
}

const ANNOTATIONS_KEY = 'tubitle-epub-annotations-v1';
const HISTORY_KEY = 'tubitle-epub-history-v1';
const MAX_HISTORY_ITEMS = 800;

export function readEpubAnnotations(): EpubAnnotation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ANNOTATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as EpubAnnotation[]) : [];
  } catch {
    return [];
  }
}

export function writeEpubAnnotations(items: EpubAnnotation[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ANNOTATIONS_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function readEpubHistory(): EpubHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as EpubHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function writeEpubHistory(items: EpubHistoryEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify(items.slice(0, MAX_HISTORY_ITEMS))
    );
  } catch {
    // ignore storage quota errors
  }
}

export function removeBookAnnotationsAndHistory(bookHash: string): {
  annotations: EpubAnnotation[];
  history: EpubHistoryEntry[];
} {
  const annotations = readEpubAnnotations().filter(
    (item) => item.bookHash !== bookHash
  );
  const history = readEpubHistory().filter(
    (item) => item.bookHash !== bookHash
  );
  writeEpubAnnotations(annotations);
  writeEpubHistory(history);
  return { annotations, history };
}

/**
 * Compute exact character offsets inside a paragraph element's plain text,
 * ignoring inline UI badges (`data-epub-ui-badge="1"`).
 */
export function getSelectionOffsetsInParagraph(
  paraEl: HTMLElement,
  range: Range
): { startOffset: number; endOffset: number } | null {
  if (
    !paraEl.contains(range.startContainer) ||
    !paraEl.contains(range.endContainer)
  ) {
    return null;
  }

  let acc = 0;
  let startOffset = -1;
  let endOffset = -1;

  const walker = document.createTreeWalker(paraEl, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (parent?.closest('[data-epub-ui-badge="1"]')) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let current = walker.nextNode();
  while (current) {
    const len = current.textContent?.length ?? 0;
    if (current === range.startContainer) {
      startOffset = acc + range.startOffset;
    }
    if (current === range.endContainer) {
      endOffset = acc + range.endOffset;
    }
    acc += len;
    current = walker.nextNode();
  }

  // Fallback when selection endpoints land on Element nodes rather than Text nodes.
  if (startOffset < 0 || endOffset < 0) {
    const selectedText = range.toString();
    const fullText = paraEl.dataset.epubRawText ?? '';
    if (selectedText && fullText) {
      const idx = fullText.indexOf(selectedText);
      if (idx >= 0) {
        return { startOffset: idx, endOffset: idx + selectedText.length };
      }
    }
    return null;
  }

  if (endOffset <= startOffset) return null;
  return { startOffset, endOffset };
}

/**
 * Split a paragraph into contiguous inline segments that cleanly combine
 * user color highlights, looked-up word underlines, and AI analysis underlines.
 * Because marks are rendered inline as text spans, they reflow naturally on
 * window resize, panel width drag, font size changes, and measure changes.
 */
export function buildParagraphSegments(
  paraText: string,
  annotations: readonly EpubAnnotation[],
  wordMarks: readonly EpubHistoryEntry[],
  analysisMarks: readonly EpubHistoryEntry[]
): ParagraphSegment[] {
  const len = paraText.length;
  if (!len) return [];

  const clampRange = (start: number, end: number) => {
    const s = Math.max(0, Math.min(len, start));
    const e = Math.max(s, Math.min(len, end));
    return e > s ? ([s, e] as const) : null;
  };

  const validAnns = annotations
    .map((a) => {
      const r = clampRange(a.startOffset, a.endOffset);
      return r ? { item: a, start: r[0], end: r[1] } : null;
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);

  const validWords = wordMarks
    .map((w) => {
      const r = clampRange(w.startOffset, w.endOffset);
      return r ? { item: w, start: r[0], end: r[1] } : null;
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);

  const validAnalyses = analysisMarks
    .map((a) => {
      const r = clampRange(a.startOffset, a.endOffset);
      return r ? { item: a, start: r[0], end: r[1] } : null;
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);

  if (!validAnns.length && !validWords.length && !validAnalyses.length) {
    return [{ start: 0, end: len, text: paraText }];
  }

  const points = new Set<number>([0, len]);
  for (const r of validAnns) {
    points.add(r.start);
    points.add(r.end);
  }
  for (const r of validWords) {
    points.add(r.start);
    points.add(r.end);
  }
  for (const r of validAnalyses) {
    points.add(r.start);
    points.add(r.end);
  }

  const sorted = Array.from(points).sort((a, b) => a - b);
  const segments: ParagraphSegment[] = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i]!;
    const end = sorted[i + 1]!;
    if (end <= start) continue;

    // Pick the most recently updated user highlight covering this slice.
    let annotation: EpubAnnotation | undefined;
    let annotationEnd = -1;
    for (const r of validAnns) {
      if (r.start <= start && r.end >= end) {
        if (!annotation || r.item.updatedAt >= annotation.updatedAt) {
          annotation = r.item;
          annotationEnd = r.end;
        }
      }
    }

    let wordMark: EpubHistoryEntry | undefined;
    for (const r of validWords) {
      if (r.start <= start && r.end >= end) {
        if (!wordMark || r.item.createdAt >= wordMark.createdAt) {
          wordMark = r.item;
        }
      }
    }

    let analysisMark: EpubHistoryEntry | undefined;
    let analysisEnd = -1;
    for (const r of validAnalyses) {
      if (r.start <= start && r.end >= end) {
        if (!analysisMark || r.item.createdAt >= analysisMark.createdAt) {
          analysisMark = r.item;
          analysisEnd = r.end;
        }
      }
    }

    segments.push({
      start,
      end,
      text: paraText.slice(start, end),
      annotation,
      wordMark,
      analysisMark,
      showNoteBadge: Boolean(
        annotation && annotation.note.trim() && annotationEnd === end
      ),
      showAnalysisSparkle: Boolean(analysisMark && analysisEnd === end),
    });
  }

  return segments;
}

const COLOR_EMOJI: Record<EpubHighlightColor, string> = {
  yellow: '🟡',
  green: '🟢',
  blue: '🔵',
  pink: '🩷',
};

export function exportBookAnnotationsMarkdown(
  bookTitle: string,
  annotations: readonly EpubAnnotation[]
): void {
  if (typeof window === 'undefined' || !annotations.length) return;
  const sorted = [...annotations].sort(
    (a, b) => a.chapterIndex - b.chapterIndex || a.createdAt - b.createdAt
  );
  const lines: string[] = [`# ${bookTitle}`, ''];
  let currentChapter = '';
  for (const item of sorted) {
    if (item.chapterLabel !== currentChapter) {
      currentChapter = item.chapterLabel;
      lines.push(`## ${currentChapter}`, '');
    }
    lines.push(`> ${COLOR_EMOJI[item.color]} ${item.quote}`, '');
    if (item.note.trim()) {
      lines.push(item.note.trim(), '');
    }
  }
  const blob = new Blob([lines.join('\n')], {
    type: 'text/markdown;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = bookTitle
    .replace(/[\\/:*?"<>|]+/g, '-')
    .trim()
    .slice(0, 60);
  a.href = url;
  a.download = `${safeName || 'epub'}-notes.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
