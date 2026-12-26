import { m } from '@/paraglide/messages.js';
import { SiteFooter } from '@/components/site-footer';

export function Footer() {
  return (
    <SiteFooter
      featured={{
        label: m['tubitle.footer.featuredOnPeekwire'](),
        href: 'https://peekwire.com/article/learning-english-with-youtube-why-flow-and-retention-matter-more-than-pausing-for-every-word',
      }}
      columns={[
        {
          title: m['tubitle.footer.product'](),
          links: [
            {
              label: m['tubitle.showcase.voiceLabel'](),
              href: '/youtube-ai-speaking',
            },
            {
              label: m['tubitle.nav.bilingualSubtitles'](),
              href: '/youtube-bilingual-subtitles',
            },
            {
              label: m['tubitle.footer.youtubeToAnki'](),
              href: '/youtube-to-anki',
            },
            {
              label: m['tubitle.footer.reviewPodcast'](),
              href: '/ai-review-podcast',
            },
            {
              label: m['tubitle.footer.learnYoutube'](),
              href: '/learn-english-with-youtube',
            },
            {
              label: m['tubitle.dictionaryGuide.nav'](),
              href: '/offline-dictionary',
            },
            {
              label: m['tubitle.nav.dictionary'](),
              href: '/tools/dictionary',
            },
            {
              label: m['tubitle.nav.epubReader'](),
              href: '/tools/epub-reader',
            },
            { label: m['tubitle.nav.pricing'](), href: '/pricing' },
            { label: m['blog.title'](), href: '/blog' },
          ],
        },
        {
          title: m['tubitle.footer.compare'](),
          links: [
            {
              label: m['tubitle.footer.compareLanguageReactor'](),
              href: '/blog/language-reactor-alternative',
            },
            {
              label: m['tubitle.footer.compareTrancy'](),
              href: '/blog/trancy-alternative',
            },
            {
              label: m['tubitle.footer.compareSpeak'](),
              href: '/blog/speak-vs-tubitle',
            },
          ],
        },
        {
          title: m['tubitle.footer.account'](),
          links: [
            { label: m['tubitle.nav.library'](), href: '/learning-library' },
            { label: m['common.sign.sign_in_title'](), href: '/sign-in' },
          ],
        },
        {
          title: m['tubitle.footer.legal'](),
          links: [
            { label: m['landing.footer.privacy'](), href: '/privacy-policy' },
            { label: m['landing.footer.terms'](), href: '/terms-of-service' },
          ],
        },
        {
          title: m['tubitle.footer.contact'](),
          links: [
            {
              label: 'support@tubitle.com',
              href: 'mailto:support@tubitle.com',
            },
          ],
        },
      ]}
    />
  );
}
