import { createFileRoute } from '@tanstack/react-router';
import { authorizeLearning, readLearningBody } from '@/server/learning/api';

import { loadPractice, submitPractice } from '@/modules/practice/service';
import { practiceSubmission } from '@/lib/practice';
import { respData, respErr, respOk } from '@/lib/resp';

const headers = { 'cache-control': 'private, no-store' };

export async function handlePractice(request: Request) {
  const access = await authorizeLearning(request);
  if (access.response) return access.response;
  try {
    if (request.method === 'GET')
      return respData(await loadPractice(access.userId!), { headers });
    const input = practiceSubmission.safeParse(
      await readLearningBody(request, 2048)
    );
    if (!input.success)
      return respErr('Invalid practice attempt', { status: 400, headers });
    return (await submitPractice(access.userId!, input.data))
      ? respOk({ headers })
      : respErr('Practice record not found', { status: 404, headers });
  } catch (error) {
    if (
      error instanceof SyntaxError ||
      (error instanceof Error &&
        ['Expected JSON', 'Missing body', 'Body too large'].includes(
          error.message
        ))
    ) {
      return respErr('Invalid request body', { status: 400, headers });
    }
    console.error(
      '[practice] request failed',
      error instanceof Error ? error.name : 'UnknownError'
    );
    return respErr('Unable to load or save practice', { status: 500, headers });
  }
}

export const Route = createFileRoute('/api/learning/practice')({
  server: {
    handlers: {
      GET: ({ request }) => handlePractice(request),
      POST: ({ request }) => handlePractice(request),
    },
  },
});
