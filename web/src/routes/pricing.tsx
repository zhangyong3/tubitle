import { createFileRoute } from '@tanstack/react-router';

import { envConfigs } from '@/config';
import {
  buildFaqPageJsonLd,
  buildSoftwareApplicationJsonLd,
  marketingPageHead,
} from '@/lib/marketing-seo';
import { m } from '@/paraglide/messages.js';
import { getLocale, locales } from '@/paraglide/runtime.js';
import { FAQ, getBillingFaqItems } from '@/blocks/faq';
import { Footer } from '@/blocks/footer';
import { Header } from '@/blocks/header';
import { Pricing } from '@/blocks/pricing';

function buildPricingJsonLd(locale: string) {
  const description = m['tubitle.pricing.metaDescription'](
    {},
    { locale: locale as any }
  );
  return [
    buildSoftwareApplicationJsonLd(locale, description),
    buildFaqPageJsonLd(getBillingFaqItems(locale)),
  ];
}

export const Route = createFileRoute('/pricing')({
  loader: () => {
    const locale = getLocale();
    return { locale };
  },
  head: ({ loaderData }) => {
    const locale = loaderData?.locale ?? 'en';
    return marketingPageHead(
      '/pricing',
      locale,
      `${m['tubitle.pricing.pageTitle']({}, { locale })} | ${envConfigs.app_name}`,
      m['tubitle.pricing.metaDescription']({}, { locale }),
      locales
    );
  },
  component: PricingPage,
});

function PricingPage() {
  const locale = getLocale();
  const schemas = buildPricingJsonLd(locale);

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
        <Pricing />
        <FAQ billingOnly />
      </main>
      <Footer />
    </div>
  );
}
