import { useEffect, useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import {
  ArrowRight,
  BookOpen,
  Captions,
  Check,
  Clock,
  Headphones,
  Mic,
  Play,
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
  getLearnYouTubeCopy,
  getLearnYouTubeShowcaseCopy,
} from '@/content/learn-english-with-youtube';

const INSTALL_UTM = {
  source: 'website',
  medium: 'lp_learn_english_with_youtube',
} as const;

export const Route = createFileRoute('/learn-english-with-youtube')({
  loader: () => {
    const locale = getLocale();
    return { locale };
  },
  head: ({ loaderData }) => {
    const locale = (loaderData?.locale ?? 'en') as Locale;
    const copy = getLearnYouTubeCopy(locale);
    const { canonical, alternates } = localizedPageLinks(
      '/learn-english-with-youtube',
      locale,
      locales
    );
    const title = `${copy.metaTitle} | ${envConfigs.app_name}`;
    const image = new URL(
      '/images/product/anki-youtube-lookup.webp',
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
  component: LearnEnglishWithYouTubePage,
});

function LearnEnglishWithYouTubePage() {
  const { locale } = Route.useLoaderData();
  const copy = getLearnYouTubeCopy(locale as Locale);
  const showcase = getLearnYouTubeShowcaseCopy(locale as Locale);
  const [activeHeroIdx, setActiveHeroIdx] = useState(0);
  const [activeRoutineIdx, setActiveRoutineIdx] = useState(1);
  const [lightboxImage, setLightboxImage] = useState<{
    src: string;
    alt: string;
    caption: string;
  } | null>(null);

  useEffect(() => {
    if (!lightboxImage) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightboxImage(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxImage]);

  const { canonical } = localizedPageLinks(
    '/learn-english-with-youtube',
    locale as Locale,
    locales
  );
  const schemas = [
    buildSoftwareApplicationJsonLd(locale, copy.metaDescription, canonical),
    buildFaqPageJsonLd(copy.faqs),
  ];

  const stageIcons = [Captions, Mic, Headphones];
  const channelAvatars = [
    '/images/channels/lukesenglishpodcast.jpg',
    '/images/channels/bbcearth.jpg',
    '/images/channels/stanfordonline.jpg',
  ];
  const trustItems = copy.trustNote
    .split('·')
    .map((item) => item.trim())
    .filter(Boolean);
  const activeHeroTab =
    showcase.heroTabs[activeHeroIdx] ?? showcase.heroTabs[0];
  const activeRoutine =
    copy.routines[activeRoutineIdx] ?? copy.routines[0];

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
              <BookOpen size={13} aria-hidden="true" />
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

          <div
            className="mt-10 flex flex-wrap items-center justify-center gap-2 sm:mt-12"
            role="tablist"
            aria-label={copy.loopTitle}
          >
            {showcase.heroTabs.map((tab, idx) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeHeroIdx === idx}
                onClick={() => setActiveHeroIdx(idx)}
                className={`min-h-10 cursor-pointer rounded-full px-4 py-1.5 text-xs font-semibold transition-colors sm:text-[13px] ${
                  activeHeroIdx === idx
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
                  {activeHeroTab.video ? (
                    <Play size={12} aria-hidden="true" />
                  ) : (
                    <Headphones size={13} aria-hidden="true" />
                  )}
                  <span>{activeHeroTab.badge}</span>
                </span>
              </div>
              {!activeHeroTab.video && (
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
              )}
            </div>
            {activeHeroTab.video ? (
              <div className="bg-[#111219]">
                <video
                  key={activeHeroTab.video}
                  src={activeHeroTab.video}
                  poster={activeHeroTab.image}
                  controls
                  playsInline
                  preload="metadata"
                  aria-label={activeHeroTab.imageAlt}
                  className="block h-auto w-full"
                />
              </div>
            ) : (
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
            )}
            <figcaption>
              <span>
                <span className="tt-live-dot shrink-0" aria-hidden="true" />
                <span>{activeHeroTab.caption}</span>
              </span>
            </figcaption>
          </figure>
        </section>

        {/* 2. The 3-Stage Loop — editorial hairline columns */}
        <section className="tt-section tt-container">
          <div className="max-w-2xl">
            <p className="tt-eyebrow">{copy.loopEyebrow}</p>
            <h2 className="text-balance">{copy.loopTitle}</h2>
            <p className="tt-section-description text-pretty">
              {copy.loopSubtitle}
            </p>
          </div>

          <div className="mt-10 grid gap-8 md:grid-cols-3">
            {copy.loopStages.map((stage, idx) => {
              const Icon = stageIcons[idx] ?? Captions;
              return (
                <article
                  key={stage.title}
                  className="border-border flex flex-col border-t pt-6"
                >
                  <div className="tt-step-index">
                    <span className="tt-capability-icon" aria-hidden="true">
                      <Icon size={16} />
                    </span>
                    <span className="font-medium tracking-wider uppercase">
                      {stage.badge}
                    </span>
                  </div>
                  <h3 className="text-foreground mt-4 text-lg font-semibold leading-snug">
                    {stage.title}
                  </h3>
                  <p className="text-muted-foreground mt-2.5 text-sm leading-relaxed sm:text-[15px]">
                    {stage.description}
                  </p>
                  <ul className="border-border/70 mt-5 space-y-2.5 border-t pt-5 text-sm leading-relaxed">
                    {stage.bullets.map((bullet) => (
                      <li key={bullet} className="flex items-start gap-2.5">
                        <span
                          className="bg-primary/12 text-primary mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full"
                          aria-hidden="true"
                        >
                          <Check size={12} />
                        </span>
                        <span className="text-foreground">{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        </section>

        {/* 3. CEFR Daily Playbooks — interactive two-pane switcher */}
        <section className="tt-section tt-container">
          <div className="max-w-2xl">
            <p className="tt-eyebrow">{copy.routineEyebrow}</p>
            <h2 className="text-balance">{copy.routineTitle}</h2>
            <p className="tt-section-description text-pretty">
              {copy.routineSubtitle}
            </p>
          </div>

          <div className="border-border bg-card mt-10 overflow-hidden rounded-2xl border">
            <div className="border-border bg-muted/30 flex flex-wrap items-center justify-between gap-4 border-b px-6 py-4 sm:px-8">
              <div
                className="flex flex-wrap gap-2"
                role="tablist"
                aria-label={copy.routineTitle}
              >
                {copy.routines.map((routine, idx) => (
                  <button
                    key={routine.level}
                    id={`routine-tab-${idx}`}
                    type="button"
                    role="tab"
                    aria-selected={activeRoutineIdx === idx}
                    aria-controls={`routine-panel-${idx}`}
                    onClick={() => setActiveRoutineIdx(idx)}
                    className={`min-h-10 cursor-pointer rounded-full px-4 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-9 ${
                      activeRoutineIdx === idx
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-background border-border text-muted-foreground hover:text-foreground border'
                    }`}
                  >
                    {routine.level}
                  </button>
                ))}
              </div>
              <span className="text-primary inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums sm:text-sm">
                <Clock size={14} aria-hidden="true" />
                <span>{activeRoutine.duration}</span>
              </span>
            </div>

            <div
              id={`routine-panel-${activeRoutineIdx}`}
              role="tabpanel"
              aria-labelledby={`routine-tab-${activeRoutineIdx}`}
              className="grid md:grid-cols-12"
            >
              <div className="bg-muted/35 border-border flex flex-col justify-center border-b p-6 sm:p-8 md:col-span-5 md:border-r md:border-b-0">
                <span className="text-primary text-xs font-semibold tracking-wider uppercase">
                  {activeRoutine.level}
                </span>
                <p className="text-foreground mt-3 text-lg font-semibold leading-snug sm:text-xl">
                  {activeRoutine.goal}
                </p>
                <p className="text-muted-foreground mt-2 inline-flex items-center gap-1.5 text-sm tabular-nums">
                  <Clock size={14} aria-hidden="true" />
                  <span>{activeRoutine.duration}</span>
                </p>
              </div>
              <div className="p-6 sm:p-8 md:col-span-7">
                <ol className="space-y-4">
                  {activeRoutine.steps.map((step, i) => (
                    <li
                      key={step}
                      className="text-foreground flex items-start gap-3.5 text-sm leading-relaxed sm:text-[15px]"
                    >
                      <span className="bg-primary/12 text-primary mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums">
                        {i + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Best YouTube Formats — airy hairline grid */}
        <section className="tt-section tt-container">
          <div className="max-w-2xl">
            <p className="tt-eyebrow">{copy.channelsEyebrow}</p>
            <h2 className="text-balance">{copy.channelsTitle}</h2>
            <p className="tt-section-description text-pretty">
              {copy.channelsSubtitle}
            </p>
          </div>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {copy.channels.map((ch, idx) => (
              <article
                key={ch.category}
                className="border-border bg-card flex flex-col rounded-2xl border p-6 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <img
                    src={channelAvatars[idx] ?? channelAvatars[0]}
                    alt={ch.category}
                    width={40}
                    height={40}
                    className="border-border size-10 rounded-full border object-cover"
                    loading="lazy"
                    decoding="async"
                  />
                  <span className="bg-primary/10 text-primary rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums">
                    {ch.level}
                  </span>
                </div>
                <h3 className="text-foreground mt-4 text-base font-semibold">
                  {ch.category}
                </h3>
                <p className="text-primary mt-1.5 text-xs font-medium sm:text-sm">
                  {ch.examples}
                </p>
                <p className="text-muted-foreground mt-2 text-sm leading-relaxed sm:text-[15px]">
                  {ch.tip}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* 5. SEO FAQ — two-column .tt-faq layout */}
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

        {/* 6. Final CTA & Cross Links */}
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
                href="/youtube-bilingual-subtitles"
                className="tt-button tt-button-secondary min-h-11"
              >
                <span>{copy.relatedLinks.subtitles}</span>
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
                  href="/offline-dictionary"
                  className="text-muted-foreground hover:text-foreground inline-flex min-h-9 items-center underline-offset-4 hover:underline"
                >
                  {copy.relatedLinks.dictionary}
                </Link>
                <Link
                  href="/blog/language-reactor-alternative"
                  className="text-muted-foreground hover:text-foreground inline-flex min-h-9 items-center underline-offset-4 hover:underline"
                >
                  {copy.relatedLinks.compareLr}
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
              className="max-h-[84vh] w-auto max-w-full rounded-2xl border border-white/15 bg-[#111219] shadow-2xl"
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
