import { createHash } from 'node:crypto';
import { and, count, desc, eq, inArray, lte, or, sql } from 'drizzle-orm';

import { envConfigs } from '@/config';
import { affectedRows, db } from '@/core/db';
import { atomic, AtomicGuardError, guard } from '@/core/db/atomic';
import {
  subtitleTranslationAccess as access,
  subtitleTranslation as jobs,
  user,
} from '@/config/db/schema';
import { getUuid } from '@/lib/hash';
import {
  getMembershipCredits,
  MembershipCreditsError,
  planMembershipRevoke,
  withMembershipCharge,
} from '@/lib/membership-credits';
import {
  SUBTITLE_AI_VERSION,
  subtitleCredits,
  subtitleTargetMismatch,
  type AiSubtitleInput,
  type AiSubtitleResult,
} from '@/lib/subtitle-ai';
import { pruneSubtitleApiRates } from '@/lib/subtitle-ai-rate-limit';

export const MAX_SUBTITLE_REPAIR_ATTEMPTS = 1;
type StoredSubtitleInput = AiSubtitleInput & {
  repairAttempts?: number;
};

export class SubtitleAiError extends Error {
  constructor(
    message: string,
    public status = 409
  ) {
    super(message);
  }
}
const digest = (parts: unknown[]) =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex');
export const translationIdentity = (input: AiSubtitleInput, model: string) =>
  digest([
    SUBTITLE_AI_VERSION,
    model,
    {
      videoId: input.videoId,
      source: input.source,
      target: input.target,
      cues: input.cues,
    },
  ]);
const accessId = (userId: string, id: string) => digest([userId, id]);
export async function readJob(id: string) {
  return (await db().select().from(jobs).where(eq(jobs.id, id)).limit(1))[0];
}
async function readAccess(userId: string, id: string) {
  return (
    await db()
      .select()
      .from(access)
      .where(eq(access.id, accessId(userId, id)))
      .limit(1)
  )[0];
}
// Both pollers and maintenance can repair a crash between job settlement and ledger settlement.
export async function reconcile(id: string) {
  await db()
    .update(jobs)
    .set({
      status: 'failed',
      leaseToken: null,
      leaseUntil: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(jobs.id, id),
        inArray(jobs.status, ['queued', 'running']),
        lte(jobs.createdAt, new Date(Date.now() - 2 * 3600_000))
      )
    );
  const job = await readJob(id);
  if (!job || !['completed', 'failed'].includes(job.status)) return;
  if (job.status === 'completed') {
    const input = JSON.parse(job.input) as StoredSubtitleInput;
    if (subtitleTargetMismatch(JSON.parse(job.result), input.target)) {
      const repairAttempts = input.repairAttempts ?? 0;
      const now = new Date();
      if (repairAttempts < MAX_SUBTITLE_REPAIR_ATTEMPTS) {
        // Repair the shared result in place at most once. Existing paid access
        // keeps its original charge, so correcting a bad translation never
        // charges again. Never reset createdAt so the 2h timeout still bounds
        // runaway jobs.
        try {
          const nextInput = JSON.stringify({
            ...input,
            repairAttempts: repairAttempts + 1,
          });
          await atomic((q) => [
            guard({
              table: jobs,
              column: 'status',
              where: eq(jobs.id, id),
              require: and(
                eq(jobs.status, 'completed'),
                eq(jobs.result, job.result)
              )!,
              message: 'SUBTITLE_CACHE_CHANGED',
            }),
            q
              .update(jobs)
              .set({
                status: 'queued',
                input: nextInput,
                progress: 0,
                result: '[]',
                leaseToken: null,
                leaseUntil: null,
                retryAt: now,
                updatedAt: now,
              })
              .where(eq(jobs.id, id)),
            q
              .update(access)
              .set({ status: 'pending' })
              .where(
                and(eq(access.translationId, id), eq(access.status, 'completed'))
              ),
          ]);
        } catch (error) {
          if (
            !(error instanceof AtomicGuardError) ||
            error.message !== 'SUBTITLE_CACHE_CHANGED'
          )
            throw error;
        }
        return;
      }
      // Repair budget exhausted: fail the job so pending accesses settle/refund
      // cleanly without touching already-completed accesses.
      try {
        await atomic((q) => [
          guard({
            table: jobs,
            column: 'status',
            where: eq(jobs.id, id),
            require: and(
              eq(jobs.status, 'completed'),
              eq(jobs.result, job.result)
            )!,
            message: 'SUBTITLE_CACHE_CHANGED',
          }),
          q
            .update(jobs)
            .set({
              status: 'failed',
              leaseToken: null,
              leaseUntil: null,
              updatedAt: now,
            })
            .where(eq(jobs.id, id)),
        ]);
      } catch (error) {
        if (
          !(error instanceof AtomicGuardError) ||
          error.message !== 'SUBTITLE_CACHE_CHANGED'
        )
          throw error;
        return;
      }
    } else {
      await db()
        .update(access)
        .set({ status: 'completed' })
        .where(and(eq(access.translationId, id), eq(access.status, 'pending')));
      return;
    }
  }
  const pending = await db()
    .select()
    .from(access)
    .where(and(eq(access.translationId, id), eq(access.status, 'pending')));
  for (const row of pending) {
    const where = and(
      eq(access.id, row.id),
      eq(access.chargeId, row.chargeId),
      eq(access.status, 'pending')
    );
    const revoke = await planMembershipRevoke(
      row.userId,
      'subtitle',
      row.chargeId
    );
    try {
      await atomic((q) => [
        guard({
          table: user,
          column: 'id',
          where: eq(user.id, row.userId),
          require: sql`exists(select 1 from ${access} where ${where}) and exists(select 1 from ${jobs} where ${jobs.id} = ${id} and ${jobs.status} = 'failed')`,
          message: 'SUBTITLE_ALREADY_SETTLED',
        }),
        q.update(access).set({ status: 'refunded' }).where(where),
        ...revoke(q),
      ]);
    } catch (error) {
      if (
        !(error instanceof AtomicGuardError) ||
        error.message !== 'SUBTITLE_ALREADY_SETTLED'
      )
        throw error;
    }
  }
}
export async function result(
  userId: string,
  id: string
): Promise<AiSubtitleResult | null> {
  // Never expose shared results without this account's own paid entitlement.
  if (!(await readAccess(userId, id))) return null;
  await reconcile(id);
  const [job, owner] = await Promise.all([readJob(id), readAccess(userId, id)]);
  if (!job || !owner) return null;
  const input = JSON.parse(job.input) as AiSubtitleInput;
  return {
    id,
    target: input.target,
    status:
      owner.status === 'refunded'
        ? 'failed'
        : (job.status as AiSubtitleResult['status']),
    progress: job.progress,
    total: input.cues.length,
    credits: owner.credits,
    ...(owner.status !== 'refunded' && job.status === 'completed'
      ? { translations: JSON.parse(job.result) }
      : {}),
  };
}

export async function completedVideoTranslation(
  userId: string,
  videoId: string,
  target: string
) {
  // The original input is already stored with historical jobs.
  const matchesInput = (field: 'videoId' | 'target', value: string) => {
    const path = '$.' + field;
    if (envConfigs.database_provider === 'postgresql')
      return sql`(${jobs.input}::jsonb ->> ${field}::text) = ${value}`;
    if (envConfigs.database_provider === 'mysql')
      return sql`json_unquote(json_extract(${jobs.input}, ${path})) = ${value}`;
    return sql`json_extract(${jobs.input}, ${path}) = ${value}`;
  };
  const results = await db()
    .select({ id: jobs.id, input: jobs.input, result: jobs.result })
    .from(access)
    .innerJoin(jobs, eq(access.translationId, jobs.id))
    .where(and(
      eq(access.userId, userId),
      eq(access.status, 'completed'),
      eq(jobs.status, 'completed'),
      matchesInput('videoId', videoId),
      matchesInput('target', target)
    ))
    .orderBy(desc(access.createdAt), desc(jobs.updatedAt), desc(jobs.id))
    .limit(20);
  for (const row of results) {
    const input = JSON.parse(row.input) as AiSubtitleInput;
    const translations = JSON.parse(row.result) as string[];
    if (input.videoId !== videoId || input.target !== target ||
        !Array.isArray(input.cues) || !input.cues.length ||
        !Array.isArray(translations) || translations.length !== input.cues.length ||
        translations.some((text) => typeof text !== 'string' || !text.trim()) ||
        subtitleTargetMismatch(translations, target)) continue;
    return { id: row.id, source: input.source, target: input.target, cues: input.cues, translations };
  }
  return null;
}
export async function submit(
  userId: string,
  input: AiSubtitleInput,
  model: string
) {
  const id = translationIdentity(input, model);
  await reconcile(id);
  let owner = await readAccess(userId, id);
  if (owner && owner.status !== 'refunded')
    return { task: (await result(userId, id))!, accepted: false };
  const membership = await getMembershipCredits(userId);
  const trialUserId = membership.trialEndsAt ? userId : null;
  if (membership.balance < subtitleCredits(input.cues))
    throw new MembershipCreditsError();
  const [pending] = await db()
    .select({ used: count() })
    .from(access)
    .where(and(eq(access.userId, userId), eq(access.status, 'pending')));
  if (Number(pending.used) >= 3)
    throw new SubtitleAiError('最多同时翻译 3 个视频，请等待任务完成');
  const now = new Date();
  let job = await readJob(id);
  if (!job) {
    const insert = db()
      .insert(jobs)
      .values({
        id,
        status: 'queued',
        input: JSON.stringify({ ...input, trialUserId }),
        model,
        result: '[]',
        retryAt: now,
        createdAt: now,
        updatedAt: now,
      });
    if (typeof insert.onConflictDoNothing === 'function')
      await insert.onConflictDoNothing();
    else await insert.onDuplicateKeyUpdate({ set: { id: sql`${jobs.id}` } });
    job = await readJob(id);
  }
  if (job?.status === 'failed') {
    // Old reservations must all be refunded before a new generation can begin.
    await db()
      .update(jobs)
      .set({
        status: 'queued',
        input: JSON.stringify({
          ...JSON.parse(job.input),
          trialUserId,
          repairAttempts: 0,
        }),
        attempts: 0,
        // This identity has exactly the same source, target and model. Keep the
        // validated prefix on an explicit retry; the runner repairs bad-language
        // legacy checkpoints before using them.
        retryAt: now,
        createdAt: now,
        updatedAt: now,
        leaseToken: null,
        leaseUntil: null,
      })
      .where(
        and(
          eq(jobs.id, id),
          eq(jobs.status, 'failed'),
          sql`not exists(select 1 from ${access} where ${access.translationId} = ${id} and ${access.status} = 'pending')`
        )
      );
  }
  const chargeId = getUuid(),
    aid = accessId(userId, id),
    credits = subtitleCredits(input.cues);
  const priorCharge = owner?.chargeId;
  let accepted = false;
  try {
    await withMembershipCharge({
      userId,
      action: 'subtitle',
      videos: [{ videoId: input.videoId, videoTitle: input.videoTitle || '' }],
      requestId: chargeId,
      credits,
      steps: (q) => [
        guard({
          table: user,
          column: 'id',
          where: eq(user.id, userId),
          require: sql`1 = 1`,
          message: 'SUBTITLE_BUSY',
        }),
        guard({
          table: user,
          column: 'name',
          where: eq(user.id, userId),
          require: sql`(select count(*) from ${access} where ${access.userId} = ${userId} and ${access.status} = 'pending') < 3`,
          message: '最多同时翻译 3 个视频，请等待任务完成',
        }),
        guard({
          table: user,
          column: 'email',
          where: eq(user.id, userId),
          require: sql`exists(select 1 from ${jobs} where ${jobs.id} = ${id} and ${jobs.status} <> 'failed')`,
          message: '翻译任务暂不可用，请重试',
        }),
        ...(priorCharge
          ? [
              guard({
                table: user,
                column: 'id',
                where: eq(user.id, userId),
                require: sql`exists(select 1 from ${access} where ${access.id} = ${aid} and ${access.chargeId} = ${priorCharge} and ${access.status} = 'refunded')`,
                message: 'SUBTITLE_ALREADY_STARTED',
              }),
              q
                .update(access)
                .set({ status: 'pending', chargeId, credits, createdAt: now })
                .where(eq(access.id, aid)),
            ]
          : [
              q.insert(access).values({
                id: aid,
                userId,
                translationId: id,
                chargeId,
                credits,
                status: 'pending',
                createdAt: now,
              }),
            ]),
      ],
    });
    accepted = true;
  } catch (error) {
    owner = await readAccess(userId, id);
    if (!owner || owner.status === 'refunded') throw error;
  }
  return { task: (await result(userId, id))!, accepted };
}
export async function start(
  userId: string,
  input: AiSubtitleInput,
  model: string
) {
  return (await submit(userId, input, model)).task;
}
// A lease with a fencing token prevents duplicate queue delivery or late responses overwriting progress.
export async function claim(id: string, now = new Date()) {
  const token = getUuid();
  const changed = await db()
    .update(jobs)
    .set({
      status: 'running',
      attempts: sql`${jobs.attempts} + 1`,
      leaseToken: token,
      leaseUntil: new Date(+now + 150_000),
      updatedAt: now,
    })
    .where(
      and(
        eq(jobs.id, id),
        lte(jobs.retryAt, now),
        or(
          eq(jobs.status, 'queued'),
          and(eq(jobs.status, 'running'), lte(jobs.leaseUntil, now))
        ),
        sql`exists(select 1 from ${access} where ${access.translationId} = ${id} and ${access.status} = 'pending')`
      )
    );
  if (affectedRows(changed) !== 1) return null;
  const job = await readJob(id);
  return job?.leaseToken === token && job.status === 'running' ? job : null;
}
export async function pendingIds(
  limit = 25,
  options: { staleMs?: number; now?: Date } = {}
) {
  const now = options.now ?? new Date();
  const staleCutoff =
    options.staleMs && options.staleMs > 0
      ? new Date(now.getTime() - options.staleMs)
      : null;
  const queuedReady = staleCutoff
    ? and(
        eq(jobs.status, 'queued'),
        lte(jobs.updatedAt, staleCutoff),
        lte(jobs.retryAt, staleCutoff)
      )
    : eq(jobs.status, 'queued');
  const rows = await db()
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(
        lte(jobs.retryAt, now),
        or(
          queuedReady,
          and(eq(jobs.status, 'running'), lte(jobs.leaseUntil, now))
        ),
        sql`exists(select 1 from ${access} where ${access.translationId} = ${jobs.id} and ${access.status} = 'pending')`
      )
    )
    .limit(limit);
  return rows.map((row: { id: string }) => row.id);
}
export async function settlePending() {
  await pruneSubtitleApiRates();
  const staleWhere = and(
    inArray(jobs.status, ['queued', 'running']),
    lte(jobs.createdAt, new Date(Date.now() - 2 * 3600_000))
  );
  // Avoid acquiring a SQLite write lock when there are no timed-out jobs.
  const [stale] = await db()
    .select({ id: jobs.id })
    .from(jobs)
    .where(staleWhere)
    .limit(1);
  if (stale) {
    await db()
      .update(jobs)
      .set({
        status: 'failed',
        leaseToken: null,
        leaseUntil: null,
        updatedAt: new Date(),
      })
      .where(staleWhere);
  }
  const rows = await db()
    .select({ id: jobs.id })
    .from(access)
    .innerJoin(jobs, eq(access.translationId, jobs.id))
    .where(
      and(
        eq(access.status, 'pending'),
        inArray(jobs.status, ['failed', 'completed'])
      )
    )
    .limit(100);
  for (const id of new Set<string>(rows.map((row: { id: string }) => row.id)))
    await reconcile(id);
}
