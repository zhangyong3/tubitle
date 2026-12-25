import { and, count, desc, eq, isNull } from 'drizzle-orm';

import { db } from '@/core/db';
import { learningRecord } from '@/config/db/schema';
import { audioResponse, publicEpisode } from '@/server/podcasts/api';

import { getAllConfigs } from '@/modules/config/service';
import { usageFor } from '@/modules/member-usage/service';
import {
  listEpisodes,
  ownedEpisode,
  sourcesFor,
} from '@/modules/podcasts/service';
import { respData, respErr } from '@/lib/resp';

import type { AdminHandlerContext } from '../types';

export async function usage({ request }: AdminHandlerContext) {
  return respData(
    await usageFor(new URL(request.url).searchParams.get('userId')!),
    { headers: { 'cache-control': 'private, no-store' } }
  );
}
export async function podcasts({ request }: AdminHandlerContext) {
  const q = new URL(request.url).searchParams;
  const userId = q.get('userId')!;
  const id = q.get('id');
  if (id) {
    const row = await ownedEpisode(userId, id);
    if (!row) return respErr('Not found', { status: 404 });
    return respData(
      {
        episode: publicEpisode(row),
        sources: (await sourcesFor(id)).map((s: any) => ({
          id: s.record.id,
          text: s.record.text,
        })),
      },
      { headers: { 'cache-control': 'private, no-store' } }
    );
  }
  return respData(
    (await listEpisodes(userId, Number(q.get('page') || 1))).map(publicEpisode),
    { headers: { 'cache-control': 'private, no-store' } }
  );
}

export async function learning({ request }: AdminHandlerContext) {
  const q = new URL(request.url).searchParams;
  const userId = q.get('userId');
  if (!userId) return respErr('Missing userId');

  const page = Math.max(Number(q.get('page')) || 1, 1);
  const pageSize = Math.min(Math.max(Number(q.get('pageSize')) || 10, 1), 100);
  const where = and(
    eq(learningRecord.userId, userId),
    isNull(learningRecord.deletedAt)
  );

  const [items, totalRows] = await Promise.all([
    db()
      .select({
        id: learningRecord.id,
        kind: learningRecord.kind,
        text: learningRecord.text,
        translation: learningRecord.translation,
        videoId: learningRecord.videoId,
        videoTitle: learningRecord.videoTitle,
        startSeconds: learningRecord.startSeconds,
        status: learningRecord.status,
        createdAt: learningRecord.createdAt,
      })
      .from(learningRecord)
      .where(where)
      .orderBy(desc(learningRecord.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db().select({ total: count() }).from(learningRecord).where(where),
  ]);

  return respData(
    {
      items,
      total: totalRows[0]?.total ?? 0,
      page,
      pageSize,
    },
    { headers: { 'cache-control': 'private, no-store' } }
  );
}
