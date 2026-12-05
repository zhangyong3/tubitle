import { createFileRoute } from '@tanstack/react-router';
import { and, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { z } from 'zod';

import { learningRecord } from '@/config/db/schema';
import { db } from '@/core/db';
import { respData, respErr } from '@/lib/resp';
import { authorizeLearning, readLearningBody } from '@/server/learning/api';

const headers = { 'cache-control': 'private, no-store' };
const id = z.string().min(1).max(100).regex(/^[\w-]+$/);
const reviewInput = z.object({
  recordId: id,
  reviewedAt: z.number().int().min(1),
  days: z.number().int().min(0).max(365),
}).strict();

export async function handleFlashcards(request: Request) {
  const access = await authorizeLearning(request);
  if (access.response) return access.response;
  const owned = and(eq(learningRecord.userId, access.userId!), isNull(learningRecord.deletedAt));
  const schedule = {
    recordId: learningRecord.id, clientRecordId: learningRecord.clientRecordId,
    reviewedAt: learningRecord.reviewedAt, reviewDueAt: learningRecord.reviewDueAt,
  };
  try {
    if (request.method === 'GET') {
      const parsed = z.array(id).min(1).max(30).safeParse(new URL(request.url).searchParams.getAll('id'));
      if (!parsed.success) return respErr('Invalid record IDs', { status: 400, headers });
      const rows = await db().select(schedule).from(learningRecord).where(and(owned, inArray(learningRecord.id, parsed.data)));
      return respData(rows, { headers });
    }
    const parsed = reviewInput.safeParse(await readLearningBody(request, 2048));
    if (!parsed.success || parsed.data.reviewedAt > Date.now() + 5 * 60_000)
      return respErr('Invalid review', { status: 400, headers });
    const at = new Date(Math.floor(parsed.data.reviewedAt / 1000) * 1000);
    const dueAt = new Date(at.getTime() + (parsed.data.days ? parsed.data.days * 86_400_000 : 600_000));
    const record = and(owned, eq(learningRecord.id, parsed.data.recordId));
    await db().update(learningRecord).set({
      reviewedAt: at,
      reviewDueAt: dueAt,
      status: sql`case when ${learningRecord.status} = 'new' then 'learning' else ${learningRecord.status} end`,
    }).where(and(record, or(isNull(learningRecord.reviewedAt), lt(learningRecord.reviewedAt, at))));
    const [row] = await db().select(schedule).from(learningRecord).where(record).limit(1);
    return row ? respData(row, { headers }) : respErr('Record not found', { status: 404, headers });
  } catch (error) {
    if (error instanceof SyntaxError || (error instanceof Error && ['Expected JSON', 'Missing body', 'Body too large'].includes(error.message)))
      return respErr('Invalid review', { status: 400, headers });
    return respErr('Unable to sync flashcards', { status: 500, headers });
  }
}

export const Route = createFileRoute('/api/learning/flashcards')({
  server: { handlers: { GET: ({ request }) => handleFlashcards(request), POST: ({ request }) => handleFlashcards(request) } },
});
