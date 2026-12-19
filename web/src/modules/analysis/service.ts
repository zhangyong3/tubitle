import { createHash } from 'node:crypto';
import { and, count, eq, inArray, isNotNull, lt, sql } from 'drizzle-orm';

import { affectedRows, db } from '@/core/db';
import { atomic, AtomicGuardError, guard } from '@/core/db/atomic';
import { analysisUsage, user } from '@/config/db/schema';
import { ANALYSIS_DAILY_LIMITS } from '@/config/learning-plans';
import type { CreditVideo } from '@/lib/credit-video';
import { getUuid } from '@/lib/hash';
import {
  getMembershipCredits,
  MembershipCreditsError,
  planMembershipRevoke,
  withMembershipCharge,
} from '@/lib/membership-credits';
import { quotaDayWindow } from '@/lib/quota-timezone';
import { userQuotaTimeZone } from '@/lib/user-quota-timezone';

export class AnalysisError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 409,
    public detail?: unknown
  ) {
    super(message);
  }
}

const dailyUses = (userId: string, day: string) =>
  and(
    eq(analysisUsage.userId, userId),
    eq(analysisUsage.day, day),
    inArray(analysisUsage.status, ['pending', 'completed'])
  );

async function maintain(userId: string, now: Date, day: string) {
  const stale = await db()
    .select({ id: analysisUsage.id })
    .from(analysisUsage)
    .where(
      and(
        eq(analysisUsage.userId, userId),
        eq(analysisUsage.status, 'pending'),
        lt(analysisUsage.createdAt, new Date(now.getTime() - 180000))
      )
    );
  for (const row of stale) await refund(userId, row.id);
  // Keep only the current day's result cache.
  await db()
    .update(analysisUsage)
    .set({ result: null })
    .where(
      and(
        eq(analysisUsage.userId, userId),
        lt(analysisUsage.day, day),
        isNotNull(analysisUsage.result)
      )
    );
}

export async function quota(userId: string, now = new Date(), guestUses = 0) {
  const window = quotaDayWindow(now, await userQuotaTimeZone(userId));
  await maintain(userId, now, window.day);
  const membership = await getMembershipCredits(userId, now);
  const [row] = await db()
    .select({ used: count() })
    .from(analysisUsage)
    .where(dailyUses(userId, window.day));
  const limit = ANALYSIS_DAILY_LIMITS[membership.plan];
  const used = Number(row.used) + (limit === null ? 0 : guestUses);
  return {
    plan: membership.plan,
    limit,
    used,
    remaining:
      limit === null
        ? membership.balance
        : Math.min(membership.balance, Math.max(0, limit - used)),
    resetsAt: limit === null ? membership.resetsAt : window.end.toISOString(),
    creditBalance: membership.balance,
    creditsResetAt: membership.resetsAt,
    day: window.day,
    timeZone: window.timeZone,
  };
}

export async function reserve(
  userId: string,
  requestId: string,
  sentence: string,
  now = new Date(),
  targetLanguage = 'zh',
  videos?: CreditVideo[],
  guestUses = 0
) {
  const currentQuota = await quota(userId, now, guestUses);
  const { day, limit } = currentQuota;
  // Keep legacy Simplified Chinese retries compatible with existing reservations.
  const input =
    targetLanguage === 'zh'
      ? sentence
      : JSON.stringify([targetLanguage, sentence]);
  const sentenceHash = createHash('sha256').update(input).digest('hex');
  const existing = async () => {
    const [row] = await db()
      .select()
      .from(analysisUsage)
      .where(
        and(
          eq(analysisUsage.userId, userId),
          eq(analysisUsage.requestId, requestId)
        )
      )
      .limit(1);
    if (!row) return null;
    if (row.sentenceHash !== sentenceHash || row.day !== day)
      throw new AnalysisError('REQUEST_MISMATCH', '请求已失效，请重新发起解析');
    if (row.status === 'completed' && row.result)
      return { id: row.id, result: row.result };
    throw new AnalysisError(
      row.status === 'pending' ? 'ANALYSIS_IN_PROGRESS' : 'REQUEST_FAILED',
      row.status === 'pending'
        ? '解析正在进行，请稍候'
        : '上次解析未完成，请重新发起解析'
    );
  };
  const prior = await existing();
  if (prior) return prior;
  const exhausted = (detail: typeof currentQuota) =>
    new AnalysisError(
      'QUOTA_EXHAUSTED',
      `今日免费解析已达 ${limit} 次，请明日再试或升级 Pro`,
      403,
      detail
    );
  if (limit !== null && currentQuota.used >= limit)
    throw exhausted(currentQuota);

  const id = getUuid();
  try {
    await withMembershipCharge({
      userId,
      action: 'analysis',
      videos,
      requestId: id,
      now,
      steps: (q) => [
        limit !== null &&
          guard({
            table: user,
            column: 'id',
            where: eq(user.id, userId),
            require: sql`1 = 1`,
            message: 'QUOTA_EXHAUSTED',
          }),
        limit !== null &&
          guard({
            table: user,
            column: 'id',
            where: eq(user.id, userId),
            require: sql`(select count(*) from ${analysisUsage} where ${dailyUses(userId, day)}) < ${limit - guestUses}`,
            message: 'QUOTA_EXHAUSTED',
          }),
        q.insert(analysisUsage).values({
          id,
          userId,
          requestId,
          sentenceHash,
          day,
          slot: null,
          status: 'pending',
          createdAt: now,
          updatedAt: now,
        }),
      ],
    });
  } catch (error) {
    const retry = await existing();
    if (retry) return retry;
    if (
      error instanceof AtomicGuardError &&
      error.message === 'QUOTA_EXHAUSTED'
    )
      throw exhausted(await quota(userId, now, guestUses));
    if (error instanceof MembershipCreditsError)
      throw new AnalysisError(
        error.message,
        '积分不足，无法进行 AI 语句分析',
        403,
        await quota(userId, now, guestUses)
      );
    throw error;
  }
  return { id, result: null };
}

const pending = (userId: string, id: string) =>
  and(
    eq(analysisUsage.id, id),
    eq(analysisUsage.userId, userId),
    eq(analysisUsage.status, 'pending')
  );

export async function complete(userId: string, id: string, result: string) {
  const update = await db()
    .update(analysisUsage)
    .set({ status: 'completed', result, updatedAt: new Date() })
    .where(pending(userId, id));
  if (affectedRows(update) !== 1)
    throw new AnalysisError('REQUEST_FAILED', '解析请求已过期，请重试');
}

export async function refund(userId: string, id: string) {
  const revoke = await planMembershipRevoke(userId, 'analysis', id);
  try {
    await atomic((q) => [
      guard({
        table: analysisUsage,
        column: 'userId',
        where: and(eq(analysisUsage.id, id), eq(analysisUsage.userId, userId)),
        require: eq(analysisUsage.status, 'pending'),
        message: 'ANALYSIS_SETTLED',
      }),
      q
        .update(analysisUsage)
        .set({
          status: 'failed',
          slot: null,
          result: null,
          updatedAt: new Date(),
        })
        .where(pending(userId, id)),
      ...revoke(q),
    ]);
  } catch (error) {
    if (!(error instanceof AtomicGuardError)) throw error;
  }
}
