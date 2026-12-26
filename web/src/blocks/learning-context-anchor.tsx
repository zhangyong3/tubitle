import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  Globe,
  Headphones,
  Layers,
  Repeat,
  Search,
  Square,
  Volume2,
} from 'lucide-react';
import { toast } from 'sonner';

import { Link } from '@/core/i18n/navigation';
import {
  isSafeHttpUrl,
  parseSourceLocator,
  type LearningItem,
} from '@/lib/learning';
import { m } from '@/paraglide/messages.js';
import { Button } from '@/components/ui/button';

const TTS_RATES = [0.75, 1, 1.25] as const;

function renderHighlightedPassage(passage: string, highlight: string) {
  const needle = highlight.trim();
  if (!needle) return passage;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'i');
  const parts = passage.split(regex);
  if (parts.length < 3) return passage;
  return parts.map((part, idx) =>
    idx === 1 ? (
      <mark
        key={idx}
        className="rounded bg-amber-200/80 px-1 font-semibold text-amber-950 dark:bg-amber-400/25 dark:text-amber-200"
      >
        {part}
      </mark>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

export function LearningContextAnchor({ item }: { item: LearningItem }) {
  const [speaking, setSpeaking] = useState(false);
  const [rateIndex, setRateIndex] = useState(1);
  const [loop, setLoop] = useState(false);
  const loopRef = useRef(false);
  const loopTimerRef = useRef<number | undefined>(undefined);
  const rateRef = useRef<number>(1);
  loopRef.current = loop;
  rateRef.current = TTS_RATES[rateIndex];

  const speakTarget = (item.context || item.text).trim();
  const passage = (item.context || item.contextParagraph || '').trim();
  const locator = parseSourceLocator(item.sourceLocator);
  const sourceType = item.sourceType || 'youtube';

  function stopTts() {
    window.clearTimeout(loopTimerRef.current);
    loopTimerRef.current = undefined;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }

  function startTts() {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      !speakTarget
    ) {
      toast.error(m['tubitle.practice.speechUnavailable']());
      return;
    }
    stopTts();
    const utter = new SpeechSynthesisUtterance(speakTarget);
    utter.lang = item.sourceLanguage || 'en-US';
    utter.rate = rateRef.current;
    utter.onend = () => {
      if (loopRef.current) {
        loopTimerRef.current = window.setTimeout(() => startTts(), 650);
      } else {
        setSpeaking(false);
      }
    };
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  }

  useEffect(() => {
    stopTts();
    return () => stopTts();
  }, [item.id]);

  const epubHref = (() => {
    if (sourceType !== 'epub') return null;
    const params = new URLSearchParams();
    if (locator?.bookHash) params.set('book', locator.bookHash);
    if (locator?.cfi) params.set('cfi', locator.cfi);
    if (typeof locator?.paraIndex === 'number')
      params.set('para', String(locator.paraIndex));
    const qs = params.toString();
    return qs ? `/tools/epub-reader?${qs}` : '/tools/epub-reader';
  })();

  const webHref =
    sourceType === 'web' && item.sourceUrl && isSafeHttpUrl(item.sourceUrl)
      ? item.sourceUrl
      : null;

  const webSiteLabel = (() => {
    if (sourceType !== 'web') return '';
    if (webHref) {
      try {
        return new URL(webHref).hostname;
      } catch {
        // fallback below
      }
    }
    return locator?.domain || '';
  })();

  const dictHref = `/tools/dictionary?${new URLSearchParams({ q: item.text }).toString()}`;

  const anchorTitle =
    sourceType === 'epub'
      ? m['tubitle.library.anchorEpubTitle']()
      : sourceType === 'web'
        ? m['tubitle.library.anchorWebTitle']()
        : m['tubitle.library.anchorDictTitle']();

  const SourceIcon =
    sourceType === 'epub'
      ? BookOpen
      : sourceType === 'web'
        ? Globe
        : Search;

  return (
    <section className="rounded-xl border border-border bg-card p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
              <SourceIcon className="size-3.5" aria-hidden="true" />
              <span>{anchorTitle}</span>
            </div>
            {sourceType === 'web' && webSiteLabel && (
              <span className="truncate text-sm font-medium text-foreground">
                {m['tubitle.library.fromSite']({ site: webSiteLabel })}
              </span>
            )}
          </div>
          {sourceType !== 'web' && item.videoTitle && (
            <h3 className="mt-2 text-base font-semibold leading-snug text-foreground">
              {item.videoTitle}
            </h3>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {epubHref && (
            <Link
              href={epubHref}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <BookOpen className="size-3.5" aria-hidden="true" />
              {m['tubitle.library.openInEpub']()}
            </Link>
          )}
          {webHref && (
            <a
              href={webHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <ExternalLink className="size-3.5" aria-hidden="true" />
              {m['tubitle.library.openInWeb']()}
            </a>
          )}
          {sourceType === 'dictionary' && (
            <Link
              href={dictHref}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <Search className="size-3.5" aria-hidden="true" />
              {m['tubitle.library.openInDictionary']()}
            </Link>
          )}
        </div>
      </div>

      {passage && (
        <blockquote
          className="mt-3 rounded-lg border border-border bg-muted/40 px-4 py-3 font-serif text-base leading-relaxed text-foreground"
          lang={item.sourceLanguage || 'en'}
          dir="auto"
        >
          {renderHighlightedPassage(passage, item.text)}
        </blockquote>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => (speaking ? stopTts() : startTts())}
          >
            {speaking ? (
              <>
                <Square className="size-3.5" aria-hidden="true" />
                {m['tubitle.library.stopTts']()}
              </>
            ) : (
              <>
                <Volume2 className="size-3.5" aria-hidden="true" />
                {m['tubitle.library.listenTts']()}
              </>
            )}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setRateIndex((i) => (i + 1) % TTS_RATES.length)}
          >
            {TTS_RATES[rateIndex]}×
          </Button>
          <Button
            type="button"
            size="sm"
            variant={loop ? 'default' : 'outline'}
            aria-pressed={loop}
            onClick={() => {
              const next = !loop;
              setLoop(next);
              if (!next && speaking) stopTts();
            }}
          >
            <Repeat className="size-3.5" aria-hidden="true" />
            {m['tubitle.library.ttsLoop']()}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/settings/practice"
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Layers className="size-3.5" aria-hidden="true" />
            {m['tubitle.library.reviewPractice']()}
          </Link>
          <Link
            href="/settings/podcasts"
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Headphones className="size-3.5" aria-hidden="true" />
            {m['tubitle.library.reviewPodcast']()}
          </Link>
        </div>
      </div>
    </section>
  );
}
