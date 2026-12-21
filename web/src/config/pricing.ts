/**
 * Authoritative pricing catalog.
 *
 * The checkout API uses this as the SOURCE OF TRUTH for price/credits/duration.
 * Any price, credits, or plan info sent by the client is IGNORED — only the
 * product_id is honored, and everything else is looked up here.
 *
 * To change pricing, edit this file and redeploy. Admin UI cannot alter prices.
 */

import { PaymentInterval, PaymentType } from '@/core/payment/types';

export type PricingPlanInfo = {
  name: string;
  interval: PaymentInterval;
  intervalCount: number;
};

export type PricingProduct = {
  productId: string;
  productName: string;
  planName: string;
  description: string;
  type: PaymentType;
  priceInCents: number;
  /** Optional list price in cents before an active promotion (e.g. Early Bird). */
  originalPriceInCents?: number;
  currency: string;
  /**
   * Price in fen for CNY-only providers (Alipay, WeChat Pay) when `currency`
   * isn't CNY. Without it those providers refuse the product — the amount is
   * never reused across currencies.
   */
  cnyPriceInCents?: number;
  credits: number;
  creditsValidDays?: number;
  plan?: PricingPlanInfo;
  /**
   * 'guest_post': a guest post package. Sold only through
   * /api/guest-posts/$id/checkout (tied to an approved submission); the
   * generic checkout refuses it.
   * 'credit_topup': one-time credit pack sold exclusively to active Pro members.
   */
  kind?: 'guest_post' | 'credit_topup';
  /** Guest post packages: most external links the article may contain. */
  maxLinks?: number;
};

/**
 * Approved Tubitle membership & credit top-up catalog.
 * Keys MUST match what the pricing UI sends as product_id.
 */
export const PRO_MONTHLY_PRODUCT_ID = 'tubitle-pro-monthly';
export const PRO_YEARLY_PRODUCT_ID = 'tubitle-pro-yearly';
export const CREDITS_1000_PRODUCT_ID = 'tubitle-credits-1000';
export const CREDITS_3000_PRODUCT_ID = 'tubitle-credits-3000';

export const PRO_SUBSCRIPTION_PRODUCT_IDS = [
  PRO_MONTHLY_PRODUCT_ID,
  PRO_YEARLY_PRODUCT_ID,
] as const;

export const CREDIT_TOPUP_PRODUCT_IDS = [
  CREDITS_1000_PRODUCT_ID,
  CREDITS_3000_PRODUCT_ID,
] as const;

export const pricingCatalog: Record<string, PricingProduct> = {
  [PRO_MONTHLY_PRODUCT_ID]: {
    productId: PRO_MONTHLY_PRODUCT_ID,
    productName: 'Tubitle Pro',
    planName: 'Pro',
    description: 'Tubitle Pro monthly membership (Early Bird)',
    type: PaymentType.SUBSCRIPTION,
    priceInCents: 690,
    originalPriceInCents: 990,
    currency: 'usd',
    credits: 0,
    plan: { name: 'Pro', interval: PaymentInterval.MONTH, intervalCount: 1 },
  },
  [PRO_YEARLY_PRODUCT_ID]: {
    productId: PRO_YEARLY_PRODUCT_ID,
    productName: 'Tubitle Pro (Yearly)',
    planName: 'Pro',
    description: 'Tubitle Pro annual membership (Early Bird)',
    type: PaymentType.SUBSCRIPTION,
    priceInCents: 5900,
    originalPriceInCents: 7900,
    currency: 'usd',
    credits: 0,
    plan: { name: 'Pro', interval: PaymentInterval.YEAR, intervalCount: 1 },
  },
  [CREDITS_1000_PRODUCT_ID]: {
    productId: CREDITS_1000_PRODUCT_ID,
    productName: '1,000 Credits Top-up Pack',
    planName: 'Credits Top-up',
    description: '1,000 extra credits valid for 180 days (Pro members only)',
    type: PaymentType.ONE_TIME,
    priceInCents: 690,
    currency: 'usd',
    credits: 1000,
    creditsValidDays: 180,
    kind: 'credit_topup',
  },
  [CREDITS_3000_PRODUCT_ID]: {
    productId: CREDITS_3000_PRODUCT_ID,
    productName: '3,000 Credits Top-up Pack',
    planName: 'Credits Top-up',
    description: '3,000 extra credits valid for 180 days (Pro members only)',
    type: PaymentType.ONE_TIME,
    priceInCents: 1690,
    currency: 'usd',
    credits: 3000,
    creditsValidDays: 180,
    kind: 'credit_topup',
  },
};

export function getPricingProduct(productId: string): PricingProduct | null {
  if (!productId) return null;
  return pricingCatalog[productId] ?? null;
}

export function listPricingProducts(): PricingProduct[] {
  return Object.values(pricingCatalog);
}

export function listGuestPostPackages(): PricingProduct[] {
  return listPricingProducts().filter((p) => p.kind === 'guest_post');
}

export function listCreditTopupPackages(): PricingProduct[] {
  return listPricingProducts().filter((p) => p.kind === 'credit_topup');
}

export function isProSubscriptionProductId(productId: string): boolean {
  return (PRO_SUBSCRIPTION_PRODUCT_IDS as readonly string[]).includes(
    productId
  );
}

export function isCreditTopupProductId(productId: string): boolean {
  return (CREDIT_TOPUP_PRODUCT_IDS as readonly string[]).includes(productId);
}
