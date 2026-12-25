import { useEffect, useRef, useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import {
  ArrowRight,
  BookOpen,
  Check,
  Globe,
  Headphones,
  MessageSquare,
  Mic,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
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
import { ChromeInstallButton } from '@/components/chrome-install-button';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { getSpeakingLandingCopy } from '@/content/youtube-ai-speaking';

const INSTALL_UTM = {
  source: 'website',
  medium: 'lp_youtube_ai_speaking',
} as const;

export const Route = createFileRoute('/youtube-ai-speaking')({
  loader: () => {
    const locale = getLocale();
    return { locale };
  },
  head: ({ loaderData }) => {
    const locale = (loaderData?.locale ?? 'en') as Locale;
    const copy = getSpeakingLandingCopy(locale);
    const { canonical, alternates } = localizedPageLinks(
      '/youtube-ai-speaking',
      locale,
      locales
    );
    const title = copy.metaTitle.includes(envConfigs.app_name)
      ? copy.metaTitle
      : `${copy.metaTitle} | ${envConfigs.app_name}`;
    const image = new URL(
      '/images/product/voice-pronunciation-demo.jpg',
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
  component: YouTubeAiSpeakingPage,
});

function YouTubeAiSpeakingPage() {
  const { locale } = Route.useLoaderData();
  const copy = getSpeakingLandingCopy(locale as Locale);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [muted, setMuted] = useState(true);
  const [activeScenario, setActiveScenario] = useState(0);

  // Respect prefers-reduced-motion: avoid autoplaying demo video when reduced motion is enabled.
  useEffect(() => {
    const el = videoRef.current;
    if (!el || typeof window === 'undefined') return;
    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    if (!prefersReduced) {
      void el.play().catch(() => undefined);
    }
  }, []);

  const { canonical } = localizedPageLinks(
    '/youtube-ai-speaking',
    locale as Locale,
    locales
  );
  const schemas = [
    buildSoftwareApplicationJsonLd(locale, copy.metaDescription, canonical),
    buildFaqPageJsonLd(copy.faqs),
  ];

  const toggleMute = () => {
    const el = videoRef.current;
    if (!el) return;
    const nextMuted = !muted;
    el.muted = nextMuted;
    if (!nextMuted && el.paused) {
      void el.play().catch(() => undefined);
    }
    setMuted(nextMuted);
  };

  const stepIcons = [Play, Mic, BookOpen];
  const featureIcons = [MessageSquare, Mic, Globe, Sparkles];
  const scenario = copy.scenarios[activeScenario] ?? copy.scenarios[0];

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
              <Mic size={13} aria-hidden="true" />
              <span>{copy.eyebrow}</span>
            </p>
            <h1 className="text-balance">{copy.h1}</h1>
            <p className="tt-lead text-muted-foreground text-pretty">
              {copy.subtitle}
            </p>
            <div className="tt-home-hero-actions">
              <ChromeInstallButton utm={INSTALL_UTM} />
              <Link
                href="/pricing"
                className="tt-button tt-button-secondary min-h-11"
              >
                <span>{copy.pricingCta}</span>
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
                  <Headphones size={13} aria-hidden="true" />
                  <span>{copy.videoBadge}</span>
                </span>
              </div>
              <button
                type="button"
                onClick={toggleMute}
                aria-pressed={!muted}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-1 text-xs font-medium text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c7b6ff]"
              >
                {muted ? (
                  <VolumeX size={14} aria-hidden="true" />
                ) : (
                  <Volume2 size={14} aria-hidden="true" />
                )}
                <span>{muted ? copy.unmuteLabel : copy.muteLabel}</span>
              </button>
            </div>
            <video
              ref={videoRef}
              src="/images/product/voice-pronunciation-demo.mp4"
              poster="/images/product/voice-pronunciation-demo.jpg"
              loop
              muted={muted}
              playsInline
              controls
              className="aspect-video w-full bg-black object-cover"
            />
            <figcaption>
              <span>
                <span className="tt-live-dot shrink-0" aria-hidden="true" />
                <span>{copy.videoCaption}</span>
              </span>
            </figcaption>
          </figure>
        </section>

        {/* 2. Pain-point Comparison — unified split surface instead of competing shadow boxes */}
        <section className="tt-section tt-container">
          <div className="max-w-2xl">
            <p className="tt-eyebrow">{copy.compareEyebrow}</p>
            <h2 className="text-balance">{copy.compareTitle}</h2>
            <p className="tt-section-description text-pretty">
              {copy.compareLead}
            </p>
          </div>

          <div className="border-border mt-10 grid overflow-hidden rounded-2xl border md:grid-cols-2">
            <article className="bg-muted/40 border-border border-b p-6 sm:p-8 md:border-r md:border-b-0">
              <h3 className="text-muted-foreground text-sm font-semibold tracking-wide uppercase">
                {copy.genericLabel}
              </h3>
              <ul className="mt-6 space-y-4 text-sm leading-relaxed sm:text-[15px]">
                {copy.genericPoints.map((point) => (
                  <li key={point} className="flex items-start gap-3">
                    <span
                      className="bg-muted text-muted-foreground mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full"
                      aria-hidden="true"
                    >
                      <X size={13} />
                    </span>
                    <span className="text-muted-foreground">{point}</span>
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
                {copy.tubitleLabel}
              </h3>
              <ul className="mt-6 space-y-4 text-sm leading-relaxed sm:text-[15px]">
                {copy.tubitlePoints.map((point) => (
                  <li key={point} className="flex items-start gap-3">
                    <span
                      className="bg-primary/12 text-primary mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full"
                      aria-hidden="true"
                    >
                      <Check size={13} />
                    </span>
                    <span className="text-foreground">{point}</span>
                  </li>
                ))}
              </ul>
            </article>
          </div>
        </section>

        {/* 3. 3-Step Loop — uses Tubitle's editorial .tt-steps grid for clean breathing room */}
        <section className="tt-section tt-container">
          <div className="max-w-2xl">
            <p className="tt-eyebrow">{copy.stepsEyebrow}</p>
            <h2 className="text-balance">{copy.stepsTitle}</h2>
          </div>
          <div className="tt-steps">
            {copy.steps.map((item, idx) => {
              const Icon = stepIcons[idx] ?? Sparkles;
              return (
                <article
                  key={item.step}
                  className="border-border border-t pt-6"
                >
                  <div className="tt-step-index">
                    <span className="tt-capability-icon" aria-hidden="true">
                      <Icon size={16} />
                    </span>
                    <span className="font-medium tracking-wider uppercase">
                      {item.step}
                    </span>
                  </div>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </article>
              );
            })}
          </div>
        </section>

        {/* 4. Dual Voice Modes + Interactive Conversation Preview */}
        <section className="tt-section tt-container">
          <div className="max-w-2xl">
            <p className="tt-eyebrow">{copy.modesEyebrow}</p>
            <h2 className="text-balance">{copy.modesTitle}</h2>
            <p className="tt-section-description text-pretty">
              {copy.modesLead}
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-2">
            {copy.modes.map((mode, idx) => (
              <article
                key={mode.name}
                className={`relative rounded-2xl border p-6 sm:p-8 ${
                  idx === 1
                    ? 'border-primary/45 bg-card'
                    : 'border-border bg-card'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold">{mode.name}</h3>
                  <span className="bg-primary/12 text-primary rounded-full px-3 py-1 text-xs font-semibold">
                    {mode.badge}
                  </span>
                </div>
                <p className="text-primary mt-2 text-sm font-semibold tabular-nums">
                  {mode.rate}
                </p>
                <p className="text-muted-foreground mt-2.5 text-sm leading-relaxed">
                  {mode.summary}
                </p>
                <ul className="border-border mt-5 space-y-3 border-t pt-5 text-sm leading-relaxed">
                  {mode.bullets.map((bullet) => (
                    <li key={bullet} className="flex items-start gap-2.5">
                      <Check
                        size={16}
                        aria-hidden="true"
                        className="text-primary mt-0.5 shrink-0"
                      />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>

          {/* Interactive Scenario Preview — two-pane YouTube context + dialogue */}
          <div className="border-border bg-card mt-8 overflow-hidden rounded-2xl border">
            <div className="border-border bg-muted/30 flex flex-wrap items-center justify-between gap-4 border-b px-6 py-4 sm:px-8">
              <h3 className="text-base font-semibold">{copy.scenariosTitle}</h3>
              <div
                className="flex flex-wrap gap-2"
                role="tablist"
                aria-label={copy.scenariosTitle}
              >
                {copy.scenarios.map((item, idx) => (
                  <button
                    key={item.tab}
                    id={`scenario-tab-${idx}`}
                    type="button"
                    role="tab"
                    aria-selected={activeScenario === idx}
                    aria-controls={`scenario-panel-${idx}`}
                    onClick={() => setActiveScenario(idx)}
                    className={`min-h-10 cursor-pointer rounded-full px-4 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-9 ${
                      activeScenario === idx
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-background border-border text-muted-foreground hover:text-foreground border'
                    }`}
                  >
                    {item.tab}
                  </button>
                ))}
              </div>
            </div>

            <div
              id={`scenario-panel-${activeScenario}`}
              role="tabpanel"
              aria-labelledby={`scenario-tab-${activeScenario}`}
              className="grid md:grid-cols-12"
            >
              <div className="bg-muted/35 border-border flex flex-col justify-center border-b p-6 sm:p-8 md:col-span-5 md:border-r md:border-b-0">
                <span className="text-primary inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase">
                  <Play size={12} aria-hidden="true" />
                  <span>YouTube Context</span>
                </span>
                <p className="mt-3 font-serif text-lg leading-relaxed">
                  {scenario.videoContext}
                </p>
              </div>
              <div className="space-y-4 p-6 text-sm leading-relaxed sm:p-8 md:col-span-7 sm:text-[15px]">
                <div className="bg-muted/55 ml-auto max-w-xl rounded-2xl rounded-br-sm px-4 py-3.5">
                  <p className="text-muted-foreground mb-1 text-xs font-semibold">
                    {copy.youLabel}
                  </p>
                  <p>{scenario.userLine}</p>
                </div>
                <div className="border-primary/25 bg-primary/6 max-w-xl rounded-2xl rounded-bl-sm border px-4 py-3.5">
                  <p className="text-primary mb-1 text-xs font-semibold">
                    {copy.tutorLabel}
                  </p>
                  <p>{scenario.aiReply}</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5. Four Key Features — airy hairline grid instead of heavy cards */}
        <section className="tt-section tt-container">
          <div className="max-w-2xl">
            <p className="tt-eyebrow">{copy.featuresEyebrow}</p>
            <h2 className="text-balance">{copy.featuresTitle}</h2>
          </div>
          <div className="mt-10 grid gap-x-12 gap-y-10 sm:grid-cols-2">
            {copy.features.map((feat, idx) => {
              const Icon = featureIcons[idx] ?? Sparkles;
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
                      {feat.text}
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
            <p className="tt-eyebrow">FAQ</p>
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
            <p className="tt-eyebrow">{copy.finalEyebrow}</p>
            <h2 className="mx-auto max-w-2xl text-balance">
              {copy.finalTitle}
            </h2>
            <p className="text-muted-foreground mx-auto mt-4 max-w-xl text-base leading-relaxed text-pretty">
              {copy.finalSubtitle}
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <ChromeInstallButton utm={INSTALL_UTM} />
              <Link
                href="/pricing"
                className="tt-button tt-button-secondary min-h-11"
              >
                <span>{copy.pricingCta}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
            <div className="border-border mt-10 border-t pt-6">
              <p className="text-muted-foreground text-xs font-medium tracking-wider uppercase">
                {copy.relatedTitle}
              </p>
              <nav
                aria-label={copy.relatedTitle}
                className="mt-3 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm"
              >
                {copy.relatedLinks.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="text-muted-foreground hover:text-foreground inline-flex min-h-9 items-center underline-offset-4 hover:underline"
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
