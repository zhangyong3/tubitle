import { and, eq, gte, inArray, lt, sql } from 'drizzle-orm';

import { db } from '@/core/db';
import { atomic, AtomicGuardError, guard } from '@/core/db/atomic';
import { aiAllowance, credit } from '@/config/db/schema';
import { MEMBERSHIP_CREDIT_COSTS } from '@/config/learning-plans';
import { CreditStatus, planConsume } from '@/modules/credits/service';
import { allowanceState, ensureAllowance } from '@/lib/ai-budget';
import { freeVoiceKey } from '@/lib/ai-trial';
import { creditVideoMetadata, type CreditVideo } from '@/lib/credit-video';
import {
  getMembershipCredits,
  MembershipCreditsError,
} from '@/lib/membership-credits';
import { quotaDayWindow } from '@/lib/quota-timezone';
import {
  FREE_VOICE_LIMIT_MS,
  voiceCreditMs,
  type VoiceMode,
} from '@/lib/voice-protocol';

const unitCost = MEMBERSHIP_CREDIT_COSTS.voice;
const voiceDescription = 'AI voice chat';

function voiceDescriptionFor(mode?: VoiceMode): string {
  if (mode === 'standard') return `${voiceDescription} (Standard)`;
  if (mode === 'live') return `${voiceDescription} (Live)`;
  return voiceDescription;
}

function formatVoiceDuration(elapsedMs: number): string {
  const seconds = Math.max(0, Math.ceil(elapsedMs / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function voiceDescriptionWithDuration(
  elapsedMs: number,
  mode?: VoiceMode
): string {
  return `${voiceDescriptionFor(mode)} · ${formatVoiceDuration(elapsedMs)}`;
}

function voiceEntry(userId: string, sessionId: string) {
  return and(
    eq(credit.id, 'voice:' + sessionId),
    eq(credit.userId, userId),
    eq(credit.transactionScene, 'voice')
  )!;
}

function sameDebit(entry: ReturnType<typeof voiceEntry>, expected: number) {
  return guard({
    table: credit,
    column: 'userId',
    where: entry,
    require: and(
      eq(credit.credits, expected),
      eq(credit.status, CreditStatus.ACTIVE)
    )!,
    message: 'Voice debit changed',
  });
}

type ConsumedGrant = { creditId: string; creditsConsumed: number };

function consumedGrants(detail: string | null | undefined): ConsumedGrant[] {
  return JSON.parse(detail || '[]') as ConsumedGrant[];
}

export async function voiceAccess(userId: string) {
  const membership = await getMembershipCredits(userId);
  return membership;
}

export class FreeVoiceLimitError extends Error {}

export async function freeVoiceUsed(
  userId: string,
  timeZone: string,
  now = new Date()
) {
  const state = await allowanceState(
    freeVoiceKey(userId, quotaDayWindow(now, timeZone).day)
  );
  return state.used >= 1;
}

const reconnectSeconds = 30;
const voiceSessionKey = (userId: string, day: string, sessionId: string) =>
  'voice-reconnect:' + userId + ':' + day + ':' + sessionId;

export async function canResumeFreeVoice(
  userId: string,
  timeZone: string,
  sessionId?: string,
  now = new Date()
) {
  if (!sessionId) return false;
  const state = await allowanceState(
    voiceSessionKey(userId, quotaDayWindow(now, timeZone).day, sessionId)
  );
  const timestamp = Math.floor(+now / 1000);
  return (
    state.used > timestamp &&
    state.reserved > 0 &&
    state.reserved > timestamp - reconnectSeconds
  );
}

export async function holdFreeVoice(
  userId: string,
  timeZone: string,
  now = new Date(),
  sessionId?: string
) {
  const day = quotaDayWindow(now, timeZone);
  const key = freeVoiceKey(userId, day.day);
  const where = eq(aiAllowance.id, key);
  const resumeKey = sessionId
    ? voiceSessionKey(userId, day.day, sessionId)
    : undefined;
  const resumeWhere = resumeKey ? eq(aiAllowance.id, resumeKey) : undefined;
  const timestamp = Math.floor(+now / 1000);
  const expires = timestamp + 30;
  await ensureAllowance(key);
  const previous = resumeKey ? await allowanceState(resumeKey) : null;
  const reconnecting = !!previous?.used;
  const remainingMs = reconnecting
    ? previous!.used * 1000 - +now
    : Math.min(FREE_VOICE_LIMIT_MS, +day.end - +now);
  if (remainingMs <= 0) throw new FreeVoiceLimitError();
  try {
    await atomic((q) =>
      reconnecting && resumeWhere
        ? [
            guard({
              table: aiAllowance,
              column: 'used',
              where: resumeWhere,
              require: sql`${aiAllowance.used} > ${timestamp} and ${aiAllowance.reserved} > 0
          and ${aiAllowance.reserved} > ${timestamp - reconnectSeconds}`,
              message: 'VOICE_DAILY_LIMIT',
            }),
            q.update(aiAllowance).set({ reserved: 0 }).where(resumeWhere),
          ]
        : [
            guard({
              table: aiAllowance,
              column: 'used',
              where,
              require: sql`${aiAllowance.used} = 0 and ${aiAllowance.reserved} <= ${timestamp}`,
              message: 'VOICE_DAILY_LIMIT',
            }),
            q.update(aiAllowance).set({ reserved: expires }).where(where),
          ]
    );
  } catch (error) {
    if (error instanceof AtomicGuardError) throw new FreeVoiceLimitError();
    throw error;
  }
  let active = reconnecting;
  return {
    remainingMs,
    resumeDeadline: reconnecting ? previous!.used * 1000 : +day.end,
    async confirm() {
      if (reconnecting) return;
      const deadline = Math.floor(
        Math.min(+day.end, Date.now() + FREE_VOICE_LIMIT_MS) / 1000
      );
      await atomic((q) => [
        guard({
          table: aiAllowance,
          column: 'used',
          where,
          require: sql`${aiAllowance.used} = 0 and ${aiAllowance.reserved} = ${expires}`,
          message: 'VOICE_DAILY_LIMIT',
        }),
        q.update(aiAllowance).set({ reserved: 0, used: 1 }).where(where),
        resumeKey &&
          q.insert(aiAllowance).values({ id: resumeKey, used: deadline }),
      ]);
      active = true;
    },
    async release(resumable = true) {
      if (active && resumeWhere) {
        await db()
          .update(aiAllowance)
          .set({ reserved: resumable ? Math.floor(Date.now() / 1000) : 0 })
          .where(resumeWhere);
      } else if (!active) {
        await db()
          .update(aiAllowance)
          .set({ reserved: 0 })
          .where(and(where, eq(aiAllowance.reserved, expires)));
      }
    },
  };
}

export async function chargeVoiceCredit(
  userId: string,
  sessionId: string,
  slice: number,
  video: CreditVideo,
  admission?: { plan: 'free' | 'pro'; trialEndsAt: Date | null },
  mode?: VoiceMode
) {
  const entry = voiceEntry(userId, sessionId);
  const amount = slice * unitCost;
  for (let attempt = 0; attempt < 8; attempt++) {
    const [previous] = await db().select().from(credit).where(entry);
    if (previous?.status === CreditStatus.ACTIVE && previous.credits <= -amount)
      return;
    if (previous ? previous.credits !== -amount + unitCost : slice !== 1)
      throw new MembershipCreditsError();

    const membership = await voiceAccess(userId);
    if (
      admission &&
      (membership.plan !== admission.plan ||
        +(membership.trialEndsAt ?? 0) !== +(admission.trialEndsAt ?? 0))
    )
      throw new MembershipCreditsError();
    const sliceDescription = voiceDescriptionWithDuration(
      slice * voiceCreditMs(mode ?? 'live'),
      mode
    );
    const plan = await planConsume({
      userId,
      credits: unitCost,
      scene: 'voice',
      description: sliceDescription,
      consumeId: 'voice:' + sessionId,
      metadata: creditVideoMetadata([video]),
      grantId: membership.grantId,
      bonusGrantId: membership.bonusGrantId,
      extraGrantIds: membership.extraGrantIds,
    });
    if (!plan) {
      const [current] = await db()
        .select({ credits: credit.credits, status: credit.status })
        .from(credit)
        .where(entry);
      if (current?.status === CreditStatus.ACTIVE && current.credits <= -amount)
        return;
      throw new MembershipCreditsError();
    }
    try {
      await atomic((q) =>
        previous
          ? [
              sameDebit(entry, previous.credits),
              ...plan.debitSteps(q),
              q
                .update(credit)
                .set({
                  credits: -amount,
                  description: sliceDescription,
                  consumedDetail: JSON.stringify([
                    ...consumedGrants(previous.consumedDetail),
                    ...consumedGrants(plan.consumedCredit.consumedDetail),
                  ]),
                })
                .where(entry),
            ]
          : plan.steps(q)
      );
      return;
    } catch (error) {
      if (error instanceof AtomicGuardError) continue;
      // Two retries of the same first slice may race on the session's primary key.
      const [current] = await db()
        .select({ credits: credit.credits, status: credit.status })
        .from(credit)
        .where(entry);
      if (current?.status === CreditStatus.ACTIVE && current.credits <= -amount)
        return;
      throw error;
    }
  }
  throw new MembershipCreditsError();
}

export async function revokeVoiceCredit(
  userId: string,
  sessionId: string,
  slice: number
) {
  const entry = voiceEntry(userId, sessionId);
  const expected = -slice * unitCost;
  const [record] = await db().select().from(credit).where(entry);
  if (record?.status !== CreditStatus.ACTIVE || record.credits !== expected)
    return;
  const grants = consumedGrants(record.consumedDetail);
  // A quantum is one integer credit and therefore has exactly one source grant.
  const last = grants.pop();
  if (!last || last.creditsConsumed !== unitCost)
    throw new Error('Voice debit does not match its source grant');
  try {
    await atomic((q) => [
      sameDebit(entry, expected),
      q
        .update(credit)
        .set({
          credits: expected + unitCost,
          consumedDetail: JSON.stringify(grants),
          ...(slice === 1 ? { status: CreditStatus.DELETED } : {}),
        })
        .where(entry),
      q
        .update(credit)
        .set({
          remainingCredits: sql`${credit.remainingCredits} + ${last.creditsConsumed}`,
        })
        .where(eq(credit.id, last.creditId)),
    ]);
  } catch (error) {
    if (
      !(error instanceof AtomicGuardError) ||
      error.message !== 'Voice debit changed'
    )
      throw error;
  }
}

export async function finalizeVoiceCredit(
  userId: string,
  sessionId: string,
  elapsedMs: number,
  mode?: VoiceMode
) {
  await db()
    .update(credit)
    .set({ description: voiceDescriptionWithDuration(elapsedMs, mode) })
    .where(
      and(voiceEntry(userId, sessionId), eq(credit.status, CreditStatus.ACTIVE))
    );
}

export function parseVoiceDurationSeconds(
  description: string | null | undefined
): number {
  const match = description?.match(/ · (\d+):([0-5]\d)$/);
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

export async function getTodayVoiceDurationSeconds(
  userId: string,
  timeZone: string,
  now = new Date()
): Promise<number> {
  const day = quotaDayWindow(now, timeZone);
  const rows = await db()
    .select({ description: credit.description })
    .from(credit)
    .where(
      and(
        eq(credit.userId, userId),
        eq(credit.transactionScene, 'voice'),
        eq(credit.status, CreditStatus.ACTIVE),
        gte(credit.createdAt, day.start),
        lt(credit.createdAt, day.end)
      )
    );
  let total = 0;
  for (const row of rows) total += parseVoiceDurationSeconds(row.description);
  return total;
}

export async function getVoiceDurationTotalsForUsers(
  userIds: string[]
): Promise<Map<string, { standardSeconds: number; liveSeconds: number }>> {
  const totals = new Map<
    string,
    { standardSeconds: number; liveSeconds: number }
  >();
  if (!userIds.length) return totals;
  const rows = await db()
    .select({ userId: credit.userId, description: credit.description })
    .from(credit)
    .where(
      and(
        inArray(credit.userId, userIds),
        eq(credit.transactionScene, 'voice'),
        eq(credit.status, CreditStatus.ACTIVE)
      )
    );
  for (const row of rows) {
    const seconds = parseVoiceDurationSeconds(row.description);
    if (!seconds) continue;
    const entry = totals.get(row.userId) ?? {
      standardSeconds: 0,
      liveSeconds: 0,
    };
    if (row.description?.includes('(Standard)')) {
      entry.standardSeconds += seconds;
    } else {
      entry.liveSeconds += seconds;
    }
    totals.set(row.userId, entry);
  }
  return totals;
}
