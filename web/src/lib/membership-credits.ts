import { createHash } from 'node:crypto';
import { and, count, eq, gt, gte, isNull, like, lt, or, sql } from 'drizzle-orm';

import { db } from '@/core/db';
import {
  atomic,
  AtomicGuardError,
  guard,
  type AtomicStep,
} from '@/core/db/atomic';
import { envConfigs } from '@/config';
import { credit, user } from '@/config/db/schema';
import {
  MEMBERSHIP_CREDIT_COSTS,
  MONTHLY_MEMBERSHIP_CREDITS,
  MONTHLY_PODCAST_LIMITS,
} from '@/config/learning-plans';
import {
  CreditStatus,
  CreditTransactionScene,
  CreditTransactionType,
  planConsume,
  planRevoke,
} from '@/modules/credits/service';
import { creditVideoMetadata, type CreditVideo } from '@/lib/credit-video';
import {
  activeAiProTrial,
  activeBetaRedemption,
  activeProSubscription,
} from '@/lib/learning-plan';
import { membershipCreditPeriod } from '@/lib/membership-credit-period';
import { normalizeQuotaTimeZone, quotaDayWindow } from '@/lib/quota-timezone';

export class SubtitleDailyLimitError extends Error {
  constructor() {
    super('SUBTITLE_DAILY_LIMIT');
  }
}

type MembershipAction = keyof typeof MEMBERSHIP_CREDIT_COSTS;

export class MembershipCreditsError extends Error {
  constructor() {
    super('INSUFFICIENT_CREDITS');
  }
}

export class PodcastMonthlyLimitError extends Error {
  constructor() {
    super('PODCAST_MONTHLY_LIMIT');
  }
}

type MembershipCycle = Pick<
  Awaited<ReturnType<typeof getMembershipCredits>>,
  'plan' | 'grantId'
>;

function podcastCharges(userId: string, grantId: string) {
  const grantReference = `"creditId":"${grantId}"`;
  // A SHA-256 grant reference exceeds D1's 50-byte LIKE pattern limit.
  const referencesGrant =
    envConfigs.database_provider === 'd1'
      ? sql`instr(${credit.consumedDetail}, ${grantReference}) > 0`
      : like(credit.consumedDetail, `%${grantReference}%`);
  return and(
    eq(credit.userId, userId),
    eq(credit.transactionType, CreditTransactionType.CONSUME),
    eq(credit.transactionScene, 'podcast'),
    eq(credit.status, CreditStatus.ACTIVE),
    or(
      referencesGrant,
      eq(credit.metadata, JSON.stringify({ membershipGrantId: grantId }))
    )
  );
}

export async function getPodcastQuota(
  userId: string,
  membership: MembershipCycle
) {
  const limit = MONTHLY_PODCAST_LIMITS[membership.plan];
  const [row] = await db()
    .select({ used: count() })
    .from(credit)
    .where(podcastCharges(userId, membership.grantId));
  const used = Number(row.used);
  return { limit, used, remaining: Math.max(0, limit - used) };
}

function membershipCreditId(parts: unknown[]) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

function membershipSpendId(
  userId: string,
  action: MembershipAction,
  requestId: string
) {
  return membershipCreditId([userId, action, requestId]);
}

export async function getMembershipCredits(userId: string, now = new Date()) {
  const [account] = await db()
    .select({
      email: user.email,
      createdAt: user.createdAt,
      timeZone: user.registrationTimeZone,
    })
    .from(user)
    .where(eq(user.id, userId));
  if (!account) throw new Error('Membership account not found');

  const [subscription, beta, activeTrial] = await Promise.all([
    activeProSubscription(userId, now),
    activeBetaRedemption(userId, now),
    activeAiProTrial(userId, now),
  ]);
  const trial = subscription ? null : activeTrial;
  const plan: keyof typeof MONTHLY_MEMBERSHIP_CREDITS =
    subscription || beta || trial ? 'pro' : 'free';
  const anchor =
    subscription?.createdAt ?? beta?.redeemedAt ?? account.createdAt;
  const period = membershipCreditPeriod(
    anchor,
    now,
    normalizeQuotaTimeZone(account.timeZone)
  );
  const expiresAt = new Date(
    Math.min(
      period.end.getTime(),
      subscription?.currentPeriodEnd?.getTime() ??
        beta?.proEndsAt.getTime() ??
        Infinity
    )
  );
  const allowance = trial ? 300 : MONTHLY_MEMBERSHIP_CREDITS[plan];
  const grantId = trial?.grantId ?? membershipCreditId([
    userId,
    subscription?.id ?? beta?.grantId ?? 'free',
    period.start.toISOString(),
  ]);
  const read = async () => {
    const [grant] = await db()
      .select({
        remaining: credit.remainingCredits,
        status: credit.status,
        expiresAt: credit.expiresAt,
        metadata: credit.metadata,
      })
      .from(credit)
      .where(eq(credit.id, grantId));
    return grant;
  };

  let current = await read();
  if (!current && !trial) {
    const insert = db()
      .insert(credit)
      .values({
        id: grantId,
        transactionNo: grantId,
        userId,
        userEmail: account.email,
        subscriptionNo: subscription?.subscriptionNo ?? '',
        transactionType: CreditTransactionType.GRANT,
        transactionScene: CreditTransactionScene.MEMBERSHIP_MONTH,
        description: 'Monthly membership credits',
        status: CreditStatus.ACTIVE,
        credits: allowance,
        remainingCredits: allowance,
        createdAt: now,
        expiresAt,
      });
    if (typeof insert.onConflictDoNothing === 'function')
      await insert.onConflictDoNothing({ target: credit.id });
    else await insert.onDuplicateKeyUpdate({ set: { id: sql`${credit.id}` } });
    current = await read();
  }

  // A renewal webhook can extend access past a previously known paid-through date.
  if (subscription && current?.expiresAt && +current.expiresAt !== +expiresAt) {
    await db()
      .update(credit)
      .set({ expiresAt })
      .where(
        and(eq(credit.id, grantId), eq(credit.expiresAt, current.expiresAt))
      );
  }
  const bonusGrantId = !trial && beta && beta.bonusCredits > 0 ? beta.grantId : undefined;
  const [bonus] = bonusGrantId
    ? await db()
        .select({ remaining: credit.remainingCredits })
        .from(credit)
        .where(
          and(
            eq(credit.id, bonusGrantId),
            eq(credit.status, CreditStatus.ACTIVE),
            gt(credit.expiresAt, now)
          )
        )
    : [];
  const topupGrants: { id: string; remaining: number }[] = await db()
    .select({ id: credit.id, remaining: credit.remainingCredits })
    .from(credit)
    .where(
      and(
        eq(credit.userId, userId),
        eq(credit.transactionType, CreditTransactionType.GRANT),
        eq(credit.transactionScene, CreditTransactionScene.PAYMENT),
        eq(credit.status, CreditStatus.ACTIVE),
        gt(credit.remainingCredits, 0),
        or(isNull(credit.expiresAt), gt(credit.expiresAt, now))
      )
    );
  const topupBalance = topupGrants.reduce(
    (sum: number, g: { id: string; remaining: number }) => sum + g.remaining,
    0
  );
  const extraGrantIds = topupGrants.map(
    (g: { id: string; remaining: number }) => g.id
  );
  return {
    plan,
    timeZone: normalizeQuotaTimeZone(account.timeZone),
    grantId,
    allowance,
    resetsAt: (trial?.endsAt ?? expiresAt).toISOString(),
    trialEndsAt: trial?.endsAt ?? null,
    subscription,
    betaEndsAt: beta?.proEndsAt ?? null,
    bonusGrantId,
    extraGrantIds,
    topupBalance,
    renewalNotice:
      !trial && current?.status === CreditStatus.ACTIVE &&
      +period.start > +anchor &&
      current.metadata !== 'membership_reset_seen'
        ? { grantId, allowance }
        : null,
    balance:
      (current?.status === CreditStatus.ACTIVE ? current.remaining : 0) +
      (bonus?.remaining ?? 0) +
      topupBalance,
  };
}

export async function acknowledgeMembershipReset(
  userId: string,
  grantId: string
) {
  await db()
    .update(credit)
    .set({ metadata: 'membership_reset_seen' })
    .where(
      and(
        eq(credit.id, grantId),
        eq(credit.userId, userId),
        eq(credit.transactionScene, CreditTransactionScene.MEMBERSHIP_MONTH)
      )
    );
}

export async function withMembershipCharge(params: {
  userId: string;
  action: MembershipAction;
  requestId: string;
  now?: Date;
  credits?: number;
  videos?: CreditVideo[];
  steps?: (q: any) => AtomicStep[];
}) {
  const { userId, action, requestId } = params;
  const id = membershipSpendId(userId, action, requestId);
  const wasCharged = async () => {
    const [row] = await db()
      .select({ id: credit.id })
      .from(credit)
      .where(and(eq(credit.id, id), eq(credit.status, CreditStatus.ACTIVE)));
    return !!row;
  };
  const descriptions: Record<MembershipAction, string> = {
    analysis: 'AI sentence analysis',
    anki: 'Anki download',
    pdf: 'PDF download',
    podcast: 'Personalized podcast',
    subtitle: 'AI subtitle translation',
    voice: 'AI voice chat',
  };
  for (let attempt = 0; attempt < 8; attempt++) {
    if (await wasCharged()) return;
    const now = params.now ?? new Date();
    const membership = await getMembershipCredits(userId, now);
    const subtitleDay =
      action === 'subtitle' && membership.plan === 'free'
        ? quotaDayWindow(now, membership.timeZone)
        : null;
    const subtitleCharges =
      subtitleDay &&
      and(
        eq(credit.userId, userId),
        eq(credit.transactionType, CreditTransactionType.CONSUME),
        eq(credit.transactionScene, 'subtitle'),
        eq(credit.status, CreditStatus.ACTIVE),
        gte(credit.createdAt, subtitleDay.start),
        lt(credit.createdAt, subtitleDay.end)
      );
    const spend = await planConsume({
      userId,
      credits:
        action === 'subtitle' || action === 'anki'
          ? (params.credits ?? MEMBERSHIP_CREDIT_COSTS[action])
          : MEMBERSHIP_CREDIT_COSTS[action],
      scene: action,
      description: descriptions[action],
      metadata:
        action === 'podcast'
          ? JSON.stringify({ membershipGrantId: membership.grantId })
          : creditVideoMetadata(params.videos),
      grantId: membership.grantId,
      bonusGrantId: membership.bonusGrantId,
      extraGrantIds: membership.extraGrantIds,
      consumeId: id,
      now,
    });
    if (!spend) {
      if (await wasCharged()) return;
      throw new MembershipCreditsError();
    }
    try {
      await atomic((q) => [
        !!subtitleDay &&
          guard({
            table: user,
            column: 'id',
            where: eq(user.id, userId),
            require: sql`1 = 1`,
            message: 'SUBTITLE_DAILY_LIMIT',
          }),
        !!subtitleDay &&
          guard({
            table: user,
            column: 'name',
            where: eq(user.id, userId),
            require: sql`(select count(*) from ${credit} where ${subtitleCharges}) < 1`,
            message: 'SUBTITLE_DAILY_LIMIT',
          }),
        // Acquire the account lock before counting so concurrent publishers see
        // prior commits on transactional databases. D1 serializes the batch.
        action === 'podcast' &&
          guard({
            table: user,
            column: 'id',
            where: eq(user.id, userId),
            require: sql`1 = 1`,
            message: 'PODCAST_MONTHLY_LIMIT',
          }),
        action === 'podcast' &&
          guard({
            table: user,
            column: 'name',
            where: eq(user.id, userId),
            require: sql`(select count(*) from ${credit} where ${podcastCharges(userId, membership.grantId)}) < ${MONTHLY_PODCAST_LIMITS[membership.plan]}`,
            message: 'PODCAST_MONTHLY_LIMIT',
          }),
        ...(params.steps?.(q) ?? []),
        ...spend.steps(q),
      ]);
      return;
    } catch (error) {
      if (await wasCharged()) return;
      if (
        error instanceof AtomicGuardError &&
        error.message === 'SUBTITLE_DAILY_LIMIT'
      )
        throw new SubtitleDailyLimitError();
      if (
        error instanceof AtomicGuardError &&
        error.message === 'PODCAST_MONTHLY_LIMIT'
      )
        throw new PodcastMonthlyLimitError();
      if (
        !(error instanceof AtomicGuardError) ||
        error.message !== 'Insufficient credits'
      )
        throw error;
    }
  }
  throw new MembershipCreditsError();
}

export function planMembershipRevoke(
  userId: string,
  action: MembershipAction,
  requestId: string
) {
  return planRevoke(membershipSpendId(userId, action, requestId));
}
