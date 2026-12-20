'use client';

import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';

import { useSession } from '@/core/auth/client';
import { Link, usePathname, useRouter } from '@/core/i18n/navigation';
import { apiGet } from '@/lib/api-client';
import { m } from '@/paraglide/messages.js';
import { useAppearance } from '@/hooks/use-appearance';
import { useUserPermissions } from '@/hooks/use-user-permissions';
import { AppSidebar, type NavItem } from '@/components/app-sidebar';
import { SidebarBoundaryToggle } from '@/components/sidebar-boundary-toggle';
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar';
import { UserMenu } from '@/components/user-menu';

export function AppLayout({
  children,
  navItems,
  footerNavItems,
  brand,
  logo,
  brandHref = '/',
  mobileBrand,
  headerExtra,
  profileHref,
  requirePermission,
  unauthorizedRedirect = '/learning-library',
}: {
  children: React.ReactNode;
  navItems: NavItem[];
  footerNavItems?: NavItem[];
  brand: React.ReactNode;
  logo?: string;
  brandHref?: string;
  mobileBrand?: React.ReactNode;
  headerExtra?: React.ReactNode;
  profileHref?: string;
  requirePermission?: string;
  unauthorizedRedirect?: string;
}) {
  const { data: session, isPending } = useSession();
  const { appearance } = useAppearance();
  const router = useRouter();
  const pathname = usePathname();
  // Guard against a double redirect: useLocation() flips to "/sign-in" the moment
  // we navigate (while this layout is still mounted), which would otherwise re-fire
  // the effect and overwrite callbackUrl with the sign-in path itself.
  const redirectingRef = useRef(false);

  // Invite-only gate: needs the user's membership status (also covers social
  // logins). `needsInvite` is computed server-side in /api/user/info.
  const userInfoQuery = useQuery({
    queryKey: ['user-info'],
    queryFn: () => apiGet<{ needsInvite?: boolean }>('/api/user/info'),
    staleTime: 60_000,
    enabled: !!session?.user,
  });
  const needsInvite = userInfoQuery.data?.needsInvite === true;
  const membershipResolved =
    !session?.user || userInfoQuery.isSuccess || userInfoQuery.isError;

  // Only query permissions once we have a session and a permission gate.
  const permissionsEnabled = !!session?.user && !!requirePermission;
  const permissionsQuery = useUserPermissions(permissionsEnabled);
  const isAdmin = permissionsQuery.data?.isAdmin === true;

  // Authorization resolution mirrors the original imperative flow:
  // - no permission gate → authorized once a session exists + membership ok
  // - permission gate → authorized only when the query resolves with isAdmin
  const authorized =
    !!session?.user &&
    membershipResolved &&
    !needsInvite &&
    (!requirePermission || isAdmin);

  useEffect(() => {
    if (isPending) return;

    if (!session?.user) {
      if (redirectingRef.current) return;
      redirectingRef.current = true;
      // Remember where the user was headed so sign-in can send them back.
      // replace (not push): a guarded page must not stay in history, or Back
      // would land on it and immediately bounce to sign-in again.
      // pathname is already locale-free; append the live query string.
      const search =
        typeof window !== 'undefined' ? window.location.search : '';
      const callbackUrl = `${pathname}${search}`;
      router.replace(`/sign-in?callbackUrl=${encodeURIComponent(callbackUrl)}`);
      return;
    }

    // Invite-only gate: wait for membership status, then bounce unredeemed
    // (incl. social) users to the redeem page. Admins are exempt server-side.
    if (userInfoQuery.isPending) return;
    if (needsInvite) {
      if (!redirectingRef.current) {
        redirectingRef.current = true;
        router.replace('/redeem-invite');
      }
      return;
    }

    if (!requirePermission) return;

    // Wait for the permissions query to resolve before deciding.
    if (permissionsQuery.isPending) return;

    if (permissionsQuery.isError || !isAdmin) {
      router.replace(unauthorizedRedirect);
    }
  }, [
    isPending,
    session,
    router,
    pathname,
    requirePermission,
    unauthorizedRedirect,
    userInfoQuery.isPending,
    needsInvite,
    permissionsQuery.isPending,
    permissionsQuery.isError,
    isAdmin,
  ]);

  if (isPending || !authorized || !session?.user) {
    return (
      <div className="bg-background flex min-h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="border-primary size-6 animate-spin rounded-full border-2 border-t-transparent" />
          <span className="text-muted-foreground text-sm">{m['common.table.loading']()}</span>
        </div>
      </div>
    );
  }

  return (
    <SidebarProvider>
      <AppSidebar
        variant={appearance.sidebarVariant}
        collapsible={appearance.sidebarCollapsible}
        brand={brand}
        logo={logo}
        brandHref={brandHref}
        navItems={navItems}
        footerNavItems={footerNavItems}
        footer={
          <UserMenu
            name={session.user.name || 'User'}
            email={session.user.email}
            image={session.user.image}
            profileHref={profileHref}
          />
        }
      />
      <SidebarBoundaryToggle variant={appearance.sidebarVariant} collapsible={appearance.sidebarCollapsible} />
      {/* min-w-0: let the inset shrink below its content's min-content width —
          otherwise wide tables stretch the page and force horizontal scroll
          instead of scrolling inside their own overflow-x-auto wrappers */}
      <SidebarInset className="min-w-0">
        <header className="border-border bg-background/95 sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 border-b px-3 backdrop-blur-sm md:hidden">
          <SidebarTrigger
            className="size-10 shrink-0"
            aria-label={m['common.sidebar.expand']()}
          />
          <Link
            href={brandHref}
            className="flex min-w-0 items-center gap-2 text-sm font-medium"
          >
            {logo && (
              <img
                src={logo}
                alt=""
                className="size-6 shrink-0 rounded-md object-contain"
              />
            )}
            <span className="truncate font-serif text-base leading-none italic">
              {mobileBrand ?? brand}
            </span>
          </Link>
          {headerExtra && (
            <div className="ml-auto flex shrink-0 items-center gap-1">
              {headerExtra}
            </div>
          )}
        </header>
        {headerExtra && (
          <div className="app-shell-extras hidden md:flex">{headerExtra}</div>
        )}
        <main id="main-content" className="min-w-0 flex-1 overflow-x-clip pb-20 md:pb-0">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
