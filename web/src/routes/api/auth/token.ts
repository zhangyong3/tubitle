import { createFileRoute } from '@tanstack/react-router';

import { getAuth, getAuthCookiePrefix } from '@/core/auth';
import { getAllConfigs } from '@/modules/config/service';
import { respData, respErr } from '@/lib/resp';

const headers = { 'cache-control': 'private, no-store' };

function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (name) out[name] = decodeURIComponent(value);
  }
  return out;
}

/**
 * GET /api/auth/token
 *
 * Returns the current session token for the logged-in user.
 * Used by the auth-callback page to pass the token to the desktop client
 * via custom protocol URL (her://auth/callback?token=xxx).
 */
async function GET({ request }: { request: Request }) {
  try {
    const configs = await getAllConfigs();
    const schemes = (configs.desktop_auth_schemes || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (schemes.length === 0) {
      return respErr('Desktop auth is not enabled', { status: 403, headers });
    }

    const auth = getAuth();
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return respErr('Unauthorized', { status: 401, headers });
    }

    const cookies = parseCookies(request.headers.get('cookie'));
    // Cookie name varies: __Secure- prefix when using HTTPS
    const baseName = `${getAuthCookiePrefix()}.session_token`;
    const cookieName =
      `__Secure-${baseName}` in cookies ? `__Secure-${baseName}` : baseName;
    const token = cookies[cookieName];

    if (!token) {
      return respErr('No session token found', { status: 401, headers });
    }

    return respData({ token, cookieName }, { headers });
  } catch (error: any) {
    return respErr(error.message || 'Internal error', { status: 500, headers });
  }
}

export const Route = createFileRoute('/api/auth/token')({
  server: {
    handlers: { GET },
  },
});
