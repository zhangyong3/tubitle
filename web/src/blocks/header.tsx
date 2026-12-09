import { RESOURCE_HOME } from '@/lib/resources';
import { m } from '@/paraglide/messages.js';
import { SiteHeader } from '@/components/site-header';

export function Header() {
  return (
    <SiteHeader
      navLinks={[
        { href: '/#features', label: m['tubitle.nav.features']() },
        { href: RESOURCE_HOME, label: m['resources.nav']() },
        { href: '/pricing', label: m['tubitle.nav.pricing']() },
        { href: '/settings', label: m['tubitle.nav.library']() },
      ]}
    />
  );
}
