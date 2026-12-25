import { isExtensionOrigin } from '../extension-origin';
import { readLearningBody } from '@/server/learning/api';
import { authorizeExtension } from '@/server/learning/extension-auth';
import { z } from 'zod';

import { aiTrialOffer } from '@/lib/ai-trial';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import { respData, respJson } from '@/lib/resp';

import { canResumeFreeVoice, freeVoiceUsed, voiceAccess } from './access';
import { geminiLiveKey } from './gemini';
import { standardVoiceConfig } from './standard';
import { issueVoiceTicket, voiceTicketSecret } from './ticket';

const headers = { 'cache-control': 'private, no-store' };

export function isTrustedVoiceOrigin(origin: string, requestUrl: string): boolean {
  if (!origin) return false;
  if (isExtensionOrigin(origin)) return true;
  try {
    return origin === new URL(requestUrl).origin;
  } catch {
    return false;
  }
}

export async function handleVoiceTicket(request: Request): Promise<Response> {
  if (request.method !== 'POST')
    return new Response(null, { status: 405, headers: { allow: 'POST' } });
  const origin = request.headers.get('origin') || '';
  if (!isTrustedVoiceOrigin(origin, request.url)) {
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
    const body = z
      .object({
        sessionId: z.string().uuid().optional(),
        mode: z.enum(['standard', 'live']).optional(),
      })
      .safeParse(await readLearningBody(request, 1024));
    if (!body.success)
      return respJson(-1, 'Invalid voice session', undefined, {
        status: 400,
        headers,
      });
    const sessionId = body.data.sessionId;
    const requestedMode = body.data.mode;
    const membership = await voiceAccess(access.userId);
    if (
      membership.plan === 'free' &&
      (await freeVoiceUsed(access.userId, membership.timeZone)) &&
      !(await canResumeFreeVoice(access.userId, membership.timeZone, sessionId))
    ) {
      const offer = await aiTrialOffer(access.userId);
      return respJson(
        -1,
        'Today’s free voice session has been used',
        {
          reason:
            offer.eligible
              ? 'VOICE_TRIAL_OFFER'
              : 'VOICE_DAILY_LIMIT',
        },
        { status: 429, headers }
      );
    }
    if (membership.balance <= 0) {
      return respJson(
        -1,
        'Insufficient credits',
        { reason: 'INSUFFICIENT_CREDITS' },
        { status: 402, headers }
      );
    }
    const secret = voiceTicketSecret();
    const providerReady =
      requestedMode === 'standard'
        ? Boolean(await standardVoiceConfig())
        : Boolean((await geminiLiveKey()) || (await standardVoiceConfig()));
    if (!secret || !providerReady) {
      return respJson(
        -1,
        'Voice chat unavailable',
        { reason: 'VOICE_UNAVAILABLE' },
        { status: 503, headers }
      );
    }
    return respData(
      {
        ticket: issueVoiceTicket(
          access.userId,
          origin,
          secret,
          Date.now(),
          sessionId
        ),
      },
      { headers }
    );
  } catch {
    return respJson(
      -1,
      'Voice chat unavailable',
      { reason: 'VOICE_UNAVAILABLE' },
      { status: 503, headers }
    );
  }
}
