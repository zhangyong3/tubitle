import { createFileRoute } from '@tanstack/react-router';

import { envConfigs } from '@/config';
import {
  buildFaqPageJsonLd,
  buildSoftwareApplicationJsonLd,
} from '@/lib/marketing-seo';
import { m } from '@/paraglide/messages.js';
import { getLocale, locales, localizeUrl } from '@/paraglide/runtime.js';
import { CTA } from '@/blocks/cta';
import { FAQ, getHomeFaqItems } from '@/blocks/faq';
import { Features } from '@/blocks/features';
import { Footer } from '@/blocks/footer';
import { Header } from '@/blocks/header';
import { Hero } from '@/blocks/hero';
import { PoweredBy } from '@/blocks/powered-by';
import { Pricing } from '@/blocks/pricing';
import { ProductTour } from '@/blocks/product-tour';

function HomePage() {
  const locale = getLocale();
  const homeUrl = localizeUrl(new URL('/', envConfigs.app_url), {
    locale,
  }).href;
  const description = m['tubitle.home.metadata.description']({}, { locale });
  const schemas = [
    buildSoftwareApplicationJsonLd(locale, description, homeUrl),
    buildFaqPageJsonLd(getHomeFaqItems(locale)),
  ];

  return (
    <div className="tt-marketing bg-background text-foreground">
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
      <main id="main-content">
        <Hero />
        <ProductTour />
        <Features />
        <Pricing headingLevel="h2" />
        <FAQ />
        <CTA />
        <PoweredBy />
      </main>
      <Footer />
    </div>
  );
}

export const Route = createFileRoute('/')({
  loader: async () => {
    const locale = getLocale();
    return { locale };
  },
  head: ({ loaderData }) => {
    const locale = loaderData?.locale ?? 'en';
    const homeUrl = new URL('/', envConfigs.app_url);
    const urlFor = (loc: typeof locale) =>
      localizeUrl(homeUrl, { locale: loc }).href;
    const canonicalUrl = urlFor(locale);
    const title = m['tubitle.home.metadata.title']({}, { locale });
    const description = m['tubitle.home.metadata.description']({}, { locale });
    const image = new URL('/images/product/workspace-bbc-earth.jpg', homeUrl)
      .href;
    const imageAlt = m['tubitle.showcase.workspaceAlt']({}, { locale });

    return {
      meta: [
        { title },
        { name: 'description', content: description },
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: envConfigs.app_name },
        { property: 'og:title', content: title },
        { property: 'og:description', content: description },
        { property: 'og:url', content: canonicalUrl },
        { property: 'og:image', content: image },
        { property: 'og:image:alt', content: imageAlt },
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:title', content: title },
        { name: 'twitter:description', content: description },
        { name: 'twitter:image', content: image },
        { name: 'twitter:image:alt', content: imageAlt },
      ],
      links: [
        { rel: 'canonical', href: canonicalUrl },
        ...locales.map((loc) => ({
          rel: 'alternate',
          hrefLang: loc,
          href: urlFor(loc),
        })),
        { rel: 'alternate', hrefLang: 'x-default', href: urlFor('en') },
      ],
    };
  },
  component: HomePage,
});
