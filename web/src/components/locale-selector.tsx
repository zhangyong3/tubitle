import { Check, ChevronDown, Globe, Languages } from 'lucide-react';

import { usePathname } from '@/core/i18n/navigation';
import { applicationLocales, localeNames } from '@/config/locale';
import { cn } from '@/lib/utils';
import { m } from '@/paraglide/messages.js';
import {
  baseLocale,
  getLocale,
  locales,
  localizeHref,
  setLocale,
} from '@/paraglide/runtime.js';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export function LocaleSelector({
  variant = 'icon',
  className,
}: {
  variant?: 'icon' | 'pill';
  className?: string;
}) {
  const locale = getLocale();
  const pathname = usePathname();
  const baseHref = localizeHref(pathname, { locale: baseLocale });
  const japaneseHref = localizeHref(pathname, { locale: 'ja' });
  const availableLocales =
    japaneseHref !== baseHref ? locales : applicationLocales;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          'inline-flex w-fit cursor-pointer items-center transition-colors outline-none',
          variant === 'icon'
            ? 'text-muted-foreground hover:bg-accent hover:text-accent-foreground size-8 justify-center rounded-md'
            : 'h-9 gap-2 rounded-full border px-4 text-sm whitespace-nowrap',
          className
        )}
      >
        {variant === 'icon' ? (
          <>
            <Languages className="size-4" />
            <span className="sr-only">{m['common.nav.switch_language']()}</span>
          </>
        ) : (
          <>
            <Globe className="size-4" />
            <span>{localeNames[locale] || locale}</span>
            <ChevronDown className="size-4 opacity-70" />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {availableLocales.map((loc) => (
          <DropdownMenuItem
            key={loc}
            render={
              loc === 'ja' ? (
                <a href={japaneseHref} hrefLang={loc} />
              ) : undefined
            }
            onClick={loc === 'ja' ? undefined : () => setLocale(loc)}
            className="flex items-center justify-between gap-2"
          >
            {localeNames[loc] || loc}
            {loc === locale && <Check className="size-3.5" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
