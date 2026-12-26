import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { ArrowRight, Search, ShieldCheck, Sparkles, X } from 'lucide-react';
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
import { m } from '@/paraglide/messages.js';
import { getLocale, locales } from '@/paraglide/runtime.js';
import { Footer } from '@/blocks/footer';
import { Header } from '@/blocks/header';
import {
  ToolDictionaryPanel,
  type DictionaryLookupSummary,
} from '@/blocks/tool-dictionary-panel';
import { ChromeInstallButton } from '@/components/chrome-install-button';
import { Button } from '@/components/ui/button';

const SAMPLE_WORDS: Array<{ word: string; lang: string }> = [
  { word: 'experience', lang: 'auto' },
  { word: 'curious', lang: 'auto' },
  { word: '生活', lang: 'zh' },
  { word: '경험', lang: 'ko' },
  { word: '挑戦', lang: 'ja' },
  { word: 'voyage', lang: 'fr' },
];

const QUERY_LANGUAGES = [
  { value: 'auto', label: null },
  { value: 'en', label: 'English' },
  { value: 'zh', label: '中文' },
  { value: 'ja', label: '日本語' },
  { value: 'ko', label: '한국어' },
  { value: 'fr', label: 'Français' },
  { value: 'es', label: 'Español' },
  { value: 'de', label: 'Deutsch' },
  { value: 'it', label: 'Italiano' },
  { value: 'pt', label: 'Português' },
  { value: 'ru', label: 'Русский' },
] as const;

function initialQueryLang(): string {
  if (typeof window === 'undefined') return 'auto';
  const raw = new URLSearchParams(window.location.search).get('lang')?.trim();
  return raw && QUERY_LANGUAGES.some((item) => item.value === raw)
    ? raw
    : 'auto';
}

export const Route = createFileRoute('/tools/dictionary')({
  loader: () => {
    const locale = getLocale();
    return { locale };
  },
  head: ({ loaderData }) => {
    const locale = loaderData?.locale ?? 'en';
    const title = `${m['tubitle.tools.dict.title']({}, { locale })} | ${envConfigs.app_name}`;
    const description = m['tubitle.tools.dict.description']({}, { locale });
    return marketingPageHead(
      '/tools/dictionary',
      locale,
      title,
      description,
      locales
    );
  },
  component: DictionaryToolPage,
});

function initialQueryWord(): string {
  if (typeof window === 'undefined') return 'experience';
  return (
    new URLSearchParams(window.location.search).get('q')?.trim() || 'experience'
  );
}

function DictionaryToolPage() {
  const { locale } = Route.useLoaderData();
  const { data: session } = useSession();
  const [inputValue, setInputValue] = useState(initialQueryWord);
  const [activeWord, setActiveWord] = useState(initialQueryWord);
  const [queryLang, setQueryLang] = useState(initialQueryLang);
  const [saving, setSaving] = useState(false);
  const [savedWords, setSavedWords] = useState<Set<string>>(() => new Set());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const { data: extensionState = null, isFetched: extensionChecked } = useQuery(
    {
      queryKey: ['tubitle-tool-dictionary-state'],
      queryFn: readToolDictionaryState,
      refetchOnWindowFocus: true,
    }
  );

  function submitSearch(word: string, lang = queryLang) {
    const cleaned = word.trim();
    if (!cleaned) return;
    setInputValue(cleaned);
    setActiveWord(cleaned);
    setQueryLang(lang);
    const url = new URL(window.location.href);
    url.searchParams.set('q', cleaned);
    if (lang && lang !== 'auto') url.searchParams.set('lang', lang);
    else url.searchParams.delete('lang');
    window.history.replaceState({}, '', url.toString());
  }

  async function handleSaveWord(summary: DictionaryLookupSummary) {
    if (!session?.user) {
      toast.info(m['tubitle.tools.dict.signInToSave']());
      return;
    }
    setSaving(true);
    try {
      await apiPost('/api/tools/learning', {
        clientRecordId: `dict-${crypto.randomUUID()}`,
        kind: 'word',
        text: summary.word,
        sourceLanguage: summary.sourceLanguage || 'en',
        targetLanguage: locale,
        translation: summary.primaryMeaning.slice(0, 4000),
        context: (summary.example || '').slice(0, 4000),
        contextParagraph: (summary.example || '').slice(0, 4000),
        videoId: '',
        videoTitle: m['tubitle.tools.dict.title'](),
        startSeconds: 0,
        sourceType: 'dictionary',
      });
      setSavedWords((prev) => new Set(prev).add(summary.word.toLowerCase()));
      toast.success(m['tubitle.tools.dict.savedToLibrary']());
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : m['tubitle.library.saveError']()
      );
    } finally {
      setSaving(false);
    }
  }

  const pageUrl = localizedPageLinks('/tools/dictionary', locale, locales)
    .canonical;
  const faqs = [
    {
      q: m['tubitle.tools.dict.faq1Q'](),
      a: m['tubitle.tools.dict.faq1A'](),
    },
    {
      q: m['tubitle.tools.dict.faq2Q'](),
      a: m['tubitle.tools.dict.faq2A'](),
    },
    {
      q: m['tubitle.tools.dict.faq3Q'](),
      a: m['tubitle.tools.dict.faq3A'](),
    },
  ];
  const webAppJsonLd = buildWebApplicationJsonLd(
    m['tubitle.tools.dict.title'](),
    m['tubitle.tools.dict.description'](),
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
        {/* Focused Editorial Search Studio — flush with SiteHeader max-w-6xl */}
        <section className="mb-6 rounded-2xl border border-border bg-gradient-to-b from-primary/[0.05] via-card to-card px-6 py-7 text-center shadow-xs sm:px-10 sm:py-9">
          <div className="mb-3 flex flex-wrap items-center justify-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
              <Sparkles className="size-3.5" aria-hidden="true" />
              {m['tubitle.tools.dict.eyebrow']()}
            </span>
            {extensionState?.offlineConfigured && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="size-3.5" aria-hidden="true" />
                {m['tubitle.tools.dict.extensionConnected']()}
              </span>
            )}
          </div>

          <h1 className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            {m['tubitle.tools.dict.heading']()}
          </h1>
          <p className="mx-auto mt-2.5 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            {m['tubitle.tools.dict.subheading']()}
          </p>

          <form
            className="mx-auto mt-6 flex max-w-2xl flex-col gap-2 sm:flex-row sm:items-center"
            onSubmit={(e) => {
              e.preventDefault();
              submitSearch(inputValue);
            }}
          >
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <div className="relative flex min-w-0 flex-1 items-center">
                <Search
                  className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  ref={inputRef}
                  type="text"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder={m['tubitle.tools.dict.placeholder']()}
                  aria-label={m['tubitle.tools.dict.placeholder']()}
                  autoComplete="off"
                  spellCheck={false}
                  className="h-12 w-full rounded-xl border border-input bg-background pr-10 pl-10 text-base text-foreground shadow-xs outline-none transition-shadow placeholder:text-muted-foreground focus:border-primary focus:ring-3 focus:ring-primary/15"
                />
                {inputValue && (
                  <button
                    type="button"
                    aria-label={m['tubitle.tools.dict.clearSearch']()}
                    onClick={() => {
                      setInputValue('');
                      inputRef.current?.focus();
                    }}
                    className="absolute right-2.5 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              <Button
                type="submit"
                className="h-12 shrink-0 rounded-xl px-5 text-sm font-semibold sm:px-6"
              >
                {m['tubitle.tools.dict.searchBtn']()}
              </Button>
            </div>
            <select
              aria-label={m['tubitle.tools.dict.langLabel']()}
              value={queryLang}
              onChange={(e) => {
                const nextLang = e.target.value;
                setQueryLang(nextLang);
                if (activeWord.trim()) submitSearch(activeWord, nextLang);
              }}
              className="h-10 w-full shrink-0 rounded-xl border border-input bg-background px-3 py-0 text-sm leading-normal font-medium text-foreground shadow-xs outline-none focus:border-primary focus:ring-3 focus:ring-primary/15 sm:order-first sm:h-12 sm:w-auto"
            >
              {QUERY_LANGUAGES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label ?? m['tubitle.tools.dict.langAuto']()}
                </option>
              ))}
            </select>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 text-xs text-muted-foreground">
            <span className="mr-1">{m['tubitle.tools.dict.quickTry']()}</span>
            {SAMPLE_WORDS.map(({ word, lang }) => (
              <button
                key={`${lang}-${word}`}
                type="button"
                onClick={() => submitSearch(word, lang)}
                className={`rounded-full border px-3 py-1 transition-colors ${
                  activeWord.toLowerCase() === word.toLowerCase()
                    ? 'border-primary bg-primary/10 font-semibold text-primary'
                    : 'border-border bg-background/80 hover:border-primary/50 hover:text-foreground'
                }`}
              >
                {word}
              </button>
            ))}
          </div>
        </section>

        {/* Single-Column Ordered Dictionary Stack:
            1. Offline Dictionary (install / setup / result)
            2. FreeDictionaryAPI.com (multi-language + Microsoft translation)
            3. Open English WordNet (English only + Microsoft translation)
            4. Extension Extra Dictionaries (Bing / Youdao / Custom) */}
        <ToolDictionaryPanel
          word={activeWord}
          language={queryLang}
          locale={locale}
          extensionState={extensionState}
          extensionChecked={extensionChecked}
          onSave={handleSaveWord}
          saved={savedWords.has(activeWord.toLowerCase())}
          saving={saving}
          showOfflineGuidance
        />

        {/* How It Works & Use Cases (SEO depth for MDX / MDict browser reader) */}
        <section className="mt-10 rounded-2xl border border-border bg-card p-6 shadow-xs sm:p-8">
          <div className="max-w-3xl">
            <h2 className="font-serif text-xl font-semibold text-foreground sm:text-2xl">
              {m['tubitle.tools.dict.guideHeading']()}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {m['tubitle.tools.dict.guideIntro']()}
            </p>
          </div>
          <div className="mt-6 grid gap-5 md:grid-cols-3">
            {[
              {
                num: '01',
                title: m['tubitle.tools.dict.guide1Title'](),
                desc: m['tubitle.tools.dict.guide1Desc'](),
              },
              {
                num: '02',
                title: m['tubitle.tools.dict.guide2Title'](),
                desc: m['tubitle.tools.dict.guide2Desc'](),
              },
              {
                num: '03',
                title: m['tubitle.tools.dict.guide3Title'](),
                desc: m['tubitle.tools.dict.guide3Desc'](),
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
        <section className="mt-8 flex flex-col items-start justify-between gap-5 rounded-2xl border border-primary/25 bg-gradient-to-r from-primary/8 via-primary/4 to-card p-6 shadow-xs sm:flex-row sm:items-center sm:px-8 sm:py-7">
          <div className="max-w-2xl">
            <h2 className="font-serif text-lg font-semibold text-foreground sm:text-xl">
              {m['tubitle.tools.dict.bannerTitle']()}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              {m['tubitle.tools.dict.bannerDesc']()}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <ChromeInstallButton
              utm={{ source: 'website', medium: 'tool_dictionary_cta' }}
            />
            <Link
              href="/youtube-ai-speaking"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              {m['tubitle.tools.dict.bannerSecondary']()}
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>

        {/* Editorial FAQ — balanced 3-column grid on desktop */}
        <section className="mt-8 rounded-2xl border border-border bg-card p-6 shadow-xs sm:p-8">
          <h2 className="font-serif text-xl font-semibold text-foreground">
            FAQ
          </h2>
          <dl className="mt-5 grid gap-6 md:grid-cols-3">
            {faqs.map((item) => (
              <div
                key={item.q}
                className="rounded-xl border border-border/70 bg-muted/25 p-4"
              >
                <dt className="text-sm font-semibold leading-snug text-foreground">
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

      <Footer />
    </div>
  );
}
