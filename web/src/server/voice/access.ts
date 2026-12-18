import { and, eq, sql } from 'drizzle-orm';

import { db } from '@/core/db';
import { atomic, AtomicGuardError, guard } from '@/core/db/atomic';
import { credit } from '@/config/db/schema';
import { MEMBERSHIP_CREDIT_COSTS } from '@/config/learning-plans';
import { CreditStatus, planConsume } from '@/modules/credits/service';
import { creditVideoMetadata, type CreditVideo } from '@/lib/credit-video';
import {
  getMembershipCredits,
  MembershipCreditsError,
  VoiceProRequiredError,
} from '@/lib/membership-credits';

const unitCost = MEMBERSHIP_CREDIT_COSTS.voice;
const voiceDescription = 'AI voice chat';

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
  if (membership.plan !== 'pro') throw new VoiceProRequiredError();
  return membership;
}

export async function chargeVoiceCredit(
  userId: string,
  sessionId: string,
  slice: number,
  video: CreditVideo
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
    const plan = await planConsume({
      userId,
      credits: unitCost,
      scene: 'voice',
      description: voiceDescription,
      consumeId: 'voice:' + sessionId,
      metadata: creditVideoMetadata([video]),
      grantId: membership.grantId,
      bonusGrantId: membership.bonusGrantId,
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
  elapsedMs: number
) {
  const seconds = Math.ceil(elapsedMs / 1000);
  const duration = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  await db()
    .update(credit)
    .set({ description: `${voiceDescription} · ${duration}` })
    .where(
      and(voiceEntry(userId, sessionId), eq(credit.status, CreditStatus.ACTIVE))
    );
}
