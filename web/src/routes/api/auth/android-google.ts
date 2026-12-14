import { createFileRoute } from '@tanstack/react-router';

import { envConfigs, AUTH_SECRET_PLACEHOLDER } from '@/config';
import { getAuth } from '@/core/auth';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import { getDbConfigs } from '@/modules/config/service';
import { readLearningBody } from '@/server/learning/api';
import { z } from 'zod';

const challengeFormat = /^[A-Za-z0-9_-]{43}$/;
const redirectPath = '/api/auth/android-google';
const appCallbacks = { android: 'com.tubitle.android://google/callback', ios: 'com.tubitle.ios://google/callback' };
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
const encoder = new TextEncoder();

const stateSchema = z.object({
  platform: z.enum(['android', 'ios']).default('android'),
  challenge: z.string().regex(challengeFormat),
  nonce: z.string().regex(challengeFormat),
  expires: z.number().int(),
  code: z.string().min(1).max(2048).optional(),
});

type State = z.infer<typeof stateSchema>;

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function decode(value: string) {
  return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (character) => character.charCodeAt(0));
}

async function sealingKey() {
  const secret = envConfigs.auth_secret;
  if (!secret || secret === AUTH_SECRET_PLACEHOLDER) throw new Error('Android OAuth unavailable');
  const key = await crypto.subtle.digest('SHA-256', encoder.encode('tubitle/android-google/v1/' + secret));
  return crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function seal(state: State) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await sealingKey(), encoder.encode(JSON.stringify(state)));
  return encode(iv) + '.' + encode(new Uint8Array(encrypted));
}

async function unseal(ticket: string) {
  if (!/^[\w-]{16}\.[\w-]{20,3500}$/.test(ticket)) throw new Error('Invalid ticket');
  const [iv, encrypted] = ticket.split('.');
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(iv) }, await sealingKey(), decode(encrypted));
  const state = stateSchema.parse(JSON.parse(new TextDecoder().decode(decrypted)));
  if (state.expires <= Date.now()) throw new Error('Expired ticket');
  return state;
}

function reply(message: string, status: number, code?: string) {
  return Response.json({ message, ...(code ? { code } : {}) }, { headers, status });
}

function redirect(location: string) {
  return new Response(null, { status: 302, headers: { ...headers, Location: location } });
}

function returnToApp(ticket: string, platform: State['platform']) {
  const href = appCallbacks[platform] + '?ticket=' + encodeURIComponent(ticket);
  if (platform === 'ios') return redirect(href);
  return new Response(
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Tubitle</title><h1>Tubitle</h1><p>授权已返回，请继续在 App 中完成登录。</p><p><a href="' + href + '">返回 Tubitle App</a></p></html>',
    { headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'" } }
  );
}

async function handle(request: Request) {
  const limited = enforceMinIntervalRateLimit(request, { intervalMs: 1000, burst: 5, keyPrefix: 'android-google' });
  if (limited) return limited;
  const url = new URL(request.url);
  const origin = new URL(envConfigs.auth_url || envConfigs.app_url).origin;
  const redirectUri = origin + redirectPath;
  if (url.origin !== origin) return reply('Invalid login origin', 400);

  try {
    if (request.method === 'GET' && url.searchParams.has('challenge')) {
      const challenge = url.searchParams.get('challenge') ?? '';
      if (!challengeFormat.test(challenge)) return reply('Invalid login challenge', 400);
      const config = await getDbConfigs();
      if (config.google_auth_enabled !== 'true' || !config.google_client_id || !config.google_client_secret)
        return reply('Google login unavailable', 503);
      const platform = url.searchParams.get('platform') ?? 'android';
      if (platform !== 'ios' && platform !== 'android') return reply('Invalid login platform', 400);
      const nonce = encode(crypto.getRandomValues(new Uint8Array(32)));
      const state = await seal({ platform, challenge, nonce, expires: Date.now() + 10 * 60_000 });
      const parameters = new URLSearchParams({
        client_id: config.google_client_id, redirect_uri: redirectUri, response_type: 'code',
        scope: 'openid email profile', nonce, state, prompt: 'select_account',
      });
      return redirect('https://accounts.google.com/o/oauth2/v2/auth?' + parameters);
    }

    if (request.method === 'GET') {
      const state = await unseal(url.searchParams.get('state') ?? '');
      if (state.code) return reply('Invalid Google callback', 400);
      const code = url.searchParams.get('code');
      if (!code || code.length > 2048) return redirect(appCallbacks[state.platform] + '?error=cancelled&challenge=' + state.challenge);
      const ticket = await seal({ ...state, code, expires: Math.min(state.expires, Date.now() + 120_000) });
      return returnToApp(ticket, state.platform);
    }

    const body = z.object({
      ticket: z.string().max(3600),
      verifier: z.string().regex(challengeFormat),
    }).strict().parse(await readLearningBody(request, 4096));
    const state = await unseal(body.ticket).catch(() => null);
    if (!state) return reply('Invalid or expired login ticket', 400, 'GOOGLE_INVALID_TICKET');
    const challenge = encode(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(body.verifier))));
    if (!state.code || challenge !== state.challenge) return reply('Invalid login verifier', 400, 'GOOGLE_INVALID_TICKET');
    const config = await getDbConfigs();
    if (config.google_auth_enabled !== 'true' || !config.google_client_id || !config.google_client_secret)
      return reply('Google login unavailable', 503);
    // The production Worker does not support redirect: 'error'. Do not follow
    // a redirect from the token endpoint, since the form contains a client secret.
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      signal: AbortSignal.timeout(12_000),
      redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: state.code, client_id: config.google_client_id, client_secret: config.google_client_secret,
        redirect_uri: redirectUri, grant_type: 'authorization_code',
      }),
    }).catch(() => null);
    if (!response || (response.status >= 300 && response.status < 400) || response.status >= 500)
      return reply('Google token endpoint unavailable', 502, 'GOOGLE_TOKEN_ENDPOINT_UNAVAILABLE');
    if (!response.ok) return reply('Google login expired or was declined', 401, 'GOOGLE_TOKEN_EXCHANGE_FAILED');
    const google = z.object({ id_token: z.string().min(1) }).safeParse(await response.json().catch(() => null));
    if (!google.success) return reply('Google token endpoint returned an invalid response', 502, 'GOOGLE_TOKEN_ENDPOINT_UNAVAILABLE');
    const result = await getAuth(config).handler(new Request(origin + '/api/auth/sign-in/social', {
      method: 'POST', headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({ provider: 'google', idToken: { token: google.data.id_token, nonce: state.nonce } }),
    }));
    if (!result.ok) {
      const failure = await result.json().catch(() => null) as { code?: string } | null;
      return failure?.code === 'EMAIL_NOT_VERIFIED'
        ? reply('Email must be verified before linking Google', 403, 'GOOGLE_EMAIL_NOT_VERIFIED')
        : reply('Tubitle could not create a Google session', 401, 'GOOGLE_SESSION_REJECTED');
    }
    const cookies = result.headers.getSetCookie();
    if (!cookies.some((value) => /^[^=]+\.session_token=/.test(value)))
      return reply('Tubitle session unavailable', 502);
    const responseHeaders = new Headers(headers);
    for (const cookie of cookies) responseHeaders.append('Set-Cookie', cookie);
    return Response.json({ success: true }, { headers: responseHeaders });
  } catch {
    return reply('Google login could not be completed', 400);
  }
}

export const Route = createFileRoute('/api/auth/android-google')({
  server: { handlers: { GET: ({ request }) => handle(request), POST: ({ request }) => handle(request) } },
});
