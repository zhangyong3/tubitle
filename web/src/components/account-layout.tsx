import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import {
  Coins,
  CreditCard,
  Crown,
  Handshake,
  Headphones,
  Home,
  Key,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  PenLine,
  Receipt,
  User,
} from 'lucide-react';

import { Link } from '@/core/i18n/navigation';
import { envConfigs } from '@/config';
import { apiGet, apiPatch } from '@/lib/api-client';
import { m } from '@/paraglide/messages.js';
import { useGuestPostInfo } from '@/hooks/use-guest-posts';
import { useUserFeatures } from '@/hooks/use-user-features';
import { SupportWidget } from '@/blocks/support-widget';
import { AppLayout } from '@/components/app-layout';
import type { NavItem } from '@/components/app-sidebar';
import { Button } from '@/components/ui/button';

export function AccountLayout({ children }: { children: ReactNode }) {
  const accountGroup = m['settings.nav.group_account']();
  const contentGroup = m['settings.nav.group_content']();
  // Optional pages an admin switches in Settings → Users → User Features.
  const features = useUserFeatures();
  const navItems: (NavItem & { show?: boolean })[] = [
    {
      href: '/settings/podcasts',
      label: m['podcast.title'](),
      icon: Headphones,
    },
    {
      href: '/learning-library',
      label: m['settings.nav.overview'](),
      icon: LayoutDashboard,
      exact: true,
    },
    {
      href: '/settings/practice',
      label: m['tubitle.practice.title'](),
      icon: Layers,
    },
    {
      href: '/settings/membership',
      label: m['tubitle.membership.title'](),
      icon: Crown,
      group: accountGroup,
    },
    {
      href: '/settings/affiliate',
      label: m['settings.nav.affiliate'](),
      icon: Handshake,
      group: accountGroup,
    },
    {
      href: '/settings/profile',
      label: m['settings.nav.profile'](),
      icon: User,
      group: accountGroup,
    },
    {
      href: '/settings/credits',
      label: m['settings.nav.credits'](),
      icon: Coins,
      group: accountGroup,
      show: features.credits,
    },
    {
      href: '/settings/billing',
      label: m['settings.nav.billing'](),
      icon: CreditCard,
      group: accountGroup,
      show: features.billing,
    },
    {
      href: '/settings/payments',
      label: m['settings.nav.payments'](),
      icon: Receipt,
      group: accountGroup,
      show: features.payments,
    },
    {
      href: '/settings/apikeys',
      label: m['settings.nav.apikeys'](),
      icon: Key,
      group: accountGroup,
      show: features.apikeys,
    },
    {
      href: '/settings/tickets',
      label: m['settings.nav.tickets'](),
      icon: LifeBuoy,
      group: contentGroup,
      show: features.tickets,
    },
  ].filter((item) => item.show !== false);

  // Only when the site accepts guest posts.
  const guestPostInfo = useGuestPostInfo();
  if (guestPostInfo.data?.enabled) {
    navItems.push({
      href: '/settings/guest-posts',
      label: m['settings.nav.guest_posts'](),
      icon: PenLine,
      group: contentGroup,
    });
  }

  const footerNavItems = [
    { href: '/', label: m['common.systems.home'](), icon: Home, newTab: true },
  ];

  return (
    <AppLayout
      navItems={navItems}
      footerNavItems={footerNavItems}
      brand={envConfigs.app_name}
      logo={envConfigs.app_logo}
      brandHref="/"
    >
      <MembershipCreditNotice />
      {children}
      <SupportWidget />
    </AppLayout>
  );
}

function MembershipCreditNotice() {
  const client = useQueryClient();
  const queryKey = ['user-credits', 'summary'];
  const query = useQuery({
    queryKey,
    queryFn: () =>
      apiGet<{
        resetsAt: string;
        renewalNotice: { grantId: string; allowance: number } | null;
      }>('/api/credits?summary'),
    refetchInterval: ({ state }) => {
      if (state.status === 'error' || !state.data?.resetsAt) return false;
      const target = Date.parse(state.data.resetsAt);
      if (!Number.isFinite(target)) return false;
      const remaining = target - Date.now();
      if (remaining <= 0) return false;
      return Math.max(60_000, Math.min(3_600_000, remaining));
    },
  });
  const dismiss = useMutation({
    mutationFn: (grantId: string) => apiPatch('/api/credits', { grantId }),
    onSuccess: () => client.invalidateQueries({ queryKey }),
  });
  const notice = query.data?.renewalNotice;
  if (!notice || (dismiss.isSuccess && dismiss.variables === notice.grantId))
    return null;
  return (
    <div
      role="status"
      className="border-border bg-muted flex flex-wrap items-center gap-3 border-b px-6 py-2 text-sm"
    >
      <p>{m['settings.credits.renewed']({ count: notice.allowance })}</p>
      <Link href="/settings/credits" className="underline">
        {m['settings.nav.credits']()}
      </Link>
      <Button
        size="sm"
        variant="ghost"
        className="ml-auto"
        disabled={dismiss.isPending}
        onClick={() => dismiss.mutate(notice.grantId)}
      >
        {m['settings.credits.dismissNotice']()}
      </Button>
    </div>
  );
}
