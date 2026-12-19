import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { and, count, eq, gte, isNotNull, isNull, lt, sql } from 'drizzle-orm';

import { db } from '@/core/db';
import { atomic, AtomicGuardError, guard } from '@/core/db/atomic';
import { AUTH_SECRET_PLACEHOLDER, envConfigs } from '@/config';
import { aiAllowance, aiGuestAnalysis } from '@/config/db/schema';
import { analysisDay, analysisResetAt } from '@/config/learning-plans';
import { AnalysisError } from '@/modules/analysis/service';
import { ensureAllowance } from '@/lib/ai-budget';
import { quotaDayWindow } from '@/lib/quota-timezone';
import { userQuotaTimeZone } from '@/lib/user-quota-timezone';

const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const signature = (id: string) =>
  createHmac('sha256', envConfigs.auth_secret)
    .update('tubitle-analysis-guest-v1:' + id)
    .digest();

export function guestAnalysisId(request: Request) {
  if (
    !envConfigs.auth_secret ||
    envConfigs.auth_secret === AUTH_SECRET_PLACEHOLDER
  )
    return;
  const token = request.headers.get('x-tubitle-analysis-guest') ?? '';
  if (!/^[\da-f-]{36}\.[\da-f]{64}$/.test(token)) return;
  const [id, signed] = token.split('.');
  return timingSafeEqual(Buffer.from(signed, 'hex'), signature(id))
    ? id
    : undefined;
}

export async function issueGuestAnalysisToken(request: Request) {
  if (
    !envConfigs.auth_secret ||
    envConfigs.auth_secret === AUTH_SECRET_PLACEHOLDER
  )
    throw new Error('Guest analysis signing key unavailable');
  const now = new Date();
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const id = 'guest-issue:' + now.toISOString().slice(0, 16) + ':' + digest(ip);
  const where = eq(aiAllowance.id, id);
  await ensureAllowance(id);
  try {
    await atomic((q) => [
      guard({
        table: aiAllowance,
        column: 'used',
        where,
        require: sql`${aiAllowance.used} < ${ip === 'unknown' ? 120 : 20}`,
        message: 'GUEST_ISSUE_LIMIT',
      }),
      q
        .update(aiAllowance)
        .set({ used: sql`${aiAllowance.used} + 1` })
        .where(where),
    ]);
  } catch (error) {
    if (error instanceof AtomicGuardError)
      throw new AnalysisError(
        'GUEST_ISSUE_LIMIT',
        '试用暂不可用，请稍后重试',
        429
      );
    throw error;
  }
  const guest = crypto.randomUUID();
  return guest + '.' + signature(guest).toString('hex');
}

const guestDay = (guest: string, day: string) =>
  and(eq(aiGuestAnalysis.guest, guest), eq(aiGuestAnalysis.day, day));

export async function guestCompleted(
  userId: string,
  guest?: string,
  now = new Date()
) {
  const window = quotaDayWindow(now, await userQuotaTimeZone(userId));
  const key = 'guest-linked:' + userId + ':' + window.day;
  const where = eq(aiAllowance.id, key);
  if (guest) {
    const [row] = await db()
      .select({ used: count() })
      .from(aiGuestAnalysis)
      .where(
        and(
          eq(aiGuestAnalysis.guest, guest),
          isNotNull(aiGuestAnalysis.result),
          gte(aiGuestAnalysis.createdAt, Math.floor(+window.start / 1000)),
          lt(aiGuestAnalysis.createdAt, Math.floor(+window.end / 1000))
        )
      );
    if (row.used > 0) {
      await ensureAllowance(key);
      await db()
        .update(aiAllowance)
        .set({ used: row.used })
        .where(and(where, lt(aiAllowance.used, row.used)));
    }
  }
  const [linked] = await db()
    .select({ used: aiAllowance.used })
    .from(aiAllowance)
    .where(where);
  return linked?.used ?? 0;
}

async function clearFailedGuestReservations(guest: string, now: Date) {
  await db()
    .delete(aiGuestAnalysis)
    .where(
      and(
        eq(aiGuestAnalysis.guest, guest),
        isNull(aiGuestAnalysis.result),
        lt(aiGuestAnalysis.createdAt, Math.floor(+now / 1000) - 180)
      )
    );
}

export async function purgeOldGuestAnalyses(now = new Date()) {
  await db()
    .delete(aiGuestAnalysis)
    .where(lt(aiGuestAnalysis.createdAt, Math.floor(+now / 1000) - 172_800));
}

export async function guestQuota(guest: string, now = new Date()) {
  await clearFailedGuestReservations(guest, now);
  const [row] = await db()
    .select({ used: count() })
    .from(aiGuestAnalysis)
    .where(guestDay(guest, analysisDay(now)));
  const used = Number(row.used);
  return {
    plan: 'guest',
    limit: 2,
    used,
    remaining: Math.max(0, 2 - used),
    resetsAt: analysisResetAt(now),
  };
}

export async function reserveGuestAnalysis(
  guest: string,
  requestId: string,
  sentence: string,
  language: string
) {
  const now = new Date();
  const day = analysisDay(now);
  await clearFailedGuestReservations(guest, now);
  const id = digest(guest + ':' + requestId);
  const inputHash = digest(JSON.stringify([language, sentence]));
  const existing = async () => {
    const [row] = await db()
      .select()
      .from(aiGuestAnalysis)
      .where(eq(aiGuestAnalysis.id, id));
    if (!row) return;
    if (row.day !== day || row.inputHash !== inputHash)
      throw new AnalysisError('REQUEST_MISMATCH', '请求已失效，请重新发起解析');
    if (!row.result)
      throw new AnalysisError('ANALYSIS_IN_PROGRESS', '解析正在进行，请稍候');
    return { id, result: row.result };
  };
  const prior = await existing();
  if (prior) return prior;
  const lock = 'guest-analysis:' + day + ':' + guest;
  await ensureAllowance(lock);
  try {
    await atomic((q) => [
      guard({
        table: aiAllowance,
        column: 'used',
        where: eq(aiAllowance.id, lock),
        require: sql`(select count(*) from ${aiGuestAnalysis} where ${guestDay(guest, day)}) < 2`,
        message: 'GUEST_QUOTA_EXHAUSTED',
      }),
      q
        .insert(aiGuestAnalysis)
        .values({
          id,
          guest,
          day,
          inputHash,
          createdAt: Math.floor(+now / 1000),
        }),
    ]);
  } catch (error) {
    const replay = await existing();
    if (replay) return replay;
    if (error instanceof AtomicGuardError)
      throw new AnalysisError(
        'GUEST_QUOTA_EXHAUSTED',
        '今日匿名分析已用完，登录后可继续使用',
        429,
        await guestQuota(guest)
      );
    throw error;
  }
  return { id, result: null };
}

export async function completeGuestAnalysis(id: string, result: string) {
  await db()
    .update(aiGuestAnalysis)
    .set({ result })
    .where(eq(aiGuestAnalysis.id, id));
}

export async function refundGuestAnalysis(id: string) {
  await db()
    .delete(aiGuestAnalysis)
    .where(and(eq(aiGuestAnalysis.id, id), isNull(aiGuestAnalysis.result)));
}
