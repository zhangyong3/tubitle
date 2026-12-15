import { createFileRoute } from '@tanstack/react-router';

import { getAuth } from '@/core/auth';
import { waffoConfigured } from '@/core/payment/waffo';
import {
  ANALYSIS_DAILY_LIMITS,
  LEARNING_FREE_LIMITS,
} from '@/config/learning-plans';
import { getAllConfigs } from '@/modules/config/service';
import { getMembershipCredits } from '@/lib/membership-credits';
import { respData, respErr } from '@/lib/resp';

export const Route = createFileRoute('/api/user/membership')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await getAuth().api.getSession({
          headers: request.headers,
        });
        if (!session?.user) return respErr('Unauthorized', { status: 401 });
        const [membership, configs] = await Promise.all([
          getMembershipCredits(session.user.id),
          getAllConfigs(),
        ]);
        const { plan, balance, allowance, resetsAt, subscription, betaEndsAt } =
          membership;
        return respData(
          {
            plan,
            analysisDaily: ANALYSIS_DAILY_LIMITS[plan],
            libraryDaily: plan === 'pro' ? null : LEARNING_FREE_LIMITS.daily,
            libraryTotal: plan === 'pro' ? null : LEARNING_FREE_LIMITS.total,
            pdfEnabled: true,
            credits: { balance, allowance, resetsAt },
            betaEndsAt,
            checkoutAvailable: waffoConfigured(configs),
            subscription: subscription
              ? {
                  status: subscription.status,
                  currentPeriodEnd: subscription.currentPeriodEnd,
                  subscriptionNo: subscription.subscriptionNo,
                }
              : null,
          },
          { headers: { 'Cache-Control': 'private, no-store' } }
        );
      },
    },
  },
});
