import { createFileRoute } from '@tanstack/react-router';
import { authorizeLearning, readLearningBody } from '@/server/learning/api';

import * as learning from '@/modules/learning/service';
import { learningInput } from '@/lib/learning';
import { respData, respErr, respJson } from '@/lib/resp';

const headers = { 'cache-control': 'private, no-store' };

export async function handleToolLearning(request: Request) {
  if (request.method !== 'POST')
    return respErr('Method not allowed', { status: 405, headers });
  const access = await authorizeLearning(request);
  if (access.response) return access.response;
  const userId = access.userId!;

  try {
    const body = await readLearningBody(request, 262144);
    const parsed = learningInput.safeParse(body);
    if (!parsed.success)
      return respErr('Invalid learning record', { status: 400, headers });
    if (
      parsed.data.sourceType !== 'dictionary' &&
      parsed.data.sourceType !== 'epub'
    ) {
      return respErr('Invalid tool source type', { status: 400, headers });
    }
    const saved = await learning.create(userId, parsed.data, true);
    return respData(saved, { headers });
  } catch (error) {
    if (error instanceof learning.LearningQuotaError)
      return respJson(
        -1,
        error.message,
        { reason: error.reason },
        { status: 403, headers }
      );
    if (
      error instanceof SyntaxError ||
      (error instanceof Error &&
        ['Expected JSON', 'Missing body', 'Body too large'].includes(
          error.message
        ))
    )
      return respErr('Invalid request body', { status: 400, headers });
    console.error('[tools-learning] save failed');
    return respErr('Unable to save learning record', { status: 500, headers });
  }
}

export const Route = createFileRoute('/api/tools/learning')({
  server: {
    handlers: {
      POST: ({ request }) => handleToolLearning(request),
    },
  },
});
