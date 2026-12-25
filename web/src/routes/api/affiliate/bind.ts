import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { getAuth } from '@/core/auth';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import { respData, respErr } from '@/lib/resp';
import {
  AffiliateError,
  bindAffiliatePromoCode,
  getUserReferralState,
} from '@/modules/affiliate/service';

const bindSchema = z.object({
  code: z.string().min(3).max(32),
});

export const Route = createFileRoute('/api/affiliate/bind')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await getAuth().api.getSession({
          headers: request.headers,
        });
        if (!session?.user) return respErr('Unauthorized', { status: 401 });
        const state = await getUserReferralState(session.user.id);
        return respData(state, {
          headers: { 'Cache-Control': 'private, no-store' },
        });
      },
      POST: async ({ request }) => {
        if (request.headers.get('origin') !== new URL(request.url).origin)
          return respErr('Forbidden', { status: 403 });
        const limited = enforceMinIntervalRateLimit(request, {
          intervalMs: 1000,
          keyPrefix: 'affiliate-bind',
        });
        if (limited) return limited;

        const session = await getAuth().api.getSession({
          headers: request.headers,
        });
        if (!session?.user) return respErr('Unauthorized', { status: 401 });
        try {
          const body = bindSchema.parse(await request.json());
          const result = await bindAffiliatePromoCode({
            userId: session.user.id,
            code: body.code,
          });
          return respData(result);
        } catch (error) {
          if (error instanceof z.ZodError) {
            return respErr('INVALID_CODE', { status: 400 });
          }
          if (error instanceof AffiliateError) {
            return respErr(error.code, { status: error.status });
          }
          throw error;
        }
      },
    },
  },
});
