import { createFileRoute } from '@tanstack/react-router';
import {
  ArrowRight,
  BookOpen,
  Check,
  Headphones,
  Radio,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';

import { Link } from '@/core/i18n/navigation';
import { envConfigs } from '@/config';
import {
  buildFaqPageJsonLd,
  buildSoftwareApplicationJsonLd,
  localizedPageLinks,
} from '@/lib/marketing-seo';
import { m } from '@/paraglide/messages.js';
import { getLocale, locales, type Locale } from '@/paraglide/runtime.js';
import { Footer } from '@/blocks/footer';
import { Header } from '@/blocks/header';
import { PodcastPlayer } from '@/blocks/podcast-player';
import { ChromeInstallButton } from '@/components/chrome-install-button';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { getReviewPodcastCopy } from '@/content/ai-review-podcast';
import japaneseSample from '@/content/review-podcast-sample.ja.json';
import koreanSample from '@/content/review-podcast-sample.ko.json';
import traditionalSample from '@/content/review-podcast-sample.zh-TW.json';
import englishSample from '@/content/review-podcast-sample.en.json';
import chineseSample from '@/content/review-podcast-sample.zh.json';

const INSTALL_UTM = {
  source: 'website',
  medium: 'lp_ai_review_podcast',
} as const;

export const Route = createFileRoute('/ai-review-podcast')({
  loader: () => {
    const locale = getLocale();
    return { locale };
  },
  head: ({ loaderData }) => {
    const locale = (loaderData?.locale ?? 'en') as Locale;
    const copy = getReviewPodcastCopy(locale);
    const { canonical, alternates } = localizedPageLinks(
      '/ai-review-podcast',
      locale,
      locales
    );
    const title = `${copy.metaTitle} | ${envConfigs.app_name}`;
    const image = new URL(
      '/images/product/library-review.jpg',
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
  component: AiReviewPodcastPage,
});

function AiReviewPodcastPage() {
  const { locale } = Route.useLoaderData();
  const copy = getReviewPodcastCopy(locale as Locale);
  const sample = {
    en: englishSample,
    zh: chineseSample,
    'zh-TW': traditionalSample,
    ja: japaneseSample,
    ko: koreanSample,
  }[locale as Locale];

  const { canonical } = localizedPageLinks(
    '/ai-review-podcast',
    locale as Locale,
    locales
  );
  const schemas = [
    buildSoftwareApplicationJsonLd(locale, copy.metaDescription, canonical),
    buildFaqPageJsonLd(copy.faqs),
  ];

  const stepIcons = [BookOpen, Sparkles, Headphones];
  const featureIcons = [Radio, BookOpen, Volume2, Sparkles];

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
        {/* 1. Hero + Interactive Podcast Player Demonstration */}
        <section className="tt-container tt-home-hero pt-10 pb-16 sm:pt-14 sm:pb-24">
          <div className="tt-home-hero-top mx-auto max-w-3xl text-center">
            <p className="tt-eyebrow-pill">
              <Headphones size={13} aria-hidden="true" />
              <span>{copy.eyebrow}</span>
            </p>
            <h1 className="text-balance">{copy.h1}</h1>
            <p className="tt-lead text-muted-foreground text-pretty">
              {copy.subtitle}
            </p>
            <div className="tt-home-hero-actions">
              <ChromeInstallButton utm={INSTALL_UTM} />
              <Link
                href="/youtube-to-anki"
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

          <div className="mx-auto mt-10 max-w-4xl text-start sm:mt-12">
            <PodcastPlayer
              key={sample.translationLanguage}
              mode="sample"
              row={{ ...sample, title: sample.script.title, status: 'ready' }}
              sources={sample.sources}
              sampleLabel={copy.sampleLabel}
              sourcesLabel={copy.sourcesLabel}
            />
          </div>
        </section>

        {/* 2. Comparison — unified split surface */}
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

        {/* 3. 3-Step Workflow */}
        <section className="tt-section tt-container">
          <div className="max-w-2xl">
            <p className="tt-eyebrow">{copy.stepsEyebrow}</p>
            <h2 className="text-balance">{copy.stepsTitle}</h2>
          </div>
          <div className="tt-steps">
            {copy.steps.map((step, i) => {
              const Icon = stepIcons[i] ?? Headphones;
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

        {/* 4. Core Features */}
        <section className="tt-section tt-container">
          <div className="max-w-2xl">
            <p className="tt-eyebrow">{copy.featuresEyebrow}</p>
            <h2 className="text-balance">{copy.featuresTitle}</h2>
          </div>
          <div className="mt-10 grid gap-x-12 gap-y-10 sm:grid-cols-2">
            {copy.features.map((feat, i) => {
              const Icon = featureIcons[i] ?? Radio;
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

        {/* 5. SEO FAQ */}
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

        {/* 6. Final CTA & Internal Links */}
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
                  href="/youtube-bilingual-subtitles"
                  className="text-muted-foreground hover:text-foreground inline-flex min-h-9 items-center underline-offset-4 hover:underline"
                >
                  {copy.relatedLinks.subtitles}
                </Link>
                <Link
                  href="/youtube-to-anki"
                  className="text-muted-foreground hover:text-foreground inline-flex min-h-9 items-center underline-offset-4 hover:underline"
                >
                  {copy.relatedLinks.anki}
                </Link>
                <Link
                  href="/learn-english-with-youtube"
                  className="text-muted-foreground hover:text-foreground inline-flex min-h-9 items-center underline-offset-4 hover:underline"
                >
                  {copy.relatedLinks.learn}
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
