import { createFileRoute } from '@tanstack/react-router';

import { getAuth } from '@/core/auth';
import {
  waffoConfigured,
  waffoProductConfigured,
} from '@/core/payment/waffo';
import {
  ANALYSIS_DAILY_LIMITS,
  LEARNING_FREE_LIMITS,
} from '@/config/learning-plans';
import {
  CREDITS_1000_PRODUCT_ID,
  CREDITS_3000_PRODUCT_ID,
  PRO_YEARLY_PRODUCT_ID,
} from '@/config/pricing';
import { getAllConfigs } from '@/modules/config/service';
import { getUserReferralState } from '@/modules/affiliate/service';
import { AiTrialDailyLimitError, aiTrialOffer, claimAiTrial } from '@/lib/ai-trial';
import { getMembershipCredits } from '@/lib/membership-credits';
import { respData, respErr } from '@/lib/resp';

export const Route = createFileRoute('/api/user/membership')({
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
          const trial = await claimAiTrial(session.user.id);
          return trial
            ? respData(trial, {
                headers: { 'Cache-Control': 'private, no-store' },
              })
            : respErr('AI_TRIAL_UNAVAILABLE', { status: 409 });
        } catch (error) {
          if (error instanceof AiTrialDailyLimitError)
            return respErr(error.message, { status: 409 });
          throw error;
        }
      },
      GET: async ({ request }) => {
        const session = await getAuth().api.getSession({
          headers: request.headers,
        });
        if (!session?.user) return respErr('Unauthorized', { status: 401 });
        const [membership, configs, referral] = await Promise.all([
          getMembershipCredits(session.user.id),
          getAllConfigs(),
          getUserReferralState(session.user.id).catch(() => null),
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
            credits: {
              balance,
              allowance,
              resetsAt,
              topupBalance: membership.topupBalance,
            },
            betaEndsAt,
            trialEndsAt: membership.trialEndsAt,
            trialOffer:
              plan === 'free' ? await aiTrialOffer(session.user.id) : null,
            referral,
            checkoutAvailable: waffoConfigured(configs),
            yearlyCheckoutAvailable: waffoProductConfigured(
              configs,
              PRO_YEARLY_PRODUCT_ID
            ),
            topupCheckoutAvailable: {
              [CREDITS_1000_PRODUCT_ID]: waffoProductConfigured(
                configs,
                CREDITS_1000_PRODUCT_ID
              ),
              [CREDITS_3000_PRODUCT_ID]: waffoProductConfigured(
                configs,
                CREDITS_3000_PRODUCT_ID
              ),
            },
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
