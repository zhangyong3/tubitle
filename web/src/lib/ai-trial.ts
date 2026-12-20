import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';

import { db } from '@/core/db';
import { atomic, AtomicGuardError, guard } from '@/core/db/atomic';
import { allowanceValue } from '@/config/ai-allowances';
import {
  aiAllowance,
  aiProTrial,
  analysisUsage,
  betaRedemption,
  config,
  credit,
  order,
  subscription,
  user,
} from '@/config/db/schema';
import {
  ANALYSIS_DAILY_LIMITS,
  analysisDay,
  PRO_PRODUCT_IDS,
} from '@/config/learning-plans';
import { allowanceState, ensureAllowance } from '@/lib/ai-budget';
import { activeBetaRedemption } from '@/lib/learning-plan';
import { quotaDayWindow } from '@/lib/quota-timezone';
import { userQuotaTimeZone } from '@/lib/user-quota-timezone';

export function freeVoiceKey(userId: string, day: string) {
  return 'free-voice:' + userId + ':' + day;
}

const priorPaidOrder = (userId: string) =>
  and(
    eq(order.userId, userId),
    inArray(order.productId, PRO_PRODUCT_IDS),
    isNotNull(order.paidAt)
  );
const priorSubscription = (userId: string) =>
  and(
    eq(subscription.userId, userId),
    inArray(subscription.productId, PRO_PRODUCT_IDS),
    inArray(subscription.status, [
      'active',
      'pending_cancel',
      'canceled',
      'expired',
      'paused',
    ])
  );

async function trialState(userId: string, now: Date) {
  const day = analysisDay(now);
  const claimKey = 'ai_trial_daily_claims:' + day;
  const budgetKey = 'ai_trial_budget:' + day;
  const accountDay = quotaDayWindow(now, await userQuotaTimeZone(userId)).day;
  const voiceKey = freeVoiceKey(userId, accountDay);
  const linkedKey = 'guest-linked:' + userId + ':' + accountDay;
  const reachedFreeLimit = sql`(
    exists (select 1 from ${aiAllowance} where ${eq(aiAllowance.id, voiceKey)} and ${aiAllowance.used} >= 1)
    or (
      (select count(*) from ${analysisUsage} where ${and(
        eq(analysisUsage.userId, userId),
        eq(analysisUsage.day, accountDay),
        eq(analysisUsage.status, 'completed')
      )})
      + coalesce((select ${aiAllowance.used} from ${aiAllowance} where ${eq(aiAllowance.id, linkedKey)}), 0)
    ) >= ${ANALYSIS_DAILY_LIMITS.free}
  )`;
  const [previous, paid, historical, beta, settings, claims, budget, usage] =
    await Promise.all([
      db().select().from(aiProTrial).where(eq(aiProTrial.userId, userId)),
      db()
        .select({ id: order.id })
        .from(order)
        .where(priorPaidOrder(userId))
        .limit(1),
      db()
        .select({ id: subscription.id })
        .from(subscription)
        .where(priorSubscription(userId))
        .limit(1),
      activeBetaRedemption(userId, now),
      db()
        .select()
        .from(config)
        .where(
          inArray(config.name, ['ai_trial_daily_claims', 'ai_trial_budget'])
        ),
      allowanceState(claimKey),
      allowanceState(budgetKey),
      db()
        .select({
          reached: sql<number>`case when ${reachedFreeLimit} then 1 else 0 end`,
        })
        .from(user)
        .where(eq(user.id, userId)),
    ]);
  const limit = allowanceValue(
    'ai_trial_daily_claims',
    settings.find(
      (row: { name: string; value: string | null }) =>
        row.name === 'ai_trial_daily_claims'
    )?.value ?? undefined
  );
  const budgetLimit = allowanceValue(
    'ai_trial_budget',
    settings.find(
      (row: { name: string; value: string | null }) =>
        row.name === 'ai_trial_budget'
    )?.value ?? undefined
  );
  const firstTrial =
    !previous.length && !paid.length && !historical.length && !beta;
  return {
    previous: previous[0],
    claimKey,
    budgetKey,
    reachedFreeLimit,
    limit,
    budgetLimit,
    firstTrial,
    eligible: firstTrial && Number(usage[0]?.reached) === 1,
    available:
      claims.used < limit && budget.used + budget.reserved < budgetLimit,
  };
}

export async function aiTrialOffer(userId: string, now = new Date()) {
  const { eligible, available, firstTrial } = await trialState(userId, now);
  return { eligible, available, firstTrial };
}

export async function claimAiTrial(userId: string, now = new Date()) {
  const state = await trialState(userId, now);
  if (state.previous)
    return +state.previous.endsAt > +now
      ? { endsAt: state.previous.endsAt }
      : null;
  if (!state.eligible || !state.available) return null;
  const endsAt = new Date(now.getTime() + 7 * 86_400_000);
  const grantId = 'ai-trial:' + userId;
  const claims = eq(aiAllowance.id, state.claimKey);
  const budget = eq(aiAllowance.id, state.budgetKey);
  await Promise.all([
    ensureAllowance(state.claimKey),
    ensureAllowance(state.budgetKey),
  ]);
  try {
    await atomic((q) => [
      guard({
        table: aiAllowance,
        column: 'used',
        where: claims,
        require: sql`${aiAllowance.used} < ${state.limit}`,
        message: 'TRIAL_UNAVAILABLE',
      }),
      guard({
        table: aiAllowance,
        column: 'used',
        where: budget,
        require: sql`${aiAllowance.used} + ${aiAllowance.reserved} < ${state.budgetLimit}`,
        message: 'TRIAL_UNAVAILABLE',
      }),
      guard({
        table: user,
        column: 'id',
        where: eq(user.id, userId),
        require: sql`not exists (select 1 from ${order} where ${priorPaidOrder(userId)})
          and not exists (select 1 from ${subscription} where ${priorSubscription(userId)})
          and not exists (select 1 from ${betaRedemption} where ${eq(betaRedemption.userId, userId)})
          and ${state.reachedFreeLimit}`,
        message: 'TRIAL_UNAVAILABLE',
      }),
      q.insert(aiProTrial).values({ userId, grantId, endsAt }),
      q.insert(credit).values({
        id: grantId,
        transactionNo: grantId,
        userId,
        transactionType: 'grant',
        transactionScene: 'membership_month',
        description: '7-day Pro trial credits',
        status: 'active',
        credits: 300,
        remainingCredits: 300,
        createdAt: now,
        expiresAt: endsAt,
      }),
      q
        .update(aiAllowance)
        .set({ used: sql`${aiAllowance.used} + 1` })
        .where(claims),
    ]);
  } catch (error) {
    const [replay] = await db()
      .select()
      .from(aiProTrial)
      .where(eq(aiProTrial.userId, userId));
    if (replay) return { endsAt: replay.endsAt };
    if (error instanceof AtomicGuardError) return null;
    throw error;
  }
  return { endsAt };
}
