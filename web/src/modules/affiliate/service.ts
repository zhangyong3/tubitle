import { and, desc, eq, inArray, isNull, lte, sql } from 'drizzle-orm';

import { db } from '@/core/db';
import { atomic, type AtomicStep } from '@/core/db/atomic';
import {
  affiliateAttribution,
  affiliateClickDaily,
  affiliateCommission,
  affiliateLink,
  affiliatePartner,
  affiliatePayout,
  aiProTrial,
  order,
  subscription,
  user,
  type AffiliatePartner,
} from '@/config/db/schema';
import { PRO_PRODUCT_IDS } from '@/config/learning-plans';
import {
  addUtcMonths,
  AFFILIATE_DEFAULT_CNY_FX_RATE,
  AFFILIATE_DEFAULT_COMMISSION_BPS,
  AFFILIATE_DEFAULT_COOKIE_DAYS,
  AFFILIATE_DEFAULT_RECURRING_MONTHS,
  AFFILIATE_DEFAULT_TRIAL_PERK_DAYS,
  AFFILIATE_MATURATION_DAYS,
  AFFILIATE_PROMO_BIND_WINDOW_DAYS,
  AFFILIATE_TRIAL_PERK_CREDITS,
  AFFILIATE_TRIAL_STANDARD_CREDITS,
  computeSubscriptionCommission,
  defaultCurrencyForMethod,
  defaultMinPayoutCentsForMethod,
  isSelfReferral,
  maskBuyerEmail,
  maskPayoutAccount,
  normalizeAffiliateCode,
  sanitizeSubId,
  sanitizeTargetPath,
  utcDayString,
  type AffiliateChannel,
  type AffiliatePayoutCurrency,
  type AffiliatePayoutMethod,
  type AffiliateStatus,
  type AffiliateTier,
} from '@/lib/affiliate';
import { decryptSecret, encryptSecret, isEncryptedSecret } from '@/lib/crypto';
import { getUniSeq, getUuid } from '@/lib/hash';

const DAY_MS = 86_400_000;

export class AffiliateError extends Error {
  status: number;
  code: string;
  constructor(code: string, message?: string, status = 400) {
    super(message || code);
    this.code = code;
    this.status = status;
  }
}

// ─── Partner Application & Profile ──────────────────────────────────────────

export async function getPartnerByUserId(userId: string) {
  const [partner] = await db()
    .select()
    .from(affiliatePartner)
    .where(eq(affiliatePartner.userId, userId))
    .limit(1);
  return partner ?? null;
}

export async function applyForAffiliate(params: {
  userId: string;
  desiredCode: string;
  channelType: AffiliateChannel;
  channelUrl: string;
  contactInfo: string;
  payoutMethod?: AffiliatePayoutMethod;
  payoutAccount?: string;
  notes?: string;
}) {
  const existing = await getPartnerByUserId(params.userId);
  if (existing) {
    throw new AffiliateError(
      'AFFILIATE_ALREADY_APPLIED',
      'You already have an affiliate account',
      409
    );
  }

  const code = normalizeAffiliateCode(params.desiredCode);
  if (!code) {
    throw new AffiliateError(
      'INVALID_CODE',
      'Code must be 3–32 characters (letters, numbers, _ or -)'
    );
  }

  const [conflictLink] = await db()
    .select({ id: affiliateLink.id })
    .from(affiliateLink)
    .where(eq(affiliateLink.code, code))
    .limit(1);
  const [conflictPartner] = await db()
    .select({ id: affiliatePartner.id })
    .from(affiliatePartner)
    .where(eq(affiliatePartner.defaultCode, code))
    .limit(1);
  if (conflictLink || conflictPartner) {
    throw new AffiliateError(
      'CODE_TAKEN',
      'This affiliate code is already taken',
      409
    );
  }

  const payoutMethod = params.payoutMethod || '';
  const payoutCurrency = payoutMethod
    ? defaultCurrencyForMethod(payoutMethod)
    : 'USD';
  const minPayoutCents = payoutMethod
    ? defaultMinPayoutCentsForMethod(payoutMethod)
    : 2000;
  const rawAccount = (params.payoutAccount || '').trim();
  const payoutAccountEnc = rawAccount ? await encryptSecret(rawAccount) : null;
  const payoutAccountMask = rawAccount ? maskPayoutAccount(rawAccount) : '';

  const now = new Date();
  const partnerId = getUuid();
  const linkId = getUuid();
  const cookieDays = params.channelType === 'blog' ? 90 : AFFILIATE_DEFAULT_COOKIE_DAYS;

  await atomic((q) => [
    q.insert(affiliatePartner).values({
      id: partnerId,
      userId: params.userId,
      status: 'pending',
      tier: 'partner',
      defaultCode: code,
      commissionBps: AFFILIATE_DEFAULT_COMMISSION_BPS,
      recurringMonths: AFFILIATE_DEFAULT_RECURRING_MONTHS,
      cookieDays,
      trialPerkDays: AFFILIATE_DEFAULT_TRIAL_PERK_DAYS,
      trialFastTrack: 1,
      channelType: params.channelType,
      channelUrl: params.channelUrl.trim().slice(0, 500),
      contactInfo: params.contactInfo.trim().slice(0, 200),
      payoutMethod,
      payoutCurrency,
      payoutAccountEnc,
      payoutAccountMask,
      minPayoutCents,
      notes: (params.notes || '').trim().slice(0, 1000),
      createdAt: now,
      updatedAt: now,
    }),
    q.insert(affiliateLink).values({
      id: linkId,
      partnerId,
      code,
      label: 'Default',
      targetPath: '/',
      isPromoCode: 1,
      createdAt: now,
    }),
  ]);

  return (await getPartnerByUserId(params.userId))!;
}

export async function updatePartnerPayoutSettings(params: {
  userId: string;
  payoutMethod: AffiliatePayoutMethod;
  payoutCurrency?: AffiliatePayoutCurrency;
  payoutAccount: string;
  contactInfo?: string;
}) {
  const partner = await getPartnerByUserId(params.userId);
  if (!partner) {
    throw new AffiliateError('AFFILIATE_NOT_FOUND', 'Affiliate profile not found', 404);
  }
  const rawAccount = params.payoutAccount.trim();
  if (!rawAccount) {
    throw new AffiliateError('INVALID_PAYOUT_ACCOUNT', 'Payout account is required');
  }
  const currency =
    params.payoutCurrency || defaultCurrencyForMethod(params.payoutMethod);
  const minPayoutCents = defaultMinPayoutCentsForMethod(params.payoutMethod);
  const encrypted = await encryptSecret(rawAccount);
  const mask = maskPayoutAccount(rawAccount);

  await db()
    .update(affiliatePartner)
    .set({
      payoutMethod: params.payoutMethod,
      payoutCurrency: currency,
      payoutAccountEnc: encrypted,
      payoutAccountMask: mask,
      minPayoutCents,
      ...(params.contactInfo !== undefined
        ? { contactInfo: params.contactInfo.trim().slice(0, 200) }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(affiliatePartner.id, partner.id));

  return (await getPartnerByUserId(params.userId))!;
}

export async function createPartnerLink(params: {
  userId: string;
  code: string;
  label?: string;
  targetPath?: string;
  isPromoCode?: boolean;
}) {
  const partner = await getPartnerByUserId(params.userId);
  if (!partner || partner.status !== 'active') {
    throw new AffiliateError(
      'AFFILIATE_NOT_ACTIVE',
      'Only active affiliate partners can create tracking links',
      403
    );
  }

  const existingLinks = await db()
    .select({ id: affiliateLink.id })
    .from(affiliateLink)
    .where(eq(affiliateLink.partnerId, partner.id));
  if (existingLinks.length >= 20) {
    throw new AffiliateError('LINK_LIMIT', 'Maximum 20 tracking links per partner');
  }

  const code = normalizeAffiliateCode(params.code);
  if (!code) {
    throw new AffiliateError(
      'INVALID_CODE',
      'Code must be 3–32 characters (letters, numbers, _ or -)'
    );
  }

  const [conflict] = await db()
    .select({ id: affiliateLink.id })
    .from(affiliateLink)
    .where(eq(affiliateLink.code, code))
    .limit(1);
  if (conflict) {
    throw new AffiliateError('CODE_TAKEN', 'This code is already in use', 409);
  }

  const id = getUuid();
  const [created] = await db()
    .insert(affiliateLink)
    .values({
      id,
      partnerId: partner.id,
      code,
      label: (params.label || '').trim().slice(0, 80),
      targetPath: sanitizeTargetPath(params.targetPath),
      isPromoCode: params.isPromoCode === false ? 0 : 1,
      createdAt: new Date(),
    })
    .returning();
  return created;
}

// ─── Click Tracking & Code Resolution ───────────────────────────────────────

export async function resolveActiveLinkByCode(rawCode: string) {
  const code = normalizeAffiliateCode(rawCode);
  if (!code) return null;

  const rows = await db()
    .select({
      link: affiliateLink,
      partner: affiliatePartner,
      partnerEmail: user.email,
      partnerName: user.name,
    })
    .from(affiliateLink)
    .innerJoin(
      affiliatePartner,
      eq(affiliateLink.partnerId, affiliatePartner.id)
    )
    .innerJoin(user, eq(affiliatePartner.userId, user.id))
    .where(
      and(
        eq(affiliateLink.code, code),
        isNull(affiliateLink.disabledAt),
        eq(affiliatePartner.status, 'active')
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function recordAffiliateClick(params: {
  partnerId: string;
  linkId: string;
  now?: Date;
}) {
  const day = utcDayString(params.now);
  const insert = db().insert(affiliateClickDaily).values({
    partnerId: params.partnerId,
    linkId: params.linkId,
    day,
    clicks: 1,
  });
  if (typeof insert.onConflictDoUpdate === 'function') {
    await insert.onConflictDoUpdate({
      target: [affiliateClickDaily.linkId, affiliateClickDaily.day],
      set: { clicks: sql`${affiliateClickDaily.clicks} + 1` },
    });
  } else {
    await insert.onDuplicateKeyUpdate({
      set: { clicks: sql`${affiliateClickDaily.clicks} + 1` },
    });
  }
}

// ─── Dual-Track Attribution (Signup Cookie + Post-Signup Promo Code) ────────

export async function attributeUserOnSignup(params: {
  userId: string;
  userEmail: string;
  refCode?: string;
  subId?: string;
  landingPath?: string;
}) {
  if (!params.refCode) return null;
  const resolved = await resolveActiveLinkByCode(params.refCode);
  if (!resolved) return null;

  if (
    isSelfReferral({
      partnerUserId: resolved.partner.userId,
      partnerEmail: resolved.partnerEmail,
      buyerUserId: params.userId,
      buyerEmail: params.userEmail,
    })
  ) {
    return null;
  }

  const now = new Date();
  const insert = db().insert(affiliateAttribution).values({
    userId: params.userId,
    partnerId: resolved.partner.id,
    linkId: resolved.link.id,
    code: resolved.link.code,
    attributionType: 'link_cookie',
    subId: sanitizeSubId(params.subId),
    landingPath: sanitizeTargetPath(params.landingPath),
    attributedAt: now,
  });
  if (typeof insert.onConflictDoNothing === 'function') {
    await insert.onConflictDoNothing({ target: affiliateAttribution.userId });
  } else {
    await insert.onDuplicateKeyUpdate({
      set: { userId: sql`${affiliateAttribution.userId}` },
    });
  }

  return resolved;
}

export async function bindAffiliatePromoCode(params: {
  userId: string;
  code: string;
  now?: Date;
}) {
  const now = params.now || new Date();
  const normalized = normalizeAffiliateCode(params.code);
  if (!normalized) {
    throw new AffiliateError('INVALID_CODE', 'Invalid referral code');
  }

  const resolved = await resolveActiveLinkByCode(normalized);
  if (!resolved || resolved.link.isPromoCode !== 1) {
    throw new AffiliateError('CODE_NOT_FOUND', 'Referral code not found', 404);
  }

  const [buyer] = await db()
    .select({
      id: user.id,
      email: user.email,
      createdAt: user.createdAt,
    })
    .from(user)
    .where(eq(user.id, params.userId))
    .limit(1);
  if (!buyer) {
    throw new AffiliateError('USER_NOT_FOUND', 'User not found', 404);
  }

  if (
    isSelfReferral({
      partnerUserId: resolved.partner.userId,
      partnerEmail: resolved.partnerEmail,
      buyerUserId: buyer.id,
      buyerEmail: buyer.email,
    })
  ) {
    throw new AffiliateError(
      'SELF_REFERRAL_FORBIDDEN',
      'You cannot apply your own referral code',
      403
    );
  }

  const ageMs = now.getTime() - new Date(buyer.createdAt).getTime();
  if (ageMs > AFFILIATE_PROMO_BIND_WINDOW_DAYS * DAY_MS) {
    throw new AffiliateError(
      'BIND_WINDOW_EXPIRED',
      'Referral codes can only be applied within 7 days of sign-up',
      409
    );
  }

  const [paidOrder, existingSub, existingAttr] = await Promise.all([
    db()
      .select({ id: order.id })
      .from(order)
      .where(
        and(
          eq(order.userId, params.userId),
          inArray(order.productId, PRO_PRODUCT_IDS),
          sql`${order.paidAt} is not null`
        )
      )
      .limit(1),
    db()
      .select({ id: subscription.id })
      .from(subscription)
      .where(
        and(
          eq(subscription.userId, params.userId),
          inArray(subscription.productId, PRO_PRODUCT_IDS)
        )
      )
      .limit(1),
    db()
      .select()
      .from(affiliateAttribution)
      .where(eq(affiliateAttribution.userId, params.userId))
      .limit(1),
  ]);

  if (paidOrder.length > 0 || existingSub.length > 0) {
    throw new AffiliateError(
      'ALREADY_PAID',
      'Referral codes can only be applied before your first Pro subscription',
      409
    );
  }

  const currentAttr = existingAttr[0];
  if (currentAttr) {
    if (currentAttr.firstPaidAt) {
      throw new AffiliateError(
        'ATTRIBUTION_LOCKED',
        'Referral attribution is already locked',
        409
      );
    }
    if (currentAttr.attributionType === 'promo_code') {
      if (currentAttr.code === resolved.link.code) {
        return {
          code: resolved.link.code,
          partnerName: resolved.partnerName,
          trialPerkDays: resolved.partner.trialPerkDays,
          trialPerkCredits:
            resolved.partner.trialPerkDays > 7
              ? AFFILIATE_TRIAL_PERK_CREDITS
              : AFFILIATE_TRIAL_STANDARD_CREDITS,
          fastTrack: resolved.partner.trialFastTrack === 1,
        };
      }
      throw new AffiliateError(
        'ALREADY_BOUND',
        'You have already applied a referral code',
        409
      );
    }
    // User had a passive cookie attribution and explicitly entered a creator promo code before paying.
    await db()
      .update(affiliateAttribution)
      .set({
        partnerId: resolved.partner.id,
        linkId: resolved.link.id,
        code: resolved.link.code,
        attributionType: 'promo_code',
        attributedAt: now,
      })
      .where(eq(affiliateAttribution.userId, params.userId));
  } else {
    await db().insert(affiliateAttribution).values({
      userId: params.userId,
      partnerId: resolved.partner.id,
      linkId: resolved.link.id,
      code: resolved.link.code,
      attributionType: 'promo_code',
      subId: '',
      landingPath: '/settings/membership',
      attributedAt: now,
    });
  }

  return {
    code: resolved.link.code,
    partnerName: resolved.partnerName,
    trialPerkDays: resolved.partner.trialPerkDays,
    trialPerkCredits:
      resolved.partner.trialPerkDays > 7
        ? AFFILIATE_TRIAL_PERK_CREDITS
        : AFFILIATE_TRIAL_STANDARD_CREDITS,
    fastTrack: resolved.partner.trialFastTrack === 1,
  };
}

export interface AffiliateTrialPerk {
  partnerId: string;
  code: string;
  partnerName: string;
  days: number;
  credits: number;
  fastTrack: boolean;
}

export async function getAffiliateTrialPerk(
  userId: string
): Promise<AffiliateTrialPerk | null> {
  const rows = await db()
    .select({
      attr: affiliateAttribution,
      partner: affiliatePartner,
      partnerName: user.name,
    })
    .from(affiliateAttribution)
    .innerJoin(
      affiliatePartner,
      eq(affiliateAttribution.partnerId, affiliatePartner.id)
    )
    .innerJoin(user, eq(affiliatePartner.userId, user.id))
    .where(
      and(
        eq(affiliateAttribution.userId, userId),
        eq(affiliatePartner.status, 'active')
      )
    )
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  const fastTrack = row.partner.trialFastTrack === 1;
  const days = fastTrack
    ? Math.max(7, Math.min(30, row.partner.trialPerkDays || AFFILIATE_DEFAULT_TRIAL_PERK_DAYS))
    : 7;
  const credits =
    fastTrack && days > 7
      ? AFFILIATE_TRIAL_PERK_CREDITS
      : AFFILIATE_TRIAL_STANDARD_CREDITS;

  return {
    partnerId: row.partner.id,
    code: row.attr.code || row.partner.defaultCode,
    partnerName: row.partnerName,
    days,
    credits,
    fastTrack,
  };
}

export async function getUserReferralState(userId: string, now = new Date()) {
  const [buyer, attrRows, paidOrder, existingSub] = await Promise.all([
    db()
      .select({ createdAt: user.createdAt })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1),
    db()
      .select({
        code: affiliateAttribution.code,
        attributionType: affiliateAttribution.attributionType,
        firstPaidAt: affiliateAttribution.firstPaidAt,
        partnerName: user.name,
        partnerStatus: affiliatePartner.status,
        trialPerkDays: affiliatePartner.trialPerkDays,
        trialFastTrack: affiliatePartner.trialFastTrack,
      })
      .from(affiliateAttribution)
      .innerJoin(
        affiliatePartner,
        eq(affiliateAttribution.partnerId, affiliatePartner.id)
      )
      .innerJoin(user, eq(affiliatePartner.userId, user.id))
      .where(eq(affiliateAttribution.userId, userId))
      .limit(1),
    db()
      .select({ id: order.id })
      .from(order)
      .where(
        and(
          eq(order.userId, userId),
          inArray(order.productId, PRO_PRODUCT_IDS),
          sql`${order.paidAt} is not null`
        )
      )
      .limit(1),
    db()
      .select({ id: subscription.id })
      .from(subscription)
      .where(
        and(
          eq(subscription.userId, userId),
          inArray(subscription.productId, PRO_PRODUCT_IDS)
        )
      )
      .limit(1),
  ]);

  const attr = attrRows[0] ?? null;
  const createdAt = buyer[0]?.createdAt ? new Date(buyer[0].createdAt) : now;
  const withinWindow =
    now.getTime() - createdAt.getTime() <=
    AFFILIATE_PROMO_BIND_WINDOW_DAYS * DAY_MS;
  const hasPaid = paidOrder.length > 0 || existingSub.length > 0;
  const canBindCode =
    withinWindow &&
    !hasPaid &&
    (!attr || (!attr.firstPaidAt && attr.attributionType !== 'promo_code'));

  return {
    canBindCode,
    bound: attr
      ? {
          code: attr.code,
          partnerName: attr.partnerName,
          attributionType: attr.attributionType,
          trialPerkDays:
            attr.partnerStatus === 'active' && attr.trialFastTrack === 1
              ? Math.max(7, attr.trialPerkDays)
              : 7,
          trialPerkCredits:
            attr.partnerStatus === 'active' &&
            attr.trialFastTrack === 1 &&
            attr.trialPerkDays > 7
              ? AFFILIATE_TRIAL_PERK_CREDITS
              : AFFILIATE_TRIAL_STANDARD_CREDITS,
          fastTrack:
            attr.partnerStatus === 'active' && attr.trialFastTrack === 1,
        }
      : null,
  };
}

// ─── Atomic Payment & Refund Commission Planners ────────────────────────────

export interface PlannedAffiliateCommission {
  partnerId: string;
  commissionCents: number;
  steps: (q: any) => AtomicStep[];
}

export async function planAffiliateCommission(params: {
  orderNo: string;
  buyerUserId: string;
  buyerEmail?: string | null;
  paymentEmail?: string | null;
  productId: string;
  amountCents: number;
  currency: string;
  entryType: 'initial' | 'renewal';
  paidAt: Date;
}): Promise<PlannedAffiliateCommission | null> {
  if (!params.productId || !params.amountCents || params.amountCents <= 0) {
    return null;
  }

  const rows = await db()
    .select({
      attr: affiliateAttribution,
      partner: affiliatePartner,
      partnerEmail: user.email,
    })
    .from(affiliateAttribution)
    .innerJoin(
      affiliatePartner,
      eq(affiliateAttribution.partnerId, affiliatePartner.id)
    )
    .innerJoin(user, eq(affiliatePartner.userId, user.id))
    .where(eq(affiliateAttribution.userId, params.buyerUserId))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  if (row.partner.status !== 'active') return null;

  if (
    isSelfReferral({
      partnerUserId: row.partner.userId,
      partnerEmail: row.partnerEmail,
      buyerUserId: params.buyerUserId,
      buyerEmail: params.buyerEmail,
      paymentEmail: params.paymentEmail,
    })
  ) {
    return null;
  }

  // Enforce recurring duration window once firstPaidAt is locked.
  if (
    row.attr.commissionUntil &&
    params.paidAt.getTime() > new Date(row.attr.commissionUntil).getTime()
  ) {
    return null;
  }

  const calc = computeSubscriptionCommission({
    productId: params.productId,
    grossCents: params.amountCents,
    currency: params.currency,
    commissionBps: row.partner.commissionBps,
  });
  if (!calc) return null;

  const maturedAt = new Date(
    params.paidAt.getTime() + AFFILIATE_MATURATION_DAYS * DAY_MS
  );
  const now = new Date();
  const shouldLockFirstPaid = !row.attr.firstPaidAt;
  const commissionUntil =
    shouldLockFirstPaid && row.partner.recurringMonths > 0
      ? addUtcMonths(params.paidAt, row.partner.recurringMonths)
      : row.attr.commissionUntil;

  return {
    partnerId: row.partner.id,
    commissionCents: calc.commissionCents,
    steps: (q) => {
      const steps: AtomicStep[] = [
        q.insert(affiliateCommission).values({
          id: getUuid(),
          partnerId: row.partner.id,
          buyerUserId: params.buyerUserId,
          orderNo: params.orderNo,
          entryType: params.entryType,
          productId: params.productId,
          grossCents: calc.grossCents,
          feeDeductCents: calc.feeDeductCents,
          netBaseCents: calc.netBaseCents,
          commissionBps: calc.commissionBps,
          commissionCents: calc.commissionCents,
          status: 'pending',
          maturedAt,
          voidReason: '',
          createdAt: now,
          updatedAt: now,
        }),
      ];
      if (shouldLockFirstPaid) {
        steps.push(
          q
            .update(affiliateAttribution)
            .set({
              firstPaidAt: params.paidAt,
              commissionUntil,
            })
            .where(
              and(
                eq(affiliateAttribution.userId, params.buyerUserId),
                isNull(affiliateAttribution.firstPaidAt)
              )
            )
        );
      }
      return steps;
    },
  };
}

export async function planAffiliateRefund(params: {
  orderNo: string;
  reason?: string;
}): Promise<(q: any) => AtomicStep[]> {
  const rows = await db()
    .select()
    .from(affiliateCommission)
    .where(eq(affiliateCommission.orderNo, params.orderNo));

  if (!rows.length) return () => [];

  const hasClawback = rows.some((r: any) => r.entryType === 'clawback');
  const now = new Date();
  const reason = (params.reason || 'Order refunded').slice(0, 200);

  return (q) => {
    const steps: AtomicStep[] = [];
    for (const row of rows) {
      if (row.entryType !== 'initial' && row.entryType !== 'renewal') continue;
      if (
        (row.status === 'pending' ||
          row.status === 'approved' ||
          row.status === 'disputed') &&
        !row.payoutId
      ) {
        steps.push(
          q
            .update(affiliateCommission)
            .set({
              status: 'voided',
              voidReason: reason,
              updatedAt: now,
            })
            .where(eq(affiliateCommission.id, row.id))
        );
      } else if (row.status === 'paid' && !hasClawback) {
        // Already paid out: insert a negative clawback entry that offsets the next payout.
        steps.push(
          q.insert(affiliateCommission).values({
            id: getUuid(),
            partnerId: row.partnerId,
            buyerUserId: row.buyerUserId,
            orderNo: row.orderNo,
            entryType: 'clawback',
            productId: row.productId,
            grossCents: -Math.abs(row.grossCents),
            feeDeductCents: -Math.abs(row.feeDeductCents),
            netBaseCents: -Math.abs(row.netBaseCents),
            commissionBps: row.commissionBps,
            commissionCents: -Math.abs(row.commissionCents),
            status: 'approved',
            maturedAt: now,
            voidReason: reason,
            createdAt: now,
            updatedAt: now,
          })
        );
      }
    }
    return steps;
  };
}

// ─── Maturation & Monthly Payout Settlement ─────────────────────────────────

export async function matureEligibleCommissions(now = new Date()) {
  const candidates = await db()
    .select({
      id: affiliateCommission.id,
      orderNo: affiliateCommission.orderNo,
      entryType: affiliateCommission.entryType,
      orderStatus: order.status,
    })
    .from(affiliateCommission)
    .leftJoin(order, eq(affiliateCommission.orderNo, order.orderNo))
    .where(
      and(
        eq(affiliateCommission.status, 'pending'),
        lte(affiliateCommission.maturedAt, now)
      )
    );

  let matured = 0;
  let voided = 0;

  for (const row of candidates) {
    if (
      (row.entryType === 'initial' || row.entryType === 'renewal') &&
      (row.orderStatus === 'refunded' ||
        row.orderStatus === 'refunding' ||
        row.orderStatus === 'failed')
    ) {
      await db()
        .update(affiliateCommission)
        .set({
          status: 'voided',
          voidReason: `Order status ${row.orderStatus}`,
          updatedAt: now,
        })
        .where(
          and(
            eq(affiliateCommission.id, row.id),
            eq(affiliateCommission.status, 'pending')
          )
        );
      voided++;
      continue;
    }

    await db()
      .update(affiliateCommission)
      .set({
        status: 'approved',
        updatedAt: now,
      })
      .where(
        and(
          eq(affiliateCommission.id, row.id),
          eq(affiliateCommission.status, 'pending')
        )
      );
    matured++;
  }

  return { matured, voided };
}

export async function generateMonthlyPayouts(params: {
  periodLabel: string;
  cnyFxRate?: number;
  partnerId?: string;
  ignoreMinimum?: boolean;
  operatorId?: string;
  now?: Date;
}) {
  const now = params.now || new Date();
  await matureEligibleCommissions(now);

  const fxRate =
    params.cnyFxRate && params.cnyFxRate > 0
      ? params.cnyFxRate
      : AFFILIATE_DEFAULT_CNY_FX_RATE;
  const cnyFxMicros = Math.round(fxRate * 1_000_000);

  const openCommissions = await db()
    .select()
    .from(affiliateCommission)
    .where(
      and(
        eq(affiliateCommission.status, 'approved'),
        isNull(affiliateCommission.payoutId),
        params.partnerId
          ? eq(affiliateCommission.partnerId, params.partnerId)
          : undefined
      )
    );

  const byPartner = new Map<string, typeof openCommissions>();
  for (const c of openCommissions) {
    const list = byPartner.get(c.partnerId) || [];
    list.push(c);
    byPartner.set(c.partnerId, list);
  }

  const createdPayouts = [];
  const skipped: Array<{ partnerId: string; reason: string; balanceCents: number }> = [];

  for (const [partnerId, items] of byPartner.entries()) {
    const balanceCents = items.reduce(
      (sum: number, item: any) => sum + Number(item.commissionCents || 0),
      0
    );
    const [partner] = await db()
      .select()
      .from(affiliatePartner)
      .where(eq(affiliatePartner.id, partnerId))
      .limit(1);
    if (!partner) continue;

    if (partner.status === 'banned') {
      skipped.push({ partnerId, reason: 'Partner banned', balanceCents });
      continue;
    }
    if (balanceCents <= 0) {
      skipped.push({ partnerId, reason: 'Non-positive net balance', balanceCents });
      continue;
    }
    if (!params.ignoreMinimum && balanceCents < partner.minPayoutCents) {
      skipped.push({
        partnerId,
        reason: `Below minimum payout ($${(partner.minPayoutCents / 100).toFixed(2)})`,
        balanceCents,
      });
      continue;
    }
    if (!partner.payoutMethod || !partner.payoutAccountMask) {
      skipped.push({
        partnerId,
        reason: 'Missing payout method or account',
        balanceCents,
      });
      continue;
    }

    const currency = (partner.payoutCurrency || 'USD') as AffiliatePayoutCurrency;
    const fxRateMicros = currency === 'CNY' ? cnyFxMicros : 1_000_000;
    const payoutMinor = Math.round((balanceCents * fxRateMicros) / 1_000_000);
    const payoutId = getUuid();
    const payoutNo = getUniSeq('PAY');
    const itemIds = items.map((i: any) => i.id as string);

    await atomic((q) => [
      q.insert(affiliatePayout).values({
        id: payoutId,
        payoutNo,
        partnerId,
        periodLabel: params.periodLabel,
        amountUsdCents: balanceCents,
        payoutCurrency: currency,
        fxRateMicros,
        payoutMinor,
        feeMinor: 0,
        payoutMethod: partner.payoutMethod,
        payoutAccountMask: partner.payoutAccountMask,
        status: 'draft',
        externalRef: '',
        operatorId: params.operatorId || null,
        note: '',
        createdAt: now,
        updatedAt: now,
      }),
      q
        .update(affiliateCommission)
        .set({ payoutId, updatedAt: now })
        .where(
          and(
            inArray(affiliateCommission.id, itemIds),
            isNull(affiliateCommission.payoutId)
          )
        ),
    ]);

    createdPayouts.push({
      id: payoutId,
      payoutNo,
      partnerId,
      amountUsdCents: balanceCents,
      payoutCurrency: currency,
      payoutMinor,
      commissionCount: itemIds.length,
    });
  }

  return { created: createdPayouts, skipped };
}

export async function markPayoutPaid(params: {
  payoutId: string;
  externalRef: string;
  feeMinor?: number;
  note?: string;
  operatorId: string;
}) {
  const [payout] = await db()
    .select()
    .from(affiliatePayout)
    .where(eq(affiliatePayout.id, params.payoutId))
    .limit(1);
  if (!payout) {
    throw new AffiliateError('PAYOUT_NOT_FOUND', 'Payout not found', 404);
  }
  if (payout.status === 'paid') return payout;

  const now = new Date();
  await atomic((q) => [
    q
      .update(affiliatePayout)
      .set({
        status: 'paid',
        externalRef: params.externalRef.trim().slice(0, 120),
        feeMinor: Math.max(0, Math.round(params.feeMinor ?? 0)),
        note: (params.note ?? payout.note).slice(0, 500),
        operatorId: params.operatorId,
        paidAt: now,
        updatedAt: now,
      })
      .where(eq(affiliatePayout.id, payout.id)),
    q
      .update(affiliateCommission)
      .set({
        status: 'paid',
        updatedAt: now,
      })
      .where(eq(affiliateCommission.payoutId, payout.id)),
  ]);

  const [updated] = await db()
    .select()
    .from(affiliatePayout)
    .where(eq(affiliatePayout.id, payout.id))
    .limit(1);
  return updated!;
}

// ─── Creator Dashboard Queries ──────────────────────────────────────────────

export async function getCreatorDashboard(userId: string) {
  const partner = await getPartnerByUserId(userId);
  if (!partner) return null;

  const [links, clickRows, attrRows, trialRows, commissions, payouts] =
    await Promise.all([
      db()
        .select()
        .from(affiliateLink)
        .where(eq(affiliateLink.partnerId, partner.id))
        .orderBy(affiliateLink.createdAt),
      db()
        .select({
          linkId: affiliateClickDaily.linkId,
          clicks: sql<number>`coalesce(sum(${affiliateClickDaily.clicks}), 0)`,
        })
        .from(affiliateClickDaily)
        .where(eq(affiliateClickDaily.partnerId, partner.id))
        .groupBy(affiliateClickDaily.linkId),
      db()
        .select({
          userId: affiliateAttribution.userId,
          firstPaidAt: affiliateAttribution.firstPaidAt,
        })
        .from(affiliateAttribution)
        .where(eq(affiliateAttribution.partnerId, partner.id)),
      db()
        .select({ userId: aiProTrial.userId })
        .from(aiProTrial)
        .innerJoin(
          affiliateAttribution,
          eq(aiProTrial.userId, affiliateAttribution.userId)
        )
        .where(eq(affiliateAttribution.partnerId, partner.id)),
      db()
        .select({
          commission: affiliateCommission,
          buyerEmail: user.email,
        })
        .from(affiliateCommission)
        .leftJoin(user, eq(affiliateCommission.buyerUserId, user.id))
        .where(eq(affiliateCommission.partnerId, partner.id))
        .orderBy(desc(affiliateCommission.createdAt))
        .limit(100),
      db()
        .select()
        .from(affiliatePayout)
        .where(eq(affiliatePayout.partnerId, partner.id))
        .orderBy(desc(affiliatePayout.createdAt))
        .limit(50),
    ]);

  const clicksByLink = new Map<string, number>(
    clickRows.map((r: any) => [r.linkId as string, Number(r.clicks || 0)])
  );
  const totalClicks = clickRows.reduce(
    (s: number, r: any) => s + Number(r.clicks || 0),
    0
  );
  const totalSignups = attrRows.length;
  const totalTrials = trialRows.length;
  const totalPaidCustomers = attrRows.filter(
    (r: any) => r.firstPaidAt !== null
  ).length;

  let pendingCents = 0;
  let approvedCents = 0;
  let paidCents = 0;
  let lifetimeEarnedCents = 0;

  for (const row of commissions) {
    const c = row.commission;
    if (c.status === 'pending') pendingCents += c.commissionCents;
    else if (c.status === 'approved' && !c.payoutId)
      approvedCents += c.commissionCents;
    else if (c.status === 'paid') paidCents += c.commissionCents;

    if (c.status !== 'voided') {
      lifetimeEarnedCents += c.commissionCents;
    }
  }

  return {
    partner: {
      id: partner.id,
      status: partner.status,
      tier: partner.tier,
      defaultCode: partner.defaultCode,
      commissionBps: partner.commissionBps,
      recurringMonths: partner.recurringMonths,
      cookieDays: partner.cookieDays,
      trialPerkDays: partner.trialPerkDays,
      trialFastTrack: partner.trialFastTrack === 1,
      channelType: partner.channelType,
      channelUrl: partner.channelUrl,
      contactInfo: partner.contactInfo,
      payoutMethod: partner.payoutMethod,
      payoutCurrency: partner.payoutCurrency,
      payoutAccountMask: partner.payoutAccountMask,
      minPayoutCents: partner.minPayoutCents,
      approvedAt: partner.approvedAt,
      createdAt: partner.createdAt,
    },
    stats: {
      totalClicks,
      totalSignups,
      totalTrials,
      totalPaidCustomers,
      pendingCents,
      approvedCents,
      paidCents,
      lifetimeEarnedCents,
    },
    links: links.map((l: any) => ({
      ...l,
      clicks: clicksByLink.get(l.id) || 0,
    })),
    commissions: commissions.map(
      ({ commission: c, buyerEmail }: { commission: any; buyerEmail: string | null }) => ({
      id: c.id,
      orderNo: c.orderNo,
      entryType: c.entryType,
      productId: c.productId,
      buyerMask: maskBuyerEmail(buyerEmail),
      grossCents: c.grossCents,
      netBaseCents: c.netBaseCents,
      commissionBps: c.commissionBps,
      commissionCents: c.commissionCents,
      status: c.status,
      maturedAt: c.maturedAt,
      payoutId: c.payoutId,
      voidReason: c.voidReason,
      createdAt: c.createdAt,
    })),
    payouts,
  };
}

// ─── Admin Console Queries & Actions ────────────────────────────────────────

export async function listAffiliatesForAdmin(params?: { status?: string }) {
  const partners = await db()
    .select({
      partner: affiliatePartner,
      userName: user.name,
      userEmail: user.email,
    })
    .from(affiliatePartner)
    .innerJoin(user, eq(affiliatePartner.userId, user.id))
    .where(
      params?.status && params.status !== 'all'
        ? eq(affiliatePartner.status, params.status)
        : undefined
    )
    .orderBy(desc(affiliatePartner.createdAt));

  if (!partners.length) return [];

  const partnerIds = partners.map((p: any) => p.partner.id as string);
  const [clicks, attrs, trials, comms] = await Promise.all([
    db()
      .select({
        partnerId: affiliateClickDaily.partnerId,
        clicks: sql<number>`coalesce(sum(${affiliateClickDaily.clicks}), 0)`,
      })
      .from(affiliateClickDaily)
      .where(inArray(affiliateClickDaily.partnerId, partnerIds))
      .groupBy(affiliateClickDaily.partnerId),
    db()
      .select({
        partnerId: affiliateAttribution.partnerId,
        signups: sql<number>`count(*)`,
        paidUsers: sql<number>`sum(case when ${affiliateAttribution.firstPaidAt} is not null then 1 else 0 end)`,
      })
      .from(affiliateAttribution)
      .where(inArray(affiliateAttribution.partnerId, partnerIds))
      .groupBy(affiliateAttribution.partnerId),
    db()
      .select({
        partnerId: affiliateAttribution.partnerId,
        trials: sql<number>`count(*)`,
      })
      .from(aiProTrial)
      .innerJoin(
        affiliateAttribution,
        eq(aiProTrial.userId, affiliateAttribution.userId)
      )
      .where(inArray(affiliateAttribution.partnerId, partnerIds))
      .groupBy(affiliateAttribution.partnerId),
    db()
      .select({
        partnerId: affiliateCommission.partnerId,
        status: affiliateCommission.status,
        hasPayout: sql<number>`case when ${affiliateCommission.payoutId} is not null then 1 else 0 end`,
        totalCents: sql<number>`coalesce(sum(${affiliateCommission.commissionCents}), 0)`,
        count: sql<number>`count(*)`,
      })
      .from(affiliateCommission)
      .where(inArray(affiliateCommission.partnerId, partnerIds))
      .groupBy(
        affiliateCommission.partnerId,
        affiliateCommission.status,
        sql`case when ${affiliateCommission.payoutId} is not null then 1 else 0 end`
      ),
  ]);

  const clickMap = new Map<string, number>(
    clicks.map((r: any) => [r.partnerId as string, Number(r.clicks || 0)])
  );
  const attrMap = new Map<string, { signups: number; paidUsers: number }>(
    attrs.map((r: any) => [
      r.partnerId as string,
      { signups: Number(r.signups || 0), paidUsers: Number(r.paidUsers || 0) },
    ])
  );
  const trialMap = new Map<string, number>(
    trials.map((r: any) => [r.partnerId as string, Number(r.trials || 0)])
  );

  const commSummary = new Map<
    string,
    {
      pendingCents: number;
      approvedUnpaidCents: number;
      paidCents: number;
      voidedCount: number;
      totalOrders: number;
    }
  >();
  for (const row of comms) {
    const s = commSummary.get(row.partnerId) || {
      pendingCents: 0,
      approvedUnpaidCents: 0,
      paidCents: 0,
      voidedCount: 0,
      totalOrders: 0,
    };
    const cents = Number(row.totalCents || 0);
    const cnt = Number(row.count || 0);
    if (row.status === 'pending') s.pendingCents += cents;
    if (row.status === 'approved' && !row.hasPayout) s.approvedUnpaidCents += cents;
    if (row.status === 'paid') s.paidCents += cents;
    if (row.status === 'voided') s.voidedCount += cnt;
    s.totalOrders += cnt;
    commSummary.set(row.partnerId, s);
  }

  return Promise.all(
    partners.map(
      async ({
        partner,
        userName,
        userEmail,
      }: {
        partner: AffiliatePartner;
        userName: string;
        userEmail: string;
      }) => {
      let payoutAccountPlain = '';
      if (partner.payoutAccountEnc) {
        if (isEncryptedSecret(partner.payoutAccountEnc)) {
          payoutAccountPlain =
            (await decryptSecret(partner.payoutAccountEnc)) || '';
        } else {
          payoutAccountPlain = partner.payoutAccountEnc;
        }
      }
      const a = attrMap.get(partner.id) || { signups: 0, paidUsers: 0 };
      const t = trialMap.get(partner.id) || 0;
      const c = commSummary.get(partner.id) || {
        pendingCents: 0,
        approvedUnpaidCents: 0,
        paidCents: 0,
        voidedCount: 0,
        totalOrders: 0,
      };
      return {
        ...partner,
        payoutAccountEnc: undefined,
        payoutAccountPlain,
        userName,
        userEmail,
        metrics: {
          clicks: clickMap.get(partner.id) || 0,
          signups: a.signups,
          trials: t,
          paidUsers: a.paidUsers,
          trialConversionRate: t > 0 ? Math.round((a.paidUsers / t) * 1000) / 10 : 0,
          refundRate:
            c.totalOrders > 0
              ? Math.round((c.voidedCount / c.totalOrders) * 1000) / 10
              : 0,
          pendingCents: c.pendingCents,
          approvedUnpaidCents: c.approvedUnpaidCents,
          paidCents: c.paidCents,
        },
      };
    })
  );
}

export async function updateAffiliatePartnerAdmin(params: {
  partnerId: string;
  status?: AffiliateStatus;
  tier?: AffiliateTier;
  commissionBps?: number;
  recurringMonths?: number;
  cookieDays?: number;
  trialPerkDays?: number;
  trialFastTrack?: boolean;
  minPayoutCents?: number;
  notes?: string;
}) {
  const [existing] = await db()
    .select()
    .from(affiliatePartner)
    .where(eq(affiliatePartner.id, params.partnerId))
    .limit(1);
  if (!existing) {
    throw new AffiliateError('AFFILIATE_NOT_FOUND', 'Affiliate not found', 404);
  }

  const now = new Date();
  const patch: Partial<AffiliatePartner> = { updatedAt: now };
  if (params.status) {
    patch.status = params.status;
    if (params.status === 'active' && !existing.approvedAt) {
      patch.approvedAt = now;
    }
  }
  if (params.tier) patch.tier = params.tier;
  if (params.commissionBps !== undefined)
    patch.commissionBps = Math.max(0, Math.min(8000, Math.round(params.commissionBps)));
  if (params.recurringMonths !== undefined)
    patch.recurringMonths = Math.max(0, Math.min(120, Math.round(params.recurringMonths)));
  if (params.cookieDays !== undefined)
    patch.cookieDays = Math.max(7, Math.min(180, Math.round(params.cookieDays)));
  if (params.trialPerkDays !== undefined)
    patch.trialPerkDays = Math.max(7, Math.min(30, Math.round(params.trialPerkDays)));
  if (params.trialFastTrack !== undefined)
    patch.trialFastTrack = params.trialFastTrack ? 1 : 0;
  if (params.minPayoutCents !== undefined)
    patch.minPayoutCents = Math.max(100, Math.round(params.minPayoutCents));
  if (params.notes !== undefined) patch.notes = params.notes.slice(0, 1000);

  await db()
    .update(affiliatePartner)
    .set(patch)
    .where(eq(affiliatePartner.id, params.partnerId));

  const [updated] = await db()
    .select()
    .from(affiliatePartner)
    .where(eq(affiliatePartner.id, params.partnerId))
    .limit(1);
  return updated!;
}

export async function listCommissionsForAdmin(params?: {
  partnerId?: string;
  status?: string;
  limit?: number;
}) {
  const rows = await db()
    .select({
      commission: affiliateCommission,
      partnerCode: affiliatePartner.defaultCode,
      partnerUserId: affiliatePartner.userId,
      buyerEmail: user.email,
    })
    .from(affiliateCommission)
    .innerJoin(
      affiliatePartner,
      eq(affiliateCommission.partnerId, affiliatePartner.id)
    )
    .leftJoin(user, eq(affiliateCommission.buyerUserId, user.id))
    .where(
      and(
        params?.partnerId
          ? eq(affiliateCommission.partnerId, params.partnerId)
          : undefined,
        params?.status && params.status !== 'all'
          ? eq(affiliateCommission.status, params.status)
          : undefined
      )
    )
    .orderBy(desc(affiliateCommission.createdAt))
    .limit(Math.min(200, params?.limit ?? 100));

  return rows.map((r: any) => ({
    ...r.commission,
    partnerCode: r.partnerCode,
    buyerEmail: r.buyerEmail || '',
  }));
}

export async function addManualBonusCommission(params: {
  partnerId: string;
  amountCents: number;
  note: string;
}) {
  const [partner] = await db()
    .select()
    .from(affiliatePartner)
    .where(eq(affiliatePartner.id, params.partnerId))
    .limit(1);
  if (!partner) {
    throw new AffiliateError('AFFILIATE_NOT_FOUND', 'Affiliate not found', 404);
  }
  const now = new Date();
  const id = getUuid();
  const orderNo = `BONUS_${getUniSeq('AFF')}`;
  await db().insert(affiliateCommission).values({
    id,
    partnerId: partner.id,
    buyerUserId: partner.userId,
    orderNo,
    entryType: 'bonus',
    productId: 'bonus',
    grossCents: params.amountCents,
    feeDeductCents: 0,
    netBaseCents: params.amountCents,
    commissionBps: 10_000,
    commissionCents: params.amountCents,
    status: 'approved',
    maturedAt: now,
    voidReason: params.note.slice(0, 200),
    createdAt: now,
    updatedAt: now,
  });
  return { id, orderNo };
}

export async function updateCommissionStatusAdmin(params: {
  commissionId: string;
  status: 'approved' | 'voided' | 'disputed';
  reason?: string;
}) {
  const [existing] = await db()
    .select()
    .from(affiliateCommission)
    .where(eq(affiliateCommission.id, params.commissionId))
    .limit(1);
  if (!existing) {
    throw new AffiliateError('COMMISSION_NOT_FOUND', 'Commission not found', 404);
  }
  if (existing.status === 'paid' || existing.payoutId) {
    throw new AffiliateError(
      'COMMISSION_ALREADY_ASSIGNED',
      'Cannot modify a commission already assigned to a payout',
      409
    );
  }
  await db()
    .update(affiliateCommission)
    .set({
      status: params.status,
      voidReason: params.reason ? params.reason.slice(0, 200) : existing.voidReason,
      updatedAt: new Date(),
    })
    .where(eq(affiliateCommission.id, existing.id));
}

export async function listPayoutsForAdmin(params?: { status?: string }) {
  const rows = await db()
    .select({
      payout: affiliatePayout,
      partnerCode: affiliatePartner.defaultCode,
      partnerName: user.name,
      partnerEmail: user.email,
      payoutAccountEnc: affiliatePartner.payoutAccountEnc,
    })
    .from(affiliatePayout)
    .innerJoin(
      affiliatePartner,
      eq(affiliatePayout.partnerId, affiliatePartner.id)
    )
    .innerJoin(user, eq(affiliatePartner.userId, user.id))
    .where(
      params?.status && params.status !== 'all'
        ? eq(affiliatePayout.status, params.status)
        : undefined
    )
    .orderBy(desc(affiliatePayout.createdAt))
    .limit(200);

  return Promise.all(
    rows.map(async (r: any) => {
      let payoutAccountPlain = '';
      if (r.payoutAccountEnc) {
        payoutAccountPlain = isEncryptedSecret(r.payoutAccountEnc)
          ? (await decryptSecret(r.payoutAccountEnc)) || ''
          : r.payoutAccountEnc;
      }
      return {
        ...r.payout,
        partnerCode: r.partnerCode,
        partnerName: r.partnerName,
        partnerEmail: r.partnerEmail,
        payoutAccountPlain,
      };
    })
  );
}
