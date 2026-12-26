import type { ComponentType, SVGProps } from 'react';
import { ArrowUpRight } from 'lucide-react';

import { Link } from '@/core/i18n/navigation';
import { envConfigs } from '@/config';
import { cn } from '@/lib/utils';
import { m } from '@/paraglide/messages.js';
import { LocaleSelector } from '@/components/locale-selector';

export interface FooterColumn {
  title: string;
  /**
   * external: open in a new tab. Off-site (http) hrefs always open in a new tab.
   * onClick: render a button instead of a link (e.g. "Cookie settings").
   */
  links: {
    label: string;
    href?: string;
    external?: boolean;
    onClick?: () => void;
  }[];
}

/** Web URLs open in a new tab. Email links open in the user's mail app. */
const isWebHref = (href: string) => /^https?:\/\//.test(href);
const isEmailHref = (href: string) => href.startsWith('mailto:');

export interface FooterSocial {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  href: string;
  label: string;
}

export function SiteFooter({
  tagline,
  columns,
  socials,
  featured,
  copyright,
}: {
  tagline?: string;
  columns?: FooterColumn[];
  socials?: FooterSocial[];
  featured?: { label: string; href: string };
  copyright?: string;
}) {
  const year = new Date().getFullYear();

  return (
    <footer className="bg-neutral-950 text-neutral-100">
      <div className="mx-auto max-w-7xl px-6 pt-14 pb-6 sm:px-10 sm:pt-16 lg:px-16">
        {tagline && (
          <p className="mb-12 w-full font-serif text-3xl leading-[1.15] tracking-tight text-neutral-100 italic sm:text-4xl">
            {tagline}
          </p>
        )}

        {columns && columns.length > 0 && (
          <div
            className={cn(
              'grid gap-x-8 gap-y-10 sm:gap-x-12',
              columns.length <= 3
                ? 'grid-cols-2 sm:grid-cols-3'
                : columns.length === 4
                  ? 'grid-cols-2 sm:grid-cols-4'
                  : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
            )}
          >
            {columns.map((col) => (
              <div key={col.title} className="space-y-5">
                <p className="text-[13px] font-semibold tracking-wide text-neutral-100">
                  {col.title}
                </p>
                <ul className="list-none space-y-1 pl-0 sm:space-y-2">
                  {col.links.map((link) => (
                    <li key={link.label}>
                      {link.onClick || !link.href ? (
                        <button
                          type="button"
                          onClick={link.onClick}
                          className="inline-flex min-h-9 items-center text-sm text-neutral-400 transition-colors hover:text-neutral-100 sm:min-h-0"
                        >
                          {link.label}
                        </button>
                      ) : isWebHref(link.href) || isEmailHref(link.href) ? (
                        <a
                          href={link.href}
                          target={isWebHref(link.href) ? '_blank' : undefined}
                          rel={
                            isWebHref(link.href)
                              ? 'noopener noreferrer'
                              : undefined
                          }
                          className="inline-flex min-h-9 items-center text-sm break-words text-neutral-400 transition-colors hover:text-neutral-100 sm:min-h-0"
                        >
                          {link.label}
                        </a>
                      ) : (
                        <Link
                          href={link.href}
                          target={link.external ? '_blank' : undefined}
                          className="inline-flex min-h-9 items-center text-sm text-neutral-400 transition-colors hover:text-neutral-100 sm:min-h-0"
                        >
                          {link.label}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}

        {/* Socials + language row */}
        <div className="mt-8 flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
          {socials && socials.length > 0 ? (
            <div className="flex items-center gap-5">
              {socials.map((s) => (
                <a
                  key={s.label}
                  href={s.href}
                  aria-label={s.label}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-neutral-300 transition-colors hover:text-neutral-100"
                >
                  <s.icon className="size-[18px]" />
                </a>
              ))}
            </div>
          ) : (
            <div className="hidden sm:block" />
          )}
          <LocaleSelector
            variant="pill"
            className="border-neutral-700 text-neutral-200 hover:bg-white/5 hover:text-neutral-50"
          />
        </div>

        {/* Bottom bar */}
        <div className="mt-6 flex flex-col gap-3 border-t border-neutral-800 pt-5 sm:flex-row sm:items-center sm:justify-between">
          {featured && (
            <a
              href={featured.href}
              target="_blank"
              rel="nofollow noopener"
              className="inline-flex w-fit items-center gap-1.5 text-sm text-neutral-400 transition-colors hover:text-neutral-100"
            >
              <span>{featured.label}</span>
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </a>
          )}
          <span className="text-sm text-neutral-400 sm:ml-auto">
            {copyright ||
              m['landing.footer.copyright']({ year, appName: envConfigs.app_name })}
          </span>
        </div>
      </div>
    </footer>
  );
}
