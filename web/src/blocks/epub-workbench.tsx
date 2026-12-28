import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  Lock,
  LogIn,
  LogOut,
  Maximize2,
  PanelLeft,
  PanelRight,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

import type { ToolDictionaryState } from '../../../extension/src/shared/review-messages';
import { signOut } from '@/core/auth/client';
import { Link } from '@/core/i18n/navigation';
import { localizeAnalysisHeadings } from '@/lib/analysis-headings';
import {
  MAX_SELECTION_POPUP_LENGTH,
  SOFT_ANALYSIS_SELECTION_LIMIT,
  truncateToFirstTwoSentences,
} from '@/lib/analysis-prompt';
import {
  buildParagraphSegments,
  EPUB_HIGHLIGHT_COLORS,
  exportBookAnnotationsMarkdown,
  getSelectionOffsetsInParagraph,
  type EpubAnnotation,
  type EpubHighlightColor,
  type EpubHistoryEntry,
} from '@/lib/epub-annotations';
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

const HIGHLIGHT_DOT_BG: Record<EpubHighlightColor, string> = {
  yellow: '#eab308',
  green: '#22c55e',
  blue: '#3b82f6',
  pink: '#ec4899',
};

function formatHistoryDayGroup(ts: number, locale: string): string {
  const date = new Date(ts);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diff = Math.round((today - target) / 86400000);
  if (diff === 0) return m['tubitle.tools.epub.today']();
  if (diff === 1) return m['tubitle.tools.epub.yesterday']();
  return new Intl.DateTimeFormat(locale || 'en', {
    month: 'short',
    day: 'numeric',
  }).format(date);
}

function formatClockTime(ts: number, locale: string): string {
  return new Intl.DateTimeFormat(locale || 'en', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ts));
}

export function EpubWorkbench({
  locale,
  user,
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
  annotations,
  historyEntries,
  initialProgress,
  onClose,
  onSelectBook,
  onRemoveBook,
  onSelectChapter,
  onProgressChange,
  onImportFiles,
  onDoubleClickParagraph,
  onRunAnalysis,
  onSaveWord,
  onSaveSentence,
  onCreateAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onDrawerTabChange,
  onJumpToLocation,
  onOpenHistoryEntry,
}: {
  locale: string;
  user?: {
    name?: string | null;
    email?: string | null;
    image?: string | null;
  } | null;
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
  annotations: EpubAnnotation[];
  historyEntries: EpubHistoryEntry[];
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
    selectedText: string,
    offsets?: { startOffset: number; endOffset: number }
  ) => void;
  onRunAnalysis: (
    sentence: string,
    ctx: ActiveEpubContext,
    offsets?: { paraId: string; startOffset: number; endOffset: number }
  ) => void;
  onSaveWord: (summary: DictionaryLookupSummary) => void;
  onSaveSentence: () => void;
  onCreateAnnotation: (input: {
    paraId: string;
    cfi: string;
    startOffset: number;
    endOffset: number;
    quote: string;
    color: EpubHighlightColor;
    note: string;
  }) => void;
  onUpdateAnnotation: (
    id: string,
    patch: { color?: EpubHighlightColor; note?: string }
  ) => void;
  onDeleteAnnotation: (id: string) => void;
  onDrawerTabChange: (tab: 'dictionary' | 'analysis' | 'notes') => void;
  onJumpToLocation: (loc: {
    bookHash: string;
    chapterIndex: number;
    paraId: string;
  }) => void;
  onOpenHistoryEntry: (entry: EpubHistoryEntry) => void;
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
  const [notesSubTab, setNotesSubTab] = useState<'notes' | 'history'>('notes');
  const [colorFilter, setColorFilter] = useState<'all' | EpubHighlightColor>('all');
  const [historyScope, setHistoryScope] = useState<'book' | 'all'>('book');
  const [historyKindFilter, setHistoryKindFilter] = useState<'all' | 'word' | 'sentence'>('all');
  const [typoOpen, setTypoOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [tipDismissed, setTipDismissed] = useState(false);
  const [selectionBar, setSelectionBar] = useState<{
    text: string;
    paraId: string;
    startOffset: number;
    endOffset: number;
    context: ActiveEpubContext;
    x: number;
    y: number;
  } | null>(null);
  const [noteComposer, setNoteComposer] = useState<{
    mode: 'create' | 'edit';
    annotationId?: string;
    paraId: string;
    cfi: string;
    startOffset: number;
    endOffset: number;
    quote: string;
    color: EpubHighlightColor;
    note: string;
    x: number;
    y: number;
  } | null>(null);
  const [isResizingRight, setIsResizingRight] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const readerScrollRef = useRef<HTMLDivElement>(null);
  const typoPopoverRef = useRef<HTMLDivElement>(null);
  const typoTriggerRef = useRef<HTMLButtonElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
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
    event: React.MouseEvent<HTMLParagraphElement>,
    para: LocalEpubBook['chapters'][number]['paragraphs'][number],
    paraIndex: number
  ) {
    const paraEl = event.currentTarget;
    window.setTimeout(() => {
      const sel = window.getSelection();
      const text = sel?.toString().trim() ?? '';
      if (
        text.length < 2 ||
        text.length > MAX_SELECTION_POPUP_LENGTH ||
        !sel?.rangeCount
      ) {
        setSelectionBar(null);
        return;
      }
      const range = sel.getRangeAt(0);
      const offsets = getSelectionOffsetsInParagraph(paraEl, range);
      if (!offsets) {
        setSelectionBar(null);
        return;
      }
      const rect = range.getBoundingClientRect();
      setSelectionBar({
        text,
        paraId: para.id,
        startOffset: offsets.startOffset,
        endOffset: offsets.endOffset,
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

  const bookAnnotations = useMemo(
    () => annotations.filter((a) => a.bookHash === activeBook.hash),
    [annotations, activeBook.hash]
  );

  const chapterMarksByPara = useMemo(() => {
    const annMap = new Map<string, EpubAnnotation[]>();
    const wordMap = new Map<string, EpubHistoryEntry[]>();
    const analysisMap = new Map<string, EpubHistoryEntry[]>();
    for (const a of bookAnnotations) {
      if (a.chapterIndex !== chapterIndex) continue;
      const list = annMap.get(a.paraId) ?? [];
      list.push(a);
      annMap.set(a.paraId, list);
    }
    for (const h of historyEntries) {
      if (h.bookHash !== activeBook.hash || h.chapterIndex !== chapterIndex) {
        continue;
      }
      if (h.kind === 'word') {
        const list = wordMap.get(h.paraId) ?? [];
        list.push(h);
        wordMap.set(h.paraId, list);
      } else {
        const list = analysisMap.get(h.paraId) ?? [];
        list.push(h);
        analysisMap.set(h.paraId, list);
      }
    }
    return { annMap, wordMap, analysisMap };
  }, [bookAnnotations, historyEntries, activeBook.hash, chapterIndex]);

  const filteredAnnotations = useMemo(
    () =>
      colorFilter === 'all'
        ? bookAnnotations
        : bookAnnotations.filter((a) => a.color === colorFilter),
    [bookAnnotations, colorFilter]
  );

  const scopedHistory = useMemo(
    () =>
      historyScope === 'book'
        ? historyEntries.filter((h) => h.bookHash === activeBook.hash)
        : historyEntries,
    [historyEntries, historyScope, activeBook.hash]
  );

  const filteredHistory = useMemo(
    () =>
      historyKindFilter === 'all'
        ? scopedHistory
        : scopedHistory.filter((h) => h.kind === historyKindFilter),
    [scopedHistory, historyKindFilter]
  );

  const groupedHistory = useMemo(() => {
    const groups: Array<{ day: string; items: EpubHistoryEntry[] }> = [];
    for (const item of filteredHistory) {
      const day = formatHistoryDayGroup(item.createdAt, locale);
      const last = groups[groups.length - 1];
      if (last && last.day === day) {
        last.items.push(item);
      } else {
        groups.push({ day, items: [item] });
      }
    }
    return groups;
  }, [filteredHistory, locale]);

  const showLeft = leftOpen && !zenMode;
  const showRight = rightOpen && !zenMode;
  const progressPct = Math.round(
    ((chapterIndex + 1) / Math.max(1, activeBook.chapters.length)) * 100
  );

  useEffect(() => {
    if (!userMenuOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (
        userMenuRef.current &&
        !userMenuRef.current.contains(event.target as Node)
      ) {
        setUserMenuOpen(false);
      }
    }
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [userMenuOpen]);

  const signInHref = `/sign-in?callbackUrl=${encodeURIComponent('/tools/epub-reader')}`;
  const userInitial = (
    user?.name?.trim() ||
    user?.email?.trim() ||
    'U'
  )
    .slice(0, 1)
    .toUpperCase();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={m['tubitle.tools.epub.heading']()}
      data-epub-workbench={prefs.theme}
      className={`fixed inset-0 z-50 flex flex-col ${palette.isDark ? 'dark' : ''}`}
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
          {user ? (
            <div ref={userMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setTypoOpen(false);
                  setUserMenuOpen((v) => !v);
                }}
                title={user.name || user.email || ''}
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                className="inline-flex size-8 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-primary/35 bg-primary/15 text-xs font-bold text-primary transition-opacity hover:opacity-85"
              >
                {user.image ? (
                  <img
                    src={user.image}
                    alt={user.name || user.email || 'Avatar'}
                    className="size-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span>{userInitial}</span>
                )}
              </button>
              {userMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-10 z-50 w-52 overflow-hidden rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl"
                >
                  {(user.name || user.email) && (
                    <div className="mb-1 border-b border-border px-2.5 py-2">
                      {user.name && (
                        <p className="truncate text-xs font-semibold text-foreground">
                          {user.name}
                        </p>
                      )}
                      {user.email && (
                        <p className="truncate text-[11px] text-muted-foreground">
                          {user.email}
                        </p>
                      )}
                    </div>
                  )}
                  <Link
                    role="menuitem"
                    href="/learning-library"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    <BookOpen className="size-3.5 text-primary" aria-hidden="true" />
                    <span>{m['tubitle.nav.library']()}</span>
                  </Link>
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false);
                      void signOut();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10"
                  >
                    <LogOut className="size-3.5" aria-hidden="true" />
                    <span>{m['common.sign.sign_out_title']()}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <Link
              href={signInHref}
              className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-2.5 text-[13px] font-semibold text-primary transition-colors hover:bg-primary/20"
            >
              <LogIn className="size-3.5" aria-hidden="true" />
              <span>{m['common.sign.sign_in_title']()}</span>
            </Link>
          )}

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
                  const segments = buildParagraphSegments(
                    para.text,
                    chapterMarksByPara.annMap.get(para.id) ?? [],
                    chapterMarksByPara.wordMap.get(para.id) ?? [],
                    chapterMarksByPara.analysisMap.get(para.id) ?? []
                  );
                  return (
                    <p
                      key={para.id}
                      data-epub-para={para.id}
                      data-epub-raw-text={para.text}
                      onDoubleClick={(event) => {
                        const sel = window.getSelection();
                        const selected = sel?.toString().trim() ?? '';
                        const offsets =
                          sel && sel.rangeCount > 0
                            ? getSelectionOffsetsInParagraph(
                                event.currentTarget,
                                sel.getRangeAt(0)
                              ) ?? undefined
                            : undefined;
                        setSelectionBar(null);
                        setNoteComposer(null);
                        setZenMode(false);
                        if (!isDesktop) setLeftOpen(false);
                        setRightOpen(true);
                        onDoubleClickParagraph(para, pIdx, selected, offsets);
                      }}
                      onMouseUp={(event) => handleMouseUp(event, para, pIdx)}
                      className="mb-5 -mx-2 rounded-lg px-2 py-1 transition-colors duration-200"
                      style={{
                        backgroundColor: isFlashed
                          ? palette.highlightBg
                          : undefined,
                      }}
                    >
                      {segments.map((seg) => {
                        const classes: string[] = [];
                        if (seg.annotation) {
                          classes.push(`epub-hl-${seg.annotation.color}`);
                        }
                        if (seg.wordMark) classes.push('epub-mark-word');
                        if (seg.analysisMark) classes.push('epub-mark-analysis');
                        if (!classes.length) {
                          return <span key={seg.start}>{seg.text}</span>;
                        }
                        return (
                          <span key={seg.start}>
                            <span
                              className={classes.join(' ')}
                              onClick={(e) => {
                                if (window.getSelection()?.toString().trim()) {
                                  return;
                                }
                                e.stopPropagation();
                                if (seg.wordMark && !seg.annotation) {
                                  setRightOpen(true);
                                  onOpenHistoryEntry(seg.wordMark);
                                  return;
                                }
                                if (seg.annotation) {
                                  const rect =
                                    e.currentTarget.getBoundingClientRect();
                                  setSelectionBar(null);
                                  setNoteComposer({
                                    mode: 'edit',
                                    annotationId: seg.annotation.id,
                                    paraId: seg.annotation.paraId,
                                    cfi: seg.annotation.cfi,
                                    startOffset: seg.annotation.startOffset,
                                    endOffset: seg.annotation.endOffset,
                                    quote: seg.annotation.quote,
                                    color: seg.annotation.color,
                                    note: seg.annotation.note,
                                    x: Math.max(
                                      16,
                                      Math.min(
                                        rect.left,
                                        window.innerWidth - 332
                                      )
                                    ),
                                    y: Math.min(
                                      window.innerHeight - 240,
                                      rect.bottom + 8
                                    ),
                                  });
                                  return;
                                }
                                if (seg.analysisMark) {
                                  setRightOpen(true);
                                  onOpenHistoryEntry(seg.analysisMark);
                                }
                              }}
                            >
                              {seg.text}
                            </span>
                            {seg.showNoteBadge && seg.annotation && (
                              <span
                                data-epub-ui-badge="1"
                                className="epub-inline-note-badge"
                                title={seg.annotation.note}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const rect =
                                    e.currentTarget.getBoundingClientRect();
                                  setSelectionBar(null);
                                  setNoteComposer({
                                    mode: 'edit',
                                    annotationId: seg.annotation!.id,
                                    paraId: seg.annotation!.paraId,
                                    cfi: seg.annotation!.cfi,
                                    startOffset: seg.annotation!.startOffset,
                                    endOffset: seg.annotation!.endOffset,
                                    quote: seg.annotation!.quote,
                                    color: seg.annotation!.color,
                                    note: seg.annotation!.note,
                                    x: Math.max(
                                      16,
                                      Math.min(
                                        rect.left,
                                        window.innerWidth - 332
                                      )
                                    ),
                                    y: Math.min(
                                      window.innerHeight - 240,
                                      rect.bottom + 8
                                    ),
                                  });
                                }}
                              >
                                ✎
                              </span>
                            )}
                            {seg.showAnalysisSparkle && seg.analysisMark && (
                              <span
                                data-epub-ui-badge="1"
                                className="epub-inline-analysis-sparkle"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRightOpen(true);
                                  onOpenHistoryEntry(seg.analysisMark!);
                                }}
                              >
                                ✦
                              </span>
                            )}
                          </span>
                        );
                      })}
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
              className={`h-8 rounded-lg px-1 text-xs font-semibold transition-colors ${
                drawerTab === 'notes'
                  ? 'bg-background text-primary shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {m['tubitle.tools.epub.wbTabNotes']()}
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
                    {analysisError && (() => {
                      const loginTokenRe =
                        /(登录|登入|Sign in|Log in|ログイン|로그인)/i;
                      const hasLoginWord =
                        !user && loginTokenRe.test(analysisError);
                      const parts = hasLoginWord
                        ? analysisError.split(loginTokenRe)
                        : [analysisError];
                      return (
                        <div className="rounded-lg bg-destructive/10 p-3 text-xs leading-relaxed text-destructive">
                          <p>
                            {parts.map((part, idx) =>
                              hasLoginWord && loginTokenRe.test(part) ? (
                                <Link
                                  key={idx}
                                  href={signInHref}
                                  className="font-semibold text-primary underline underline-offset-4 hover:text-primary/80"
                                >
                                  {part}
                                </Link>
                              ) : (
                                <span key={idx}>{part}</span>
                              )
                            )}
                          </p>
                          {!user && !hasLoginWord && (
                            <Link
                              href={signInHref}
                              className="mt-1.5 inline-flex items-center gap-1 font-semibold text-primary underline underline-offset-4 hover:text-primary/80"
                            >
                              {m['common.sign.sign_in_title']()} →
                            </Link>
                          )}
                        </div>
                      );
                    })()}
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
            ) : (
              <div className="space-y-3">
                {/* Notes vs History Sub-Switcher */}
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted/60 p-1">
                  <button
                    type="button"
                    onClick={() => setNotesSubTab('notes')}
                    className={`inline-flex h-7.5 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      notesSubTab === 'notes'
                        ? 'bg-card text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <span>{m['tubitle.tools.epub.subTabNotes']()}</span>
                    <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                      {bookAnnotations.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotesSubTab('history')}
                    className={`inline-flex h-7.5 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      notesSubTab === 'history'
                        ? 'bg-card text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <span>{m['tubitle.tools.epub.subTabHistory']()}</span>
                    <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                      {scopedHistory.length}
                    </span>
                  </button>
                </div>

                {notesSubTab === 'notes' ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setColorFilter('all')}
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                            colorFilter === 'all'
                              ? 'border-primary bg-primary/15 text-primary'
                              : 'border-border text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {m['tubitle.tools.epub.filterAll']()}
                        </button>
                        {EPUB_HIGHLIGHT_COLORS.map((color) => (
                          <button
                            key={color}
                            type="button"
                            onClick={() => setColorFilter(color)}
                            aria-label={color}
                            className={`inline-flex size-6 items-center justify-center rounded-full border transition-transform ${
                              colorFilter === color
                                ? 'scale-110 border-primary bg-primary/15'
                                : 'border-border hover:scale-105'
                            }`}
                          >
                            <span
                              className="size-3 rounded-full"
                              style={{ backgroundColor: HIGHLIGHT_DOT_BG[color] }}
                            />
                          </button>
                        ))}
                      </div>
                      {bookAnnotations.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            exportBookAnnotationsMarkdown(
                              activeBook.title,
                              bookAnnotations
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
                        >
                          <Download className="size-3" aria-hidden="true" />
                          {m['tubitle.tools.epub.exportMarkdown']()}
                        </button>
                      )}
                    </div>

                    {filteredAnnotations.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs leading-relaxed text-muted-foreground">
                        <Pencil
                          className="mx-auto mb-2 size-5 text-primary/70"
                          aria-hidden="true"
                        />
                        <p>{m['tubitle.tools.epub.annotationsEmpty']()}</p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {filteredAnnotations.map((item) => (
                          <div
                            key={item.id}
                            className="rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/60"
                            style={{
                              borderLeftWidth: 3.5,
                              borderLeftColor: HIGHLIGHT_DOT_BG[item.color],
                            }}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                onJumpToLocation({
                                  bookHash: item.bookHash,
                                  chapterIndex: item.chapterIndex,
                                  paraId: item.paraId,
                                })
                              }
                              className="w-full text-left font-serif text-[13.5px] leading-relaxed text-foreground"
                              dir="auto"
                            >
                              “{item.quote}”
                            </button>
                            {item.note && (
                              <p
                                className="mt-2 rounded-lg bg-muted/70 px-2.5 py-1.5 text-xs leading-relaxed text-foreground"
                                dir="auto"
                              >
                                ✎ {item.note}
                              </p>
                            )}
                            <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                              <span className="truncate">
                                {item.chapterLabel} ·{' '}
                                {formatClockTime(item.updatedAt, locale)}
                              </span>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    const rect =
                                      e.currentTarget.getBoundingClientRect();
                                    setNoteComposer({
                                      mode: 'edit',
                                      annotationId: item.id,
                                      paraId: item.paraId,
                                      cfi: item.cfi,
                                      startOffset: item.startOffset,
                                      endOffset: item.endOffset,
                                      quote: item.quote,
                                      color: item.color,
                                      note: item.note,
                                      x: Math.max(
                                        16,
                                        Math.min(
                                          rect.left - 240,
                                          window.innerWidth - 332
                                        )
                                      ),
                                      y: Math.max(
                                        64,
                                        Math.min(
                                          rect.bottom + 8,
                                          window.innerHeight - 240
                                        )
                                      ),
                                    });
                                  }}
                                  className="rounded px-1.5 py-0.5 hover:bg-muted hover:text-foreground"
                                >
                                  {item.note
                                    ? m['tubitle.tools.epub.editNote']()
                                    : `+ ${m['tubitle.tools.epub.addNote']()}`}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteAnnotation(item.id)}
                                  className="rounded px-1.5 py-0.5 hover:bg-destructive/15 hover:text-destructive"
                                >
                                  {m['tubitle.tools.epub.deleteNote']()}
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    {/* History Scope (This book / All books) + Kind Filter */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        {(['all', 'word', 'sentence'] as const).map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setHistoryKindFilter(k)}
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                              historyKindFilter === k
                                ? 'border-primary bg-primary/15 text-primary'
                                : 'border-border text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            {k === 'all'
                              ? m['tubitle.tools.epub.filterAll']()
                              : k === 'word'
                                ? m['tubitle.tools.epub.filterWords']()
                                : m['tubitle.tools.epub.filterSentences']()}
                          </button>
                        ))}
                      </div>
                      <div className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setHistoryScope('book')}
                          className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                            historyScope === 'book'
                              ? 'bg-card text-foreground shadow-xs'
                              : 'text-muted-foreground'
                          }`}
                        >
                          {m['tubitle.tools.epub.scopeCurrentBook']()}
                        </button>
                        <button
                          type="button"
                          onClick={() => setHistoryScope('all')}
                          className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                            historyScope === 'all'
                              ? 'bg-card text-foreground shadow-xs'
                              : 'text-muted-foreground'
                          }`}
                        >
                          {m['tubitle.tools.epub.scopeAllBooks']()}
                        </button>
                      </div>
                    </div>

                    {groupedHistory.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs leading-relaxed text-muted-foreground">
                        <Search
                          className="mx-auto mb-2 size-5 text-primary/70"
                          aria-hidden="true"
                        />
                        <p>{m['tubitle.tools.epub.historyEmpty']()}</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {groupedHistory.map((group) => (
                          <div key={group.day} className="space-y-2">
                            <div className="px-0.5 text-[11px] font-semibold text-muted-foreground">
                              {group.day}
                            </div>
                            {group.items.map((entry) => (
                              <button
                                key={entry.id}
                                type="button"
                                onClick={() => onOpenHistoryEntry(entry)}
                                className="w-full rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-primary/60"
                              >
                                <div className="mb-1 flex items-center justify-between gap-2">
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                      entry.kind === 'sentence'
                                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                                        : 'bg-primary/15 text-primary'
                                    }`}
                                  >
                                    {entry.kind === 'word'
                                      ? m['tubitle.tools.epub.filterWords']()
                                      : m['tubitle.tools.epub.filterSentences']()}
                                  </span>
                                  <span className="text-[11px] text-muted-foreground tabular-nums">
                                    {formatClockTime(entry.createdAt, locale)}
                                  </span>
                                </div>
                                <div
                                  className="line-clamp-2 text-sm font-semibold text-foreground"
                                  dir="auto"
                                >
                                  {entry.text}
                                </div>
                                {entry.preview && (
                                  <p
                                    className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground"
                                    dir="auto"
                                  >
                                    {entry.preview}
                                  </p>
                                )}
                                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                                  <span className="truncate">
                                    {historyScope === 'all'
                                      ? `${entry.bookTitle} · ${entry.chapterLabel}`
                                      : entry.chapterLabel}
                                  </span>
                                  <span className="shrink-0 font-medium text-primary">
                                    {m['tubitle.tools.epub.jumpToText']()} →
                                  </span>
                                </div>
                              </button>
                            ))}
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Transparent capture shield while resizing so iframes don't swallow pointermove */}
      {isResizingRight && (
        <div className="fixed inset-0 z-50 cursor-col-resize select-none" />
      )}

      {/* Floating Selection Action Pill (4 Colors + Add Note + AI Analysis; Save Quote removed) */}
      {selectionBar && (() => {
        const isTooLong =
          selectionBar.text.length > SOFT_ANALYSIS_SELECTION_LIMIT;
        const canAnalyze = selectionBar.text.length >= 4;
        return (
          <div
            className="fixed z-50 flex -translate-x-1/2 -translate-y-full items-center gap-1.5 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl"
            style={{ left: selectionBar.x, top: selectionBar.y }}
          >
            <div className="flex items-center gap-1 px-1">
              {EPUB_HIGHLIGHT_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={color}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onCreateAnnotation({
                      paraId: selectionBar.paraId,
                      cfi: selectionBar.context.cfi,
                      startOffset: selectionBar.startOffset,
                      endOffset: selectionBar.endOffset,
                      quote: selectionBar.text,
                      color,
                      note: '',
                    });
                    window.getSelection()?.removeAllRanges();
                    setSelectionBar(null);
                  }}
                  className="size-5 rounded-full border-2 border-transparent transition-transform hover:scale-115 hover:border-foreground"
                  style={{ backgroundColor: HIGHLIGHT_DOT_BG[color] }}
                />
              ))}
            </div>
            <span className="h-4 w-px bg-border" aria-hidden="true" />
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold whitespace-nowrap text-foreground transition-colors hover:bg-muted"
              onMouseDown={(e) => {
                e.preventDefault();
                const target = selectionBar;
                setSelectionBar(null);
                setNoteComposer({
                  mode: 'create',
                  paraId: target.paraId,
                  cfi: target.context.cfi,
                  startOffset: target.startOffset,
                  endOffset: target.endOffset,
                  quote: target.text,
                  color: 'yellow',
                  note: '',
                  x: Math.max(
                    16,
                    Math.min(target.x - 155, window.innerWidth - 332)
                  ),
                  y: Math.min(window.innerHeight - 240, target.y + 18),
                });
              }}
            >
              <Pencil className="size-3.5" aria-hidden="true" />
              {m['tubitle.tools.epub.addNote']()}
            </button>
            {canAnalyze && (
              <>
                <span className="h-4 w-px bg-border" aria-hidden="true" />
                {isTooLong && (
                  <span className="px-1.5 text-[11px] whitespace-nowrap text-amber-500">
                    {m['tubitle.tools.epub.selectionTooLong']({
                      count: String(selectionBar.text.length),
                    })}
                  </span>
                )}
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-primary-foreground hover:bg-primary/90"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    const target = selectionBar;
                    const sentenceToAnalyze = isTooLong
                      ? truncateToFirstTwoSentences(target.text)
                      : target.text;
                    window.getSelection()?.removeAllRanges();
                    setSelectionBar(null);
                    setZenMode(false);
                    setRightOpen(true);
                    onRunAnalysis(
                      sentenceToAnalyze,
                      {
                        ...target.context,
                        sentence: sentenceToAnalyze,
                      },
                      {
                        paraId: target.paraId,
                        startOffset: target.startOffset,
                        endOffset: target.startOffset + sentenceToAnalyze.length,
                      }
                    );
                  }}
                >
                  <Sparkles className="size-3.5" aria-hidden="true" />
                  {isTooLong
                    ? m['tubitle.tools.epub.analyzeFirstTwo']()
                    : m['tubitle.tools.epub.analyzeSelected']()}
                </button>
              </>
            )}
          </div>
        );
      })()}

      {/* Inline Note Composer / Editor Popover */}
      {noteComposer && (
        <div
          className="fixed z-50 flex w-[316px] flex-col gap-2.5 rounded-2xl border border-border bg-popover p-3.5 text-popover-foreground shadow-2xl"
          style={{ left: noteComposer.x, top: noteComposer.y }}
        >
          <p
            className="line-clamp-2 border-l-3 pl-2.5 font-serif text-xs leading-relaxed text-muted-foreground"
            style={{ borderLeftColor: HIGHLIGHT_DOT_BG[noteComposer.color] }}
            dir="auto"
          >
            {noteComposer.quote}
          </p>
          <div className="flex items-center gap-1.5">
            {EPUB_HIGHLIGHT_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={color}
                onClick={() =>
                  setNoteComposer((prev) => (prev ? { ...prev, color } : null))
                }
                className={`size-5 rounded-full border-2 transition-transform ${
                  noteComposer.color === color
                    ? 'scale-115 border-foreground'
                    : 'border-transparent hover:scale-105'
                }`}
                style={{ backgroundColor: HIGHLIGHT_DOT_BG[color] }}
              />
            ))}
          </div>
          <textarea
            autoFocus
            value={noteComposer.note}
            onChange={(e) =>
              setNoteComposer((prev) =>
                prev ? { ...prev, note: e.target.value } : null
              )
            }
            placeholder={m['tubitle.tools.epub.notePlaceholder']()}
            className="min-h-[78px] w-full resize-y rounded-lg border border-border bg-muted/60 p-2 text-xs leading-relaxed text-foreground outline-none focus:border-primary"
          />
          <div className="flex items-center justify-between gap-2">
            {noteComposer.mode === 'edit' && noteComposer.annotationId ? (
              <button
                type="button"
                onClick={() => {
                  onDeleteAnnotation(noteComposer.annotationId!);
                  setNoteComposer(null);
                }}
                className="rounded-lg px-2 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/10"
              >
                {m['tubitle.tools.epub.deleteNote']()}
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setNoteComposer(null)}
                className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {m['tubitle.tools.epub.cancel']()}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (noteComposer.mode === 'edit' && noteComposer.annotationId) {
                    onUpdateAnnotation(noteComposer.annotationId, {
                      color: noteComposer.color,
                      note: noteComposer.note,
                    });
                  } else {
                    onCreateAnnotation({
                      paraId: noteComposer.paraId,
                      cfi: noteComposer.cfi,
                      startOffset: noteComposer.startOffset,
                      endOffset: noteComposer.endOffset,
                      quote: noteComposer.quote,
                      color: noteComposer.color,
                      note: noteComposer.note,
                    });
                  }
                  window.getSelection()?.removeAllRanges();
                  setNoteComposer(null);
                  setRightOpen(true);
                  onDrawerTabChange('notes');
                  setNotesSubTab('notes');
                }}
                className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
              >
                {m['tubitle.tools.epub.saveNote']()}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
