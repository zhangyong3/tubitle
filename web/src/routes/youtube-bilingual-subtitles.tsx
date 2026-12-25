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
  const [previewMode, setPreviewMode] = useState<'bilingual' | 'source' | 'off'>(
    'bilingual'
  );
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
  const trustItems = copy.trustNote
    .split('·')
    .map((item) => item.trim())
    .filter(Boolean);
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
        {/* 1. Hero — matches Tubitle home hero rhythm with one raised product demonstration */}
        <section className="tt-container tt-home-hero pt-10 pb-16 sm:pt-14 sm:pb-24">
          <div className="tt-home-hero-top mx-auto max-w-3xl text-center">
            <p className="tt-eyebrow-pill">
              <Captions size={13} aria-hidden="true" />
              <span>{copy.eyebrow}</span>
            </p>
            <h1 className="text-balance">{copy.h1}</h1>
            <p className="tt-lead text-muted-foreground text-pretty">
              {copy.subtitle}
            </p>
            <div className="tt-home-hero-actions">
              <ChromeInstallButton utm={INSTALL_UTM} />
              <Link
                href="/youtube-ai-speaking"
                className="tt-button tt-button-secondary min-h-11"
              >
                <span>{copy.secondaryCta}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
            <ul className="tt-fine text-muted-foreground flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
              {trustItems.map((item) => (
                <li key={item} className="inline-flex items-center gap-1.5">
                  <Check
                    size={14}
                    aria-hidden="true"
                    className="text-primary shrink-0"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <figure className="tt-hero-product mt-10 sm:mt-12">
            <div className="tt-product-bar flex-wrap gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="tt-live-dot shrink-0" aria-hidden="true" />
                <span className="truncate font-medium text-[#e6e1f2]">
                  youtube.com/watch
                </span>
                <span className="tt-url-divider" aria-hidden="true">
                  ·
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#c7b6ff]">
                  <Captions size={13} aria-hidden="true" />
                  <span>{copy.compareNewTitle}</span>
                </span>
              </div>
            </div>
            <img
              src="/images/product/workspace-bbc-earth.webp"
              alt={copy.metaTitle}
              className="block h-auto w-full"
              loading="eager"
              decoding="async"
            />
            <figcaption>
              <span>
                <span className="tt-live-dot shrink-0" aria-hidden="true" />
                <span>{copy.trustNote}</span>
              </span>
            </figcaption>
          </figure>
        </section>

        {/* 2. Interactive Subtitle Mode Preview — unified two-pane notebook surface */}
        <section className="tt-section tt-container">
          <div className="max-w-2xl">
            <p className="tt-eyebrow">{copy.previewEyebrow}</p>
            <h2 className="text-balance">{copy.previewTitle}</h2>
            <p className="tt-section-description text-pretty">
              {copy.previewSubtitle}
            </p>
          </div>

          <div className="border-border bg-card mt-10 overflow-hidden rounded-2xl border">
            <div className="border-border bg-muted/30 flex flex-col gap-3 border-b px-6 py-4 sm:px-8">
              <div
                className="flex flex-wrap gap-2"
                role="tablist"
                aria-label={copy.previewTitle}
              >
                {copy.previewModes.map((mode) => {
                  const active = mode.id === previewMode;
                  return (
                    <button
                      key={mode.id}
                      id={`subtitle-mode-tab-${mode.id}`}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      aria-controls="subtitle-mode-panel"
                      onClick={() => setPreviewMode(mode.id)}
                      className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-9 ${
                        active
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-background border-border text-muted-foreground hover:text-foreground border'
                      }`}
                    >
                      {mode.id === 'off' && (
                        <EyeOff size={13} aria-hidden="true" />
                      )}
                      <span>{mode.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-muted-foreground text-xs leading-relaxed sm:text-sm">
                {currentModeInfo.hint}
              </p>
            </div>

            <div
              id="subtitle-mode-panel"
              role="tabpanel"
              aria-labelledby={`subtitle-mode-tab-${previewMode}`}
              className="grid md:grid-cols-12"
            >
              <div className="border-border divide-y border-b md:col-span-7 md:border-r md:border-b-0">
                {previewMode === 'off' ? (
                  <div className="flex min-h-[250px] flex-col items-center justify-center px-6 py-10 text-center sm:px-8">
                    <span
                      className="tt-capability-icon size-11"
                      aria-hidden="true"
                    >
                      <EyeOff size={20} />
                    </span>
                    <p className="text-foreground mt-4 text-base font-semibold">
                      {copy.previewOffTitle}
                    </p>
                    <p className="text-muted-foreground mt-2 max-w-md text-sm leading-relaxed">
                      {copy.previewOffHint}
                    </p>
                  </div>
                ) : (
                  copy.previewCues.map((cue, idx) => {
                    const selected = idx === activeWordIdx;
                    return (
                      <button
                        key={cue.time}
                        type="button"
                        onClick={() => setActiveWordIdx(idx)}
                        className={`flex w-full cursor-pointer items-baseline gap-4 px-6 py-4 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:px-8 ${
                          selected
                            ? 'bg-primary/6'
                            : 'bg-card hover:bg-muted/35'
                        }`}
                      >
                        <span className="text-primary shrink-0 font-mono text-xs font-semibold tabular-nums">
                          {cue.time}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <p className="text-foreground font-serif text-base leading-relaxed sm:text-[17px]">
                            {cue.en}
                          </p>
                          {previewMode === 'bilingual' && (
                            <p className="text-muted-foreground text-sm leading-relaxed">
                              {cue.translation}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="bg-muted/35 flex flex-col justify-between p-6 sm:p-8 md:col-span-5">
                <div>
                  <span className="text-primary inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase">
                    <BookOpen size={13} aria-hidden="true" />
                    <span>{copy.lookupBadge}</span>
                  </span>
                  <p className="text-foreground mt-4 font-serif text-2xl font-semibold">
                    {activeCue.highlightWord}
                  </p>
                  <p className="text-muted-foreground mt-2 text-sm leading-relaxed sm:text-[15px]">
                    {activeCue.definition}
                  </p>
                </div>
                <div className="border-border mt-6 border-t pt-4">
                  <Link
                    href="/offline-dictionary"
                    className="text-primary inline-flex min-h-9 items-center gap-1.5 text-sm font-medium underline-offset-4 hover:underline"
                  >
                    <span>{copy.relatedLinks.dictionary}</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Comparison — unified split surface */}
        <section className="tt-section tt-container">
          <div className="max-w-2xl">
            <p className="tt-eyebrow">{copy.compareEyebrow}</p>
            <h2 className="text-balance">{copy.compareTitle}</h2>
          </div>

          <div className="border-border mt-10 grid overflow-hidden rounded-2xl border md:grid-cols-2">
            <article className="bg-muted/40 border-border border-b p-6 sm:p-8 md:border-r md:border-b-0">
              <h3 className="text-muted-foreground text-sm font-semibold tracking-wide uppercase">
                {copy.compareOldTitle}
              </h3>
              <ul className="mt-6 space-y-4 text-sm leading-relaxed sm:text-[15px]">
                {copy.compareOldItems.map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <span
                      className="bg-muted text-muted-foreground mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full"
                      aria-hidden="true"
                    >
                      <X size={13} />
                    </span>
                    <span className="text-muted-foreground">{item}</span>
                  </li>
                ))}
              </ul>
            </article>

            <article className="bg-card relative p-6 sm:p-8">
              <div
                className="bg-primary absolute inset-x-0 top-0 h-0.5"
                aria-hidden="true"
              />
              <h3 className="text-primary text-sm font-semibold tracking-wide uppercase">
                {copy.compareNewTitle}
              </h3>
              <ul className="mt-6 space-y-4 text-sm leading-relaxed sm:text-[15px]">
                {copy.compareNewItems.map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <span
                      className="bg-primary/12 text-primary mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full"
                      aria-hidden="true"
                    >
                      <Check size={13} />
                    </span>
                    <span className="text-foreground">{item}</span>
                  </li>
                ))}
              </ul>
            </article>
          </div>
        </section>

        {/* 4. 3-Step Workflow — editorial .tt-steps grid */}
        <section className="tt-section tt-container">
          <div className="max-w-2xl">
            <p className="tt-eyebrow">{copy.stepsEyebrow}</p>
            <h2 className="text-balance">{copy.stepsTitle}</h2>
          </div>
          <div className="tt-steps">
            {copy.steps.map((step, i) => {
              const Icon = stepIcons[i] ?? Play;
              return (
                <article
                  key={step.title}
                  className="border-border border-t pt-6"
                >
                  <div className="tt-step-index">
                    <span className="tt-capability-icon" aria-hidden="true">
                      <Icon size={16} />
                    </span>
                    <span className="font-medium tracking-wider uppercase">
                      {step.label}
                    </span>
                  </div>
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                </article>
              );
            })}
          </div>
        </section>

        {/* 5. Core Features — airy hairline grid */}
        <section className="tt-section tt-container">
          <div className="max-w-2xl">
            <p className="tt-eyebrow">{copy.featuresEyebrow}</p>
            <h2 className="text-balance">{copy.featuresTitle}</h2>
          </div>
          <div className="mt-10 grid gap-x-12 gap-y-10 sm:grid-cols-2">
            {copy.features.map((feat, i) => {
              const Icon = featureIcons[i] ?? Captions;
              return (
                <article
                  key={feat.title}
                  className="border-border flex items-start gap-4 border-t pt-6"
                >
                  <span
                    className="tt-capability-icon mt-0.5 size-10"
                    aria-hidden="true"
                  >
                    <Icon size={19} />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold">{feat.title}</h3>
                    <p className="text-muted-foreground mt-2 text-sm leading-relaxed sm:text-[15px]">
                      {feat.description}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* 6. SEO FAQ — two-column .tt-faq layout */}
        <section className="tt-section tt-container tt-faq" id="faq">
          <div>
            <p className="tt-eyebrow">{copy.faqEyebrow}</p>
            <h2 className="text-balance">{copy.faqTitle}</h2>
          </div>
          <Accordion>
            {copy.faqs.map((item) => (
              <AccordionItem key={item.q} value={item.q}>
                <AccordionTrigger className="py-5 text-left text-base">
                  {item.q}
                </AccordionTrigger>
                <AccordionContent
                  keepMounted
                  className="text-muted-foreground pb-5 leading-relaxed"
                >
                  <p>{item.a}</p>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>

        {/* 7. Final CTA & Internal Links */}
        <section className="tt-section tt-container">
          <div className="border-border bg-muted/35 rounded-2xl border px-6 py-10 text-center sm:px-12 sm:py-14">
            <p className="tt-eyebrow">{copy.eyebrow}</p>
            <h2 className="mx-auto max-w-2xl text-balance">
              {copy.finalTitle}
            </h2>
            <p className="text-muted-foreground mx-auto mt-4 max-w-xl text-base leading-relaxed text-pretty">
              {copy.finalSubtitle}
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <ChromeInstallButton utm={INSTALL_UTM} />
              <Link
                href="/youtube-ai-speaking"
                className="tt-button tt-button-secondary min-h-11"
              >
                <span>{copy.relatedLinks.speaking}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>

            <div className="border-border mt-10 border-t pt-6">
              <p className="text-muted-foreground text-xs font-medium tracking-wider uppercase">
                {copy.relatedLabel}
              </p>
              <nav
                aria-label={copy.relatedLabel}
                className="mt-3 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm"
              >
                <Link
                  href="/youtube-ai-speaking"
                  className="text-muted-foreground hover:text-foreground inline-flex min-h-9 items-center underline-offset-4 hover:underline"
                >
                  {copy.relatedLinks.speaking}
                </Link>
                <Link
                  href="/learn-english-with-youtube"
                  className="text-muted-foreground hover:text-foreground inline-flex min-h-9 items-center underline-offset-4 hover:underline"
                >
                  {copy.relatedLinks.learn}
                </Link>
                <Link
                  href="/offline-dictionary"
                  className="text-muted-foreground hover:text-foreground inline-flex min-h-9 items-center underline-offset-4 hover:underline"
                >
                  {copy.relatedLinks.dictionary}
                </Link>
                <Link
                  href="/pricing"
                  className="text-muted-foreground hover:text-foreground inline-flex min-h-9 items-center underline-offset-4 hover:underline"
                >
                  {copy.relatedLinks.pricing}
                </Link>
              </nav>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
