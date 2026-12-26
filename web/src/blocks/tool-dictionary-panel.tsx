import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  HardDrive,
  Languages,
  Settings,
  Volume2,
} from 'lucide-react';
import { toast } from 'sonner';

import {
  customDictionaryUrl,
  parseCustomDictionaryUrl,
} from '../../../extension/src/shared/custom-dictionaries';
import { speakDictionaryWord } from '../../../extension/src/shared/dictionary-speech';
import {
  FREE_DICTIONARY_LICENSE,
  FREE_DICTIONARY_NAME,
  FREE_DICTIONARY_SITE,
  lookupFreeDictionary,
} from '../../../extension/src/shared/free-dictionary';
import { dictionaryLanguage } from '../../../extension/src/shared/languages';
import {
  dictionarySupports,
  type OnlineDictionaryResult,
} from '../../../extension/src/shared/online-dictionaries';
import {
  TOOL_EXTRA_DICTIONARY_LOOKUP,
  TOOL_EXTRA_DICTIONARY_RESULT,
  type ToolDictionaryState,
  type ToolExtraDictionaryProvider,
} from '../../../extension/src/shared/review-messages';
import { Link } from '@/core/i18n/navigation';
import { getSeededDictionaryLookup } from '@/lib/dictionary-seed';
import { openExtensionDictionarySettings } from '@/lib/tool-dictionary-bridge';
import {
  PRINCETON_LICENSE,
  WORDNET_LICENSE,
  WORDNET_NAME,
  WORDNET_TERMS,
  type WordNetLookup,
} from '@/lib/wordnet';
import { m } from '@/paraglide/messages.js';
import { ReviewOfflineDictionary } from '@/blocks/review-offline-dictionary';
import { ChromeInstallButton } from '@/components/chrome-install-button';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

export interface DictionaryLookupSummary {
  word: string;
  primaryMeaning: string;
  example?: string;
  sourceLanguage: string;
}

interface ExtraDictionaryState {
  loading: boolean;
  result?: OnlineDictionaryResult;
  externalUrl?: string;
  needsPermission?: boolean;
  error?: string;
}

async function translateDefinitionsViaMicrosoft(
  definitions: string[],
  targetLocale: string,
  signal: AbortSignal
): Promise<Map<string, string>> {
  const translatedMap = new Map<string, string>();
  if (targetLocale === 'en') return translatedMap;
  const unique = Array.from(
    new Set(definitions.map((d) => d.trim()).filter(Boolean))
  ).slice(0, 24);
  if (!unique.length) return translatedMap;

  const res = await fetch('/api/public/dictionary-translate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    signal,
    body: JSON.stringify({
      texts: unique,
      from: 'en',
      to: targetLocale,
    }),
  });
  if (!res.ok) return translatedMap;
  const json = (await res.json()) as { data?: { translations?: string[] } };
  const list = json.data?.translations;
  if (!Array.isArray(list)) return translatedMap;
  for (let i = 0; i < unique.length; i++) {
    const src = unique[i]!;
    const dst = list[i]?.trim();
    if (dst && dst !== src) translatedMap.set(src, dst);
  }
  return translatedMap;
}

function phoneticSpeechLang(phonetic: string, fallbackLang: string): string {
  if (/\bUK\b|英/i.test(phonetic)) return 'en-GB';
  if (/\bUS\b|美/i.test(phonetic)) return 'en-US';
  return fallbackLang;
}

function PhoneticsBar({
  word,
  phonetics,
  fallbackLang,
}: {
  word: string;
  phonetics: string[];
  fallbackLang: string;
}) {
  if (!phonetics.length) return null;
  return (
    <div className="mb-3.5 flex flex-wrap items-center gap-2">
      {phonetics.map((p) => (
        <span
          key={p}
          className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-muted/60 px-2 py-0.5 font-mono text-xs text-muted-foreground"
        >
          <span>{p}</span>
          <button
            type="button"
            onClick={() =>
              speakDictionaryWord(word, phoneticSpeechLang(p, fallbackLang), () =>
                toast.error(m['tubitle.practice.speechUnavailable']())
              )
            }
            aria-label={`${m['tubitle.practice.pronounce']()} ${p}`}
            title={m['tubitle.practice.pronounce']()}
            className="inline-flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
          >
            <Volume2 className="size-3.5" aria-hidden="true" />
          </button>
        </span>
      ))}
    </div>
  );
}

function CollapsibleExample({
  text,
  lang,
}: {
  text: string;
  lang?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const isLong = text.length > 180;

  return (
    <blockquote className="mt-2 border-l-2 border-primary/35 pl-3 text-[13px] leading-relaxed text-muted-foreground">
      <p
        lang={lang || 'en'}
        dir="auto"
        className={`italic ${isLong && !expanded ? 'line-clamp-2' : ''}`}
      >
        {text}
      </p>
      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="mt-1 inline-flex items-center gap-0.5 text-xs font-medium text-primary hover:underline"
        >
          {expanded ? (
            <>
              <ChevronUp className="size-3.5" aria-hidden="true" />
              {m['tubitle.tools.dict.collapseExample']()}
            </>
          ) : (
            <>
              <ChevronDown className="size-3.5" aria-hidden="true" />
              {m['tubitle.tools.dict.expandExample']()}
            </>
          )}
        </button>
      )}
    </blockquote>
  );
}

function DictionarySectionSkeleton() {
  return (
    <div className="space-y-3 py-1" aria-busy="true">
      <div className="h-4 w-4/5 animate-pulse rounded bg-muted" />
      <div className="h-3.5 w-3/5 animate-pulse rounded bg-muted/70" />
      <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
    </div>
  );
}

function HighlightedContextSentence({
  sentence,
  word,
  lang,
}: {
  sentence: string;
  word: string;
  lang: string;
}) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = escaped
    ? sentence.split(new RegExp(`(${escaped})`, 'gi'))
    : [sentence];

  return (
    <blockquote
      lang={lang}
      dir="auto"
      className="mt-3 border-l-2 border-primary/45 bg-muted/40 py-1.5 pr-3 pl-3 font-serif text-[13.5px] leading-relaxed text-muted-foreground rounded-r-lg"
    >
      {parts.map((part, idx) =>
        part.toLowerCase() === word.toLowerCase() ? (
          <mark
            key={idx}
            className="rounded bg-primary/15 px-1 py-0.5 font-semibold text-foreground"
          >
            {part}
          </mark>
        ) : (
          <span key={idx}>{part}</span>
        )
      )}
    </blockquote>
  );
}

export function ToolDictionaryPanel({
  word,
  language = 'auto',
  locale,
  extensionState,
  extensionChecked = true,
  onSave,
  saved,
  saving,
  saveLabel,
  contextSentence,
  compact = false,
  showOfflineGuidance = true,
}: {
  word: string;
  language?: string;
  locale: string;
  extensionState: ToolDictionaryState | null;
  extensionChecked?: boolean;
  onSave?: (summary: DictionaryLookupSummary) => void;
  saved?: boolean;
  saving?: boolean;
  saveLabel?: string;
  contextSentence?: string;
  compact?: boolean;
  showOfflineGuidance?: boolean;
}) {
  const trimmed = word.trim();
  const detectedLang = trimmed
    ? dictionaryLanguage(trimmed, language === 'auto' ? '' : language)
    : 'en';
  const queryLang = detectedLang === 'auto' ? 'en' : detectedLang;
  const showWordNet = queryLang === 'en';
  const initialSeed = getSeededDictionaryLookup(trimmed, queryLang, locale);

  const [freeDict, setFreeDict] = useState<{
    loading: boolean;
    result?: OnlineDictionaryResult;
    translations?: Map<string, string>;
    translating?: boolean;
    error?: string;
  }>(() =>
    initialSeed
      ? {
          loading: false,
          result: initialSeed.freeDict,
          translations: initialSeed.translations,
          translating: false,
        }
      : { loading: Boolean(trimmed) }
  );

  const [wordnet, setWordnet] = useState<{
    loading: boolean;
    result?: WordNetLookup;
    translations?: Map<string, string>;
    translating?: boolean;
    error?: string;
  }>(() =>
    initialSeed
      ? {
          loading: false,
          result: initialSeed.wordnet,
          translations: initialSeed.translations,
          translating: false,
        }
      : { loading: Boolean(trimmed && showWordNet) }
  );

  const [extraStates, setExtraStates] = useState<
    Partial<Record<ToolExtraDictionaryProvider, ExtraDictionaryState>>
  >({});

  const extraFrameRef = useRef<HTMLIFrameElement>(null);
  const [extraFrameReady, setExtraFrameReady] = useState(false);

  const extraProviders = (extensionState?.extraProviders ?? []).filter((p) =>
    dictionarySupports(p, queryLang)
  );
  const customDictionaries = extensionState?.customDictionaries ?? [];
  const needsTranslation = locale !== 'en';

  const extraFrameOrigin = useMemo(() => {
    if (!extensionState?.extraBridgeUrl) return null;
    try {
      const url = new URL(extensionState.extraBridgeUrl);
      return `${url.protocol}//${url.host}`;
    } catch {
      return null;
    }
  }, [extensionState?.extraBridgeUrl]);

  // 1. FreeDictionaryAPI.com + Microsoft batch translation
  useEffect(() => {
    if (!trimmed) return;
    const seed = getSeededDictionaryLookup(trimmed, queryLang, locale);
    if (seed) {
      setFreeDict({
        loading: false,
        result: seed.freeDict,
        translations: seed.translations,
        translating: false,
      });
      return;
    }
    const controller = new AbortController();
    setFreeDict({ loading: true });

    void (async () => {
      try {
        const result = await lookupFreeDictionary(
          trimmed,
          queryLang,
          controller.signal
        );
        if (controller.signal.aborted) return;
        const visibleSenses = result.senses.slice(0, compact ? 5 : 10);
        setFreeDict({
          loading: false,
          result,
          translating: needsTranslation && visibleSenses.length > 0,
        });
        if (needsTranslation && visibleSenses.length > 0) {
          const defs = visibleSenses.flatMap((s) => s.definitions);
          const translations = await translateDefinitionsViaMicrosoft(
            defs,
            locale,
            controller.signal
          ).catch(() => new Map<string, string>());
          if (controller.signal.aborted) return;
          setFreeDict((prev) => ({
            ...prev,
            translating: false,
            translations,
          }));
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setFreeDict({
            loading: false,
            error: error instanceof Error ? error.message : 'Lookup failed',
          });
        }
      }
    })().catch(() => undefined);

    return () => controller.abort();
  }, [trimmed, queryLang, locale, compact, needsTranslation]);

  // 2. Open English WordNet + Microsoft batch translation (English only)
  useEffect(() => {
    if (!trimmed || !showWordNet) {
      setWordnet({ loading: false });
      return;
    }
    const seed = getSeededDictionaryLookup(trimmed, queryLang, locale);
    if (seed) {
      setWordnet({
        loading: false,
        result: seed.wordnet,
        translations: seed.translations,
        translating: false,
      });
      return;
    }
    const controller = new AbortController();
    setWordnet({ loading: true });

    void (async () => {
      try {
        const res = await fetch(
          `/api/public/wordnet?word=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { data?: WordNetLookup };
        const result = json.data;
        if (controller.signal.aborted) return;
        const visibleSenses = result?.senses.slice(0, compact ? 4 : 8) ?? [];
        setWordnet({
          loading: false,
          result,
          translating: needsTranslation && visibleSenses.length > 0,
        });
        if (needsTranslation && visibleSenses.length > 0) {
          const defs = visibleSenses.flatMap((s) => s.definitions);
          const translations = await translateDefinitionsViaMicrosoft(
            defs,
            locale,
            controller.signal
          ).catch(() => new Map<string, string>());
          if (controller.signal.aborted) return;
          setWordnet((prev) => ({
            ...prev,
            translating: false,
            translations,
          }));
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setWordnet({
            loading: false,
            error: error instanceof Error ? error.message : 'Lookup failed',
          });
        }
      }
    })().catch(() => undefined);

    return () => controller.abort();
  }, [trimmed, showWordNet, locale, compact, needsTranslation]);

  // 3. Extra Extension Online Dictionaries (Bing / Youdao) via extension iframe bridge
  useEffect(() => {
    if (
      !trimmed ||
      !extraProviders.length ||
      !extraFrameReady ||
      !extraFrameOrigin ||
      !extraFrameRef.current?.contentWindow
    ) {
      return;
    }

    const activeRequestIds = new Map<string, ToolExtraDictionaryProvider>();
    const initial: Partial<
      Record<ToolExtraDictionaryProvider, ExtraDictionaryState>
    > = {};
    for (const provider of extraProviders) {
      initial[provider] = { loading: true };
    }
    setExtraStates(initial);

    function onMessage(event: MessageEvent) {
      if (
        event.origin !== extraFrameOrigin ||
        event.source !== extraFrameRef.current?.contentWindow
      )
        return;
      const data = event.data;
      if (
        data?.type !== TOOL_EXTRA_DICTIONARY_RESULT ||
        typeof data.requestId !== 'string' ||
        !activeRequestIds.has(data.requestId)
      )
        return;
      const provider = activeRequestIds.get(data.requestId)!;
      setExtraStates((prev) => ({
        ...prev,
        [provider]: {
          loading: false,
          result: data.result as OnlineDictionaryResult | undefined,
          externalUrl:
            typeof data.externalUrl === 'string' ? data.externalUrl : undefined,
          needsPermission: Boolean(data.needsPermission),
          error: typeof data.error === 'string' ? data.error : undefined,
        },
      }));
    }

    window.addEventListener('message', onMessage);
    for (const provider of extraProviders) {
      const requestId = crypto.randomUUID();
      activeRequestIds.set(requestId, provider);
      extraFrameRef.current.contentWindow.postMessage(
        {
          type: TOOL_EXTRA_DICTIONARY_LOOKUP,
          requestId,
          provider,
          word: trimmed,
          language: queryLang,
        },
        extraFrameOrigin
      );
    }

    return () => {
      window.removeEventListener('message', onMessage);
      activeRequestIds.clear();
    };
  }, [
    trimmed,
    queryLang,
    extraProviders.join(','),
    extraFrameReady,
    extraFrameOrigin,
  ]);

  if (!trimmed) return null;

  const firstFreeDef = freeDict.result?.senses[0]?.definitions[0] || '';
  const firstWordnetDef = wordnet.result?.senses[0]?.definitions[0] || '';
  const primaryMeaning =
    freeDict.translations?.get(firstFreeDef) ||
    wordnet.translations?.get(firstWordnetDef) ||
    firstFreeDef ||
    firstWordnetDef ||
    '';
  const primaryExample =
    freeDict.result?.senses[0]?.examples[0] ||
    wordnet.result?.senses[0]?.examples[0] ||
    undefined;

  const customLinks = customDictionaries.flatMap((entry) => {
    const template = parseCustomDictionaryUrl(entry.url);
    return template
      ? [
          {
            id: entry.id,
            name: entry.name,
            href: customDictionaryUrl(template, trimmed),
          },
        ]
      : [];
  });

  const providerTitle = (provider: ToolExtraDictionaryProvider) =>
    provider === 'bing'
      ? m['tubitle.tools.dict.bingTitle']()
      : m['tubitle.tools.dict.youdaoTitle']();

  const jumpLinks = [
    ...(showOfflineGuidance || extensionState?.offlineConfigured
      ? [{ id: 'dict-offline', label: m['tubitle.tools.dict.offlineTitle']() }]
      : []),
    { id: 'dict-free', label: FREE_DICTIONARY_NAME },
    ...(showWordNet
      ? [{ id: 'dict-wordnet', label: m['tubitle.tools.dict.wordnetTitle']() }]
      : []),
    ...extraProviders.map((p) => ({
      id: `dict-extra-${p}`,
      label: providerTitle(p),
    })),
    ...(customLinks.length
      ? [
          {
            id: 'dict-custom',
            label: m['tubitle.tools.dict.customDictTitle'](),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-5">
      {/* Hidden extension helper frame for Bing / Youdao lookups */}
      {extensionState?.extraBridgeUrl && extraProviders.length > 0 && (
        <iframe
          ref={extraFrameRef}
          src={extensionState.extraBridgeUrl}
          title="Extension dictionary bridge"
          onLoad={() => setExtraFrameReady(true)}
          className="hidden"
          aria-hidden="true"
        />
      )}

      {/* Word Headword Editorial Banner (Word + Speaker on left, Bookmark on right, instant tooltips) */}
      <section className="rounded-2xl border border-border bg-card p-5 shadow-xs sm:px-8 sm:py-6">
        <TooltipProvider delay={120}>
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h2
                className={`font-serif font-semibold tracking-tight text-foreground ${compact ? 'text-2xl' : 'text-3xl sm:text-4xl'}`}
                lang={queryLang}
                dir="auto"
              >
                {freeDict.result?.lemma || trimmed}
              </h2>
              <Tooltip>
                <TooltipTrigger
                  type="button"
                  onClick={() =>
                    speakDictionaryWord(trimmed, queryLang, () =>
                      toast.error(m['tubitle.practice.speechUnavailable']())
                    )
                  }
                  aria-label={m['tubitle.practice.pronounce']()}
                  className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                >
                  <Volume2 className="size-[18px]" aria-hidden="true" />
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={6} className="z-[70]">
                  {m['tubitle.practice.pronounce']()}
                </TooltipContent>
              </Tooltip>
            </div>

            {onSave && (
              <Tooltip>
                <TooltipTrigger
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    onSave({
                      word: freeDict.result?.lemma || trimmed,
                      primaryMeaning,
                      example: primaryExample,
                      sourceLanguage: queryLang,
                    })
                  }
                  aria-label={
                    saved
                      ? m['tubitle.tools.dict.savedToLibrary']()
                      : saveLabel || m['tubitle.tools.dict.saveToLibrary']()
                  }
                  className={`inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors disabled:opacity-50 ${
                    saved
                      ? 'bg-primary/12 text-primary'
                      : 'text-muted-foreground hover:bg-primary/10 hover:text-primary'
                  }`}
                >
                  {saved ? (
                    <BookmarkCheck className="size-[18px]" aria-hidden="true" />
                  ) : (
                    <Bookmark className="size-[18px]" aria-hidden="true" />
                  )}
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={6} className="z-[70]">
                  {saved
                    ? m['tubitle.tools.dict.savedToLibrary']()
                    : saveLabel || m['tubitle.tools.dict.saveToLibrary']()}
                </TooltipContent>
              </Tooltip>
            )}
          </div>
        </TooltipProvider>

        {contextSentence?.trim() && (
          <HighlightedContextSentence
            sentence={contextSentence.trim()}
            word={trimmed}
            lang={queryLang}
          />
        )}

        {!compact && jumpLinks.length > 1 && (
          <nav
            aria-label="Dictionary sources"
            className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-border/80 pt-3.5"
          >
            {jumpLinks.map((item, idx) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-foreground"
              >
                <span className="inline-flex size-4 items-center justify-center rounded-full bg-primary/15 text-[10px] font-bold text-primary">
                  {idx + 1}
                </span>
                {item.label}
              </a>
            ))}
          </nav>
        )}
      </section>

      {/* ① Offline Dictionary (3 clean states: Not Installed / Installed Not Configured / Configured Result) */}
      {(showOfflineGuidance || extensionState?.offlineConfigured) && (
        <section
          id="dict-offline"
          className="scroll-mt-24 rounded-2xl border border-primary/25 bg-card p-5 shadow-xs sm:px-8 sm:py-6"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border/80 pb-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <HardDrive className="size-4 text-primary" aria-hidden="true" />
              {m['tubitle.tools.dict.offlineTitle']()}
            </h3>
            {extensionState?.offlineConfigured ? (
              <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                {extensionState.offlineName ||
                  m['tubitle.tools.dict.offlinePrivacy']()}
              </span>
            ) : (
              <Link
                href="/offline-dictionary"
                className="text-xs font-medium text-primary underline-offset-4 hover:underline"
              >
                {m['tubitle.dictionaryGuide.nav']()} →
              </Link>
            )}
          </div>

          {extensionState?.offlineConfigured && extensionState.dictionaryUrl ? (
            <div className="overflow-hidden rounded-xl border border-border bg-white">
              <ReviewOfflineDictionary
                word={trimmed}
                url={extensionState.dictionaryUrl}
                hideHeading
              />
            </div>
          ) : extensionState ? (
            <div className="flex flex-col items-start justify-between gap-4 rounded-xl bg-primary/5 p-4 sm:flex-row sm:items-center">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  {m['tubitle.tools.dict.offlineSetupTitle']()}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {m['tubitle.tools.dict.offlineSetupDesc']()}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                className="shrink-0 gap-1.5"
                onClick={() => {
                  void openExtensionDictionarySettings().then((ok) => {
                    if (!ok) {
                      toast.info(m['tubitle.tools.dict.offlineSetupDesc']());
                    }
                  });
                }}
              >
                <Settings className="size-4" aria-hidden="true" />
                {m['tubitle.tools.dict.offlineSetupBtn']()}
              </Button>
            </div>
          ) : (
            <div className="flex flex-col items-start justify-between gap-4 rounded-xl bg-primary/5 p-4 sm:flex-row sm:items-center">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  {m['tubitle.tools.dict.offlineInstallTitle']()}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {m['tubitle.tools.dict.offlineInstallDesc']()}
                </p>
              </div>
              <div className="shrink-0">
                <ChromeInstallButton />
              </div>
            </div>
          )}
        </section>
      )}

      {/* ② FreeDictionaryAPI.com (with Microsoft Translation to Site Locale) */}
      <section
        id="dict-free"
        className="scroll-mt-24 rounded-2xl border border-border bg-card p-5 shadow-xs sm:px-8 sm:py-6"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border/80 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-foreground">
              {FREE_DICTIONARY_NAME}
            </h3>
            {needsTranslation &&
              (freeDict.translating ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                  <Languages className="size-3" aria-hidden="true" />
                  {m['tubitle.tools.dict.translating']()}
                </span>
              ) : (freeDict.translations?.size ?? 0) > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                  <Languages className="size-3" aria-hidden="true" />
                  {m['tubitle.tools.dict.translatedByMicrosoft']()}
                </span>
              ) : null)}
          </div>
          {freeDict.result?.sourceUrl && (
            <a
              href={freeDict.result.sourceUrl}
              target="_blank"
              rel="nofollow noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-primary"
            >
              Wiktionary{' '}
              <ExternalLink className="size-3" aria-hidden="true" />
            </a>
          )}
        </div>

        {freeDict.loading ? (
          <DictionarySectionSkeleton />
        ) : freeDict.error ? (
          <p className="text-sm text-muted-foreground">
            {m['tubitle.tools.dict.unavailable']()}
          </p>
        ) : !freeDict.result?.senses.length ? (
          <p className="text-sm text-muted-foreground">
            {m['tubitle.tools.dict.noResult']()}
          </p>
        ) : (
          <>
            <PhoneticsBar
              word={freeDict.result.lemma || trimmed}
              phonetics={freeDict.result.phonetics ?? []}
              fallbackLang={queryLang}
            />
            <ol className="space-y-4">
              {freeDict.result.senses
                .slice(0, compact ? 5 : 10)
                .map((sense, i) => (
                  <li
                    key={i}
                    className="border-b border-border/50 pb-4 last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground">
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        {sense.definitions.map((def, defIdx) => {
                          const translated = freeDict.translations?.get(
                            def.trim()
                          );
                          return (
                            <div key={defIdx} className="space-y-1">
                              <p className="text-[15px] leading-relaxed font-medium text-foreground">
                                {defIdx === 0 && sense.partOfSpeech && (
                                  <span className="mr-2 inline-block rounded bg-primary/10 px-1.5 py-0.5 align-middle text-[11px] font-semibold text-primary">
                                    {sense.partOfSpeech}
                                  </span>
                                )}
                                <span lang="en">{def}</span>
                              </p>
                              {translated && (
                                <p
                                  className="text-sm leading-relaxed text-primary dark:text-primary"
                                  lang={locale}
                                >
                                  {translated}
                                </p>
                              )}
                            </div>
                          );
                        })}
                        {sense.examples
                          .slice(0, compact ? 1 : 2)
                          .map((ex, j) => (
                            <CollapsibleExample
                              key={j}
                              text={ex}
                              lang={queryLang}
                            />
                          ))}
                      </div>
                    </div>
                  </li>
                ))}
            </ol>
          </>
        )}

        {!!freeDict.result?.senses.length && (
          <p className="mt-4 border-t border-border/60 pt-3 text-xs text-muted-foreground">
            <a
              href={FREE_DICTIONARY_SITE}
              target="_blank"
              rel="nofollow noopener noreferrer"
              className="underline-offset-4 hover:underline"
            >
              {FREE_DICTIONARY_NAME}
            </a>{' '}
            ·{' '}
            <a
              href={FREE_DICTIONARY_LICENSE}
              target="_blank"
              rel="nofollow noopener noreferrer"
              className="underline-offset-4 hover:underline"
            >
              CC BY-SA 4.0
            </a>
          </p>
        )}
      </section>

      {/* ③ Open English WordNet (English queries only, with Microsoft Translation to Site Locale) */}
      {showWordNet && (
        <section
          id="dict-wordnet"
          className="scroll-mt-24 rounded-2xl border border-border bg-card p-5 shadow-xs sm:px-8 sm:py-6"
        >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border/80 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-foreground">
              {m['tubitle.tools.dict.wordnetTitle']()}
            </h3>
            {needsTranslation &&
              (wordnet.translating ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                  <Languages className="size-3" aria-hidden="true" />
                  {m['tubitle.tools.dict.translating']()}
                </span>
              ) : (wordnet.translations?.size ?? 0) > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                  <Languages className="size-3" aria-hidden="true" />
                  {m['tubitle.tools.dict.translatedByMicrosoft']()}
                </span>
              ) : null)}
          </div>
          <a
            href={WORDNET_TERMS}
            target="_blank"
            rel="nofollow noopener noreferrer"
            className="text-xs text-muted-foreground transition-colors hover:text-primary"
          >
            CC BY 4.0
          </a>
        </div>

        {wordnet.loading ? (
          <DictionarySectionSkeleton />
        ) : wordnet.error ? (
          <p className="text-sm text-muted-foreground">
            {m['tubitle.tools.dict.unavailable']()}
          </p>
        ) : !wordnet.result?.senses.length ? (
          <p className="text-sm text-muted-foreground">
            {m['tubitle.tools.dict.noResult']()}
          </p>
        ) : (
          <ol className="space-y-4">
            {wordnet.result.senses
              .slice(0, compact ? 4 : 8)
              .map((sense, i) => (
                <li
                  key={i}
                  className="border-b border-border/50 pb-4 last:border-b-0 last:pb-0"
                >
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      {sense.definitions.map((def, defIdx) => {
                        const translated = wordnet.translations?.get(
                          def.trim()
                        );
                        return (
                          <div key={defIdx} className="space-y-1">
                            <p className="text-[15px] leading-relaxed font-medium text-foreground">
                              {defIdx === 0 && sense.partOfSpeech && (
                                <span className="mr-2 inline-block rounded bg-muted px-1.5 py-0.5 align-middle text-[11px] font-semibold text-muted-foreground">
                                  {sense.partOfSpeech}
                                </span>
                              )}
                              <span lang="en">{def}</span>
                            </p>
                            {translated && (
                              <p
                                className="text-sm leading-relaxed text-primary dark:text-primary"
                                lang={locale}
                              >
                                {translated}
                              </p>
                            )}
                          </div>
                        );
                      })}
                      {sense.examples.slice(0, 1).map((ex, j) => (
                        <CollapsibleExample key={j} text={ex} />
                      ))}
                    </div>
                  </div>
                </li>
              ))}
          </ol>
        )}

        {!!wordnet.result?.senses.length && (
          <p className="mt-4 border-t border-border/60 pt-3 text-xs text-muted-foreground">
            <a
              href={WORDNET_TERMS}
              target="_blank"
              rel="nofollow noopener noreferrer"
              className="underline-offset-4 hover:underline"
            >
              {WORDNET_NAME}
            </a>{' '}
            /{' '}
            <a
              href={PRINCETON_LICENSE}
              target="_blank"
              rel="nofollow noopener noreferrer"
              className="underline-offset-4 hover:underline"
            >
              Princeton WordNet
            </a>{' '}
            ·{' '}
            <a
              href={WORDNET_LICENSE}
              target="_blank"
              rel="nofollow noopener noreferrer"
              className="underline-offset-4 hover:underline"
            >
              CC BY 4.0
            </a>
          </p>
        )}
      </section>
      )}

      {/* ④ Extra Extension Dictionaries (Bing / Youdao — appended when extension is installed & enabled) */}
      {extraProviders.map((provider) => {
        const state = extraStates[provider];
        const title = providerTitle(provider);
        return (
          <section
            key={provider}
            id={`dict-extra-${provider}`}
            className="scroll-mt-24 rounded-2xl border border-border bg-card p-5 shadow-xs sm:px-8 sm:py-6"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border/80 pb-3">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-foreground">
                  {title}
                </h3>
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                  {m['tubitle.tools.dict.extensionBadge']()}
                </span>
              </div>
              {state?.externalUrl && (
                <a
                  href={state.externalUrl}
                  target="_blank"
                  rel="nofollow noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-primary"
                >
                  {title}{' '}
                  <ExternalLink className="size-3" aria-hidden="true" />
                </a>
              )}
            </div>

            {!state || state.loading ? (
              <DictionarySectionSkeleton />
            ) : state.needsPermission ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/50 p-3.5 text-sm">
                <span className="text-muted-foreground">
                  {m['tubitle.tools.dict.permissionNeeded']()}
                </span>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => void openExtensionDictionarySettings()}
                >
                  {m['tubitle.tools.dict.openSettings']()}
                </Button>
              </div>
            ) : state.error ? (
              <p className="text-sm text-muted-foreground">
                {m['tubitle.tools.dict.unavailable']()}
              </p>
            ) : !state.result?.senses.length ? (
              <p className="text-sm text-muted-foreground">
                {m['tubitle.tools.dict.noResult']()}
              </p>
            ) : (
              <div className="space-y-3">
                <PhoneticsBar
                  word={state.result.lemma || trimmed}
                  phonetics={state.result.phonetics ?? []}
                  fallbackLang={queryLang}
                />
                <ol className="space-y-3">
                  {state.result.senses.slice(0, 8).map((sense, i) => (
                    <li
                      key={i}
                      className="border-b border-border/50 pb-3 last:border-b-0 last:pb-0"
                    >
                      <p className="text-[15px] leading-relaxed text-foreground">
                        {sense.partOfSpeech && (
                          <span className="mr-2 inline-block rounded bg-primary/10 px-1.5 py-0.5 align-middle text-[11px] font-semibold text-primary">
                            {sense.partOfSpeech}
                          </span>
                        )}
                        {sense.definitions.join('；')}
                      </p>
                      {sense.examples.slice(0, 2).map((ex, j) => (
                        <CollapsibleExample key={j} text={ex} />
                      ))}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </section>
        );
      })}

      {/* Custom Dictionaries configured in extension */}
      {customLinks.length > 0 && (
        <section
          id="dict-custom"
          className="scroll-mt-24 rounded-2xl border border-border bg-card p-5 shadow-xs sm:px-8 sm:py-6"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <BookMarked className="size-4 text-primary" aria-hidden="true" />
              {m['tubitle.tools.dict.customDictTitle']()}
            </h3>
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
              {m['tubitle.tools.dict.extensionBadge']()}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {customLinks.map((item) => (
              <a
                key={item.id}
                href={item.href}
                target="_blank"
                rel="nofollow noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:border-primary hover:bg-primary/5 hover:text-primary"
              >
                <span>{item.name}</span>
                <ExternalLink
                  className="size-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
