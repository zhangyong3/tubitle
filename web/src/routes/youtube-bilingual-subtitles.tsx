import { useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import {
  ArrowRight,
  BookOpen,
  Captions,
  Check,
  Download,
  EyeOff,
  Languages,
  Play,
  Sparkles,
  X,
} from 'lucide-react';

import { envConfigs } from '@/config';
import { Link } from '@/core/i18n/navigation';
import {
  buildFaqPageJsonLd,
  buildSoftwareApplicationJsonLd,
  localizedPageLinks,
} from '@/lib/marketing-seo';
import { m } from '@/paraglide/messages.js';
import { getLocale, locales, type Locale } from '@/paraglide/runtime.js';
import { Footer } from '@/blocks/footer';
import { Header } from '@/blocks/header';
import { ChromeInstallButton } from '@/components/chrome-install-button';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { getBilingualLandingCopy } from '@/content/youtube-bilingual-subtitles';

const INSTALL_UTM = {
  source: 'website',
  medium: 'lp_youtube_bilingual_subtitles',
} as const;

export const Route = createFileRoute('/youtube-bilingual-subtitles')({
  loader: () => {
    const locale = getLocale();
    return { locale };
  },
  head: ({ loaderData }) => {
    const locale = (loaderData?.locale ?? 'en') as Locale;
    const copy = getBilingualLandingCopy(locale);
    const { canonical, alternates } = localizedPageLinks(
      '/youtube-bilingual-subtitles',
      locale,
      locales
    );
    const title = `${copy.metaTitle} | ${envConfigs.app_name}`;
    const image = new URL(
      '/images/product/workspace-bbc-earth.jpg',
      envConfigs.app_url
    ).href;

    return {
      meta: [
        { title },
        { name: 'description', content: copy.metaDescription },
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: envConfigs.app_name },
        { property: 'og:title', content: title },
        { property: 'og:description', content: copy.metaDescription },
        { property: 'og:url', content: canonical },
        { property: 'og:image', content: image },
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:title', content: title },
        { name: 'twitter:description', content: copy.metaDescription },
        { name: 'twitter:image', content: image },
      ],
      links: [{ rel: 'canonical', href: canonical }, ...alternates],
    };
  },
  component: YouTubeBilingualSubtitlesPage,
});

function YouTubeBilingualSubtitlesPage() {
  const { locale } = Route.useLoaderData();
  const copy = getBilingualLandingCopy(locale as Locale);
  const [previewMode, setPreviewMode] = useState<'bilingual' | 'source' | 'blur'>(
    'bilingual'
  );
  const [revealedIdx, setRevealedIdx] = useState<number | null>(null);
  const [activeWordIdx, setActiveWordIdx] = useState<number>(0);

  const { canonical } = localizedPageLinks(
    '/youtube-bilingual-subtitles',
    locale as Locale,
    locales
  );
  const schemas = [
    buildSoftwareApplicationJsonLd(locale, copy.metaDescription, canonical),
    buildFaqPageJsonLd(copy.faqs),
  ];

  const stepIcons = [Play, BookOpen, Sparkles];
  const featureIcons = [Captions, BookOpen, Languages, Download];
  const currentModeInfo =
    copy.previewModes.find((item) => item.id === previewMode) ??
    copy.previewModes[0];
  const activeCue = copy.previewCues[activeWordIdx] ?? copy.previewCues[0];

  return (
    <div className="tt-marketing bg-background text-foreground flex min-h-screen flex-col">
      {schemas.map((schema, idx) => (
        <script
          key={idx}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
        />
      ))}
      <a className="tt-skip" href="#main-content">
        {m['tubitle.home.skip_to_content']()}
      </a>
      <Header />

      <main id="main-content" className="flex-1">
        {/* 1. Hero */}
        <section className="tt-container pt-10 pb-14 md:pt-16 md:pb-20">
          <div className="mx-auto max-w-4xl text-center">
            <p className="tt-eyebrow mb-4 inline-flex items-center gap-2">
              <Captions className="size-3.5" aria-hidden="true" />
              {copy.eyebrow}
            </p>
            <h1 className="font-display text-foreground mx-auto max-w-3xl text-3xl leading-[1.14] font-semibold tracking-tight text-balance sm:text-5xl">
              {copy.h1}
            </h1>
            <p className="text-muted-foreground mx-auto mt-5 max-w-2xl text-base leading-relaxed sm:text-lg">
              {copy.subtitle}
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <ChromeInstallButton utm={INSTALL_UTM} />
              <Link
                href="/youtube-ai-speaking"
                className="tt-button tt-button-secondary inline-flex items-center gap-1.5"
              >
                {copy.secondaryCta}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
            <p className="text-muted-foreground mt-4 text-xs sm:text-sm">
              {copy.trustNote}
            </p>
          </div>

          <div className="border-border bg-card mx-auto mt-10 max-w-5xl overflow-hidden rounded-2xl border shadow-lg">
            <img
              src="/images/product/workspace-bbc-earth.webp"
              alt={copy.metaTitle}
              className="block h-auto w-full"
              loading="eager"
              decoding="async"
            />
          </div>
        </section>

        {/* 2. Interactive Subtitle Mode Preview */}
        <section className="tt-section tt-container">
          <div className="mx-auto max-w-3xl text-center">
            <p className="tt-eyebrow">{copy.previewEyebrow}</p>
            <h2 className="mt-2">{copy.previewTitle}</h2>
            <p className="text-muted-foreground mt-3 text-base leading-relaxed">
              {copy.previewSubtitle}
            </p>
          </div>

          <div className="border-border bg-card mx-auto mt-8 max-w-4xl rounded-2xl border p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex flex-wrap gap-2" role="tablist">
                {copy.previewModes.map((mode) => {
                  const active = mode.id === previewMode;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setPreviewMode(mode.id);
                        setRevealedIdx(null);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {mode.id === 'blur' && (
                        <EyeOff className="size-3.5" aria-hidden="true" />
                      )}
                      {mode.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-muted-foreground text-xs sm:text-sm">
                {currentModeInfo.hint}
              </p>
            </div>

            <div className="mt-5 grid gap-4 md:grid-cols-[1.45fr_1fr]">
              <div className="space-y-2.5">
                {copy.previewCues.map((cue, idx) => {
                  const selected = idx === activeWordIdx;
                  const blurred =
                    previewMode === 'blur' && revealedIdx !== idx;
                  return (
                    <button
                      key={cue.time}
                      type="button"
                      onClick={() => {
                        setActiveWordIdx(idx);
                        if (previewMode === 'blur') {
                          setRevealedIdx(revealedIdx === idx ? null : idx);
                        }
                      }}
                      className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                        selected
                          ? 'border-primary/40 bg-primary/5'
                          : 'border-border bg-background hover:border-primary/25'
                      }`}
                    >
                      <div className="flex items-baseline gap-3">
                        <span className="text-primary shrink-0 font-mono text-xs font-semibold">
                          {cue.time}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-foreground text-sm font-medium leading-relaxed sm:text-base">
                            {cue.en}
                          </p>
                          {previewMode !== 'source' && (
                            <p
                              className={`text-muted-foreground text-xs leading-relaxed transition-all sm:text-sm ${
                                blurred ? 'blur-xs select-none' : ''
                              }`}
                            >
                              {cue.zh}
                            </p>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="border-border bg-background flex flex-col justify-between rounded-xl border p-4">
                <div>
                  <span className="bg-primary/10 text-primary inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold">
                    <BookOpen className="size-3.5" aria-hidden="true" />
                    Instant Dictionary
                  </span>
                  <p className="text-foreground mt-3 text-lg font-semibold">
                    {activeCue.highlightWord}
                  </p>
                  <p className="text-muted-foreground mt-1.5 text-sm leading-relaxed">
                    {activeCue.definition}
                  </p>
                </div>
                <div className="border-border mt-5 border-t pt-3">
                  <Link
                    href="/offline-dictionary"
                    className="text-primary inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                  >
                    {copy.relatedLinks.dictionary}
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Comparison */}
        <section className="tt-section tt-container">
          <div className="mx-auto max-w-3xl text-center">
            <p className="tt-eyebrow">{copy.compareEyebrow}</p>
            <h2 className="mt-2">{copy.compareTitle}</h2>
          </div>
          <div className="mx-auto mt-8 grid max-w-5xl gap-5 md:grid-cols-2">
            <div className="border-border bg-card rounded-2xl border p-6">
              <h3 className="text-muted-foreground text-base font-semibold">
                {copy.compareOldTitle}
              </h3>
              <ul className="mt-4 space-y-3">
                {copy.compareOldItems.map((item) => (
                  <li
                    key={item}
                    className="text-muted-foreground flex items-start gap-2.5 text-sm leading-relaxed"
                  >
                    <X
                      className="text-destructive mt-0.5 size-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border-primary/35 bg-primary/[0.04] rounded-2xl border p-6">
              <h3 className="text-foreground text-base font-semibold">
                {copy.compareNewTitle}
              </h3>
              <ul className="mt-4 space-y-3">
                {copy.compareNewItems.map((item) => (
                  <li
                    key={item}
                    className="text-foreground flex items-start gap-2.5 text-sm leading-relaxed"
                  >
                    <Check
                      className="text-primary mt-0.5 size-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* 4. 3-Step Workflow */}
        <section className="tt-section tt-container">
          <div className="mx-auto max-w-3xl text-center">
            <p className="tt-eyebrow">{copy.stepsEyebrow}</p>
            <h2 className="mt-2">{copy.stepsTitle}</h2>
          </div>
          <div className="tt-steps mt-8">
            {copy.steps.map((step, i) => {
              const Icon = stepIcons[i] ?? Play;
              return (
                <article key={step.title}>
                  <div className="tt-step-index">
                    <Icon size={20} aria-hidden="true" />
                    <span>{step.label}</span>
                  </div>
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                </article>
              );
            })}
          </div>
        </section>

        {/* 5. Core Features */}
        <section className="tt-section tt-container">
          <div className="mx-auto max-w-3xl text-center">
            <p className="tt-eyebrow">{copy.featuresEyebrow}</p>
            <h2 className="mt-2">{copy.featuresTitle}</h2>
          </div>
          <div className="mx-auto mt-8 grid max-w-5xl gap-5 md:grid-cols-2">
            {copy.features.map((feat, i) => {
              const Icon = featureIcons[i] ?? Captions;
              return (
                <div
                  key={feat.title}
                  className="border-border bg-card rounded-2xl border p-6"
                >
                  <div className="bg-primary/10 text-primary mb-3 inline-flex size-10 items-center justify-center rounded-xl">
                    <Icon className="size-5" aria-hidden="true" />
                  </div>
                  <h3 className="text-foreground text-lg font-semibold">
                    {feat.title}
                  </h3>
                  <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
                    {feat.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* 6. FAQ */}
        <section className="tt-section tt-container">
          <div className="mx-auto max-w-3xl">
            <div className="text-center">
              <p className="tt-eyebrow">{copy.faqEyebrow}</p>
              <h2 className="mt-2">{copy.faqTitle}</h2>
            </div>
            <Accordion className="mt-8 w-full">
              {copy.faqs.map((item, idx) => (
                <AccordionItem key={item.q} value={`faq-${idx}`}>
                  <AccordionTrigger className="text-left text-base font-medium">
                    {item.q}
                  </AccordionTrigger>
                  <AccordionContent className="text-muted-foreground text-sm leading-relaxed">
                    {item.a}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </section>

        {/* 7. Final CTA + Internal Links */}
        <section className="tt-section tt-container pb-16">
          <div className="border-primary/25 bg-primary/[0.04] mx-auto max-w-4xl rounded-3xl border px-6 py-10 text-center sm:px-10 sm:py-12">
            <h2 className="font-display text-foreground text-2xl font-semibold sm:text-3xl">
              {copy.finalTitle}
            </h2>
            <p className="text-muted-foreground mx-auto mt-3 max-w-2xl text-sm leading-relaxed sm:text-base">
              {copy.finalSubtitle}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <ChromeInstallButton utm={INSTALL_UTM} />
              <Link
                href="/youtube-ai-speaking"
                className="tt-button tt-button-secondary inline-flex items-center gap-1.5"
              >
                {copy.relatedLinks.speaking}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="border-border/70 mt-8 border-t pt-6">
              <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                {copy.relatedLabel}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm">
                <Link
                  href="/youtube-ai-speaking"
                  className="text-primary hover:underline"
                >
                  {copy.relatedLinks.speaking}
                </Link>
                <Link
                  href="/learn-english-with-youtube"
                  className="text-primary hover:underline"
                >
                  {copy.relatedLinks.learn}
                </Link>
                <Link
                  href="/offline-dictionary"
                  className="text-primary hover:underline"
                >
                  {copy.relatedLinks.dictionary}
                </Link>
                <Link href="/pricing" className="text-primary hover:underline">
                  {copy.relatedLinks.pricing}
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
