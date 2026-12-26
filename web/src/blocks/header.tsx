import { useLoaderData } from '@tanstack/react-router';

import { m } from '@/paraglide/messages.js';
import { SiteHeader } from '@/components/site-header';

export function Header() {
  const rootData = useLoaderData({ from: '__root__', strict: false }) as
    | { hasSessionCookie?: boolean }
    | undefined;

  return (
    <SiteHeader
      hasSessionHint={rootData?.hasSessionCookie}
      navLinks={[
        { href: '/youtube-ai-speaking', label: m['tubitle.nav.aiSpeaking']() },
        {
          href: '/youtube-bilingual-subtitles',
          label: m['tubitle.nav.bilingualSubtitles'](),
        },
        {
          label: m['tubitle.nav.tools'](),
          items: [
            {
              href: '/tools/dictionary',
              label: m['tubitle.nav.dictionary'](),
              description: m['tubitle.nav.dictionaryDesc'](),
            },
            {
              href: '/tools/epub-reader',
              label: m['tubitle.nav.epubReader'](),
              description: m['tubitle.nav.epubReaderDesc'](),
            },
          ],
        },
        { href: '/pricing', label: m['tubitle.nav.pricing']() },
        { href: '/blog', label: m['blog.title']() },
      ]}
    />
  );
}
