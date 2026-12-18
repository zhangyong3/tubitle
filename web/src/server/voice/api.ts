import { authorizeExtension } from '@/server/learning/extension-auth';

import { VoiceProRequiredError } from '@/lib/membership-credits';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import { respData, respJson } from '@/lib/resp';

import { voiceAccess } from './access';
import { geminiLiveKey } from './gemini';
import { issueVoiceTicket, voiceTicketSecret } from './ticket';

const headers = { 'cache-control': 'private, no-store' };

export async function handleVoiceTicket(request: Request): Promise<Response> {
  if (request.method !== 'POST')
    return new Response(null, { status: 405, headers: { allow: 'POST' } });
  const origin = request.headers.get('origin') || '';
  if (!/^chrome-extension:\/\/[a-p]{32}$/.test(origin)) {
    return respJson(-1, 'Invalid extension request', undefined, {
      status: 403,
      headers,
    });
  }
  const limited = enforceMinIntervalRateLimit(request, {
    intervalMs: 100,
    burst: 3,
    keyPrefix: 'voice-ip',
  });
  if (limited) return limited;
  try {
    const access = await authorizeExtension(request);
    if (access.response) return access.response;
    const userLimited = enforceMinIntervalRateLimit(request, {
      intervalMs: 2000,
      keyPrefix: 'voice-user',
      extraKey: access.userId,
    });
    if (userLimited) return userLimited;
    const membership = await voiceAccess(access.userId);
    if (membership.balance <= 0) {
      return respJson(
        -1,
        'Insufficient credits',
        { reason: 'INSUFFICIENT_CREDITS' },
        { status: 402, headers }
      );
    }
    const secret = voiceTicketSecret();
    if (!secret || !(await geminiLiveKey())) {
      return respJson(
        -1,
        'Voice chat unavailable',
        { reason: 'VOICE_UNAVAILABLE' },
        { status: 503, headers }
      );
    }
    return respData(
      { ticket: issueVoiceTicket(access.userId, origin, secret) },
      { headers }
    );
  } catch (error) {
    if (error instanceof VoiceProRequiredError) {
      return respJson(
        -1,
        'Pro membership required',
        { reason: 'PRO_REQUIRED' },
        { status: 403, headers }
      );
    }
    return respJson(
      -1,
      'Voice chat unavailable',
      { reason: 'VOICE_UNAVAILABLE' },
      { status: 503, headers }
    );
  }
}
