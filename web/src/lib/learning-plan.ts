import { and, desc, eq, gt, inArray, isNull, lte, or } from 'drizzle-orm';

import { db } from '@/core/db';
import { aiProTrial, betaRedemption, subscription } from '@/config/db/schema';
import { PRO_PRODUCT_IDS } from '@/config/learning-plans';

export function activeProSubscriptionConditions(userId: string, now: Date) {
  return and(
    eq(subscription.userId, userId),
    isNull(subscription.deletedAt),
    inArray(subscription.productId, PRO_PRODUCT_IDS),
    inArray(subscription.status, ['active', 'pending_cancel', 'trialing']),
    gt(subscription.currentPeriodEnd, now),
    or(
      isNull(subscription.currentPeriodStart),
      lte(subscription.currentPeriodStart, now)
    )
  );
}

export async function activeProSubscription(userId: string, now = new Date()) {
  const [paid] = await db()
    .select()
    .from(subscription)
    .where(activeProSubscriptionConditions(userId, now))
    .orderBy(desc(subscription.createdAt), desc(subscription.id))
    .limit(1);
  return paid ?? null;
}

export async function activeBetaRedemption(userId: string, now: Date) {
  const [redemption] = await db()
    .select()
    .from(betaRedemption)
    .where(
      and(
        eq(betaRedemption.userId, userId),
        lte(betaRedemption.redeemedAt, now),
        gt(betaRedemption.proEndsAt, now)
      )
    );
  return redemption ?? null;
}

export async function activeAiProTrial(userId: string, now: Date) {
  const [trial] = await db().select().from(aiProTrial).where(
    and(eq(aiProTrial.userId, userId), gt(aiProTrial.endsAt, now))
  );
  return trial ?? null;
}

export async function planFor(
  userId: string,
  now = new Date()
): Promise<'free' | 'pro'> {
  return (await activeProSubscription(userId, now)) ||
    (await activeAiProTrial(userId, now)) ||
    (await activeBetaRedemption(userId, now))
    ? 'pro'
    : 'free';
}
