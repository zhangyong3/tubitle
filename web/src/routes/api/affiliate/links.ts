import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { getAuth } from '@/core/auth';
import { respData, respErr } from '@/lib/resp';
import {
  AffiliateError,
  createPartnerLink,
} from '@/modules/affiliate/service';

const createLinkSchema = z.object({
  code: z.string().min(3).max(32),
  label: z.string().max(80).optional(),
  targetPath: z.string().max(200).optional(),
  isPromoCode: z.boolean().optional(),
});

export const Route = createFileRoute('/api/affiliate/links')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (request.headers.get('origin') !== new URL(request.url).origin)
          return respErr('Forbidden', { status: 403 });
        const session = await getAuth().api.getSession({
          headers: request.headers,
        });
        if (!session?.user) return respErr('Unauthorized', { status: 401 });
        try {
          const body = createLinkSchema.parse(await request.json());
          const link = await createPartnerLink({
            userId: session.user.id,
            ...body,
          });
          return respData(link, { status: 201 });
        } catch (error) {
          if (error instanceof z.ZodError) {
            return respErr(error.issues[0]?.message || 'Invalid input', {
              status: 400,
            });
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
