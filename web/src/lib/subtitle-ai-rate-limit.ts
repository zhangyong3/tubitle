import { createHash } from 'node:crypto';
import { and, eq, like, lt, sql } from 'drizzle-orm';

import { affectedRows, db } from '@/core/db';
import { translationQuota } from '@/config/db/schema';
import { analysisDay } from '@/config/learning-plans';

export class SubtitleAiRateError extends Error {
  constructor(public retryAfterSeconds: number) {
    super('AI 字幕翻译请求过于频繁，请稍后重试');
  }
}
const limits = { all: 120, start: 6 } as const;
// SQL counters survive process restarts and are shared across Cloudflare isolates.
// Requests (including duplicates and failed submissions) consume a slot; status polling has its own budget.
export async function consumeSubtitleApiRate(
  userId: string,
  category: keyof typeof limits,
  now = Date.now()
) {
  const minute = Math.floor(now / 60_000);
  const id =
    'ai-subtitle-rate:' +
    createHash('sha256')
      .update(JSON.stringify([userId, category, minute]))
      .digest('hex');
  const insert = db()
    .insert(translationQuota)
    // Match the legacy quota cleanup's day boundary, preserving active buckets.
    .values({ id, day: analysisDay(new Date(now)), used: 0 });
  if (typeof insert.onConflictDoNothing === 'function')
    await insert.onConflictDoNothing();
  else
    await insert.onDuplicateKeyUpdate({
      set: { id: sql`${translationQuota.id}` },
    });
  const changed = await db()
    .update(translationQuota)
    .set({ used: sql`${translationQuota.used} + 1` })
    .where(
      and(
        eq(translationQuota.id, id),
        lt(translationQuota.used, limits[category])
      )
    );
  const rows = affectedRows(changed);
  if (rows === undefined)
    throw new Error('Could not verify subtitle rate limit');
  if (rows !== 1)
    throw new SubtitleAiRateError(
      Math.max(1, Math.ceil(((minute + 1) * 60_000 - now) / 1000))
    );
}
const PRUNE_INTERVAL_MS = 3600_000;
let lastPrunedAt = 0;

export async function pruneSubtitleApiRates(now = new Date()): Promise<boolean> {
  const ts = now.getTime();
  if (
    lastPrunedAt > 0 &&
    ts >= lastPrunedAt &&
    ts - lastPrunedAt < PRUNE_INTERVAL_MS
  )
    return false;
  await db()
    .delete(translationQuota)
    .where(
      and(
        like(translationQuota.id, 'ai-subtitle-rate:%'),
        lt(translationQuota.day, analysisDay(now))
      )
    );
  lastPrunedAt = ts;
  return true;
}
