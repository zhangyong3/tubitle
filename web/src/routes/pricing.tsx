import { createFileRoute } from '@tanstack/react-router';

import { envConfigs } from '@/config';
import {
  getPricingProduct,
  PRO_MONTHLY_PRODUCT_ID,
  PRO_YEARLY_PRODUCT_ID,
} from '@/config/pricing';
import { marketingPageHead } from '@/lib/marketing-seo';
import { m } from '@/paraglide/messages.js';
import { getLocale, locales } from '@/paraglide/runtime.js';
import { FAQ, getBillingFaqItems } from '@/blocks/faq';
import { Footer } from '@/blocks/footer';
import { Header } from '@/blocks/header';
import { Pricing } from '@/blocks/pricing';

function buildPricingJsonLd(locale: string) {
  const monthly = getPricingProduct(PRO_MONTHLY_PRODUCT_ID)!;
  const yearly = getPricingProduct(PRO_YEARLY_PRODUCT_ID)!;
  const faqItems = getBillingFaqItems(locale);
  const baseUrl = envConfigs.app_url.replace(/\/+$/, '');

  const softwareApp = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: envConfigs.app_name,
    applicationCategory: 'EducationalApplication',
    operatingSystem: 'Chrome',
    url: baseUrl,
    description: m['tubitle.pricing.metaDescription']({}, { locale: locale as any }),
    offers: [
      {
        '@type': 'Offer',
        name: m['tubitle.pricing.free']({}, { locale: locale as any }),
        price: '0',
        priceCurrency: 'USD',
        availability: 'https://schema.org/InStock',
      },
      {
        '@type': 'Offer',
        name: `${m['tubitle.pricing.pro']({}, { locale: locale as any })} (${m['tubitle.pricing.billingMonthly']({}, { locale: locale as any })})`,
        price: (monthly.priceInCents / 100).toFixed(2),
        priceCurrency: 'USD',
        availability: 'https://schema.org/InStock',
      },
      {
        '@type': 'Offer',
        name: `${m['tubitle.pricing.pro']({}, { locale: locale as any })} (${m['tubitle.pricing.billingYearly']({}, { locale: locale as any })})`,
        price: (yearly.priceInCents / 100).toFixed(2),
        priceCurrency: 'USD',
        availability: 'https://schema.org/InStock',
      },
    ],
  };

  const faqPage = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqItems.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a,
      },
    })),
  };

  return [softwareApp, faqPage];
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
