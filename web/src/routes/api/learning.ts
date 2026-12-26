import { createFileRoute } from '@tanstack/react-router';
import { authorizeLearning, readLearningBody } from '@/server/learning/api';
import { z } from 'zod';

import { atomic } from '@/core/db/atomic';
import * as learning from '@/modules/learning/service';
import { planInvalidateForRecords } from '@/modules/podcasts/service';
import { LEARNING_SOURCE_TYPES, learningUpdate } from '@/lib/learning';
import { respData, respErr, respOk } from '@/lib/resp';

const recordId = z.string().min(1).max(100);
const bulkDelete = z.object({ ids: z.array(recordId).min(1) }).strict();

async function deleteRecords(userId: string, ids: string[]) {
  const uniqueIds = [...new Set(ids)];
  const chunks: string[][] = [];
  // Each tombstone update can bind three parameters per ID plus fixed fields.
  for (let i = 0; i < uniqueIds.length; i += 25) {
    chunks.push(uniqueIds.slice(i, i + 25));
  }
  const removals = await Promise.all(chunks.map(ids => learning.planRemove(userId, ids)));
  await atomic(q => [
    ...removals.map(remove => remove(q)),
    ...chunks.map(ids => planInvalidateForRecords(q, userId, ids)),
  ]);
}

export async function handleLearning(request: Request) {
  if (!['GET', 'PATCH', 'DELETE'].includes(request.method))
    return respErr('Method not allowed', { status: 405 });
  const access = await authorizeLearning(request);
  if (access.response) return access.response;
  const userId = access.userId!;
  const headers = { 'cache-control': 'private, no-store' };
  const url = new URL(request.url);
  try {
    if (request.method === 'GET') {
      const parsed = z
        .object({
          search: z.string().max(100).optional(),
          kind: z.enum(['word', 'sentence']).optional(),
          status: z.enum(['new', 'learning', 'mastered']).optional(),
          sourceType: z.enum(LEARNING_SOURCE_TYPES).optional(),
          page: z.coerce.number().int().min(1).max(100000).default(1),
        })
        .safeParse(Object.fromEntries(url.searchParams));
      if (!parsed.success)
        return respErr('Invalid filters', { status: 400, headers });
      return respData(await learning.list(userId, parsed.data), { headers });
    }
    if (request.method === 'PATCH') {
      const parsed = learningUpdate.safeParse(await readLearningBody(request));
      if (!parsed.success)
        return respErr('Invalid update', { status: 400, headers });
      const item = await learning.updateStatus(
        userId,
        parsed.data.id,
        parsed.data.status
      );
      return item
        ? respData(item, { headers })
        : respErr('Not found', { status: 404, headers });
    }
    const expected = request.headers.get('x-tubitle-account');
    if (expected && expected !== userId)
      return respErr('Account changed', { status: 409, headers });
    let id = url.searchParams.get('id');
    const clientRecordId = url.searchParams.get('clientRecordId');
    if (!id && !clientRecordId && request.body) {
      const parsed = bulkDelete.safeParse(await readLearningBody(request));
      if (!parsed.success) return respErr('Invalid learning record IDs', { status: 400, headers });
      await deleteRecords(userId, parsed.data.ids);
      return respOk({ headers });
    }
    if (id ? !recordId.safeParse(id).success : !clientRecordId || clientRecordId.length > 191)
      return respErr('Invalid ID', { status: 400, headers });
    if (!id && clientRecordId) id = await learning.findRecordId(userId, clientRecordId);
    if (!id) return respOk({ headers });
    await deleteRecords(userId, [id]);
    return respOk({ headers });
  } catch (error) {
    if (
      error instanceof SyntaxError ||
      (error instanceof Error &&
        ['Expected JSON', 'Missing body', 'Body too large'].includes(
          error.message
        ))
    )
      return respErr('Invalid request body', { status: 400, headers });
    console.error('[learning] request failed');
    return respErr('Unable to save or load learning records', {
      status: 500,
      headers,
    });
  }
}
export const Route = createFileRoute('/api/learning')({
  server: {
    handlers: {
      GET: ({ request }) => handleLearning(request),
      PATCH: ({ request }) => handleLearning(request),
      DELETE: ({ request }) => handleLearning(request),
    },
  },
});
