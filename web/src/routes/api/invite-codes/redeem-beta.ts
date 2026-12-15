import { createFileRoute } from '@tanstack/react-router';
import { authorizeLearning, readLearningBody } from '@/server/learning/api';
import { z } from 'zod';

import { redeemBetaCode } from '@/modules/invite-codes/service';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import { respData, respErr } from '@/lib/resp';

export const Route = createFileRoute('/api/invite-codes/redeem-beta')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const limit = { intervalMs: 1000, keyPrefix: 'beta-redeem' };
        const limited = enforceMinIntervalRateLimit(request, limit);
        if (limited) return limited;
        const access = await authorizeLearning(request);
        if (access.response) return access.response;
        const userLimited = enforceMinIntervalRateLimit(request, {
          ...limit,
          extraKey: access.userId!,
        });
        if (userLimited) return userLimited;

        const input = z.object({
          code: z
            .string()
            .trim()
            .regex(/^[a-z0-9]{12}$/i),
        });
        const parsed = input.safeParse(
          await readLearningBody(request, 1024).catch(() => null)
        );
        if (!parsed.success)
          return respErr('INVALID_BETA_CODE', { status: 400 });
        const result = await redeemBetaCode(access.userId!, parsed.data.code);
        if (!result.ok) return respErr(result.error, { status: 400 });
        return respData({
          proEndsAt: result.proEndsAt,
          bonusCredits: result.bonusCredits,
        });
      },
    },
  },
});
