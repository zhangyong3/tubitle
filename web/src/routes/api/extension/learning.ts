import { createFileRoute } from '@tanstack/react-router';
import { readLearningBody } from '@/server/learning/api';
import { authorizeExtension } from '@/server/learning/extension-auth';

import * as learning from '@/modules/learning/service';
import { savePlayback } from '@/modules/member-usage/service';
import { learningActivityInput, learningInput } from '@/lib/learning';
import { planFor } from '@/lib/learning-plan';
import { getMembershipCredits } from '@/lib/membership-credits';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import { respData, respErr, respJson } from '@/lib/resp';
import { getTodayVoiceDurationSeconds } from '@/server/voice/access';

export async function handleExtensionLearning(request: Request) {
  const headers = { 'cache-control': 'private, no-store' };
  const limited = enforceMinIntervalRateLimit(request, {
    intervalMs: request.method === 'GET' ? 20 : 100,
    keyPrefix: 'extension-ip',
  });
  if (limited) return limited;
  try {
    const access = await authorizeExtension(request);
    if (access.response) return access.response;
    const userLimited = enforceMinIntervalRateLimit(request, {
      intervalMs: request.method === 'GET' ? 30 : 150,
      keyPrefix: 'extension-user',
      extraKey: access.userId,
    });
    if (userLimited) return userLimited;
    if (request.method === 'GET') {
      const membership = await getMembershipCredits(access.userId);
      const todayVoiceSeconds = await getTodayVoiceDurationSeconds(
        access.userId,
        membership.timeZone
      );
      return respData(
        {
          userId: access.userId,
          name: access.name,
          image: access.image,
          plan: membership.plan,
          creditsBalance: membership.balance,
          todayVoiceSeconds,
        },
        { headers }
      );
    }
    const body = await readLearningBody(request, 262144);
    if (
      body &&
      typeof body === 'object' &&
      'type' in body &&
      body.type === 'activity'
    ) {
      const activity = learningActivityInput.safeParse(body);
      if (!activity.success)
        return respErr('Invalid learning activity', { status: 400, headers });
      await savePlayback(access.userId, activity.data);
      return respData(
        {
          userId: access.userId,
          name: access.name,
          image: access.image,
          plan: await planFor(access.userId),
        },
        { headers }
      );
    }
    const parsed = learningInput.safeParse(body);
    if (!parsed.success || !parsed.data?.clientRecordId)
      return respErr('Invalid learning record', { status: 400, headers });
    await learning.create(access.userId, parsed.data, true);
    // Upload-only: do not expose the user's existing records to the extension.
    return respData(
      { saved: true, clientRecordId: parsed.data.clientRecordId },
      { headers }
    );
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
    return respErr('Unable to upload learning record', {
      status: 500,
      headers,
    });
  }
}
export const Route = createFileRoute('/api/extension/learning')({
  server: {
    handlers: {
      GET: ({ request }) => handleExtensionLearning(request),
      POST: ({ request }) => handleExtensionLearning(request),
    },
  },
});
