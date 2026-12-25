import { createFileRoute } from '@tanstack/react-router';
import {
  ArrowRight,
  BookOpen,
  Captions,
  Check,
  Clock,
  Headphones,
  Mic,
  Tv,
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
import { getLearnYouTubeCopy } from '@/content/learn-english-with-youtube';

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
  component: LearnEnglishWithYouTubePage,
});

function LearnEnglishWithYouTubePage() {
  const { locale } = Route.useLoaderData();
  const copy = getLearnYouTubeCopy(locale as Locale);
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
              <BookOpen className="size-3.5" aria-hidden="true" />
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
                href="/youtube-bilingual-subtitles"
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
        </section>

        {/* 2. The 3-Stage Loop */}
        <section className="tt-section tt-container">
          <div className="mx-auto max-w-3xl text-center">
            <p className="tt-eyebrow">{copy.loopEyebrow}</p>
            <h2 className="mt-2">{copy.loopTitle}</h2>
            <p className="text-muted-foreground mt-3 text-base leading-relaxed">
              {copy.loopSubtitle}
            </p>
          </div>

          <div className="mx-auto mt-8 grid max-w-5xl gap-5 md:grid-cols-3">
            {copy.loopStages.map((stage, idx) => {
              const Icon = stageIcons[idx] ?? Captions;
              return (
                <article
                  key={stage.title}
                  className="border-border bg-card flex flex-col rounded-2xl border p-6"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="bg-primary/10 text-primary rounded-full px-3 py-1 text-xs font-semibold">
                      {stage.badge}
                    </span>
                    <Icon
                      className="text-primary size-5 shrink-0"
                      aria-hidden="true"
                    />
                  </div>
                  <h3 className="text-foreground mt-4 text-lg font-semibold leading-snug">
                    {stage.title}
                  </h3>
                  <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
                    {stage.description}
                  </p>
                  <ul className="mt-4 space-y-2 border-t pt-4">
                    {stage.bullets.map((bullet) => (
                      <li
                        key={bullet}
                        className="text-foreground flex items-start gap-2 text-xs leading-relaxed sm:text-sm"
                      >
                        <Check
                          className="text-primary mt-0.5 size-4 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        </section>

        {/* 3. CEFR Daily Playbooks */}
        <section className="tt-section tt-container">
          <div className="mx-auto max-w-3xl text-center">
            <p className="tt-eyebrow">{copy.routineEyebrow}</p>
            <h2 className="mt-2">{copy.routineTitle}</h2>
            <p className="text-muted-foreground mt-3 text-base leading-relaxed">
              {copy.routineSubtitle}
            </p>
          </div>

          <div className="mx-auto mt-8 grid max-w-5xl gap-5 md:grid-cols-3">
            {copy.routines.map((routine) => (
              <div
                key={routine.level}
                className="border-border bg-card rounded-2xl border p-6"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-foreground text-base font-semibold">
                    {routine.level}
                  </h3>
                  <span className="text-primary inline-flex items-center gap-1 text-xs font-semibold">
                    <Clock className="size-3.5" aria-hidden="true" />
                    {routine.duration}
                  </span>
                </div>
                <p className="text-muted-foreground mt-2 text-xs font-medium">
                  {routine.goal}
                </p>
                <ol className="mt-4 space-y-2.5">
                  {routine.steps.map((step, i) => (
                    <li
                      key={step}
                      className="text-foreground flex items-start gap-2.5 text-sm leading-relaxed"
                    >
                      <span className="bg-primary/10 text-primary mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-bold">
                        {i + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </section>

        {/* 4. Best YouTube Formats */}
        <section className="tt-section tt-container">
          <div className="mx-auto max-w-3xl text-center">
            <p className="tt-eyebrow">{copy.channelsEyebrow}</p>
            <h2 className="mt-2">{copy.channelsTitle}</h2>
            <p className="text-muted-foreground mt-3 text-base leading-relaxed">
              {copy.channelsSubtitle}
            </p>
          </div>
          <div className="mx-auto mt-8 grid max-w-5xl gap-5 md:grid-cols-3">
            {copy.channels.map((ch) => (
              <div
                key={ch.category}
                className="border-border bg-card rounded-2xl border p-6"
              >
                <div className="flex items-center justify-between gap-2">
                  <Tv className="text-primary size-5" aria-hidden="true" />
                  <span className="bg-muted text-muted-foreground rounded-full px-2.5 py-0.5 text-xs font-semibold">
                    {ch.level}
                  </span>
                </div>
                <h3 className="text-foreground mt-3 text-base font-semibold">
                  {ch.category}
                </h3>
                <p className="text-primary mt-1 text-xs font-medium">
                  {ch.examples}
                </p>
                <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
                  {ch.tip}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 5. FAQ */}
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

        {/* 6. Final CTA + Cross Links */}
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
                href="/youtube-bilingual-subtitles"
                className="tt-button tt-button-secondary inline-flex items-center gap-1.5"
              >
                {copy.relatedLinks.subtitles}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="border-border/70 mt-8 border-t pt-6">
              <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                {copy.relatedLabel}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm">
                <Link
                  href="/youtube-bilingual-subtitles"
                  className="text-primary hover:underline"
                >
                  {copy.relatedLinks.subtitles}
                </Link>
                <Link
                  href="/youtube-ai-speaking"
                  className="text-primary hover:underline"
                >
                  {copy.relatedLinks.speaking}
                </Link>
                <Link
                  href="/offline-dictionary"
                  className="text-primary hover:underline"
                >
                  {copy.relatedLinks.dictionary}
                </Link>
                <Link
                  href="/blog/language-reactor-alternative"
                  className="text-primary hover:underline"
                >
                  {copy.relatedLinks.compareLr}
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
