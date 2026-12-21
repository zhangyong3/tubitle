import { createFileRoute } from '@tanstack/react-router';
import { eq } from 'drizzle-orm';

import { getAuth } from '@/core/auth';
import { db } from '@/core/db';
import { user } from '@/config/db/schema';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import { respData, respErr } from '@/lib/resp';

const ALLOWED_AVATAR_DATA_URL_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i;
const MAX_AVATAR_DATA_URL_LENGTH = 256 * 1024;

async function PATCH({ request }: { request: Request }) {
  const limited = enforceMinIntervalRateLimit(request, {
    intervalMs: 1000,
    burst: 3,
    keyPrefix: 'user-profile',
  });
  if (limited) return limited;

  try {
    const auth = getAuth();
    const session = await auth.api.getSession({ headers: request.headers });

    if (!session?.user) {
      return respErr('Unauthorized', { status: 401 });
    }

    const userLimited = enforceMinIntervalRateLimit(request, {
      intervalMs: 1000,
      burst: 3,
      keyPrefix: 'user-profile',
      extraKey: session.user.id,
    });
    if (userLimited) return userLimited;

    const body = await request.json().catch(() => ({}));
    const name = typeof body.name === 'string' ? body.name.trim() : undefined;
    const image =
      typeof body.image === 'string' ? body.image.trim() : undefined;

    if (name !== undefined && name.length === 0) {
      return respErr('Name cannot be empty');
    }
    if (name !== undefined && name.length > 100) {
      return respErr('Name too long');
    }
    if (image !== undefined && image.length > 0) {
      if (image.toLowerCase().startsWith('data:')) {
        if (!ALLOWED_AVATAR_DATA_URL_RE.test(image)) {
          return respErr('Unsupported image format');
        }
        if (image.length > MAX_AVATAR_DATA_URL_LENGTH) {
          return respErr('Image too large');
        }
      } else {
        try {
          const u = new URL(image);
          if (u.protocol !== 'http:' && u.protocol !== 'https:') {
            return respErr('Invalid image URL');
          }
        } catch {
          return respErr('Invalid image URL');
        }
      }
    }

    const updates: Record<string, unknown> = {};
    if (name !== undefined) updates.name = name;
    if (image !== undefined) updates.image = image.length > 0 ? image : null;

    if (Object.keys(updates).length === 0) {
      return respErr('No changes');
    }

    await db().update(user).set(updates).where(eq(user.id, session.user.id));

    const [updated] = await db()
      .select()
      .from(user)
      .where(eq(user.id, session.user.id))
      .limit(1);

    return respData({
      id: updated.id,
      name: updated.name,
      email: updated.email,
      image: updated.image,
    });
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}

export const Route = createFileRoute('/api/user/profile')({
  server: {
    handlers: { PATCH },
  },
});
