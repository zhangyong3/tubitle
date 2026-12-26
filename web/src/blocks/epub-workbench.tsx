import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Lock,
  Maximize2,
  PanelLeft,
  PanelRight,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

import type { ToolDictionaryState } from '../../../extension/src/shared/review-messages';
import { localizeAnalysisHeadings } from '@/lib/analysis-headings';
import {
  MAX_SELECTION_POPUP_LENGTH,
  SOFT_ANALYSIS_SELECTION_LIMIT,
  truncateToFirstTwoSentences,
} from '@/lib/analysis-prompt';
import type {
  EpubReadingProgress,
  LocalEpubBook,
} from '@/lib/web-local-epub';
import { m } from '@/paraglide/messages.js';
import {
  ToolDictionaryPanel,
  type DictionaryLookupSummary,
} from '@/blocks/tool-dictionary-panel';
import { Button } from '@/components/ui/button';

export type WorkbenchPaperTheme = 'light' | 'sepia' | 'sage' | 'dark';
export type WorkbenchFontFamily = 'serif' | 'sans';
export type WorkbenchMeasure = '58ch' | '68ch' | '80ch';

export interface ActiveEpubContext {
  sentence: string;
  paragraph: string;
  cfi: string;
  paraIndex: number;
}

export interface EpubSessionNote {
  id: string;
  kind: 'word' | 'sentence';
  title: string;
  meaning: string;
  bookHash: string;
  chapterIndex: number;
  paraId: string;
  chapterLabel: string;
}

interface WorkbenchPrefs {
  theme: WorkbenchPaperTheme;
  fontSize: number;
  fontFamily: WorkbenchFontFamily;
  measure: WorkbenchMeasure;
  rightWidth: number;
}

const PREFS_STORAGE_KEY = 'tubitle-epub-workbench-prefs-v1';
const MIN_RIGHT_WIDTH = 320;
const MAX_RIGHT_WIDTH = 640;
const DEFAULT_RIGHT_WIDTH = 396;

const DEFAULT_PREFS: WorkbenchPrefs = {
  theme: 'light',
  fontSize: 19,
  fontFamily: 'serif',
  measure: '68ch',
  rightWidth: DEFAULT_RIGHT_WIDTH,
};

const PAPER_THEMES: Record<
  WorkbenchPaperTheme,
  {
    bg: string;
    chrome: string;
    text: string;
    muted: string;
    border: string;
    highlightBg: string;
    isDark: boolean;
  }
> = {
  light: {
    bg: '#ffffff',
    chrome: '#f9f9fb',
    text: '#1c1d22',
    muted: '#666b7a',
    border: '#e5e7ef',
    highlightBg: 'rgba(109, 92, 231, 0.14)',
    isDark: false,
  },
  sepia: {
    bg: '#f6efe2',
    chrome: '#efe6d5',
    text: '#2e261c',
    muted: '#6e604f',
    border: '#e2d5be',
    highlightBg: 'rgba(180, 122, 46, 0.2)',
    isDark: false,
  },
  sage: {
    bg: '#edf4ee',
    chrome: '#e3ede5',
    text: '#1d2b22',
    muted: '#516658',
    border: '#d2e0d5',
    highlightBg: 'rgba(15, 118, 110, 0.18)',
    isDark: false,
  },
  dark: {
    bg: '#15161a',
    chrome: '#1c1d22',
    text: '#e6e7ee',
    muted: '#9a9fb2',
    border: '#2a2c35',
    highlightBg: 'rgba(139, 124, 246, 0.26)',
    isDark: true,
  },
};

function readSavedPrefs(): WorkbenchPrefs {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<WorkbenchPrefs>;
    return {
      theme:
        parsed.theme && parsed.theme in PAPER_THEMES
          ? parsed.theme
          : DEFAULT_PREFS.theme,
      fontSize:
        typeof parsed.fontSize === 'number' &&
        parsed.fontSize >= 15 &&
        parsed.fontSize <= 24
          ? parsed.fontSize
          : DEFAULT_PREFS.fontSize,
      fontFamily:
        parsed.fontFamily === 'sans' || parsed.fontFamily === 'serif'
          ? parsed.fontFamily
          : DEFAULT_PREFS.fontFamily,
      measure:
        parsed.measure === '58ch' ||
        parsed.measure === '68ch' ||
        parsed.measure === '80ch'
          ? parsed.measure
          : DEFAULT_PREFS.measure,
      rightWidth:
        typeof parsed.rightWidth === 'number' &&
        parsed.rightWidth >= MIN_RIGHT_WIDTH &&
        parsed.rightWidth <= MAX_RIGHT_WIDTH
          ? parsed.rightWidth
          : DEFAULT_RIGHT_WIDTH,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function EpubWorkbench({
  locale,
  books,
  activeBook,
  chapterIndex,
  highlightedParaId,
  activeWord,
  activeContext,
  drawerTab,
  analysisSentence,
  analysisText,
  analysisLoading,
  analysisError,
  extensionState,
  extensionChecked,
  savingRecord,
  savedKeys,
  notes,
  initialProgress,
  onClose,
  onSelectBook,
  onRemoveBook,
  onSelectChapter,
  onProgressChange,
  onImportFiles,
  onDoubleClickParagraph,
  onSelectSentenceLookup,
  onRunAnalysis,
  onSaveWord,
  onSaveSentence,
  onSaveQuoteSnippet,
  onDrawerTabChange,
  onJumpToNote,
}: {
  locale: string;
  books: LocalEpubBook[];
  activeBook: LocalEpubBook;
  chapterIndex: number;
  highlightedParaId: string | null;
  activeWord: string;
  activeContext: ActiveEpubContext;
  drawerTab: 'dictionary' | 'analysis' | 'notes';
  analysisSentence: string;
  analysisText: string;
  analysisLoading: boolean;
  analysisError: string;
  extensionState: ToolDictionaryState | null;
  extensionChecked: boolean;
  savingRecord: boolean;
  savedKeys: Set<string>;
  notes: EpubSessionNote[];
  initialProgress?: EpubReadingProgress | null;
  onClose: () => void;
  onSelectBook: (book: LocalEpubBook) => void;
  onRemoveBook: (hash: string) => void;
  onSelectChapter: (index: number) => void;
  onProgressChange: (bookHash: string, progress: EpubReadingProgress) => void;
  onImportFiles: (files: FileList | null) => void;
  onDoubleClickParagraph: (
    para: LocalEpubBook['chapters'][number]['paragraphs'][number],
    paraIndex: number,
    selectedText: string
  ) => void;
  onSelectSentenceLookup: (word: string, ctx: ActiveEpubContext) => void;
  onRunAnalysis: (sentence: string, ctx: ActiveEpubContext) => void;
  onSaveWord: (summary: DictionaryLookupSummary) => void;
  onSaveSentence: () => void;
  onSaveQuoteSnippet: (sentence: string, ctx: ActiveEpubContext) => void;
  onDrawerTabChange: (tab: 'dictionary' | 'analysis' | 'notes') => void;
  onJumpToNote: (note: EpubSessionNote) => void;
}) {
  const [prefs, setPrefs] = useState<WorkbenchPrefs>(readSavedPrefs);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [leftOpen, setLeftOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [rightOpen, setRightOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [zenMode, setZenMode] = useState(false);
  const [leftTab, setLeftTab] = useState<'toc' | 'shelf'>('toc');
  const [typoOpen, setTypoOpen] = useState(false);
  const [tipDismissed, setTipDismissed] = useState(false);
  const [selectionBar, setSelectionBar] = useState<{
    text: string;
    context: ActiveEpubContext;
    x: number;
    y: number;
  } | null>(null);
  const [isResizingRight, setIsResizingRight] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const readerScrollRef = useRef<HTMLDivElement>(null);
  const typoPopoverRef = useRef<HTMLDivElement>(null);
  const typoTriggerRef = useRef<HTMLButtonElement>(null);
  const scrollSaveTimerRef = useRef<number | null>(null);
  const suppressScrollSaveRef = useRef(false);
  const latestProgressRef = useRef<{
    bookHash: string;
    chapterIndex: number;
  }>({ bookHash: activeBook.hash, chapterIndex });
  latestProgressRef.current = { bookHash: activeBook.hash, chapterIndex };

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const activeChapter =
    activeBook.chapters[chapterIndex] ?? activeBook.chapters[0]!;
  const palette = PAPER_THEMES[prefs.theme];
  const bookNotes = notes.filter((n) => n.bookHash === activeBook.hash);

  // Persist typography preferences
  useEffect(() => {
    try {
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage errors
    }
  }, [prefs]);

  // Lock background page scroll while workbench is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Restore saved scroll position when opening a book/chapter, or scroll to top on new chapter
  useEffect(() => {
    if (highlightedParaId) return;
    const container = readerScrollRef.current;
    if (!container) return;

    const shouldRestore =
      initialProgress &&
      initialProgress.chapterIndex === chapterIndex &&
      (initialProgress.scrollRatio > 0 || initialProgress.scrollTop > 0);

    suppressScrollSaveRef.current = true;
    const rafId = window.requestAnimationFrame(() => {
      if (shouldRestore && initialProgress) {
        const maxScroll = Math.max(
          0,
          container.scrollHeight - container.clientHeight
        );
        const targetTop =
          maxScroll > 0 && initialProgress.scrollRatio > 0
            ? Math.round(initialProgress.scrollRatio * maxScroll)
            : initialProgress.scrollTop;
        container.scrollTo({ top: targetTop });
      } else {
        container.scrollTo({ top: 0 });
      }
      window.setTimeout(() => {
        suppressScrollSaveRef.current = false;
      }, 80);
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [chapterIndex, activeBook.hash]);

  function captureCurrentScrollProgress() {
    const container = readerScrollRef.current;
    if (!container) return;
    const { bookHash, chapterIndex: chIdx } = latestProgressRef.current;
    const scrollTop = Math.round(container.scrollTop);
    const maxScroll = Math.max(
      0,
      container.scrollHeight - container.clientHeight
    );
    const scrollRatio =
      maxScroll > 0 ? Math.min(1, Math.max(0, scrollTop / maxScroll)) : 0;

    let topParaId: string | undefined;
    const containerTop = container.getBoundingClientRect().top;
    const paras = container.querySelectorAll<HTMLElement>('[data-epub-para]');
    for (const el of paras) {
      if (el.getBoundingClientRect().bottom > containerTop + 24) {
        topParaId = el.dataset.epubPara;
        break;
      }
    }

    onProgressChange(bookHash, {
      chapterIndex: chIdx,
      scrollTop,
      scrollRatio,
      paraId: topParaId,
      updatedAt: Date.now(),
    });
  }

  function handleReaderScroll() {
    if (suppressScrollSaveRef.current) return;
    if (scrollSaveTimerRef.current) {
      window.clearTimeout(scrollSaveTimerRef.current);
    }
    scrollSaveTimerRef.current = window.setTimeout(() => {
      scrollSaveTimerRef.current = null;
      captureCurrentScrollProgress();
    }, 180);
  }

  // Flush reading progress on unmount
  useEffect(() => {
    return () => {
      if (scrollSaveTimerRef.current) {
        window.clearTimeout(scrollSaveTimerRef.current);
      }
      captureCurrentScrollProgress();
    };
  }, []);

  function startRightResize(event: React.PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = prefs.rightWidth;
    setIsResizingRight(true);

    function onMove(moveEvent: PointerEvent) {
      const maxAllowed = Math.min(
        MAX_RIGHT_WIDTH,
        Math.max(MIN_RIGHT_WIDTH, window.innerWidth - 420)
      );
      const nextWidth = Math.round(
        Math.min(
          maxAllowed,
          Math.max(MIN_RIGHT_WIDTH, startWidth + (startX - moveEvent.clientX))
        )
      );
      setPrefs((prev) =>
        prev.rightWidth === nextWidth ? prev : { ...prev, rightWidth: nextWidth }
      );
    }

    function onEnd() {
      setIsResizingRight(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  }

  // Close typography popover on outside click
  useEffect(() => {
    if (!typoOpen) return;
    function onDocClick(event: MouseEvent) {
      const target = event.target as Node;
      if (
        typoPopoverRef.current?.contains(target) ||
        typoTriggerRef.current?.contains(target)
      ) {
        return;
      }
      setTypoOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [typoOpen]);

  // Keyboard shortcuts
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === 'Escape') {
        if (typoOpen) {
          setTypoOpen(false);
        } else if (selectionBar) {
          setSelectionBar(null);
        } else {
          onClose();
        }
      } else if (event.key === '[') {
        setZenMode(false);
        setLeftOpen((prev) => !prev);
      } else if (event.key === ']') {
        setZenMode(false);
        setRightOpen((prev) => !prev);
      } else if (
        event.key.toLowerCase() === 'z' &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey
      ) {
        setZenMode((prev) => !prev);
      } else if (event.key === 'ArrowLeft' && chapterIndex > 0) {
        onSelectChapter(chapterIndex - 1);
      } else if (
        event.key === 'ArrowRight' &&
        chapterIndex < activeBook.chapters.length - 1
      ) {
        onSelectChapter(chapterIndex + 1);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    typoOpen,
    selectionBar,
    chapterIndex,
    activeBook.chapters.length,
    onClose,
    onSelectChapter,
  ]);

  function handleMouseUp(
    para: LocalEpubBook['chapters'][number]['paragraphs'][number],
    paraIndex: number
  ) {
    window.setTimeout(() => {
      const sel = window.getSelection();
      const text = sel?.toString().trim() ?? '';
      if (
        text.length < 6 ||
        text.length > MAX_SELECTION_POPUP_LENGTH ||
        !text.includes(' ') ||
        !sel?.rangeCount
      ) {
        setSelectionBar(null);
        return;
      }
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      setSelectionBar({
        text,
        context: {
          sentence: text,
          paragraph: para.text,
          cfi: para.cfi,
          paraIndex,
        },
        x: Math.max(
          160,
          Math.min(rect.left + rect.width / 2, window.innerWidth - 170)
        ),
        y: Math.max(66, rect.top - 10),
      });
    }, 15);
  }

  const showLeft = leftOpen && !zenMode;
  const showRight = rightOpen && !zenMode;
  const progressPct = Math.round(
    ((chapterIndex + 1) / Math.max(1, activeBook.chapters.length)) * 100
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={m['tubitle.tools.epub.heading']()}
      className="fixed inset-0 z-50 flex flex-col"
      style={{ backgroundColor: palette.bg, color: palette.text }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".epub,application/epub+zip"
        className="hidden"
        onChange={(e) => {
          onImportFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Top Chrome Bar (52px) */}
      <header
        className={`flex h-[52px] shrink-0 items-center justify-between gap-3 border-b px-3.5 transition-opacity duration-200 ${
          zenMode ? 'opacity-25 hover:opacity-100' : 'opacity-100'
        }`}
        style={{
          backgroundColor: palette.chrome,
          borderColor: palette.border,
          color: palette.text,
        }}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8.5 items-center gap-1 rounded-lg px-2.5 text-[13px] font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            title="Esc"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
            <span>{m['tubitle.tools.epub.wbBack']()}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setZenMode(false);
              setLeftOpen((v) => {
                const next = !v;
                if (next && !isDesktop) setRightOpen(false);
                return next;
              });
            }}
            className={`inline-flex h-8.5 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-medium transition-colors ${
              showLeft
                ? 'border-primary/35 bg-primary/12 text-primary'
                : 'border-transparent hover:bg-black/5 dark:hover:bg-white/10'
            }`}
            title="["
          >
            <PanelLeft className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">
              {m['tubitle.tools.epub.wbToc']()}
            </span>
          </button>

          <span className="hidden items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 md:inline-flex dark:text-emerald-300">
            <Lock className="size-3" aria-hidden="true" />
            {m['tubitle.tools.epub.wbPrivacyShort']()}
          </span>
        </div>

        <div
          className="hidden min-w-0 items-center gap-2 text-[13px] lg:flex"
          style={{ color: palette.muted }}
        >
          <span
            className="max-w-[240px] truncate font-semibold"
            style={{ color: palette.text }}
          >
            {activeBook.title}
          </span>
          <span className="opacity-40">/</span>
          <span className="max-w-[240px] truncate">{activeChapter.title}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-8.5 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10"
          >
            <Upload className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">
              {m['tubitle.tools.epub.wbImportShort']()}
            </span>
          </button>

          <button
            ref={typoTriggerRef}
            type="button"
            onClick={() => setTypoOpen((v) => !v)}
            className={`inline-flex h-8.5 items-center justify-center rounded-lg border px-2.5 font-serif text-sm font-bold transition-colors ${
              typoOpen
                ? 'border-primary/35 bg-primary/12 text-primary'
                : 'border-transparent hover:bg-black/5 dark:hover:bg-white/10'
            }`}
            aria-label={m['tubitle.tools.epub.themeLabel']()}
            aria-expanded={typoOpen}
          >
            Aa
          </button>

          <button
            type="button"
            onClick={() => setZenMode((v) => !v)}
            className={`inline-flex h-8.5 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-medium transition-colors ${
              zenMode
                ? 'border-primary/35 bg-primary/12 text-primary'
                : 'border-transparent hover:bg-black/5 dark:hover:bg-white/10'
            }`}
            title="Z"
          >
            <Maximize2 className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">
              {m['tubitle.tools.epub.wbZen']()}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setZenMode(false);
              setRightOpen((v) => {
                const next = !v;
                if (next && !isDesktop) setLeftOpen(false);
                return next;
              });
            }}
            className={`inline-flex h-8.5 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-medium transition-colors ${
              showRight
                ? 'border-primary/35 bg-primary/12 text-primary'
                : 'border-transparent hover:bg-black/5 dark:hover:bg-white/10'
            }`}
            title="]"
          >
            <PanelRight className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">
              {m['tubitle.tools.epub.wbCompanion']()}
            </span>
          </button>
        </div>
      </header>

      {/* Typography & Theme Popover */}
      {typoOpen && (
        <div
          ref={typoPopoverRef}
          className="absolute top-[58px] right-4 z-40 w-[296px] rounded-2xl border p-4 shadow-2xl"
          style={{
            backgroundColor: palette.bg,
            borderColor: palette.border,
            color: palette.text,
          }}
        >
          <div className="mb-3.5">
            <div
              className="mb-2 text-[11.5px] font-semibold"
              style={{ color: palette.muted }}
            >
              {m['tubitle.tools.epub.themeLabel']()}
            </div>
            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  {
                    id: 'light',
                    label: m['tubitle.tools.epub.themeLight'](),
                    bg: '#ffffff',
                    fg: '#18181f',
                    ring: '#e2e4ec',
                  },
                  {
                    id: 'sepia',
                    label: m['tubitle.tools.epub.themeSepia'](),
                    bg: '#f6efe2',
                    fg: '#2e261c',
                    ring: '#dfd1b8',
                  },
                  {
                    id: 'sage',
                    label: m['tubitle.tools.epub.wbThemeSage'](),
                    bg: '#edf4ee',
                    fg: '#1d2b22',
                    ring: '#cde0d1',
                  },
                  {
                    id: 'dark',
                    label: m['tubitle.tools.epub.themeDark'](),
                    bg: '#15161a',
                    fg: '#e6e7ee',
                    ring: '#323542',
                  },
                ] as const
              ).map((sw) => (
                <button
                  key={sw.id}
                  type="button"
                  onClick={() => setPrefs((p) => ({ ...p, theme: sw.id }))}
                  className={`flex h-11 items-center justify-center rounded-xl border-2 text-[11px] font-semibold transition-colors ${
                    prefs.theme === sw.id
                      ? 'border-primary'
                      : 'border-transparent'
                  }`}
                  style={{
                    backgroundColor: sw.bg,
                    color: sw.fg,
                    boxShadow: `inset 0 0 0 1px ${sw.ring}`,
                  }}
                >
                  {sw.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mb-3.5">
            <div
              className="mb-1.5 flex items-center justify-between text-[11.5px] font-semibold"
              style={{ color: palette.muted }}
            >
              <span>{m['tubitle.tools.epub.wbFontSize']()}</span>
              <span>{prefs.fontSize}px</span>
            </div>
            <input
              type="range"
              min={15}
              max={24}
              value={prefs.fontSize}
              onChange={(e) =>
                setPrefs((p) => ({ ...p, fontSize: Number(e.target.value) }))
              }
              className="w-full accent-primary"
            />
          </div>

          <div className="mb-3.5">
            <div
              className="mb-2 text-[11.5px] font-semibold"
              style={{ color: palette.muted }}
            >
              {m['tubitle.tools.epub.wbFontFamily']()}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  {
                    id: 'serif',
                    label: m['tubitle.tools.epub.wbFontSerif'](),
                    cls: 'font-serif',
                  },
                  {
                    id: 'sans',
                    label: m['tubitle.tools.epub.wbFontSans'](),
                    cls: 'font-sans',
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setPrefs((p) => ({ ...p, fontFamily: opt.id }))
                  }
                  className={`h-8 rounded-lg border text-xs font-medium transition-colors ${opt.cls} ${
                    prefs.fontFamily === opt.id
                      ? 'border-primary bg-primary/10 font-semibold text-primary'
                      : ''
                  }`}
                  style={
                    prefs.fontFamily === opt.id
                      ? undefined
                      : {
                          borderColor: palette.border,
                          backgroundColor: palette.chrome,
                        }
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div
              className="mb-2 text-[11.5px] font-semibold"
              style={{ color: palette.muted }}
            >
              {m['tubitle.tools.epub.wbMeasure']()}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  {
                    id: '58ch',
                    label: m['tubitle.tools.epub.wbMeasureCompact'](),
                  },
                  {
                    id: '68ch',
                    label: m['tubitle.tools.epub.wbMeasureComfort'](),
                  },
                  {
                    id: '80ch',
                    label: m['tubitle.tools.epub.wbMeasureWide'](),
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPrefs((p) => ({ ...p, measure: opt.id }))}
                  className={`h-8 rounded-lg border text-xs font-medium transition-colors ${
                    prefs.measure === opt.id
                      ? 'border-primary bg-primary/10 font-semibold text-primary'
                      : ''
                  }`}
                  style={
                    prefs.measure === opt.id
                      ? undefined
                      : {
                          borderColor: palette.border,
                          backgroundColor: palette.chrome,
                        }
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Main 3-Pane Body */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Left Drawer: TOC & Local Bookshelf */}
        <aside
          className={`absolute inset-y-0 left-0 z-30 flex w-[272px] shrink-0 flex-col border-r shadow-xl transition-transform duration-200 lg:static lg:shadow-none ${
            showLeft
              ? 'translate-x-0'
              : '-translate-x-full lg:hidden'
          }`}
          style={{
            backgroundColor: palette.chrome,
            borderColor: palette.border,
            color: palette.text,
          }}
        >
          <div
            className="grid grid-cols-2 gap-1 border-b p-2.5"
            style={{ borderColor: palette.border }}
          >
            <button
              type="button"
              onClick={() => setLeftTab('toc')}
              className={`h-8 rounded-lg text-xs font-semibold transition-colors ${
                leftTab === 'toc' ? 'shadow-xs' : 'opacity-70 hover:opacity-100'
              }`}
              style={
                leftTab === 'toc'
                  ? { backgroundColor: palette.bg, color: palette.text }
                  : undefined
              }
            >
              {m['tubitle.tools.epub.chapters']()}
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('shelf')}
              className={`h-8 rounded-lg text-xs font-semibold transition-colors ${
                leftTab === 'shelf'
                  ? 'shadow-xs'
                  : 'opacity-70 hover:opacity-100'
              }`}
              style={
                leftTab === 'shelf'
                  ? { backgroundColor: palette.bg, color: palette.text }
                  : undefined
              }
            >
              {m['tubitle.tools.epub.bookshelf']()}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3">
            {leftTab === 'toc' ? (
              <ul className="space-y-1">
                {activeBook.chapters.map((ch, idx) => {
                  const isActive = idx === chapterIndex;
                  return (
                    <li key={`${activeBook.hash}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => onSelectChapter(idx)}
                        className={`w-full rounded-xl px-3 py-2.5 text-left text-[13px] transition-colors ${
                          isActive
                            ? 'bg-primary/12 font-semibold text-primary'
                            : 'hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                      >
                        <div className="line-clamp-2 leading-snug">
                          {ch.title}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="space-y-2">
                {books.map((book) => {
                  const isActive = book.hash === activeBook.hash;
                  return (
                    <div
                      key={book.hash}
                      className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 transition-colors ${
                        isActive ? 'border-primary' : ''
                      }`}
                      style={{
                        backgroundColor: palette.bg,
                        borderColor: isActive ? undefined : palette.border,
                      }}
                    >
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        onClick={() => {
                          onSelectBook(book);
                          setLeftTab('toc');
                        }}
                      >
                        {book.coverDataUrl && (
                          <img
                            src={book.coverDataUrl}
                            alt={book.title}
                            className="h-11 w-8 shrink-0 rounded border border-black/10 object-cover"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-semibold">
                            {book.title}
                          </div>
                          <div
                            className="mt-0.5 text-[11px]"
                            style={{ color: palette.muted }}
                          >
                            {book.isSample
                              ? m['tubitle.tools.epub.sampleBadge']()
                              : m['tubitle.tools.epub.localBadge']()}{' '}
                            ·{' '}
                            {m['tubitle.tools.epub.wbChapterCount']({
                              count: String(book.chapters.length),
                            })}
                          </div>
                        </div>
                      </button>
                      {!book.isSample && (
                        <button
                          type="button"
                          aria-label={m['tubitle.tools.epub.removeBook']()}
                          className="rounded-md p-1.5 opacity-60 transition-opacity hover:text-destructive hover:opacity-100"
                          onClick={() => onRemoveBook(book.hash)}
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'copy';
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (e.dataTransfer.files?.length) {
                      onImportFiles(e.dataTransfer.files);
                    }
                  }}
                  className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed px-3 py-3 text-xs font-medium transition-colors hover:border-primary hover:text-primary"
                  style={{
                    borderColor: palette.border,
                    color: palette.muted,
                  }}
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  {m['tubitle.tools.epub.importBtn']()}
                </button>
              </div>
            )}
          </div>
        </aside>

        {/* Center Immersive Reading Canvas */}
        <div
          className="flex min-w-0 flex-1 flex-col"
          style={{ backgroundColor: palette.bg }}
        >
          <div
            ref={readerScrollRef}
            onScroll={handleReaderScroll}
            className="flex-1 overflow-y-auto px-6 pt-10 pb-20 sm:px-10"
          >
            <article
              className="mx-auto"
              style={{ maxWidth: prefs.measure }}
            >
              {!tipDismissed && (
                <div
                  className="mb-7 flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs"
                  style={{
                    backgroundColor: palette.chrome,
                    borderColor: palette.border,
                    color: palette.muted,
                  }}
                >
                  <span>{m['tubitle.tools.epub.dblClickHint']()}</span>
                  <button
                    type="button"
                    onClick={() => setTipDismissed(true)}
                    className="shrink-0 rounded p-0.5 opacity-70 hover:opacity-100"
                    aria-label="Close"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              <div
                className="mb-2 text-[11px] font-semibold tracking-widest uppercase"
                style={{ color: palette.muted }}
              >
                {chapterIndex + 1} / {activeBook.chapters.length}
              </div>

              <h1
                className="mb-7 font-serif text-2xl font-semibold leading-snug tracking-tight sm:text-3xl"
                style={{ color: palette.text }}
              >
                {activeChapter.title}
              </h1>

              <div
                className={
                  prefs.fontFamily === 'serif' ? 'font-serif' : 'font-sans'
                }
                style={{
                  fontSize: prefs.fontSize,
                  lineHeight: 1.85,
                  color: palette.text,
                }}
              >
                {activeChapter.paragraphs.map((para, pIdx) => {
                  const isFlashed = highlightedParaId === para.id;
                  return (
                    <p
                      key={para.id}
                      data-epub-para={para.id}
                      onDoubleClick={() => {
                        const selected =
                          window.getSelection()?.toString().trim() ?? '';
                        setSelectionBar(null);
                        setZenMode(false);
                        if (!isDesktop) setLeftOpen(false);
                        setRightOpen(true);
                        onDoubleClickParagraph(para, pIdx, selected);
                      }}
                      onMouseUp={() => handleMouseUp(para, pIdx)}
                      className="mb-5 -mx-2 rounded-lg px-2 py-1 transition-colors duration-200"
                      style={{
                        backgroundColor: isFlashed
                          ? palette.highlightBg
                          : undefined,
                      }}
                    >
                      {para.text}
                    </p>
                  );
                })}
              </div>
            </article>
          </div>

          {/* Bottom Chapter Bar */}
          <footer
            className="flex h-11 shrink-0 items-center justify-between gap-4 border-t px-4 text-xs"
            style={{
              backgroundColor: palette.chrome,
              borderColor: palette.border,
              color: palette.muted,
            }}
          >
            <button
              type="button"
              disabled={chapterIndex <= 0}
              onClick={() => onSelectChapter(Math.max(0, chapterIndex - 1))}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors hover:bg-black/5 disabled:opacity-35 dark:hover:bg-white/10"
              style={{ color: palette.text }}
            >
              <ChevronLeft className="size-3.5" aria-hidden="true" />
              {m['tubitle.tools.epub.prevChapter']()}
            </button>

            <div className="flex max-w-xs flex-1 items-center gap-2.5">
              <span>
                {chapterIndex + 1} / {activeBook.chapters.length}
              </span>
              <div
                className="h-1 flex-1 overflow-hidden rounded-full"
                style={{ backgroundColor: palette.border }}
              >
                <div
                  className="h-full rounded-full bg-primary transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <span>{progressPct}%</span>
            </div>

            <button
              type="button"
              disabled={chapterIndex >= activeBook.chapters.length - 1}
              onClick={() =>
                onSelectChapter(
                  Math.min(activeBook.chapters.length - 1, chapterIndex + 1)
                )
              }
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors hover:bg-black/5 disabled:opacity-35 dark:hover:bg-white/10"
              style={{ color: palette.text }}
            >
              {m['tubitle.tools.epub.nextChapter']()}
              <ChevronRight className="size-3.5" aria-hidden="true" />
            </button>
          </footer>
        </div>

        {/* Right Study Companion Drawer (resizable on desktop) */}
        <aside
          className={`absolute inset-y-0 right-0 z-30 flex w-[360px] max-w-[92vw] shrink-0 flex-col border-l bg-background text-foreground shadow-xl transition-transform duration-200 lg:relative lg:max-w-none lg:shadow-none ${
            showRight
              ? 'translate-x-0'
              : 'translate-x-full lg:hidden'
          }`}
          style={{
            borderColor: palette.border,
            width: isDesktop ? prefs.rightWidth : undefined,
          }}
        >
          {/* Left-edge drag handle for resizing Study Companion width */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={m['tubitle.tools.epub.wbCompanion']()}
            aria-valuemin={MIN_RIGHT_WIDTH}
            aria-valuemax={MAX_RIGHT_WIDTH}
            aria-valuenow={prefs.rightWidth}
            tabIndex={0}
            onPointerDown={startRightResize}
            onDoubleClick={() =>
              setPrefs((prev) => ({ ...prev, rightWidth: DEFAULT_RIGHT_WIDTH }))
            }
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') {
                e.preventDefault();
                setPrefs((p) => ({
                  ...p,
                  rightWidth: Math.min(MAX_RIGHT_WIDTH, p.rightWidth + 24),
                }));
              } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                setPrefs((p) => ({
                  ...p,
                  rightWidth: Math.max(MIN_RIGHT_WIDTH, p.rightWidth - 24),
                }));
              }
            }}
            className={`group absolute inset-y-0 -left-1.5 z-40 hidden w-3 cursor-col-resize items-center justify-center lg:flex ${
              isResizingRight ? 'bg-primary/15' : 'hover:bg-primary/10'
            }`}
          >
            <span
              className={`h-10 w-1 rounded-full transition-colors ${
                isResizingRight
                  ? 'bg-primary'
                  : 'bg-border group-hover:bg-primary/70'
              }`}
            />
          </div>
          <div className="grid grid-cols-3 gap-1 border-b border-border bg-muted/40 p-2">
            <button
              type="button"
              onClick={() => onDrawerTabChange('dictionary')}
              className={`h-8 rounded-lg text-xs font-semibold transition-colors ${
                drawerTab === 'dictionary'
                  ? 'bg-background text-primary shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {m['tubitle.tools.epub.lookupWord']()}
            </button>
            <button
              type="button"
              onClick={() => onDrawerTabChange('analysis')}
              className={`h-8 rounded-lg text-xs font-semibold transition-colors ${
                drawerTab === 'analysis'
                  ? 'bg-background text-primary shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {m['tubitle.tools.epub.tabAnalysis']()}
            </button>
            <button
              type="button"
              onClick={() => onDrawerTabChange('notes')}
              className={`h-8 rounded-lg text-xs font-semibold transition-colors ${
                drawerTab === 'notes'
                  ? 'bg-background text-primary shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {m['tubitle.tools.epub.wbTabNotes']()}
              {bookNotes.length > 0 && (
                <span className="ml-1 opacity-70">({bookNotes.length})</span>
              )}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {drawerTab === 'dictionary' ? (
              !activeWord.trim() ? (
                <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs leading-relaxed text-muted-foreground">
                  <Search
                    className="mx-auto mb-2 size-5 text-primary/70"
                    aria-hidden="true"
                  />
                  <p>{m['tubitle.tools.epub.dblClickHint']()}</p>
                </div>
              ) : (
                <ToolDictionaryPanel
                  word={activeWord}
                  locale={locale}
                  extensionState={extensionState}
                  extensionChecked={extensionChecked}
                  onSave={onSaveWord}
                  saved={savedKeys.has(`word:${activeWord.toLowerCase()}`)}
                  saving={savingRecord}
                  contextSentence={activeContext.sentence}
                  compact
                  showOfflineGuidance
                />
              )
            ) : drawerTab === 'analysis' ? (
              <div className="space-y-3">
                {!analysisSentence ? (
                  <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                    <Sparkles
                      className="mx-auto mb-2 size-5 text-primary"
                      aria-hidden="true"
                    />
                    <p>{m['tubitle.tools.epub.dblClickHint']()}</p>
                    {activeContext.sentence && (
                      <Button
                        type="button"
                        size="xs"
                        variant="secondary"
                        className="mt-3"
                        onClick={() =>
                          onRunAnalysis(activeContext.sentence, activeContext)
                        }
                      >
                        {m['tubitle.tools.epub.analyzeSelected']()}
                      </Button>
                    )}
                  </div>
                ) : (
                  <>
                    <blockquote
                      className="rounded-lg border-l-2 border-primary bg-muted/50 px-3 py-2 font-serif text-sm text-foreground"
                      dir="auto"
                    >
                      {analysisSentence}
                    </blockquote>
                    {analysisLoading && (
                      <p className="text-xs text-muted-foreground">
                        {m['tubitle.tools.epub.analyzing']()}
                      </p>
                    )}
                    {analysisError && (
                      <p className="rounded-lg bg-destructive/10 p-3 text-xs text-destructive">
                        {analysisError}
                      </p>
                    )}
                    {analysisText && (
                      <div className="whitespace-pre-wrap rounded-xl border border-border bg-muted/30 p-3.5 text-sm leading-relaxed text-foreground">
                        {localizeAnalysisHeadings(analysisText, {
                          翻译: m['tubitle.library.analysis.translation'](),
                          结构: m['tubitle.library.analysis.structure'](),
                          词汇: m['tubitle.library.analysis.vocabulary'](),
                          短语: m['tubitle.library.analysis.phrases'](),
                          语境背景: m['tubitle.library.analysis.context'](),
                        })}
                      </div>
                    )}
                    {analysisText && !analysisLoading && (
                      <Button
                        type="button"
                        size="sm"
                        className="w-full"
                        disabled={savingRecord}
                        onClick={onSaveSentence}
                      >
                        <Bookmark className="size-4" aria-hidden="true" />
                        {savedKeys.has(`sent:${analysisSentence}`)
                          ? m['tubitle.tools.dict.savedToLibrary']()
                          : m['tubitle.tools.epub.saveAnalysisBtn']()}
                      </Button>
                    )}
                  </>
                )}
              </div>
            ) : bookNotes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs leading-relaxed text-muted-foreground">
                <Bookmark
                  className="mx-auto mb-2 size-5 text-primary/70"
                  aria-hidden="true"
                />
                <p>{m['tubitle.tools.epub.wbNotesEmpty']()}</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {bookNotes.map((note) => (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => onJumpToNote(note)}
                    className="w-full rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-primary"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {note.title}
                      </span>
                      <span className="shrink-0 text-[11px] text-primary">
                        {note.chapterLabel} →
                      </span>
                    </div>
                    {note.meaning && (
                      <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {note.meaning}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Transparent capture shield while resizing so iframes don't swallow pointermove */}
      {isResizingRight && (
        <div className="fixed inset-0 z-50 cursor-col-resize select-none" />
      )}

      {/* Floating Selection Action Pill */}
      {selectionBar && (() => {
        const isTooLong =
          selectionBar.text.length > SOFT_ANALYSIS_SELECTION_LIMIT;
        return (
          <div
            className="fixed z-50 flex -translate-x-1/2 -translate-y-full items-center gap-1 rounded-xl border border-white/10 bg-zinc-900 p-1.5 text-white shadow-2xl"
            style={{ left: selectionBar.x, top: selectionBar.y }}
          >
            {isTooLong && (
              <span className="px-2 text-[11px] whitespace-nowrap text-amber-300">
                {m['tubitle.tools.epub.selectionTooLong']({
                  count: String(selectionBar.text.length),
                })}
              </span>
            )}
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-primary-foreground hover:bg-primary/90"
              onClick={() => {
                const target = selectionBar;
                const sentenceToAnalyze = isTooLong
                  ? truncateToFirstTwoSentences(target.text)
                  : target.text;
                setSelectionBar(null);
                setZenMode(false);
                setRightOpen(true);
                onRunAnalysis(sentenceToAnalyze, {
                  ...target.context,
                  sentence: sentenceToAnalyze,
                });
              }}
            >
              <Sparkles className="size-3.5" aria-hidden="true" />
              {isTooLong
                ? m['tubitle.tools.epub.analyzeFirstTwo']()
                : m['tubitle.tools.epub.analyzeSelected']()}
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap hover:bg-white/15"
              onClick={() => {
                const firstWord =
                  selectionBar.text
                    .split(/\s+/)[0]
                    ?.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}'-]+$/gu, '') || '';
                if (firstWord) {
                  setZenMode(false);
                  setRightOpen(true);
                  onSelectSentenceLookup(firstWord, selectionBar.context);
                }
                setSelectionBar(null);
              }}
            >
              <Search className="size-3.5" aria-hidden="true" />
              {m['tubitle.tools.epub.lookupWord']()}
            </button>
            {!isTooLong && (
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap hover:bg-white/15"
                onClick={() => {
                  const target = selectionBar;
                  setSelectionBar(null);
                  onSaveQuoteSnippet(target.text, target.context);
                }}
              >
                <Bookmark className="size-3.5" aria-hidden="true" />
                {m['tubitle.tools.epub.wbSaveSnippet']()}
              </button>
            )}
          </div>
        );
      })()}
    </div>
  );
}
