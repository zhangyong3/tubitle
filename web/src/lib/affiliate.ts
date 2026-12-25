import { isProSubscriptionProductId } from '@/config/pricing';

export const AFFILIATE_REF_COOKIE = 'aff_ref';
export const AFFILIATE_SUB_COOKIE = 'aff_sub';
export const AFFILIATE_DEFAULT_COOKIE_DAYS = 60;
export const AFFILIATE_MAX_COOKIE_DAYS = 180;
export const AFFILIATE_DEFAULT_COMMISSION_BPS = 3000; // 30.00%
export const AFFILIATE_DEFAULT_RECURRING_MONTHS = 12;
export const AFFILIATE_DEFAULT_TRIAL_PERK_DAYS = 10;
export const AFFILIATE_TRIAL_PERK_CREDITS = 350;
export const AFFILIATE_TRIAL_STANDARD_CREDITS = 300;
export const AFFILIATE_PAYMENT_FEE_BPS = 500; // 5.00% payment gateway fee deduction
export const AFFILIATE_MATURATION_DAYS = 30; // Net-30 refund hold
export const AFFILIATE_PROMO_BIND_WINDOW_DAYS = 7;
export const AFFILIATE_TRIAL_DAILY_CLAIMS_DEFAULT = 100;
export const AFFILIATE_DEFAULT_CNY_FX_RATE = 7.2;

export const AFFILIATE_STATUSES = [
  'pending',
  'active',
  'paused',
  'banned',
] as const;
export type AffiliateStatus = (typeof AFFILIATE_STATUSES)[number];

export const AFFILIATE_TIERS = ['starter', 'partner', 'ambassador'] as const;
export type AffiliateTier = (typeof AFFILIATE_TIERS)[number];

export const AFFILIATE_CHANNELS = [
  'youtube',
  'bilibili',
  'xiaohongshu',
  'blog',
  'other',
] as const;
export type AffiliateChannel = (typeof AFFILIATE_CHANNELS)[number];

export const AFFILIATE_PAYOUT_METHODS = [
  'alipay',
  'wechat',
  'bank_cn',
  'paypal',
  'wise',
] as const;
export type AffiliatePayoutMethod = (typeof AFFILIATE_PAYOUT_METHODS)[number];

export const AFFILIATE_PAYOUT_CURRENCIES = ['USD', 'CNY'] as const;
export type AffiliatePayoutCurrency =
  (typeof AFFILIATE_PAYOUT_CURRENCIES)[number];

export const COMMISSION_STATUSES = [
  'pending',
  'approved',
  'paid',
  'voided',
  'disputed',
] as const;
export type CommissionStatus = (typeof COMMISSION_STATUSES)[number];

export const PAYOUT_STATUSES = [
  'draft',
  'processing',
  'paid',
  'failed',
] as const;
export type PayoutStatus = (typeof PAYOUT_STATUSES)[number];

const CODE_REGEX = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;

/**
 * Normalize an affiliate link / promo code to uppercase alphanumeric + `_` / `-`.
 * Returns '' if invalid.
 */
export function normalizeAffiliateCode(raw: string | null | undefined): string {
  if (!raw) return '';
  const cleaned = raw.trim().toUpperCase();
  if (!CODE_REGEX.test(cleaned)) return '';
  return cleaned;
}

export function sanitizeSubId(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/[^A-Za-z0-9._-]/g, '')
    .slice(0, 64);
}

export function sanitizeTargetPath(raw: string | null | undefined): string {
  if (!raw) return '/';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/';
  return trimmed.slice(0, 200);
}

export function normalizeEmailForFraud(email: string | null | undefined): string {
  if (!email) return '';
  const trimmed = email.trim().toLowerCase();
  const at = trimmed.lastIndexOf('@');
  if (at <= 0 || at === trimmed.length - 1) return trimmed;
  let local = trimmed.slice(0, at);
  let domain = trimmed.slice(at + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  const plus = local.indexOf('+');
  if (plus !== -1) local = local.slice(0, plus);
  if (domain === 'gmail.com') local = local.replace(/\./g, '');
  return `${local}@${domain}`;
}

export function isSelfReferral(params: {
  partnerUserId: string;
  partnerEmail?: string | null;
  buyerUserId: string;
  buyerEmail?: string | null;
  paymentEmail?: string | null;
}): boolean {
  if (params.partnerUserId === params.buyerUserId) return true;
  const partnerNorm = normalizeEmailForFraud(params.partnerEmail);
  if (!partnerNorm) return false;
  if (
    params.buyerEmail &&
    normalizeEmailForFraud(params.buyerEmail) === partnerNorm
  ) {
    return true;
  }
  if (
    params.paymentEmail &&
    normalizeEmailForFraud(params.paymentEmail) === partnerNorm
  ) {
    return true;
  }
  return false;
}

export function maskPayoutAccount(account: string): string {
  const trimmed = account.trim();
  if (!trimmed) return '';
  const at = trimmed.indexOf('@');
  if (at > 0) {
    const local = trimmed.slice(0, at);
    const domain = trimmed.slice(at);
    const keep = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
    return `${keep}***${domain}`;
  }
  if (trimmed.length <= 4) return '****';
  if (trimmed.length <= 8) {
    return `${trimmed.slice(0, 2)}****${trimmed.slice(-2)}`;
  }
  return `${trimmed.slice(0, 3)}****${trimmed.slice(-4)}`;
}

export function defaultMinPayoutCentsForMethod(
  method: AffiliatePayoutMethod | string
): number {
  if (method === 'alipay' || method === 'wechat' || method === 'bank_cn') {
    return 2000; // $20 (~¥145)
  }
  return 5000; // $50 for international transfers (Wise/PayPal)
}

export function defaultCurrencyForMethod(
  method: AffiliatePayoutMethod | string
): AffiliatePayoutCurrency {
  if (method === 'alipay' || method === 'wechat' || method === 'bank_cn') {
    return 'CNY';
  }
  return 'USD';
}

export function maskBuyerEmail(email: string | null | undefined): string {
  if (!email) return '***';
  return maskPayoutAccount(email);
}

export function addUtcMonths(date: Date, months: number): Date {
  const copy = new Date(date.getTime());
  copy.setUTCMonth(copy.getUTCMonth() + months);
  return copy;
}

export interface CommissionCalculation {
  grossCents: number;
  feeDeductCents: number;
  netBaseCents: number;
  commissionBps: number;
  commissionCents: number;
}

/**
 * Only Pro subscriptions (`tubitle-pro-monthly` / `tubitle-pro-yearly`) earn
 * affiliate commissions. Credit top-ups and other one-off SKUs are excluded
 * to protect unit margins against high AI API usage costs.
 */
export function computeSubscriptionCommission(params: {
  productId: string;
  grossCents: number;
  currency: string;
  commissionBps: number;
}): CommissionCalculation | null {
  if (!isProSubscriptionProductId(params.productId)) return null;
  if (params.currency.toLowerCase() !== 'usd') return null;
  if (!Number.isFinite(params.grossCents) || params.grossCents <= 0) return null;
  if (!Number.isFinite(params.commissionBps) || params.commissionBps <= 0)
    return null;

  const grossCents = Math.round(params.grossCents);
  const feeDeductCents = Math.round(
    (grossCents * AFFILIATE_PAYMENT_FEE_BPS) / 10_000
  );
  const netBaseCents = Math.max(0, grossCents - feeDeductCents);
  const commissionCents = Math.round(
    (netBaseCents * params.commissionBps) / 10_000
  );
  if (commissionCents <= 0) return null;

  return {
    grossCents,
    feeDeductCents,
    netBaseCents,
    commissionBps: params.commissionBps,
    commissionCents,
  };
}

export function utcDayString(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function formatMoneyCents(
  cents: number,
  currency: 'USD' | 'CNY' = 'USD'
): string {
  const sign = cents < 0 ? '-' : '';
  const abs = (Math.abs(cents) / 100).toFixed(2);
  return currency === 'CNY' ? `${sign}¥${abs}` : `${sign}$${abs}`;
}
