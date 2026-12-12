import { createFileRoute } from '@tanstack/react-router';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';

import { channelSubscription } from '@/config/db/schema';
import { db } from '@/core/db';
import { respData, respErr, respOk } from '@/lib/resp';
import { authorizeLearning, readLearningBody } from '@/server/learning/api';

const channelId = z.string().regex(/^UC[A-Za-z0-9_-]{22}$/);
const subscriptions = z.array(z.object({
  id: channelId,
  title: z.string().trim().min(1).max(300),
  avatar: z.string().max(2048).regex(/^(?:https:\/\/[^\s]+)?$/),
}).strict()).min(1).max(500);
const headers = { 'cache-control': 'private, no-store' };

export async function handleChannelSubscriptions(request: Request) {
  const access = await authorizeLearning(request);
  if (access.response) return access.response;
  const userId = access.userId!;
  const expected = request.headers.get('x-tubitle-account');
  if (expected && expected !== userId)
    return respErr('Account changed', { status: 409, headers });
  const owned = eq(channelSubscription.userId, userId);
  try {
    if (request.method === 'GET') {
      const channels = await db().select({
        id: channelSubscription.channelId,
        title: channelSubscription.title,
        avatar: channelSubscription.avatar,
      }).from(channelSubscription).where(owned)
        .orderBy(desc(channelSubscription.createdAt), channelSubscription.channelId);
      return respData(channels, { headers });
    }
    if (request.method === 'DELETE') {
      const id = channelId.safeParse(new URL(request.url).searchParams.get('id'));
      if (!id.success) return respErr('Invalid channel', { status: 400, headers });
      await db().delete(channelSubscription).where(and(owned, eq(channelSubscription.channelId, id.data)));
      return respOk({ headers });
    }
    const payload = subscriptions.safeParse(await readLearningBody(request, 256000).catch(() => null));
    if (!payload.success) return respErr('Invalid channels', { status: 400, headers });
    const channels = [...new Map(payload.data.map((entry) => [entry.id, entry])).values()];
    const timestamp = Date.now();
    // D1 accepts up to 100 bound parameters per statement.
    for (let start = 0; start < channels.length; start += 15) {
      const rows = channels.slice(start, start + 15).map((entry, index) => ({
        userId, channelId: entry.id, title: entry.title, avatar: entry.avatar,
        createdAt: new Date(timestamp - 1000 * (start + index)),
      }));
      const insert = db().insert(channelSubscription).values(rows);
      if (typeof insert.onConflictDoNothing === 'function') await insert.onConflictDoNothing();
      else await insert.onDuplicateKeyUpdate({ set: { channelId: sql`${channelSubscription.channelId}` } });
    }
    return respOk({ headers });
  } catch {
    console.error('[channel subscriptions] request failed', request.method);
    return respErr('Unable to sync channel subscriptions', { status: 500, headers });
  }
}

export const Route = createFileRoute('/api/learning/channels')({
  server: {
    handlers: {
      GET: ({ request }) => handleChannelSubscriptions(request),
      POST: ({ request }) => handleChannelSubscriptions(request),
      DELETE: ({ request }) => handleChannelSubscriptions(request),
    },
  },
});
