import { useEffect, useState } from 'react';
import { ChevronDown, Menu, X } from 'lucide-react';

import { useSession } from '@/core/auth/client';
import { Link } from '@/core/i18n/navigation';
import { envConfigs } from '@/config';
import { cn } from '@/lib/utils';
import { m } from '@/paraglide/messages.js';
import { LocaleSelector } from '@/components/locale-selector';
import { SiteUserMenu } from '@/components/site-user-menu';
import { ThemeToggle } from '@/components/theme-toggle';
import { buttonVariants } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export interface NavSubLink {
  href: string;
  label: string;
  description?: string;
  /** Open in a new tab. Off-site (http) hrefs always open in a new tab. */
  external?: boolean;
}

export interface NavLink {
  href?: string;
  label: string;
  /** Open in a new tab. Off-site (http) hrefs always open in a new tab. */
  external?: boolean;
  /** Dropdown child links (used for grouped menus such as Tools). */
  items?: NavSubLink[];
}

/** Off-site URLs render as plain <a>; internal paths use the locale-aware Link. */
const isExternalHref = (href: string) => /^https?:\/\//.test(href);

export function SiteHeader({
  navLinks,
  hasSessionHint,
}: {
  navLinks?: NavLink[];
  /** SSR cookie hint: false lets logged-out guests see Sign In immediately without flicker. */
  hasSessionHint?: boolean;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMobileGroup, setOpenMobileGroup] = useState<string | null>(null);
  const { data: session, isPending } = useSession();
  const user = session?.user;
  const waitForSession = isPending && hasSessionHint !== false;

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  return (
    <header className="bg-background sticky top-0 z-50 w-full border-b border-border">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        {/* Brand */}
        <Link href="/" className="flex items-center">
          <img src={envConfigs.app_logo} alt="" className="mr-2 size-7"/><span className="font-serif text-2xl font-semibold">
            {envConfigs.app_name}
          </span>
        </Link>

        {/* Desktop nav */}
        <nav className="hidden items-center gap-6 md:flex">
          {navLinks?.map((link) => {
            if (link.items?.length) {
              return (
                <DropdownMenu key={link.label}>
                  <DropdownMenuTrigger className="group/nav-trigger text-muted-foreground hover:text-foreground data-[popup-open]:text-foreground inline-flex cursor-pointer items-center gap-1 text-sm transition-colors outline-none">
                    {link.label}
                    <ChevronDown
                      className="size-3.5 transition-transform duration-150 group-data-[popup-open]/nav-trigger:rotate-180"
                      aria-hidden="true"
                    />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="start"
                    sideOffset={10}
                    className="w-64 p-1.5"
                  >
                    {link.items.map((item) => {
                      const external = isExternalHref(item.href);
                      return (
                        <DropdownMenuItem
                          key={item.href}
                          className="flex cursor-pointer flex-col items-start gap-0.5 rounded-md px-3 py-2"
                          render={
                            external ? (
                              <a
                                href={item.href}
                                target="_blank"
                                rel="noopener noreferrer"
                              />
                            ) : (
                              <Link
                                href={item.href}
                                target={item.external ? '_blank' : undefined}
                              />
                            )
                          }
                        >
                          <span className="text-sm font-medium text-foreground">
                            {item.label}
                          </span>
                          {item.description && (
                            <span className="text-xs leading-snug text-muted-foreground">
                              {item.description}
                            </span>
                          )}
                        </DropdownMenuItem>
                      );
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>
              );
            }
            if (!link.href) return null;
            return isExternalHref(link.href) ? (
              <a
                key={link.href}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-muted-foreground hover:text-foreground text-sm transition-colors"
              >
                {link.label}
              </a>
            ) : (
              <Link
                key={link.href}
                href={link.href}
                target={link.external ? '_blank' : undefined}
                className="text-muted-foreground hover:text-foreground text-sm transition-colors"
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        {/* Desktop actions */}
        <div className="hidden items-center gap-3 md:flex">
          <LocaleSelector />
          <ThemeToggle />
          {user ? (
            <SiteUserMenu
              name={user.name || 'User'}
              email={user.email}
              image={user.image}
            />
          ) : waitForSession ? (
            <span
              className="bg-muted size-9 shrink-0 animate-pulse rounded-full"
              aria-hidden="true"
            />
          ) : (
            <Link href="/sign-in" className={cn(buttonVariants())}>
              {m['common.nav.sign_in']()}
            </Link>
          )}
        </div>

        {/* Mobile toggle */}
        <button
          type="button"
          className="inline-flex size-10 items-center justify-center rounded-md md:hidden"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label={
            mobileOpen ? m['common.nav.close_menu']() : m['common.nav.open_menu']()
          }
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="border-border border-t px-4 pt-2 pb-4 md:hidden">
          <nav className="flex flex-col gap-1">
            {navLinks?.map((link) => {
              if (link.items?.length) {
                const isGroupOpen = openMobileGroup === link.label;
                return (
                  <div key={link.label} className="flex flex-col">
                    <button
                      type="button"
                      className="text-muted-foreground hover:bg-accent hover:text-foreground flex min-h-11 items-center justify-between rounded-md px-3 py-2 text-sm transition-colors"
                      aria-expanded={isGroupOpen}
                      onClick={() =>
                        setOpenMobileGroup(isGroupOpen ? null : link.label)
                      }
                    >
                      <span>{link.label}</span>
                      <ChevronDown
                        className={cn(
                          'size-4 transition-transform duration-150',
                          isGroupOpen && 'rotate-180'
                        )}
                        aria-hidden="true"
                      />
                    </button>
                    {isGroupOpen && (
                      <div className="ml-3 flex flex-col gap-0.5 border-l border-border pl-3">
                        {link.items.map((item) =>
                          isExternalHref(item.href) ? (
                            <a
                              key={item.href}
                              href={item.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-muted-foreground hover:bg-accent hover:text-foreground flex min-h-10 flex-col justify-center rounded-md px-3 py-2 text-sm transition-colors"
                              onClick={() => setMobileOpen(false)}
                            >
                              <span className="font-medium text-foreground">
                                {item.label}
                              </span>
                              {item.description && (
                                <span className="text-xs text-muted-foreground">
                                  {item.description}
                                </span>
                              )}
                            </a>
                          ) : (
                            <Link
                              key={item.href}
                              href={item.href}
                              target={item.external ? '_blank' : undefined}
                              className="text-muted-foreground hover:bg-accent hover:text-foreground flex min-h-10 flex-col justify-center rounded-md px-3 py-2 text-sm transition-colors"
                              onClick={() => setMobileOpen(false)}
                            >
                              <span className="font-medium text-foreground">
                                {item.label}
                              </span>
                              {item.description && (
                                <span className="text-xs text-muted-foreground">
                                  {item.description}
                                </span>
                              )}
                            </Link>
                          )
                        )}
                      </div>
                    )}
                  </div>
                );
              }
              if (!link.href) return null;
              return isExternalHref(link.href) ? (
                <a
                  key={link.href}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground hover:bg-accent hover:text-foreground flex min-h-11 items-center rounded-md px-3 py-2 text-sm transition-colors"
                  onClick={() => setMobileOpen(false)}
                >
                  {link.label}
                </a>
              ) : (
                <Link
                  key={link.href}
                  href={link.href}
                  target={link.external ? '_blank' : undefined}
                  className="text-muted-foreground hover:bg-accent hover:text-foreground flex min-h-11 items-center rounded-md px-3 py-2 text-sm transition-colors"
                  onClick={() => setMobileOpen(false)}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
          <div className="border-border mt-3 flex items-center gap-2 border-t pt-3">
            <LocaleSelector />
            <ThemeToggle />
            <div className="flex-1" />
            {user ? (
              <SiteUserMenu
                name={user.name || 'User'}
                email={user.email}
                image={user.image}
              />
            ) : waitForSession ? (
              <span
                className="bg-muted size-9 shrink-0 animate-pulse rounded-full"
                aria-hidden="true"
              />
            ) : (
              <Link
                href="/sign-in"
                className={cn(buttonVariants(), 'min-h-10')}
                onClick={() => setMobileOpen(false)}
              >
                {m['common.nav.sign_in']()}
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
