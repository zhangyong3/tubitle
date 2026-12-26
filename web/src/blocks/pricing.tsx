import { useState } from 'react';
import { ArrowRight, Check, Sparkles, Zap } from 'lucide-react';

import { Link } from '@/core/i18n/navigation';
import {
  MONTHLY_PODCAST_LIMITS,
} from '@/config/learning-plans';
import {
  CREDITS_3000_PRODUCT_ID,
  getPricingProduct,
  listCreditTopupPackages,
  PRO_MONTHLY_PRODUCT_ID,
  PRO_YEARLY_PRODUCT_ID,
} from '@/config/pricing';
import {
  formatLocalReferencePrice,
  formatUsd,
} from '@/lib/currency-reference';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { ChromeInstallButton } from '@/components/chrome-install-button';

export function Pricing({
  headingLevel = 'h1',
}: { headingLevel?: 'h1' | 'h2' } = {}) {
  const Heading = headingLevel;
  const [billing, setBilling] = useState<'yearly' | 'monthly'>('yearly');
  const locale = getLocale();
  const numFmt = new Intl.NumberFormat(locale);
  const monthlyProduct = getPricingProduct(PRO_MONTHLY_PRODUCT_ID)!;
  const yearlyProduct = getPricingProduct(PRO_YEARLY_PRODUCT_ID)!;
  const activeProProduct =
    billing === 'yearly' ? yearlyProduct : monthlyProduct;

  const monthlyEquivalentCents = Math.round(yearlyProduct.priceInCents / 12);
  const originalMonthlyEquivalentCents = yearlyProduct.originalPriceInCents
    ? Math.round(yearlyProduct.originalPriceInCents / 12)
    : undefined;

  const proPriceDisplay =
    billing === 'yearly'
      ? formatUsd(monthlyEquivalentCents, locale) +
        m['tubitle.membership.perMonth']()
      : formatUsd(monthlyProduct.priceInCents, locale) +
        m['tubitle.membership.perMonth']();

  const proOriginalDisplay =
    billing === 'yearly' && originalMonthlyEquivalentCents
      ? formatUsd(originalMonthlyEquivalentCents, locale)
      : monthlyProduct.originalPriceInCents
        ? formatUsd(monthlyProduct.originalPriceInCents, locale)
        : null;

  const proLocalRef =
    billing === 'yearly'
      ? formatLocalReferencePrice(yearlyProduct.priceInCents, locale)
      : formatLocalReferencePrice(monthlyProduct.priceInCents, locale);

  const topupPacks = listCreditTopupPackages();

  const plans = [
    {
      title: m['tubitle.pricing.free'](),
      price: formatUsd(0, locale),
      originalPrice: null as string | null,
      subline: null as string | null,
      localRef: null as string | null,
      badge: null as string | null,
      description: m['tubitle.pricing.freeDescription'](),
      features: [
        m['tubitle.pricing.freeCore1'](),
        m['tubitle.pricing.freeCore2'](),
        m['tubitle.pricing.freeCore3'](),
        m['tubitle.pricing.reviewModes'](),
        m['tubitle.pricing.offlineLookup'](),
        m['tubitle.pricing.freeCore6'](),
      ],
      cta: m['tubitle.pricing.freeCta'](),
      footnote: 'free' as const,
    },
    {
      title: m['tubitle.pricing.pro'](),
      price: proPriceDisplay,
      originalPrice: proOriginalDisplay,
      subline:
        billing === 'yearly'
          ? m['tubitle.pricing.billedYearly']({
              price: formatUsd(activeProProduct.priceInCents, locale),
            })
          : null,
      localRef: proLocalRef
        ? `${proLocalRef}${billing === 'yearly' ? m['tubitle.membership.perYear']() : m['tubitle.membership.perMonth']()}`
        : null,
      badge: proOriginalDisplay ? m['tubitle.pricing.earlyBirdBadge']() : null,
      description: m['tubitle.pricing.proDescription'](),
      features: [
        m['tubitle.pricing.proIncludesFree'](),
        m['tubitle.pricing.proVoice'](),
        m['tubitle.pricing.pro1'](),
        m['tubitle.pricing.pro2'](),
        m['tubitle.pricing.proPodcast'](),
        m['tubitle.pricing.podcastLimit']({
          count: MONTHLY_PODCAST_LIMITS.pro,
        }),
      ],
      cta: m['tubitle.pricing.proCta'](),
      footnote: 'pro' as const,
    },
  ];
  return (
    <section
      id="plans"
      className="tt-section tt-container"
      aria-labelledby="pricing-title"
    >
      <header className="tt-guide-heading !pb-0">
        <p className="tt-eyebrow">{m['tubitle.pricing.eyebrow']()}</p>
        <Heading id="pricing-title">{m['tubitle.pricing.pageTitle']()}</Heading>
        <p>{m['tubitle.pricing.description']()}</p>
        <div
          className="mt-6 inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 p-1"
          role="group"
          aria-label="Billing interval"
        >
          <button
            type="button"
            onClick={() => setBilling('monthly')}
            className={`min-h-10 rounded-full px-4 py-2 text-sm font-medium transition sm:min-h-9 sm:py-1.5 ${
              billing === 'monthly'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {m['tubitle.pricing.billingMonthly']()}
          </button>
          <button
            type="button"
            onClick={() => setBilling('yearly')}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition sm:min-h-9 sm:py-1.5 ${
              billing === 'yearly'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span>{m['tubitle.pricing.billingYearly']()}</span>
            <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary">
              {m['tubitle.pricing.saveYearly']()}
            </span>
          </button>
        </div>
      </header>
      <div className="tt-plans">
        {plans.map((plan, i) => (
          <article
            key={plan.title}
            className={i === 1 ? 'tt-plan tt-plan-pro' : 'tt-plan'}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="tt-plan-name">{plan.title}</h2>
              {plan.badge && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-1 text-xs font-semibold text-primary">
                  <Sparkles size={13} />
                  {plan.badge}
                </span>
              )}
            </div>
            <p className="tt-plan-description">{plan.description}</p>
            <div className="mb-2">
              <p className="tt-plan-price !mb-1 flex flex-wrap items-baseline gap-2">
                <span>{plan.price}</span>
                {plan.originalPrice && (
                  <span className="text-muted-foreground text-base font-normal line-through">
                    {plan.originalPrice}
                  </span>
                )}
              </p>
              {(plan.subline || plan.localRef) && (
                <p className="text-muted-foreground text-sm">
                  {[plan.subline, plan.localRef].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
            <ul>
              {plan.features.map((feature) => (
                <li key={feature}>
                  <Check size={17} />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
            {i === 0 ? (
              <div className="flex flex-col gap-2.5">
                <ChromeInstallButton />
                <a
                  href="#faq"
                  className="text-muted-foreground hover:text-foreground text-center text-xs transition-colors"
                >
                  {m['tubitle.pricing.freeLimitsLink']()}
                </a>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                <Link
                  href="/settings/membership"
                  className="tt-button tt-button-secondary"
                >
                  {plan.cta}
                  <ArrowRight size={17} />
                </Link>
                <p className="text-muted-foreground text-center text-xs">
                  {m['tubitle.pricing.proTrialNote']()}
                </p>
              </div>
            )}
          </article>
        ))}
      </div>

      <div className="mt-12 rounded-2xl border border-border bg-card/60 p-6 sm:p-8">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-primary mb-1 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide">
              <Zap size={14} />
              {m['tubitle.pricing.topupProOnly']()}
            </p>
            <h3 className="text-xl font-semibold">
              {m['tubitle.pricing.topupTitle']()}
            </h3>
            <p className="text-muted-foreground mt-1 text-sm">
              {m['tubitle.pricing.topupDescription']()}
            </p>
          </div>
          <Link
            href="/settings/membership#topups"
            className="text-primary inline-flex items-center gap-1 text-sm font-medium hover:underline"
          >
            {m['tubitle.pricing.topupCta']()}
            <ArrowRight size={15} />
          </Link>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {topupPacks.map((pack) => {
            const localRef = formatLocalReferencePrice(
              pack.priceInCents,
              locale
            );
            const isBestValue = pack.productId === CREDITS_3000_PRODUCT_ID;
            return (
              <div
                key={pack.productId}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-background/80 p-4 sm:p-5"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-base font-semibold">
                      {m['tubitle.pricing.topupCredits']({
                        count: numFmt.format(pack.credits),
                      })}
                    </p>
                    {isBestValue && (
                      <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary">
                        {m['tubitle.pricing.topupBestValue']()}
                      </span>
                    )}
                  </div>
                  <p className="text-muted-foreground mt-1 text-xs">
                    {m['tubitle.pricing.topupMinutes']({
                      standard: numFmt.format(Math.floor(pack.credits / 4)),
                      live: numFmt.format(Math.floor(pack.credits / 20)),
                    })}
                  </p>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    {m['tubitle.pricing.topupValidDays']()}
                  </p>
                </div>
                <div className="flex items-baseline gap-2 sm:block sm:text-right">
                  <p className="text-lg font-bold">
                    {formatUsd(pack.priceInCents, locale)}
                  </p>
                  {localRef && (
                    <p className="text-muted-foreground text-xs">{localRef}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {proLocalRef && (
          <p className="text-muted-foreground mt-4 text-xs">
            {m['tubitle.pricing.localPriceNote']()}
          </p>
        )}
      </div>
    </section>
  );
}
