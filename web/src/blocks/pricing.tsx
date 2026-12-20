import { ArrowRight, Check } from 'lucide-react';

import { Link } from '@/core/i18n/navigation';
import {
  ANALYSIS_DAILY_LIMITS,
  MONTHLY_MEMBERSHIP_CREDITS,
  MONTHLY_PODCAST_LIMITS,
} from '@/config/learning-plans';
import { getPricingProduct, PRO_MONTHLY_PRODUCT_ID } from '@/config/pricing';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { ChromeInstallButton } from '@/components/chrome-install-button';

export function Pricing({
  headingLevel = 'h1',
}: { headingLevel?: 'h1' | 'h2' } = {}) {
  const Heading = headingLevel;
  const usd = new Intl.NumberFormat(getLocale(), {
    style: 'currency',
    currency: 'USD',
  });
  const plans = [
    {
      title: m['tubitle.pricing.free'](),
      price: usd.format(0),
      description: m['tubitle.pricing.freeDescription'](),
      features: [
        m['tubitle.pricing.free1'](),
        m['tubitle.pricing.freeVoice'](),
        m['tubitle.pricing.monthlyCredits']({
          count: MONTHLY_MEMBERSHIP_CREDITS.free,
        }),
        m['tubitle.pricing.freeSubtitle'](),
        m['tubitle.pricing.free3']({ count: ANALYSIS_DAILY_LIMITS.free }),
        m['tubitle.pricing.free2'](),
        m['tubitle.pricing.reviewModes'](),
        m['tubitle.pricing.freePodcast'](),
        m['tubitle.pricing.podcastLimit']({
          count: MONTHLY_PODCAST_LIMITS.free,
        }),
        m['tubitle.pricing.offlineLookup'](),
        m['tubitle.pricing.pro3'](),
        m['tubitle.pricing.ankiExport'](),
      ],
      cta: m['tubitle.pricing.freeCta'](),
    },
    {
      title: m['tubitle.pricing.pro'](),
      price:
        usd.format(
          getPricingProduct(PRO_MONTHLY_PRODUCT_ID)!.priceInCents / 100
        ) + m['tubitle.membership.perMonth'](),
      description: m['tubitle.pricing.proDescription'](),
      features: [
        m['tubitle.pricing.proIncludesFree'](),
        m['tubitle.pricing.proVoice'](),
        m['tubitle.pricing.monthlyCredits']({
          count: MONTHLY_MEMBERSHIP_CREDITS.pro,
        }),
        m['tubitle.pricing.pro1'](),
        m['tubitle.pricing.pro2'](),
        m['tubitle.pricing.reviewModes'](),
        m['tubitle.pricing.proPodcast'](),
        m['tubitle.pricing.podcastLimit']({
          count: MONTHLY_PODCAST_LIMITS.pro,
        }),
      ],
      cta: m['tubitle.pricing.proCta'](),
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
      </header>
      <div className="tt-plans">
        {plans.map((plan, i) => (
          <article
            key={plan.title}
            className={i === 1 ? 'tt-plan tt-plan-pro' : 'tt-plan'}
          >
            <h2 className="tt-plan-name">{plan.title}</h2>
            <p className="tt-plan-description">{plan.description}</p>
            <p className="tt-plan-price">{plan.price}</p>
            <ul>
              {plan.features.map((feature) => (
                <li key={feature}>
                  <Check size={17} />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
            {i === 0 ? (
              <ChromeInstallButton />
            ) : (
              <Link
                href="/settings/membership"
                className="tt-button tt-button-secondary"
              >
                {plan.cta}
                <ArrowRight size={17} />
              </Link>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
