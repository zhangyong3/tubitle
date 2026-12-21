/**
 * Approximate local currency reference formatter for pricing display.
 * Checkout settles in USD; local figures are indicative references only.
 */

type LocalCurrencySpec = {
  currency: string;
  symbol: string;
  rate: number;
  roundTo: number;
};

const LOCALE_CURRENCY: Record<string, LocalCurrencySpec> = {
  ja: { currency: 'JPY', symbol: '¥', rate: 155, roundTo: 10 },
  ko: { currency: 'KRW', symbol: '₩', rate: 1400, roundTo: 100 },
  'zh-tw': { currency: 'TWD', symbol: 'NT$', rate: 32.5, roundTo: 10 },
  'zh-hk': { currency: 'TWD', symbol: 'NT$', rate: 32.5, roundTo: 10 },
  zh: { currency: 'CNY', symbol: '¥', rate: 7.25, roundTo: 1 },
  'zh-cn': { currency: 'CNY', symbol: '¥', rate: 7.25, roundTo: 1 },
};

export function formatUsd(cents: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'USD',
  }).format(cents / 100);
}

export function formatLocalReferencePrice(
  usdCents: number,
  locale: string
): string | null {
  if (usdCents <= 0) return null;
  const normalized = locale.toLowerCase();
  const spec =
    LOCALE_CURRENCY[normalized] ?? LOCALE_CURRENCY[normalized.split('-')[0]];
  if (!spec) return null;
  const raw = (usdCents / 100) * spec.rate;
  const rounded = Math.round(raw / spec.roundTo) * spec.roundTo;
  const formatted = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 0,
  }).format(rounded);
  return `≈ ${spec.symbol}${formatted}`;
}
