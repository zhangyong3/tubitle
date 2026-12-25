import { and, eq, lte, sql } from 'drizzle-orm';

import { db } from '@/core/db';
import {
  adminExecution,
  learningActivity,
  memberUsageDay,
  podcastEpisode,
  podcastPreference,
  podcastSource,
  user,
} from '@/config/db/schema';
import { getAllConfigs } from '@/modules/config/service';
import * as service from '@/modules/podcasts/service';
import { budgetScope } from '@/lib/ai-budget';
import { isProficiencyLevel } from '@/lib/analysis-prompt';
import { getUuid } from '@/lib/hash';
import { planFor } from '@/lib/learning-plan';
import { getMembershipCredits } from '@/lib/membership-credits';
import {
  DAY_MS,
  MAX_PODCAST_DURATION_MS,
  oldestUsageDay,
  type AudioSegment,
  type PodcastScript,
} from '@/lib/podcast';
import { sqlTime } from '@/lib/podcast-db';

import { sendPodcastReadyEmail } from './notification';
import { generateScript, synthesize, ttsLanguage } from './provider';
import { recordSystemError } from '../monitoring/system-health';
import {
  deleteEpisodeAudio,
  localAudio,
  sweepLocalOrphans,
  writeAudio,
} from './storage';

export type Providers = {
  script: typeof generateScript;
  speech: typeof synthesize;
  write: typeof writeAudio;
  remove: typeof deleteEpisodeAudio;
};
const defaults: Providers = {
  script: generateScript,
  speech: synthesize,
  write: writeAudio,
  remove: deleteEpisodeAudio,
};
export async function runEpisode(
  id: string,
  config: Record<string, string>,
  providers: Providers = defaults
): Promise<boolean> {
  const row = await service.claim(id);
  if (!row) return false;
  let readyEpisode: { id: string; title: string; durationMs: number };
  try {
    ttsLanguage(row.sourceLanguage);
    ttsLanguage(row.translationLanguage);
    if (row.kind === 'pro' && (await planFor(row.userId)) !== 'pro')
      throw new Error('PRO_EXPIRED');
    const membership = await getMembershipCredits(row.userId);
    const call = <T>(fn: () => Promise<T>) =>
      membership.trialEndsAt ? budgetScope.run('ai_trial_budget', fn) : fn();
    const records = await service.sourcesFor(id);
    if (
      records.length === 0 ||
      records.some(
        (s: any) => s.record.deletedAt || s.record.userId !== row.userId
      )
    )
      throw new Error('SOURCE_DELETED');
    if (!row.script) {
      const [pref, accountRows] = await Promise.all([
        service.preference(row.userId),
        db()
          .select({ name: user.name })
          .from(user)
          .where(eq(user.id, row.userId))
          .limit(1),
      ]);
      const level = isProficiencyLevel(pref.proficiencyLevel)
        ? pref.proficiencyLevel
        : undefined;
      const listenerName = accountRows[0]?.name?.trim() || undefined;
      const script = await call(() =>
        providers.script(
          records.map((s: any) => s.record),
          row.sourceLanguage,
          row.translationLanguage,
          config,
          level,
          listenerName
        )
      );
      await service.checkpoint(id, row.leaseToken, {
        script: JSON.stringify(script),
        title: script.title,
        status: 'queued',
        attempts: 0,
      });
      return true;
    }
    const script: PodcastScript = JSON.parse(row.script);
    const manifest: AudioSegment[] = JSON.parse(row.manifest || '[]');
    const index = manifest.length;
    if (index < script.segments.length) {
      const segment = script.segments[index];
      const { audio, durationMs } = await call(() =>
        providers.speech(segment.spokenText, segment.language, config, {
          literal: row.attempts > 1,
        })
      );
      if (
        durationMs > 90000 ||
        manifest.reduce((n, s) => n + s.durationMs, 0) + durationMs >
          MAX_PODCAST_DURATION_MS
      )
        throw new Error('AUDIO_TOO_LONG');
      // Each claim writes a unique prefix, so an expired lease never overwrites the winning audio.
      const extension =
        String.fromCharCode(...audio.subarray(0, 4)) === 'RIFF' ? 'wav' : 'mp3';
      const key = `podcasts/${id}/${getUuid()}/${index}.${extension}`;
      const latest = await service.ownedEpisode(row.userId, id);
      if (latest?.leaseToken !== row.leaseToken) throw new Error('LEASE_LOST');
      await providers.write(key, audio, config);
      manifest.push({ key, durationMs });
      await service.checkpoint(id, row.leaseToken, {
        manifest: JSON.stringify(manifest),
        status: 'queued',
        attempts: 0,
      });
      return true;
    }
    const duration = manifest.reduce((n, s) => n + s.durationMs, 0);
    if (duration <= 0 || duration > MAX_PODCAST_DURATION_MS)
      throw new Error('AUDIO_DURATION_OUT_OF_RANGE');
    await service.publish(row, script, manifest);
    readyEpisode = { id, title: script.title, durationMs: duration };
  } catch (error) {
    const code = error instanceof Error ? error.message : 'GENERATION_FAILED';
    const safe = /^[A-Z_]{3,60}$/.test(code) ? code : 'GENERATION_FAILED';
    const blocked = [
      'PRO_EXPIRED',
      'INSUFFICIENT_CREDITS',
      'PODCAST_MONTHLY_LIMIT',
      'AI_BUDGET_EXHAUSTED',
    ].includes(safe);
    const terminal = [
      'SOURCE_DELETED',
      'AUDIO_TOO_LONG',
      'AUDIO_DURATION_OUT_OF_RANGE',
      'TTS_LANGUAGE_UNSUPPORTED',
    ].includes(safe);
    const nextStatus = blocked
      ? 'blocked'
      : terminal || row.attempts >= service.MAX_PODCAST_ATTEMPTS
        ? 'failed'
        : 'retry';
    if (!['PRO_EXPIRED', 'INSUFFICIENT_CREDITS', 'PODCAST_MONTHLY_LIMIT'].includes(safe)) {
      await recordSystemError({
        source: 'podcast',
        severity: nextStatus === 'failed' ? 'error' : 'warning',
        code: safe,
        title: `播客生成异常 (${safe})`,
        error,
        context: {
          episodeId: id,
          attempts: row.attempts,
          nextStatus,
        },
      });
    }
    await service
      .checkpoint(id, row.leaseToken, {
        status: nextStatus,
        errorCode: safe,
        retryAt:
          nextStatus === 'retry'
            ? new Date(Date.now() + 60000 * 2 ** Math.max(0, row.attempts - 1))
            : null,
      })
      .catch(() => undefined);
    return true;
  }

  if (config.resend_api_key && config.resend_sender_email) {
    try {
      const [recipient] = await db()
        .select({ email: user.email, locale: user.locale })
        .from(user)
        .where(eq(user.id, row.userId));
      if (recipient) {
        const result = await sendPodcastReadyEmail(
          config,
          recipient,
          readyEpisode
        );
        if (result?.success === false)
          console.warn('[podcast] ready email rejected', id);
      }
    } catch {
      console.warn('[podcast] ready email failed', id);
    }
  }
  return true;
}
export async function cleanupEpisode(
  id: string,
  config: Record<string, string>,
  remove = deleteEpisodeAudio,
  now = new Date()
) {
  const [row] = await db()
    .select({
      id: podcastEpisode.id,
      userId: podcastEpisode.userId,
      status: podcastEpisode.status,
      expiresAt: podcastEpisode.expiresAt,
    })
    .from(podcastEpisode)
    .where(eq(podcastEpisode.id, id));
  if (!row || (row.expiresAt > now && row.status !== 'deleting')) return;
  await service.markDeleting(row.userId, row.id);
  await remove(row.id, config);
  await db().delete(podcastSource).where(eq(podcastSource.episodeId, row.id));
  await db()
    .update(podcastPreference)
    .set({ activeEpisodeId: null })
    .where(eq(podcastPreference.activeEpisodeId, row.id));
  await db()
    .delete(podcastEpisode)
    .where(
      and(eq(podcastEpisode.id, row.id), eq(podcastEpisode.status, 'deleting'))
    );
}
export async function cleanup(
  config: Record<string, string>,
  remove = deleteEpisodeAudio,
  now = new Date(),
  enqueue?: (id: string) => Promise<void>
) {
  const rows = await db()
    .select({ id: podcastEpisode.id, userId: podcastEpisode.userId })
    .from(podcastEpisode)
    .where(
      sql`${podcastEpisode.expiresAt} <= ${sqlTime(now)} or ${podcastEpisode.status} = 'deleting'`
    )
    .limit(100);
  let failed = 0;
  for (const row of rows) {
    await service.markDeleting(row.userId, row.id);
    try {
      if (enqueue) await enqueue(row.id);
      else await cleanupEpisode(row.id, config, remove, now);
    } catch {
      failed++;
    }
  }
  await db()
    .delete(adminExecution)
    .where(
      and(
        sql`${adminExecution.operation} in ('users_usage', 'users_podcasts')`,
        lte(adminExecution.createdAt, new Date(now.getTime() - 30 * DAY_MS))
      )
    );
  await db()
    .delete(memberUsageDay)
    .where(sql`${memberUsageDay.day} < ${oldestUsageDay(now)}`);
  await db()
    .delete(learningActivity)
    .where(
      sql`${learningActivity.day} < ${new Date(now.getTime() - 6 * DAY_MS).toISOString().slice(0, 10)}`
    );
  if (localAudio(config)) {
    const ids = await db()
      .select({ id: podcastEpisode.id })
      .from(podcastEpisode);
    await sweepLocalOrphans(new Set(ids.map((r: any) => r.id)), now);
  }
  return { processed: rows.length, failed };
}
export async function maintain() {
  const config = await getAllConfigs();
  await cleanup(config);
  if (config.podcast_enabled !== 'true') return;
  await service.schedule();
}

export async function processPending() {
  const config = await getAllConfigs();
  if (config.podcast_enabled !== 'true') return;
  for (const row of await service.pendingIds(10))
    await runEpisode(row.id, config);
}

export async function tick() {
  await maintain();
  await processPending();
}
