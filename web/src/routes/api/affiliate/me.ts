import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { getAuth } from '@/core/auth';
import { envConfigs } from '@/config';
import {
  AFFILIATE_CHANNELS,
  AFFILIATE_PAYOUT_CURRENCIES,
  AFFILIATE_PAYOUT_METHODS,
} from '@/lib/affiliate';
import { respData, respErr } from '@/lib/resp';
import {
  AffiliateError,
  applyForAffiliate,
  getCreatorDashboard,
  updatePartnerPayoutSettings,
} from '@/modules/affiliate/service';
import { getAllConfigs } from '@/modules/config/service';

const applySchema = z.object({
  desiredCode: z.string().min(3).max(32),
  channelType: z.enum(AFFILIATE_CHANNELS),
  channelUrl: z.string().min(3).max(500),
  contactInfo: z.string().min(2).max(200),
  payoutMethod: z.enum(AFFILIATE_PAYOUT_METHODS).optional(),
  payoutAccount: z.string().max(200).optional(),
  notes: z.string().max(1000).optional(),
});

const payoutSchema = z.object({
  payoutMethod: z.enum(AFFILIATE_PAYOUT_METHODS),
  payoutCurrency: z.enum(AFFILIATE_PAYOUT_CURRENCIES).optional(),
  payoutAccount: z.string().min(2).max(200),
  contactInfo: z.string().max(200).optional(),
});

function checkOrigin(request: Request) {
  return request.headers.get('origin') === new URL(request.url).origin;
}

export const Route = createFileRoute('/api/affiliate/me')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await getAuth().api.getSession({
          headers: request.headers,
        });
        if (!session?.user) return respErr('Unauthorized', { status: 401 });
        const [dashboard, configs] = await Promise.all([
          getCreatorDashboard(session.user.id),
          getAllConfigs(),
        ]);
        const appUrl = (configs.app_url || envConfigs.app_url || '').replace(
          /\/$/,
          ''
        );
        return respData(
          { dashboard, appUrl },
          { headers: { 'Cache-Control': 'private, no-store' } }
        );
      },
      POST: async ({ request }) => {
        if (!checkOrigin(request)) return respErr('Forbidden', { status: 403 });
        const session = await getAuth().api.getSession({
          headers: request.headers,
        });
        if (!session?.user) return respErr('Unauthorized', { status: 401 });
        try {
          const body = applySchema.parse(await request.json());
          const partner = await applyForAffiliate({
            userId: session.user.id,
            ...body,
          });
          return respData(
            { id: partner.id, status: partner.status, defaultCode: partner.defaultCode },
            { status: 201 }
          );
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
      PATCH: async ({ request }) => {
        if (!checkOrigin(request)) return respErr('Forbidden', { status: 403 });
        const session = await getAuth().api.getSession({
          headers: request.headers,
        });
        if (!session?.user) return respErr('Unauthorized', { status: 401 });
        try {
          const body = payoutSchema.parse(await request.json());
          const partner = await updatePartnerPayoutSettings({
            userId: session.user.id,
            ...body,
          });
          return respData({
            payoutMethod: partner.payoutMethod,
            payoutCurrency: partner.payoutCurrency,
            payoutAccountMask: partner.payoutAccountMask,
            minPayoutCents: partner.minPayoutCents,
          });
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
