import { AsyncLocalStorage } from 'node:async_hooks';
import { and, eq, sql } from 'drizzle-orm';

import { affectedRows, db } from '@/core/db';
import { atomic, AtomicGuardError, guard } from '@/core/db/atomic';
import { allowanceValue, type AiBudgetKey } from '@/config/ai-allowances';
import { aiAllowance, config } from '@/config/db/schema';
import { analysisDay } from '@/config/learning-plans';

export const budgetScope = new AsyncLocalStorage<AiBudgetKey>();
export class AiBudgetError extends Error {
  constructor() {
    super('AI_BUDGET_EXHAUSTED');
  }
}

export async function ensureAllowance(id: string) {
  const insert = db().insert(aiAllowance).values({ id });
  if (typeof insert.onConflictDoNothing === 'function') {
    await insert.onConflictDoNothing({ target: aiAllowance.id });
  } else {
    await insert.onDuplicateKeyUpdate({ set: { id: sql`${aiAllowance.id}` } });
  }
}

export async function allowanceState(id: string) {
  const [row] = await db()
    .select()
    .from(aiAllowance)
    .where(eq(aiAllowance.id, id));
  return row ?? { used: 0, reserved: 0 };
}

export async function consumeOnce(id: string, used = 1): Promise<boolean> {
  const insert = db().insert(aiAllowance).values({ id, used, reserved: 0 });
  if (typeof insert.onConflictDoNothing === 'function') {
    const result = await insert.onConflictDoNothing({ target: aiAllowance.id });
    return affectedRows(result) === 1;
  }
  try {
    await insert;
    return true;
  } catch (error: any) {
    if (error?.code === 'ER_DUP_ENTRY' || error?.errno === 1062) return false;
    throw error;
  }
}

export async function acquireVoiceSlot(
  userId: string,
  maxConcurrent = 2,
  ttlSeconds = 930
): Promise<{ release: () => Promise<void> } | null> {
  const nowSec = Math.floor(Date.now() / 1000);
  const expires = nowSec + ttlSeconds;
  for (let slot = 0; slot < maxConcurrent; slot++) {
    const key = `voice-active:${userId}:${slot}`;
    const where = eq(aiAllowance.id, key);
    await ensureAllowance(key);
    try {
      await atomic((q) => [
        guard({
          table: aiAllowance,
          column: 'reserved',
          where,
          require: sql`${aiAllowance.reserved} <= ${nowSec}`,
          message: 'VOICE_CONCURRENCY_LIMIT',
        }),
        q.update(aiAllowance).set({ reserved: expires }).where(where),
      ]);
      return {
        async release() {
          await db()
            .update(aiAllowance)
            .set({ reserved: 0 })
            .where(and(where, eq(aiAllowance.reserved, expires)));
        },
      };
    } catch (error) {
      if (error instanceof AtomicGuardError) continue;
      throw error;
    }
  }
  return null;
}

export async function reserveAiBudget(
  key: AiBudgetKey,
  micros: number,
  now = new Date()
) {
  if (!Number.isSafeInteger(micros) || micros <= 0) throw new AiBudgetError();
  const id = key + ':' + analysisDay(now);
  const where = eq(aiAllowance.id, id);
  const [setting] = await db()
    .select({ value: config.value })
    .from(config)
    .where(eq(config.name, key));
  const limit = allowanceValue(key, setting?.value ?? undefined);
  if (micros > limit) throw new AiBudgetError();
  await ensureAllowance(id);
  try {
    await atomic((q) => [
      guard({
        table: aiAllowance,
        column: 'used',
        where,
        require: sql`${aiAllowance.used} + ${aiAllowance.reserved} + ${micros} <= ${limit}`,
        message: 'AI_BUDGET_EXHAUSTED',
      }),
      q
        .update(aiAllowance)
        .set({ reserved: sql`${aiAllowance.reserved} + ${micros}` })
        .where(where),
    ]);
  } catch (error) {
    if (error instanceof AtomicGuardError) throw new AiBudgetError();
    throw error;
  }
  let settled = false;
  return async (actual?: number) => {
    if (settled) return;
    settled = true;
    const cost = actual === undefined ? micros : Math.max(0, Math.ceil(actual));
    await db()
      .update(aiAllowance)
      .set({
        used: sql`${aiAllowance.used} + ${cost}`,
        reserved: sql`${aiAllowance.reserved} - ${micros}`,
      })
      .where(where);
  };
}

export async function reserveTextBudget(
  base: string,
  model: string,
  messages: unknown,
  maxOutputTokens: number
) {
  const key = budgetScope.getStore();
  if (!key) return;
  const url = new URL(base);
  if (
    url.origin !== 'https://api.deepseek.com' ||
    !['deepseek-flash', 'deepseek-v4-flash'].includes(model)
  )
    throw new AiBudgetError();
  // UTF-8 byte count bounds byte-level tokenization. Include message framing.
  const maxInputTokens =
    new TextEncoder().encode(JSON.stringify(messages)).length + 256;
  const settle = await reserveAiBudget(
    key,
    Math.ceil(maxInputTokens * 0.3 + maxOutputTokens * 1.2)
  );
  return async (usage?: unknown) => {
    const raw = usage as
      { prompt_tokens?: number; completion_tokens?: number } | undefined;
    await settle(
      Number.isSafeInteger(raw?.prompt_tokens) &&
        raw!.prompt_tokens! >= 0 &&
        Number.isSafeInteger(raw?.completion_tokens) &&
        raw!.completion_tokens! >= 0
        ? raw!.prompt_tokens! * 0.3 + raw!.completion_tokens! * 1.2
        : undefined
    );
  };
}
