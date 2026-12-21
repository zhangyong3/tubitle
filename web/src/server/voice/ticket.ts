import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

import { AUTH_SECRET_PLACEHOLDER, envConfigs } from '@/config';

const validityMs = 30_000;

function signature(body: string, secret: string) {
  return createHmac('sha256', secret)
    .update('tubitle-voice-v1.')
    .update(body)
    .digest();
}

export function voiceTicketSecret(): string {
  const secret = envConfigs.auth_secret;
  return secret && secret !== AUTH_SECRET_PLACEHOLDER ? secret : '';
}

export function issueVoiceTicket(
  userId: string,
  origin: string,
  secret: string,
  now = Date.now(),
  sessionId?: string
): string {
  const body = Buffer.from(
    JSON.stringify({
      jti: randomUUID(),
      userId,
      origin,
      sessionId,
      expires: now + validityMs,
    })
  ).toString('base64url');
  return body + '.' + signature(body, secret).toString('base64url');
}

export function verifyVoiceAdmission(
  ticket: string,
  origin: string,
  secret: string,
  now = Date.now()
): { userId: string; jti: string; sessionId?: string } | undefined {
  if (!secret || ticket.length > 2048) return;
  const parts = ticket.split('.');
  if (parts.length !== 2) return;
  const [body, signed] = parts;
  try {
    const expected = signature(body, secret);
    const actual = Buffer.from(signed, 'base64url');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual))
      return;
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (
      typeof payload.jti !== 'string' ||
      !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(payload.jti) ||
      typeof payload.userId !== 'string' ||
      !payload.userId ||
      payload.origin !== origin ||
      typeof payload.expires !== 'number' ||
      payload.expires <= now
    )
      return;
    const sessionId =
      typeof payload.sessionId === 'string' &&
      /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(payload.sessionId)
        ? payload.sessionId
        : undefined;
    return { userId: payload.userId, jti: payload.jti, sessionId };
  } catch {
    return;
  }
}

export function verifyVoiceTicket(
  ticket: string,
  origin: string,
  secret: string,
  now = Date.now()
) {
  return verifyVoiceAdmission(ticket, origin, secret, now)?.userId;
}
