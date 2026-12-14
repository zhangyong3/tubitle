import { createFileRoute } from '@tanstack/react-router';

import { envConfigs } from '@/config';
import { marketingPageHead } from '@/lib/marketing-seo';
import { m } from '@/paraglide/messages.js';
import { getLocale, locales } from '@/paraglide/runtime.js';
import { FAQ } from '@/blocks/faq';
import { Footer } from '@/blocks/footer';
import { Header } from '@/blocks/header';
import { Pricing } from '@/blocks/pricing';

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
  return (
    <div className="tt-marketing bg-background text-foreground flex min-h-screen flex-col">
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
