import { useEffect, useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import {
  ArrowRight,
  BookOpen,
  Check,
  Clock,
  Download,
  FileSpreadsheet,
  Headphones,
  Layers,
  Play,
  Sparkles,
  X,
  ZoomIn,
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
import {
  getAnkiShowcaseCopy,
  getYouTubeAnkiCopy,
} from '@/content/youtube-to-anki';

const INSTALL_UTM = {
  source: 'website',
  medium: 'lp_youtube_to_anki',
} as const;

export const Route = createFileRoute('/youtube-to-anki')({
  loader: () => {
    const locale = getLocale();
    return { locale };
  },
  head: ({ loaderData }) => {
    const locale = (loaderData?.locale ?? 'en') as Locale;
    const copy = getYouTubeAnkiCopy(locale);
    const { canonical, alternates } = localizedPageLinks(
      '/youtube-to-anki',
      locale,
      locales
    );
    const title = `${copy.metaTitle} | ${envConfigs.app_name}`;
    const image = new URL(
      '/images/product/anki-library-review.webp',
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
  component: YouTubeToAnkiPage,
});

function YouTubeToAnkiPage() {
  const { locale } = Route.useLoaderData();
  const copy = getYouTubeAnkiCopy(locale as Locale);
  const showcase = getAnkiShowcaseCopy(locale as Locale);
  const [activeHeroTabIdx, setActiveHeroTabIdx] = useState(0);
  const [lightboxImage, setLightboxImage] = useState<{
    src: string;
    alt: string;
    caption: string;
  } | null>(null);
  const activeHeroTab = showcase.heroTabs[activeHeroTabIdx] ?? showcase.heroTabs[0];

  useEffect(() => {
    if (!lightboxImage) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightboxImage(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxImage]);

  const { canonical } = localizedPageLinks(
    '/youtube-to-anki',
    locale as Locale,
    locales
  );
  const schemas = [
    buildSoftwareApplicationJsonLd(locale, copy.metaDescription, canonical),
    buildFaqPageJsonLd(copy.faqs),
  ];

  const stepIcons = [BookOpen, Sparkles, Download];
  const featureIcons = [FileSpreadsheet, Clock, BookOpen, Headphones];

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
        <section className="tt-container tt-home-hero pt-10 pb-16 sm:pt-14 sm:pb-24">
          <div className="tt-home-hero-top mx-auto max-w-3xl text-center">
            <p className="tt-eyebrow-pill">
              <Layers size={13} aria-hidden="true" />
              <span>{copy.eyebrow}</span>
            </p>
            <h1 className="text-balance">{copy.h1}</h1>
            <p className="tt-lead text-muted-foreground text-pretty">
              {copy.subtitle}
            </p>
            <div className="tt-home-hero-actions">
              <ChromeInstallButton utm={INSTALL_UTM} />
              <Link
                href="/youtube-bilingual-subtitles"
                className="tt-button tt-button-secondary min-h-11"
              >
                <span>{copy.secondaryCta}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
            <ul className="tt-fine text-muted-foreground flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
              {copy.trustItems.map((item) => (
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

          <div
            className="mt-10 flex flex-wrap items-center justify-center gap-2 sm:mt-12"
            role="tablist"
            aria-label={copy.metaTitle}
          >
            {showcase.heroTabs.map((tab, idx) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeHeroTabIdx === idx}
                onClick={() => setActiveHeroTabIdx(idx)}
                className={`min-h-10 cursor-pointer rounded-full px-4 py-1.5 text-xs font-semibold transition-colors sm:text-[13px] ${
                  activeHeroTabIdx === idx
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'bg-card border-border text-muted-foreground hover:text-foreground border'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <figure className="tt-hero-product mt-4">
            <div className="tt-product-bar flex-wrap gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="tt-live-dot shrink-0" aria-hidden="true" />
                <span className="truncate font-medium text-[#e6e1f2]">
                  {activeHeroTab.url}
                </span>
                <span className="tt-url-divider" aria-hidden="true">
                  ·
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#c7b6ff]">
                  <Download size={13} aria-hidden="true" />
                  <span>{activeHeroTab.badge}</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setLightboxImage({
                    src: activeHeroTab.image,
                    alt: activeHeroTab.imageAlt,
                    caption: activeHeroTab.caption,
                  })
                }
                className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-[#e6e1f2] transition-colors hover:bg-white/20"
              >
                <ZoomIn size={12} aria-hidden="true" />
                <span>{showcase.zoomHint}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() =>
                setLightboxImage({
                  src: activeHeroTab.image,
                  alt: activeHeroTab.imageAlt,
                  caption: activeHeroTab.caption,
                })
              }
              className="group relative block w-full cursor-zoom-in overflow-hidden bg-[#111219] text-left"
              aria-label={showcase.zoomHint}
            >
              <img
                src={activeHeroTab.image}
                alt={activeHeroTab.imageAlt}
                width={activeHeroTab.width}
                height={activeHeroTab.height}
                className="block h-auto w-full transition-transform duration-300 group-hover:scale-[1.008]"
                loading="eager"
                decoding="async"
              />
            </button>
            <figcaption>
              <span>
                <span className="tt-live-dot shrink-0" aria-hidden="true" />
                <span>{activeHeroTab.caption}</span>
              </span>
            </figcaption>
          </figure>
        </section>

        {/* 2. Real Anki Card Showcase (Word Card + Sentence Breakdown Card) */}
        <section className="tt-section tt-container">
          <div className="max-w-2xl">
            <p className="tt-eyebrow">{copy.previewEyebrow}</p>
            <h2 className="text-balance">{copy.previewTitle}</h2>
            <p className="tt-section-description text-pretty">
              {copy.previewSubtitle}
            </p>
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-2 lg:gap-8">
            {showcase.cards.map((card) => (
              <article
                key={card.id}
                className="border-border bg-card flex flex-col overflow-hidden rounded-2xl border shadow-xs"
              >
                <div className="border-border bg-muted/25 flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5 sm:px-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        card.id === 'word'
                          ? 'bg-primary/12 text-primary'
                          : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {card.badge}
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {card.platform}
                    </span>
                  </div>
                  {card.video ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      <Play size={11} aria-hidden="true" />
                      <span>{card.videoBadge}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxImage({
                          src: card.image,
                          alt: card.imageAlt,
                          caption: `${card.badge} · ${card.title}`,
                        })
                      }
                      className="text-muted-foreground hover:text-primary inline-flex cursor-pointer items-center gap-1 text-xs font-medium transition-colors"
                    >
                      <ZoomIn size={13} aria-hidden="true" />
                      <span>{showcase.zoomHint}</span>
                    </button>
                  )}
                </div>

                <div className="px-5 pt-5 sm:px-6 sm:pt-6">
                  <h3 className="text-foreground font-serif text-lg font-semibold leading-snug sm:text-xl">
                    {card.title}
                  </h3>
                  <p className="text-muted-foreground mt-1.5 text-sm leading-relaxed">
                    {card.subtitle}
                  </p>
                </div>

                <div className="from-muted/45 via-muted/20 to-card mt-5 flex justify-center bg-gradient-to-b px-5 py-6 sm:px-8 sm:py-7">
                  {card.video ? (
                    <div className="relative w-full max-w-[330px] overflow-hidden rounded-[24px] border border-black/10 bg-white shadow-[0_18px_42px_rgba(32,20,68,0.13)]">
                      <video
                        src={card.video}
                        poster={card.videoPoster ?? card.image}
                        controls
                        playsInline
                        loop
                        preload="metadata"
                        aria-label={card.imageAlt}
                        className="block h-auto w-full"
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxImage({
                          src: card.image,
                          alt: card.imageAlt,
                          caption: `${card.badge} · ${card.title}`,
                        })
                      }
                      className="group relative w-full max-w-[330px] cursor-zoom-in overflow-hidden rounded-[24px] border border-black/10 bg-white shadow-[0_18px_42px_rgba(32,20,68,0.13)] transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
                      aria-label={`${card.badge} — ${showcase.zoomHint}`}
                    >
                      <img
                        src={card.image}
                        alt={card.imageAlt}
                        width={card.width}
                        height={card.height}
                        className="block h-auto w-full"
                        loading="lazy"
                        decoding="async"
                      />
                    </button>
                  )}
                </div>

                <ul className="border-border mt-auto space-y-2.5 border-t px-5 py-5 text-sm sm:px-6">
                  {card.highlights.map((item) => (
                    <li
                      key={item}
                      className="text-foreground/90 flex items-start gap-2.5 leading-relaxed"
                    >
                      <Check
                        size={15}
                        aria-hidden="true"
                        className="text-primary mt-0.5 shrink-0"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>

          <div className="border-border bg-muted/30 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-5 py-3.5 text-xs sm:text-sm">
            <span className="text-muted-foreground">{copy.tsvHint}</span>
            <span className="text-primary font-mono text-xs font-semibold">
              UTF-8 · .tsv
            </span>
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

        {/* 4. 3-Step Workflow */}
        <section className="tt-section tt-container">
          <div className="max-w-2xl">
            <p className="tt-eyebrow">{copy.stepsEyebrow}</p>
            <h2 className="text-balance">{copy.stepsTitle}</h2>
          </div>
          <div className="tt-steps">
            {copy.steps.map((step, i) => {
              const Icon = stepIcons[i] ?? BookOpen;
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

        {/* 5. Core Features */}
        <section className="tt-section tt-container">
          <div className="max-w-2xl">
            <p className="tt-eyebrow">{copy.featuresEyebrow}</p>
            <h2 className="text-balance">{copy.featuresTitle}</h2>
          </div>
          <div className="mt-10 grid gap-x-12 gap-y-10 sm:grid-cols-2">
            {copy.features.map((feat, i) => {
              const Icon = featureIcons[i] ?? FileSpreadsheet;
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

        {/* 6. SEO FAQ */}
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
                href="/ai-review-podcast"
                className="tt-button tt-button-secondary min-h-11"
              >
                <span>{copy.relatedLinks.podcast}</span>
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
                  href="/youtube-bilingual-subtitles"
                  className="text-muted-foreground hover:text-foreground inline-flex min-h-9 items-center underline-offset-4 hover:underline"
                >
                  {copy.relatedLinks.subtitles}
                </Link>
                <Link
                  href="/youtube-ai-speaking"
                  className="text-muted-foreground hover:text-foreground inline-flex min-h-9 items-center underline-offset-4 hover:underline"
                >
                  {copy.relatedLinks.speaking}
                </Link>
                <Link
                  href="/ai-review-podcast"
                  className="text-muted-foreground hover:text-foreground inline-flex min-h-9 items-center underline-offset-4 hover:underline"
                >
                  {copy.relatedLinks.podcast}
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

      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxImage.caption}
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/80 p-4 backdrop-blur-xs sm:p-8"
        >
          <div
            className="relative flex max-h-[92vh] max-w-5xl flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label={showcase.closePreview}
              className="absolute -top-2 -right-2 z-10 inline-flex size-9 cursor-pointer items-center justify-center rounded-full bg-zinc-900/90 text-white shadow-lg ring-1 ring-white/20 transition-colors hover:bg-zinc-800"
            >
              <X size={18} aria-hidden="true" />
            </button>
            <img
              src={lightboxImage.src}
              alt={lightboxImage.alt}
              className="max-h-[84vh] w-auto max-w-full rounded-2xl border border-white/15 bg-white shadow-2xl"
            />
            <p className="text-center text-xs font-medium text-white/85 sm:text-sm">
              {lightboxImage.caption}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
