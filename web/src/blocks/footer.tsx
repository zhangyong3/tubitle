import { m } from '@/paraglide/messages.js';
import { SiteFooter } from '@/components/site-footer';

export function Footer({ hideAttribution = false }: { hideAttribution?: boolean }) {
  return (
    <SiteFooter
      columns={[
        {
          title: m['tubitle.footer.product'](),
          links: [
            { label: m['tubitle.nav.features'](), href: '/#features' },
            { label: m['tubitle.nav.pricing'](), href: '/pricing' },
            {
              label: m['tubitle.dictionaryGuide.nav'](),
              href: '/offline-dictionary',
            },
          ],
        },
        {
          title: m['tubitle.footer.account'](),
          links: [
            { label: m['tubitle.nav.library'](), href: '/settings' },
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
      builtWith={hideAttribution ? false : 'text'}
    />
  );
}
