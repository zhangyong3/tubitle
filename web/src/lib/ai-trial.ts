import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';

import { db } from '@/core/db';
import { atomic, AtomicGuardError, guard } from '@/core/db/atomic';
import { allowanceValue } from '@/config/ai-allowances';
import {
  aiAllowance,
  aiProTrial,
  betaRedemption,
  config,
  credit,
  order,
  subscription,
  user,
} from '@/config/db/schema';
import { analysisDay, PRO_PRODUCT_IDS } from '@/config/learning-plans';
import { AFFILIATE_TRIAL_DAILY_CLAIMS_DEFAULT } from '@/lib/affiliate';
import { allowanceState, ensureAllowance } from '@/lib/ai-budget';
import { getAffiliateTrialPerk } from '@/modules/affiliate/service';

const TRIAL_DAILY_LIMIT = 'AI_TRIAL_DAILY_LIMIT';
export class AiTrialDailyLimitError extends Error {
  constructor() {
    super(TRIAL_DAILY_LIMIT);
  }
}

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
  const affiliatePerk = await getAffiliateTrialPerk(userId).catch(() => null);
  const useAffiliateFastTrack = Boolean(affiliatePerk?.fastTrack);
  const claimKey =
    (useAffiliateFastTrack
      ? 'ai_affiliate_trial_daily_claims:'
      : 'ai_trial_daily_claims:') + day;
  const budgetKey = 'ai_trial_budget:' + day;
  const [previous, paid, historical, beta, settings, claims, budget] =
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
      db()
        .select({ userId: betaRedemption.userId })
        .from(betaRedemption)
        .where(eq(betaRedemption.userId, userId))
        .limit(1),
      db()
        .select()
        .from(config)
        .where(
          inArray(config.name, [
            'ai_trial_daily_claims',
            'ai_trial_budget',
            'ai_affiliate_trial_daily_claims',
          ])
        ),
      allowanceState(claimKey),
      allowanceState(budgetKey),
    ]);
  const affiliateClaimsRaw = settings.find(
    (row: { name: string; value: string | null }) =>
      row.name === 'ai_affiliate_trial_daily_claims'
  )?.value;
  const parsedAffiliateClaims =
    affiliateClaimsRaw && /^\d{1,6}$/.test(affiliateClaimsRaw)
      ? Number(affiliateClaimsRaw)
      : AFFILIATE_TRIAL_DAILY_CLAIMS_DEFAULT;
  const limit = useAffiliateFastTrack
    ? parsedAffiliateClaims
    : allowanceValue(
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
    !previous.length && !paid.length && !historical.length && !beta.length;
  return {
    previous: previous[0],
    claimKey,
    budgetKey,
    limit,
    budgetLimit,
    trialDays: affiliatePerk?.fastTrack ? affiliatePerk.days : 7,
    trialCredits: affiliatePerk?.fastTrack ? affiliatePerk.credits : 300,
    firstTrial,
    dailyLimitReached: claims.used >= limit,
    budgetAvailable: budget.used + budget.reserved < budgetLimit,
  };
}

export async function aiTrialOffer(userId: string, now = new Date()) {
  const { firstTrial, dailyLimitReached, budgetAvailable } = await trialState(userId, now);
  return { eligible: firstTrial, available: !dailyLimitReached && budgetAvailable, firstTrial };
}

export async function claimAiTrial(userId: string, now = new Date()) {
  const state = await trialState(userId, now);
  if (state.previous)
    return +state.previous.endsAt > +now
      ? { endsAt: state.previous.endsAt }
      : null;
  if (!state.firstTrial) return null;
  const endsAt = new Date(now.getTime() + state.trialDays * 86_400_000);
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
        message: TRIAL_DAILY_LIMIT,
      }),
      guard({
        table: aiAllowance,
        // Distinguish the quota and budget guards on the same table in D1.
        column: 'reserved',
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
          and not exists (select 1 from ${betaRedemption} where ${eq(betaRedemption.userId, userId)})`,
        requireRow: true,
        message: 'TRIAL_UNAVAILABLE',
      }),
      q.insert(aiProTrial).values({ userId, grantId, endsAt }),
      q.insert(credit).values({
        id: grantId,
        transactionNo: grantId,
        userId,
        transactionType: 'grant',
        transactionScene: 'membership_month',
        description: `${state.trialDays}-day Pro trial credits`,
        status: 'active',
        credits: state.trialCredits,
        remainingCredits: state.trialCredits,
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
    if (error instanceof AtomicGuardError) {
      if (error.message === TRIAL_DAILY_LIMIT) throw new AiTrialDailyLimitError();
      return null;
    }
    throw error;
  }
  return { endsAt };
}
