import { createHmac, timingSafeEqual } from 'node:crypto';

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
  now = Date.now()
): string {
  const body = Buffer.from(
    JSON.stringify({
      userId,
      origin,
      expires: now + validityMs,
    })
  ).toString('base64url');
  return body + '.' + signature(body, secret).toString('base64url');
}

export function verifyVoiceTicket(
  ticket: string,
  origin: string,
  secret: string,
  now = Date.now()
): string | undefined {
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
      typeof payload.userId !== 'string' ||
      !payload.userId ||
      payload.origin !== origin ||
      typeof payload.expires !== 'number' ||
      payload.expires <= now
    )
      return;
    return payload.userId;
  } catch {
    return;
  }
}
