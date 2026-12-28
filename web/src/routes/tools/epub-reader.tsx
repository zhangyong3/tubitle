import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import {
  ArrowRight,
  BookOpen,
  Columns3,
  Lock,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';

import { useSession } from '@/core/auth/client';
import { Link } from '@/core/i18n/navigation';
import { envConfigs } from '@/config';
import { apiPost } from '@/lib/api-client';
import {
  buildFaqPageJsonLd,
  buildWebApplicationJsonLd,
  localizedPageLinks,
  marketingPageHead,
} from '@/lib/marketing-seo';
import { readToolDictionaryState } from '@/lib/tool-dictionary-bridge';
import { streamWebSentenceAnalysis } from '@/lib/web-analysis-client';
import {
  readEpubAnnotations,
  readEpubHistory,
  removeBookAnnotationsAndHistory,
  writeEpubAnnotations,
  writeEpubHistory,
  type EpubAnnotation,
  type EpubHighlightColor,
  type EpubHistoryEntry,
} from '@/lib/epub-annotations';
import {
  listLocalEpubBooks,
  parseLocalEpubFile,
  readAllEpubProgress,
  readLastEpubBookHash,
  removeEpubProgress,
  removeLocalEpubBook,
  SAMPLE_EPUB_BOOK,
  saveEpubProgress,
  saveLastEpubBookHash,
  saveLocalEpubBook,
  type EpubReadingProgress,
  type LocalEpubBook,
} from '@/lib/web-local-epub';
import { m } from '@/paraglide/messages.js';
import { getLocale, locales } from '@/paraglide/runtime.js';
import {
  EpubWorkbench,
  type ActiveEpubContext,
} from '@/blocks/epub-workbench';
import { Footer } from '@/blocks/footer';
import { Header } from '@/blocks/header';
import type { DictionaryLookupSummary } from '@/blocks/tool-dictionary-panel';
import { ChromeInstallButton } from '@/components/chrome-install-button';

function extractSentenceAround(paragraph: string, word: string): string {
  const sentences = paragraph.split(/(?<=[.!?。！？])\s*/);
  const found = sentences.find((s) =>
    s.toLowerCase().includes(word.toLowerCase())
  );
  return found || paragraph;
}

function normalizeAnalysisLocale(locale: string): string {
  if (locale === 'zh-TW') return 'zh-TW';
  if (['zh', 'ja', 'ko', 'en'].includes(locale)) return locale;
  return 'en';
}

export const Route = createFileRoute('/tools/epub-reader')({
  loader: () => {
    const locale = getLocale();
    return { locale };
  },
  head: ({ loaderData }) => {
    const locale = loaderData?.locale ?? 'en';
    const title = `${m['tubitle.tools.epub.title']({}, { locale })} | ${envConfigs.app_name}`;
    const description = m['tubitle.tools.epub.description']({}, { locale });
    return marketingPageHead(
      '/tools/epub-reader',
      locale,
      title,
      description,
      locales
    );
  },
  component: EpubReaderToolPage,
});

function EpubReaderToolPage() {
  const { locale } = Route.useLoaderData();
  const { data: session } = useSession();

  const [books, setBooks] = useState<LocalEpubBook[]>([SAMPLE_EPUB_BOOK]);
  const [activeBookHash, setActiveBookHash] = useState(SAMPLE_EPUB_BOOK.hash);
  const [chapterIndex, setChapterIndex] = useState(0);
  const [workbenchOpen, setWorkbenchOpen] = useState(false);
  const [progressMap, setProgressMap] = useState<
    Record<string, EpubReadingProgress>
  >({});

  const [drawerTab, setDrawerTab] = useState<
    'dictionary' | 'analysis' | 'notes'
  >('dictionary');
  const [activeWord, setActiveWord] = useState('');
  const [activeContext, setActiveContext] = useState<ActiveEpubContext>({
    sentence: '',
    paragraph: '',
    cfi: '',
    paraIndex: 0,
  });
  const [highlightedParaId, setHighlightedParaId] = useState<string | null>(
    null
  );
  const [bookMissingNotice, setBookMissingNotice] = useState(false);

  const [analysisSentence, setAnalysisSentence] = useState('');
  const [analysisText, setAnalysisText] = useState('');
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState('');
  const analysisAbortRef = useRef<AbortController | null>(null);

  const [savingRecord, setSavingRecord] = useState(false);
  const [savedKeys, setSavedKeys] = useState<Set<string>>(() => new Set());
  const [annotations, setAnnotations] = useState<EpubAnnotation[]>([]);
  const [historyEntries, setHistoryEntries] = useState<EpubHistoryEntry[]>([]);
  const [isDraggingEpub, setIsDraggingEpub] = useState(false);
  const dragCounterRef = useRef(0);

  const { data: extensionState = null, isFetched: extensionChecked } = useQuery(
    {
      queryKey: ['tubitle-tool-dictionary-state'],
      queryFn: readToolDictionaryState,
      refetchOnWindowFocus: true,
    }
  );

  const activeBook =
    books.find((b) => b.hash === activeBookHash) ?? SAMPLE_EPUB_BOOK;
  const activeChapter =
    activeBook.chapters[chapterIndex] ?? activeBook.chapters[0]!;

  useEffect(() => {
    const savedProgress = readAllEpubProgress();
    setProgressMap(savedProgress);
    setAnnotations(readEpubAnnotations());
    setHistoryEntries(readEpubHistory());

    void listLocalEpubBooks()
      .then((stored) => {
        const all = [SAMPLE_EPUB_BOOK, ...stored];
        setBooks(all);
        const params = new URLSearchParams(window.location.search);
        const targetBookHash = params.get('book')?.trim();
        const targetCfi = params.get('cfi')?.trim();
        const targetPara = params.get('para');
        if (targetBookHash) {
          const matched = all.find((b) => b.hash === targetBookHash);
          if (matched) {
            setActiveBookHash(matched.hash);
            saveLastEpubBookHash(matched.hash);
            setWorkbenchOpen(true);
            jumpToBookCfi(matched, targetCfi, targetPara);
          } else {
            setBookMissingNotice(true);
          }
          return;
        }

        const lastHash = readLastEpubBookHash();
        const initialBook =
          (lastHash && all.find((b) => b.hash === lastHash)) || all[0]!;
        const initialProg = savedProgress[initialBook.hash];
        const safeChapter = Math.min(
          initialBook.chapters.length - 1,
          Math.max(0, initialProg?.chapterIndex ?? initialBook.lastChapterIndex ?? 0)
        );
        setActiveBookHash(initialBook.hash);
        setChapterIndex(safeChapter);
      })
      .catch(() => undefined);

    return () => analysisAbortRef.current?.abort();
  }, []);

  function openBookAtSavedProgress(book: LocalEpubBook) {
    const saved = progressMap[book.hash];
    const safeChapter = Math.min(
      book.chapters.length - 1,
      Math.max(0, saved?.chapterIndex ?? book.lastChapterIndex ?? 0)
    );
    setActiveBookHash(book.hash);
    setChapterIndex(safeChapter);
    saveLastEpubBookHash(book.hash);
    setWorkbenchOpen(true);
  }

  function handleProgressChange(
    bookHash: string,
    progress: EpubReadingProgress
  ) {
    saveEpubProgress(bookHash, progress);
    saveLastEpubBookHash(bookHash);
    setProgressMap((prev) => ({ ...prev, [bookHash]: progress }));
  }

  function handleSelectChapter(idx: number) {
    setChapterIndex(idx);
    const nextProgress: EpubReadingProgress = {
      chapterIndex: idx,
      scrollTop: 0,
      scrollRatio: 0,
      paraId: activeBook.chapters[idx]?.paragraphs[0]?.id,
      updatedAt: Date.now(),
    };
    handleProgressChange(activeBook.hash, nextProgress);
  }

  function flashParagraph(paraId: string) {
    setHighlightedParaId(paraId);
    window.setTimeout(() => {
      document
        .querySelector(`[data-epub-para="${paraId}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
    window.setTimeout(() => setHighlightedParaId(null), 2600);
  }

  function jumpToBookCfi(
    book: LocalEpubBook,
    cfi?: string | null,
    paraParam?: string | null
  ) {
    if (cfi) {
      for (let chIdx = 0; chIdx < book.chapters.length; chIdx++) {
        const pIdx = book.chapters[chIdx]!.paragraphs.findIndex(
          (p) => p.cfi === cfi
        );
        if (pIdx >= 0) {
          const para = book.chapters[chIdx]!.paragraphs[pIdx]!;
          setChapterIndex(chIdx);
          flashParagraph(para.id);
          return;
        }
      }
    }
    if (paraParam && /^\d+$/.test(paraParam)) {
      const idx = Number(paraParam);
      const para = book.chapters[0]?.paragraphs[idx];
      if (para) {
        setChapterIndex(0);
        flashParagraph(para.id);
      }
    }
  }

  async function handleImportEpub(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    try {
      const parsed = await parseLocalEpubFile(file);
      await saveLocalEpubBook(parsed);
      setBooks((prev) => [
        SAMPLE_EPUB_BOOK,
        parsed,
        ...prev.filter((b) => !b.isSample && b.hash !== parsed.hash),
      ]);
      setActiveBookHash(parsed.hash);
      saveLastEpubBookHash(parsed.hash);
      const existingProg = progressMap[parsed.hash];
      const safeChapter = Math.min(
        parsed.chapters.length - 1,
        Math.max(0, existingProg?.chapterIndex ?? 0)
      );
      setChapterIndex(safeChapter);
      setBookMissingNotice(false);
      setWorkbenchOpen(true);
      const firstPara = parsed.chapters[0]?.paragraphs[0];
      if (firstPara) {
        setActiveContext({
          sentence: firstPara.text,
          paragraph: firstPara.text,
          cfi: firstPara.cfi,
          paraIndex: 0,
        });
      }
      const params = new URLSearchParams(window.location.search);
      if (params.get('book') === parsed.hash) {
        jumpToBookCfi(parsed, params.get('cfi'), params.get('para'));
      }
      toast.success(parsed.title);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Unable to parse EPUB file'
      );
    }
  }

  async function handleRemoveBook(hash: string) {
    await removeLocalEpubBook(hash);
    removeEpubProgress(hash);
    const cleaned = removeBookAnnotationsAndHistory(hash);
    setAnnotations(cleaned.annotations);
    setHistoryEntries(cleaned.history);
    setProgressMap((prev) => {
      const next = { ...prev };
      delete next[hash];
      return next;
    });
    setBooks((prev) => prev.filter((b) => b.hash !== hash));
    if (activeBookHash === hash) {
      setActiveBookHash(SAMPLE_EPUB_BOOK.hash);
      setChapterIndex(progressMap[SAMPLE_EPUB_BOOK.hash]?.chapterIndex ?? 0);
    }
  }

  function upsertHistoryEntry(entry: Omit<EpubHistoryEntry, 'id' | 'createdAt'>) {
    setHistoryEntries((prev) => {
      const nextItem: EpubHistoryEntry = {
        ...entry,
        id: `${entry.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: Date.now(),
      };
      const deduped = prev.filter(
        (item) =>
          !(
            item.kind === entry.kind &&
            item.bookHash === entry.bookHash &&
            item.chapterIndex === entry.chapterIndex &&
            item.paraId === entry.paraId &&
            item.startOffset === entry.startOffset &&
            item.endOffset === entry.endOffset
          )
      );
      const next = [nextItem, ...deduped];
      writeEpubHistory(next);
      return next;
    });
  }

  async function runSentenceAnalysis(
    sentence: string,
    ctx: ActiveEpubContext,
    offsets?: { paraId: string; startOffset: number; endOffset: number }
  ) {
    analysisAbortRef.current?.abort();
    const controller = new AbortController();
    analysisAbortRef.current = controller;
    setDrawerTab('analysis');
    setActiveContext(ctx);
    setAnalysisSentence(sentence);
    setAnalysisText('');
    setAnalysisError('');
    setAnalysisLoading(true);
    let finalText = '';
    try {
      finalText = await streamWebSentenceAnalysis({
        sentence,
        targetLanguage: normalizeAnalysisLocale(locale),
        userId: session?.user?.id,
        signal: controller.signal,
        onDelta: (acc) => setAnalysisText(acc),
      });
      if (!controller.signal.aborted && finalText) {
        const para = activeChapter.paragraphs[ctx.paraIndex];
        const paraId = offsets?.paraId ?? para?.id ?? '';
        const fallbackStart = para ? para.text.indexOf(sentence) : -1;
        const startOffset =
          offsets?.startOffset ?? (fallbackStart >= 0 ? fallbackStart : 0);
        const endOffset =
          offsets?.endOffset ??
          (fallbackStart >= 0
            ? fallbackStart + sentence.length
            : sentence.length);
        upsertHistoryEntry({
          kind: 'sentence',
          bookHash: activeBook.hash,
          bookTitle: activeBook.title,
          chapterIndex,
          chapterLabel: activeChapter.title || `Ch.${chapterIndex + 1}`,
          paraId,
          cfi: ctx.cfi,
          startOffset,
          endOffset,
          text: sentence,
          preview: finalText.replace(/\s+/g, ' ').trim().slice(0, 160),
          analysis: finalText,
        });
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setAnalysisError(
          error instanceof Error ? error.message : 'Analysis failed'
        );
      }
    } finally {
      if (!controller.signal.aborted) setAnalysisLoading(false);
    }
  }

  function handleCreateAnnotation(input: {
    paraId: string;
    cfi: string;
    startOffset: number;
    endOffset: number;
    quote: string;
    color: EpubHighlightColor;
    note: string;
  }) {
    const now = Date.now();
    const nextItem: EpubAnnotation = {
      id: `hl-${now}-${Math.random().toString(36).slice(2, 6)}`,
      bookHash: activeBook.hash,
      bookTitle: activeBook.title,
      chapterIndex,
      chapterLabel: activeChapter.title || `Ch.${chapterIndex + 1}`,
      paraId: input.paraId,
      cfi: input.cfi,
      startOffset: input.startOffset,
      endOffset: input.endOffset,
      quote: input.quote,
      color: input.color,
      note: input.note.trim(),
      createdAt: now,
      updatedAt: now,
    };
    setAnnotations((prev) => {
      const next = [nextItem, ...prev];
      writeEpubAnnotations(next);
      return next;
    });
  }

  function handleUpdateAnnotation(
    id: string,
    patch: { color?: EpubHighlightColor; note?: string }
  ) {
    setAnnotations((prev) => {
      const next = prev.map((item) =>
        item.id === id
          ? {
              ...item,
              ...(patch.color ? { color: patch.color } : {}),
              ...(patch.note !== undefined ? { note: patch.note.trim() } : {}),
              updatedAt: Date.now(),
            }
          : item
      );
      writeEpubAnnotations(next);
      return next;
    });
  }

  function handleDeleteAnnotation(id: string) {
    setAnnotations((prev) => {
      const next = prev.filter((item) => item.id !== id);
      writeEpubAnnotations(next);
      return next;
    });
  }

  async function saveEpubWord(summary: DictionaryLookupSummary) {
    if (!session?.user) {
      toast.info(m['tubitle.tools.dict.signInToSave']());
      return;
    }
    setSavingRecord(true);
    try {
      const sentence =
        activeContext.sentence.trim() ||
        extractSentenceAround(activeContext.paragraph, summary.word);
      await apiPost('/api/tools/learning', {
        clientRecordId: `epub-w-${activeBook.hash}-${crypto.randomUUID().slice(0, 12)}`,
        kind: 'word',
        text: summary.word,
        sourceLanguage: summary.sourceLanguage || 'en',
        targetLanguage: locale,
        translation: summary.primaryMeaning.slice(0, 4000),
        context: sentence.slice(0, 4000),
        contextParagraph: '',
        videoId: '',
        videoTitle: `${activeBook.title} · ${activeChapter.title}`.slice(
          0,
          300
        ),
        startSeconds: 0,
        sourceType: 'epub',
        sourceLocator: JSON.stringify({
          bookHash: activeBook.hash,
          bookTitle: activeBook.title,
          chapter: activeChapter.title,
          cfi: activeContext.cfi,
          paraIndex: activeContext.paraIndex,
        }),
      });
      setSavedKeys((prev) =>
        new Set(prev).add(`word:${summary.word.toLowerCase()}`)
      );
      toast.success(m['tubitle.tools.dict.savedToLibrary']());
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : m['tubitle.library.saveError']()
      );
    } finally {
      setSavingRecord(false);
    }
  }

  async function saveEpubSentence(
    sentenceOverride?: string,
    ctxOverride?: ActiveEpubContext,
    analysisOverride?: string
  ) {
    if (!session?.user) {
      toast.info(m['tubitle.tools.dict.signInToSave']());
      return;
    }
    const targetSentence = (sentenceOverride ?? analysisSentence).trim();
    const targetCtx = ctxOverride ?? activeContext;
    const targetAnalysis = analysisOverride ?? analysisText;
    if (!targetSentence) return;
    setSavingRecord(true);
    try {
      await apiPost('/api/tools/learning', {
        clientRecordId: `epub-s-${activeBook.hash}-${crypto.randomUUID().slice(0, 12)}`,
        kind: 'sentence',
        text: targetSentence.slice(0, 2000),
        sourceLanguage: 'en',
        targetLanguage: locale,
        context: targetSentence.slice(0, 4000),
        contextParagraph: '',
        analysis: targetAnalysis.slice(0, 50000),
        videoId: '',
        videoTitle: `${activeBook.title} · ${activeChapter.title}`.slice(
          0,
          300
        ),
        startSeconds: 0,
        sourceType: 'epub',
        sourceLocator: JSON.stringify({
          bookHash: activeBook.hash,
          bookTitle: activeBook.title,
          chapter: activeChapter.title,
          cfi: targetCtx.cfi,
          paraIndex: targetCtx.paraIndex,
        }),
      });
      setSavedKeys((prev) => new Set(prev).add(`sent:${targetSentence}`));
      toast.success(m['tubitle.tools.dict.savedToLibrary']());
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : m['tubitle.library.saveError']()
      );
    } finally {
      setSavingRecord(false);
    }
  }

  function handleParagraphDoubleClick(
    para: LocalEpubBook['chapters'][number]['paragraphs'][number],
    paraIndex: number,
    selectedText: string,
    offsets?: { startOffset: number; endOffset: number }
  ) {
    const cleaned = selectedText.replace(
      /^[^\p{L}\p{N}]+|[^\p{L}\p{N}'-]+$/gu,
      ''
    );
    if (!cleaned || cleaned.includes(' ')) return;
    const sentence = extractSentenceAround(para.text, cleaned);
    setActiveWord(cleaned);
    setActiveContext({
      sentence,
      paragraph: para.text,
      cfi: para.cfi,
      paraIndex,
    });
    setDrawerTab('dictionary');

    const rawStart = offsets?.startOffset ?? para.text.indexOf(cleaned);
    if (rawStart >= 0) {
      const leadTrim = selectedText.indexOf(cleaned);
      const startOffset =
        offsets && leadTrim >= 0 ? offsets.startOffset + leadTrim : rawStart;
      const endOffset = startOffset + cleaned.length;
      upsertHistoryEntry({
        kind: 'word',
        bookHash: activeBook.hash,
        bookTitle: activeBook.title,
        chapterIndex,
        chapterLabel: activeChapter.title || `Ch.${chapterIndex + 1}`,
        paraId: para.id,
        cfi: para.cfi,
        startOffset,
        endOffset,
        text: cleaned,
        preview: sentence.slice(0, 140),
      });
    }
  }

  function handleJumpToLocation(loc: {
    bookHash: string;
    chapterIndex: number;
    paraId: string;
  }) {
    const matchedBook = books.find((b) => b.hash === loc.bookHash);
    if (matchedBook && loc.bookHash !== activeBook.hash) {
      setActiveBookHash(matchedBook.hash);
      saveLastEpubBookHash(matchedBook.hash);
    }
    setChapterIndex(loc.chapterIndex);
    if (loc.paraId) {
      flashParagraph(loc.paraId);
    }
  }

  function handleOpenHistoryEntry(entry: EpubHistoryEntry) {
    handleJumpToLocation({
      bookHash: entry.bookHash,
      chapterIndex: entry.chapterIndex,
      paraId: entry.paraId,
    });
    if (entry.kind === 'word') {
      setActiveWord(entry.text);
      setActiveContext({
        sentence: entry.preview || entry.text,
        paragraph: entry.preview || entry.text,
        cfi: entry.cfi,
        paraIndex: 0,
      });
      setDrawerTab('dictionary');
    } else {
      analysisAbortRef.current?.abort();
      setAnalysisSentence(entry.text);
      setAnalysisText(entry.analysis || entry.preview);
      setAnalysisError('');
      setAnalysisLoading(false);
      setDrawerTab('analysis');
    }
  }

  const pageUrl = localizedPageLinks('/tools/epub-reader', locale, locales)
    .canonical;
  const faqs = [
    {
      q: m['tubitle.tools.epub.faq1Q'](),
      a: m['tubitle.tools.epub.faq1A'](),
    },
    {
      q: m['tubitle.tools.epub.faq2Q'](),
      a: m['tubitle.tools.epub.faq2A'](),
    },
    {
      q: m['tubitle.tools.epub.faq3Q'](),
      a: m['tubitle.tools.epub.faq3A'](),
    },
  ];
  const webAppJsonLd = buildWebApplicationJsonLd(
    m['tubitle.tools.epub.title'](),
    m['tubitle.tools.epub.description'](),
    pageUrl,
    locale
  );
  const faqJsonLd = buildFaqPageJsonLd(faqs);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(webAppJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <Header />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        {/* Hero Entry Card */}
        <section className="mb-7 flex flex-wrap items-center justify-between gap-6 rounded-2xl border border-border bg-gradient-to-b from-primary/6 via-card to-card p-6 shadow-xs sm:px-9 sm:py-8">
          <div className="max-w-2xl">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-0.5 text-xs font-semibold text-primary">
                <BookOpen className="size-3.5" aria-hidden="true" />
                {m['tubitle.tools.epub.eyebrow']()}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <Lock className="size-3.5" aria-hidden="true" />
                {m['tubitle.tools.epub.privacyBadge']()}
              </span>
            </div>
            <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
              {m['tubitle.tools.epub.heading']()}
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
              {m['tubitle.tools.epub.subheading']()}
            </p>
          </div>

          <div className="flex flex-col items-start gap-2 sm:items-end">
            <button
              type="button"
              onClick={() => openBookAtSavedProgress(activeBook)}
              className="inline-flex h-12 cursor-pointer items-center gap-2 rounded-xl bg-primary px-6 text-[15px] font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
            >
              <BookOpen className="size-4" aria-hidden="true" />
              {m['tubitle.tools.epub.startReading']()}
            </button>
            <span className="text-xs text-muted-foreground">
              {m['tubitle.tools.epub.startReadingHint']()}
            </span>
          </div>
        </section>

        {bookMissingNotice && (
          <div className="mb-6 rounded-xl border border-amber-400/50 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
            {m['tubitle.tools.epub.bookMissingHint']()}
          </div>
        )}

        {/* Continue Reading / Local Bookshelf (supports drag-and-drop .epub anywhere in section) */}
        <section
          className={`mb-7 rounded-2xl border bg-card p-6 shadow-xs transition-colors ${
            isDraggingEpub
              ? 'border-primary ring-2 ring-primary/25'
              : 'border-border'
          }`}
          onDragEnter={(e) => {
            e.preventDefault();
            dragCounterRef.current += 1;
            setIsDraggingEpub(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
            if (dragCounterRef.current === 0) setIsDraggingEpub(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            dragCounterRef.current = 0;
            setIsDraggingEpub(false);
            if (e.dataTransfer.files?.length) {
              void handleImportEpub(e.dataTransfer.files);
            }
          }}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              {m['tubitle.tools.epub.continueReading']()}
            </h2>
            <span className="text-xs text-muted-foreground">
              {m['tubitle.tools.epub.continueReadingHint']()}
            </span>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {books.map((book, idx) => {
              const prog = progressMap[book.hash];
              const savedCh = Math.min(
                book.chapters.length - 1,
                Math.max(0, prog?.chapterIndex ?? 0)
              );
              const overallPct = Math.min(
                100,
                Math.round(
                  ((savedCh + (prog?.scrollRatio ?? 0)) /
                    Math.max(1, book.chapters.length)) *
                    100
                )
              );
              return (
                <div
                  key={book.hash}
                  className="group relative flex items-center gap-3.5 rounded-xl border border-border bg-background p-3.5 transition-colors hover:border-primary/60 hover:bg-primary/3"
                >
                  <button
                    type="button"
                    onClick={() => openBookAtSavedProgress(book)}
                    className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                  >
                    {book.coverDataUrl ? (
                      <img
                        src={book.coverDataUrl}
                        alt={book.title}
                        className="h-[72px] w-[52px] shrink-0 rounded-lg border border-border/60 object-cover shadow-xs"
                      />
                    ) : (
                      <div
                        className={`flex h-[72px] w-[52px] shrink-0 flex-col justify-between rounded-lg p-1.5 font-serif text-[9px] leading-tight text-white shadow-xs ${
                          idx % 2 === 0
                            ? 'bg-gradient-to-br from-primary to-indigo-900'
                            : 'bg-gradient-to-br from-teal-700 to-emerald-900'
                        }`}
                      >
                        <span className="opacity-80">
                          {book.isSample ? 'SAMPLE' : 'EPUB'}
                        </span>
                        <span className="line-clamp-3 break-words font-semibold">
                          {book.title}
                        </span>
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-foreground">
                        {book.title}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {book.isSample
                          ? m['tubitle.tools.epub.sampleBadge']()
                          : m['tubitle.tools.epub.localBadge']()}{' '}
                        ·{' '}
                        {prog
                          ? `${savedCh + 1} / ${book.chapters.length} (${overallPct}%)`
                          : m['tubitle.tools.epub.wbChapterCount']({
                              count: String(book.chapters.length),
                            })}
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${Math.max(prog ? 4 : 0, overallPct)}%` }}
                        />
                      </div>
                    </div>
                  </button>
                  {!book.isSample && (
                    <button
                      type="button"
                      aria-label={m['tubitle.tools.epub.removeBook']()}
                      onClick={() => void handleRemoveBook(book.hash)}
                      className="rounded-md p-1.5 text-muted-foreground opacity-60 transition-opacity hover:bg-muted hover:text-destructive hover:opacity-100"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}

            <label
              className={`flex min-h-[96px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed p-4 text-center text-xs font-medium transition-colors ${
                isDraggingEpub
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border bg-muted/20 text-muted-foreground hover:border-primary hover:bg-primary/5 hover:text-primary'
              }`}
            >
              <Upload className="size-4" aria-hidden="true" />
              <span>
                {isDraggingEpub
                  ? m['tubitle.tools.epub.dropActive']()
                  : m['tubitle.tools.epub.importBtn']()}
              </span>
              <span className="text-[11px] font-normal opacity-80">
                {m['tubitle.tools.epub.dropHint']()}
              </span>
              <input
                type="file"
                accept=".epub,application/epub+zip"
                className="hidden"
                onChange={(e) => {
                  void handleImportEpub(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </section>

        {/* 3 Workbench Feature Highlights */}
        <section className="mb-10 grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
            <div className="mb-3 inline-flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Columns3 className="size-4" aria-hidden="true" />
            </div>
            <h3 className="text-sm font-semibold text-foreground">
              {m['tubitle.tools.epub.feature1Title']()}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              {m['tubitle.tools.epub.feature1Desc']()}
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
            <div className="mb-3 inline-flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Search className="size-4" aria-hidden="true" />
            </div>
            <h3 className="text-sm font-semibold text-foreground">
              {m['tubitle.tools.epub.feature2Title']()}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              {m['tubitle.tools.epub.feature2Desc']()}
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
            <div className="mb-3 inline-flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Sparkles className="size-4" aria-hidden="true" />
            </div>
            <h3 className="text-sm font-semibold text-foreground">
              {m['tubitle.tools.epub.feature3Title']()}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              {m['tubitle.tools.epub.feature3Desc']()}
            </p>
          </div>
        </section>

        {/* How It Works & Use Cases (SEO depth for local EPUB immersion) */}
        <section className="mb-8 rounded-2xl border border-border bg-card p-6 shadow-xs sm:p-8">
          <div className="max-w-3xl">
            <h2 className="font-serif text-xl font-semibold text-foreground sm:text-2xl">
              {m['tubitle.tools.epub.guideHeading']()}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {m['tubitle.tools.epub.guideIntro']()}
            </p>
          </div>
          <div className="mt-6 grid gap-5 md:grid-cols-3">
            {[
              {
                num: '01',
                title: m['tubitle.tools.epub.guide1Title'](),
                desc: m['tubitle.tools.epub.guide1Desc'](),
              },
              {
                num: '02',
                title: m['tubitle.tools.epub.guide2Title'](),
                desc: m['tubitle.tools.epub.guide2Desc'](),
              },
              {
                num: '03',
                title: m['tubitle.tools.epub.guide3Title'](),
                desc: m['tubitle.tools.epub.guide3Desc'](),
              },
            ].map((item) => (
              <article
                key={item.num}
                className="rounded-xl border border-border/70 bg-muted/25 p-4"
              >
                <span className="text-xs font-semibold tracking-wider text-primary">
                  {item.num}
                </span>
                <h3 className="mt-1.5 text-sm font-semibold text-foreground">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {item.desc}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* Conversion Banner -> Chrome Extension & AI Speaking */}
        <section className="mb-8 flex flex-col items-start justify-between gap-5 rounded-2xl border border-primary/25 bg-gradient-to-r from-primary/8 via-primary/4 to-card p-6 shadow-xs sm:flex-row sm:items-center sm:px-8 sm:py-7">
          <div className="max-w-2xl">
            <h2 className="font-serif text-lg font-semibold text-foreground sm:text-xl">
              {m['tubitle.tools.epub.bannerTitle']()}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              {m['tubitle.tools.epub.bannerDesc']()}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <ChromeInstallButton
              utm={{ source: 'website', medium: 'tool_epub_cta' }}
            />
            <Link
              href="/youtube-ai-speaking"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              {m['tubitle.tools.epub.bannerSecondary']()}
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>

        {/* FAQ */}
        <section className="rounded-2xl border border-border bg-card p-6 sm:p-8">
          <h2 className="font-serif text-xl font-semibold">FAQ</h2>
          <dl className="mt-5 grid gap-6 md:grid-cols-3">
            {faqs.map((item) => (
              <div key={item.q}>
                <dt className="text-sm font-semibold text-foreground">
                  {item.q}
                </dt>
                <dd className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {item.a}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      {workbenchOpen && (
        <EpubWorkbench
          locale={locale}
          user={
            session?.user
              ? {
                  name: session.user.name,
                  email: session.user.email,
                  image: session.user.image,
                }
              : null
          }
          books={books}
          activeBook={activeBook}
          chapterIndex={chapterIndex}
          highlightedParaId={highlightedParaId}
          activeWord={activeWord}
          activeContext={activeContext}
          drawerTab={drawerTab}
          analysisSentence={analysisSentence}
          analysisText={analysisText}
          analysisLoading={analysisLoading}
          analysisError={analysisError}
          extensionState={extensionState}
          extensionChecked={extensionChecked}
          savingRecord={savingRecord}
          savedKeys={savedKeys}
          annotations={annotations}
          historyEntries={historyEntries}
          initialProgress={progressMap[activeBook.hash] ?? null}
          onClose={() => setWorkbenchOpen(false)}
          onSelectBook={(book) => openBookAtSavedProgress(book)}
          onRemoveBook={(hash) => void handleRemoveBook(hash)}
          onSelectChapter={handleSelectChapter}
          onProgressChange={handleProgressChange}
          onImportFiles={(files) => void handleImportEpub(files)}
          onDoubleClickParagraph={handleParagraphDoubleClick}
          onRunAnalysis={(sentence, ctx, offsets) =>
            void runSentenceAnalysis(sentence, ctx, offsets)
          }
          onSaveWord={(summary) => void saveEpubWord(summary)}
          onSaveSentence={() => void saveEpubSentence()}
          onCreateAnnotation={handleCreateAnnotation}
          onUpdateAnnotation={handleUpdateAnnotation}
          onDeleteAnnotation={handleDeleteAnnotation}
          onDrawerTabChange={setDrawerTab}
          onJumpToLocation={handleJumpToLocation}
          onOpenHistoryEntry={handleOpenHistoryEntry}
        />
      )}

      <Footer />
    </div>
  );
}
