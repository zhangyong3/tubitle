import { randomBytes } from 'crypto';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';

import { db } from '@/core/db';
import { atomic, AtomicGuardError, guard } from '@/core/db/atomic';
import {
  aiProTrial,
  betaRedemption,
  credit,
  inviteCode,
  subscription,
  user,
  userInvite,
} from '@/config/db/schema';
import { getUuid } from '@/lib/hash';
import { activeProSubscriptionConditions } from '@/lib/learning-plan';

// ─── Admin: Create invite codes ──────────────────────────────────────────────

export async function createInviteCode(params: {
  code?: string;
  maxUses?: number;
  trialDays?: number;
  note?: string;
  createdBy?: string;
  expiresAt?: Date | null;
}) {
  const id = getUuid();
  const code = params.code || generateCode();
  const [row] = await db()
    .insert(inviteCode)
    .values({
      id,
      code,
      maxUses: params.maxUses ?? 1,
      trialDays: params.trialDays ?? 15,
      note: params.note || '',
      createdBy: params.createdBy || null,
      expiresAt: params.expiresAt || null,
    })
    .returning();
  return row;
}

export async function createInviteCodesBatch(params: {
  count: number;
  maxUses?: number;
  trialDays?: number;
  note?: string;
  createdBy?: string;
  expiresAt?: Date | null;
}) {
  const codes = [];
  for (let i = 0; i < params.count; i++) {
    const row = await createInviteCode({
      maxUses: params.maxUses,
      trialDays: params.trialDays,
      note: params.note,
      createdBy: params.createdBy,
      expiresAt: params.expiresAt,
    });
    codes.push(row);
  }
  return codes;
}

export async function createBetaCodes(params: {
  count: number;
  maxUses: number;
  trialDays: number;
  bonusCredits: number;
  note: string;
  createdBy: string;
  expiresAt: Date;
}) {
  const { count, ...values } = params;
  const createdAt = new Date();
  const codes = Array.from({ length: count }, () => ({
    ...values,
    id: getUuid(),
    code: generateCode(),
    purpose: 'beta' as const,
    usedCount: 0,
    disabledAt: null,
    createdAt,
  }));
  // Keep every insert under D1's 100 bound parameters per statement.
  const chunks: (typeof codes)[] = [];
  for (let offset = 0; offset < codes.length; offset += 8)
    chunks.push(codes.slice(offset, offset + 8));
  await atomic((q) =>
    chunks.map((chunk) => q.insert(inviteCode).values(chunk))
  );
  return codes;
}

export async function listInviteCodes() {
  return db().select().from(inviteCode).orderBy(inviteCode.createdAt);
}

export async function deleteInviteCode(id: string) {
  await db()
    .update(inviteCode)
    .set({ disabledAt: new Date() })
    .where(
      and(
        eq(inviteCode.id, id),
        eq(inviteCode.purpose, 'beta'),
        isNull(inviteCode.disabledAt)
      )
    );
  await db()
    .delete(inviteCode)
    .where(and(eq(inviteCode.id, id), eq(inviteCode.purpose, 'registration')));
}

// ─── Validate & redeem invite code ───────────────────────────────────────────

export async function validateInviteCode(code: string): Promise<{
  valid: boolean;
  error?: string;
  inviteCodeId?: string;
  trialDays?: number;
}> {
  const [row] = await db()
    .select()
    .from(inviteCode)
    .where(
      and(eq(inviteCode.code, code), eq(inviteCode.purpose, 'registration'))
    )
    .limit(1);

  if (!row) {
    return { valid: false, error: 'Invalid invite code' };
  }

  if (row.expiresAt && row.expiresAt < new Date()) {
    return { valid: false, error: 'Invite code has expired' };
  }

  if (row.usedCount >= row.maxUses) {
    return { valid: false, error: 'Invite code has been fully used' };
  }

  return { valid: true, inviteCodeId: row.id, trialDays: row.trialDays };
}

/**
 * Atomically redeem an invite code for a user.
 *
 * The use is claimed in one guarded atomic write so that concurrent requests
 * can't over-redeem (usedCount > maxUses). If the user has already redeemed any
 * code, returns the existing trialEndsAt unchanged.
 */
export async function redeemInviteCode(params: {
  userId: string;
  code: string;
}): Promise<{
  ok: boolean;
  error?: string;
  trialEndsAt?: Date;
}> {
  for (let attempt = 0; attempt < 2; attempt++) {
    // 1. Idempotency: user already has an invite record → return it
    const [existing] = await db()
      .select()
      .from(userInvite)
      .where(eq(userInvite.userId, params.userId))
      .limit(1);
    if (existing) {
      return { ok: true, trialEndsAt: existing.trialEndsAt };
    }

    // 2. Validate the code (fast path; the guard below re-checks atomically)
    const [row] = await db()
      .select()
      .from(inviteCode)
      .where(
        and(
          eq(inviteCode.code, params.code),
          eq(inviteCode.purpose, 'registration')
        )
      )
      .limit(1);
    if (!row) {
      return { ok: false, error: 'Invalid invite code' };
    }
    if (row.expiresAt && row.expiresAt < new Date()) {
      return { ok: false, error: 'Invite code has expired' };
    }
    if (row.usedCount >= row.maxUses) {
      return { ok: false, error: 'Invite code has been fully used' };
    }

    // 3. Insert user_invite and bump usedCount atomically (D1-safe), only if
    //    the code still has a use left and this user hasn't redeemed one.
    const now = new Date();
    const trialEndsAt = new Date(
      now.getTime() + row.trialDays * 24 * 60 * 60 * 1000
    );
    try {
      await atomic((q) => [
        guard({
          table: inviteCode,
          column: 'code',
          where: eq(inviteCode.id, row.id),
          require: sql`${inviteCode.usedCount} < ${inviteCode.maxUses} and not exists (select 1 from ${userInvite} where ${userInvite.userId} = ${params.userId})`,
          message: 'Invite code has been fully used',
        }),
        q.insert(userInvite).values({
          id: getUuid(),
          userId: params.userId,
          inviteCodeId: row.id,
          activatedAt: now,
          trialEndsAt,
        }),
        q
          .update(inviteCode)
          .set({ usedCount: sql`${inviteCode.usedCount} + 1` })
          .where(eq(inviteCode.id, row.id)),
      ]);
      return { ok: true, trialEndsAt };
    } catch (error) {
      // Lost a race: re-read (the user may now have an invite, or the code
      // may be used up) and answer from the fresh state.
      if (!(error instanceof AtomicGuardError)) throw error;
    }
  }
  return { ok: false, error: 'Invite code has been fully used' };
}

const betaCodeErrors = [
  'INVALID_BETA_CODE',
  'BETA_CODE_EXPIRED',
  'BETA_CODE_EXHAUSTED',
  'BETA_ALREADY_REDEEMED',
  'BETA_ACTIVE_PRO',
] as const;
type BetaCodeError = (typeof betaCodeErrors)[number];

export async function redeemBetaCode(userId: string, code: string) {
  const failure = (error: BetaCodeError) => ({ ok: false as const, error });
  const [account] = await db()
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(and(eq(user.id, userId), eq(user.type, 'user')));
  if (!account) return failure('INVALID_BETA_CODE');
  const [row] = await db()
    .select()
    .from(inviteCode)
    .where(
      and(
        eq(inviteCode.code, code.trim().toUpperCase()),
        eq(inviteCode.purpose, 'beta')
      )
    )
    .limit(1);
  if (!row) return failure('INVALID_BETA_CODE');

  const existing = async () => {
    const [redemption] = await db()
      .select()
      .from(betaRedemption)
      .where(eq(betaRedemption.userId, account.id));
    if (!redemption) return null;
    return redemption.inviteCodeId === row.id
      ? {
          ok: true as const,
          proEndsAt: redemption.proEndsAt,
          bonusCredits: redemption.bonusCredits,
        }
      : failure('BETA_ALREADY_REDEEMED');
  };
  const previous = await existing();
  if (previous) return previous;
  const now = new Date(Math.floor(Date.now() / 1000) * 1000);
  if (row.disabledAt) return failure('INVALID_BETA_CODE');
  if (!row.expiresAt || +row.expiresAt <= +now)
    return failure('BETA_CODE_EXPIRED');
  if (row.usedCount >= row.maxUses) return failure('BETA_CODE_EXHAUSTED');

  const proEndsAt = new Date(+now + row.trialDays * 86_400_000);
  const grantId = getUuid();
  try {
    await atomic((q) => [
      // Serialize same-account redemptions even when the codes differ.
      guard({
        table: user,
        column: 'id',
        where: eq(user.id, account.id),
        require: sql`1 = 1`,
        message: 'BETA_ALREADY_REDEEMED',
      }),
      guard({
        table: user,
        column: 'name',
        where: eq(user.id, account.id),
        require: sql`not exists (select 1 from ${subscription} where ${activeProSubscriptionConditions(account.id, now)})
          and not exists (select 1 from ${aiProTrial} where ${eq(aiProTrial.userId, account.id)})`,
        message: 'BETA_ACTIVE_PRO',
      }),
      guard({
        table: inviteCode,
        column: 'code',
        where: eq(inviteCode.id, row.id),
        require: and(
          isNull(inviteCode.disabledAt),
          gt(inviteCode.expiresAt, now)
        )!,
        message: 'BETA_CODE_EXPIRED',
      }),
      guard({
        table: inviteCode,
        column: 'usedCount',
        where: eq(inviteCode.id, row.id),
        require: sql`${inviteCode.usedCount} < ${inviteCode.maxUses}`,
        message: 'BETA_CODE_EXHAUSTED',
      }),
      q.insert(betaRedemption).values({
        userId: account.id,
        inviteCodeId: row.id,
        grantId,
        bonusCredits: row.bonusCredits,
        redeemedAt: now,
        proEndsAt,
      }),
      q
        .update(inviteCode)
        .set({ usedCount: sql`${inviteCode.usedCount} + 1` })
        .where(eq(inviteCode.id, row.id)),
      row.bonusCredits > 0 &&
        q.insert(credit).values({
          id: grantId,
          transactionNo: grantId,
          userId: account.id,
          userEmail: account.email,
          transactionType: 'grant',
          transactionScene: 'beta_reward',
          status: 'active',
          credits: row.bonusCredits,
          remainingCredits: row.bonusCredits,
          description: 'Beta code reward',
          expiresAt: proEndsAt,
          createdAt: now,
        }),
    ]);
  } catch (error) {
    const replay = await existing();
    if (replay) return replay;
    if (
      error instanceof AtomicGuardError &&
      betaCodeErrors.includes(error.message as BetaCodeError)
    )
      return failure(error.message as BetaCodeError);
    throw error;
  }
  return { ok: true as const, proEndsAt, bonusCredits: row.bonusCredits };
}

// ─── User status ─────────────────────────────────────────────────────────────

export type UserPlan = 'none' | 'trial' | 'expired' | 'member';

export async function getUserPlan(userId: string): Promise<{
  plan: UserPlan;
  trialEndsAt?: Date;
}> {
  // 1. Check active subscription first (paid member)
  const [activeSub] = await db()
    .select()
    .from(subscription)
    .where(
      and(eq(subscription.userId, userId), eq(subscription.status, 'active'))
    )
    .limit(1);

  if (activeSub) {
    return { plan: 'member' };
  }

  // 2. Check invite/trial status
  const [invite] = await db()
    .select()
    .from(userInvite)
    .where(eq(userInvite.userId, userId))
    .limit(1);

  if (!invite) {
    return { plan: 'none' };
  }

  const now = new Date();
  if (invite.trialEndsAt > now) {
    return { plan: 'trial', trialEndsAt: invite.trialEndsAt };
  }

  return { plan: 'expired', trialEndsAt: invite.trialEndsAt };
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function generateCode(): string {
  // 12 chars from a 32-symbol alphabet → 60 bits entropy.
  // Sampled from CSPRNG, with rejection sampling to avoid modulo bias.
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const out: string[] = [];
  while (out.length < 12) {
    const buf = randomBytes(16);
    for (let i = 0; i < buf.length && out.length < 12; i++) {
      const b = buf[i];
      // 8 bits → only use values < 256-256%32 = 256 (exactly divisible), no bias
      if (b < 256 - (256 % chars.length)) {
        out.push(chars[b % chars.length]);
      }
    }
  }
  return out.join('');
}
