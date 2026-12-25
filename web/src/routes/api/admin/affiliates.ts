import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import {
  AFFILIATE_STATUSES,
  AFFILIATE_TIERS,
} from '@/lib/affiliate';
import { respData, respErr } from '@/lib/resp';
import {
  addManualBonusCommission,
  AffiliateError,
  generateMonthlyPayouts,
  listAffiliatesForAdmin,
  listCommissionsForAdmin,
  listPayoutsForAdmin,
  markPayoutPaid,
  matureEligibleCommissions,
  updateAffiliatePartnerAdmin,
  updateCommissionStatusAdmin,
} from '@/modules/affiliate/service';
import {
  authenticateAdmin,
  checkSessionOrigin,
  requirePermission,
} from '@/server/admin/auth';
import { adminErrorResponse, readAdminJson } from '@/server/admin/execute';

const actionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('update_partner'),
    partnerId: z.string().min(1),
    status: z.enum(AFFILIATE_STATUSES).optional(),
    tier: z.enum(AFFILIATE_TIERS).optional(),
    commissionBps: z.number().int().min(0).max(8000).optional(),
    recurringMonths: z.number().int().min(0).max(120).optional(),
    cookieDays: z.number().int().min(7).max(180).optional(),
    trialPerkDays: z.number().int().min(7).max(30).optional(),
    trialFastTrack: z.boolean().optional(),
    minPayoutCents: z.number().int().min(100).max(1_000_000).optional(),
    notes: z.string().max(1000).optional(),
  }),
  z.object({
    action: z.literal('mature_commissions'),
  }),
  z.object({
    action: z.literal('update_commission'),
    commissionId: z.string().min(1),
    status: z.enum(['approved', 'voided', 'disputed']),
    reason: z.string().max(200).optional(),
  }),
  z.object({
    action: z.literal('add_bonus'),
    partnerId: z.string().min(1),
    amountCents: z.number().int().min(100).max(1_000_000),
    note: z.string().min(1).max(200),
  }),
  z.object({
    action: z.literal('generate_payouts'),
    periodLabel: z.string().min(4).max(32),
    cnyFxRate: z.number().positive().max(20).optional(),
    partnerId: z.string().optional(),
    ignoreMinimum: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('mark_payout_paid'),
    payoutId: z.string().min(1),
    externalRef: z.string().min(1).max(120),
    feeMinor: z.number().int().min(0).optional(),
    note: z.string().max(500).optional(),
  }),
]);

export const Route = createFileRoute('/api/admin/affiliates')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const actor = await authenticateAdmin(request);
          requirePermission(actor, 'admin.orders.read');
          const url = new URL(request.url);
          const tab = url.searchParams.get('tab') || 'partners';
          const status = url.searchParams.get('status') || 'all';
          const partnerId = url.searchParams.get('partnerId') || undefined;

          if (tab === 'commissions') {
            const commissions = await listCommissionsForAdmin({
              status,
              partnerId,
            });
            return respData({ commissions });
          }
          if (tab === 'payouts') {
            const payouts = await listPayoutsForAdmin({ status });
            return respData({ payouts });
          }
          const partners = await listAffiliatesForAdmin({ status });
          return respData({ partners });
        } catch (error) {
          return adminErrorResponse(error);
        }
      },
      POST: async ({ request }) => {
        try {
          const actor = await authenticateAdmin(request);
          checkSessionOrigin(request, actor);
          requirePermission(actor, 'admin.orders.write');
          const raw = await readAdminJson(request);
          const body = actionSchema.parse(raw);

          if (body.action === 'update_partner') {
            const updated = await updateAffiliatePartnerAdmin(body);
            return respData({ partner: updated });
          }
          if (body.action === 'mature_commissions') {
            const result = await matureEligibleCommissions();
            return respData(result);
          }
          if (body.action === 'update_commission') {
            await updateCommissionStatusAdmin(body);
            return respData({ ok: true });
          }
          if (body.action === 'add_bonus') {
            const result = await addManualBonusCommission(body);
            return respData(result, { status: 201 });
          }
          if (body.action === 'generate_payouts') {
            const result = await generateMonthlyPayouts({
              ...body,
              operatorId: actor.userId,
            });
            return respData(result);
          }
          if (body.action === 'mark_payout_paid') {
            const payout = await markPayoutPaid({
              ...body,
              operatorId: actor.userId,
            });
            return respData({ payout });
          }
          return respErr('Unknown action', { status: 400 });
        } catch (error) {
          if (error instanceof AffiliateError) {
            return respErr(error.message, { status: error.status });
          }
          return adminErrorResponse(error);
        }
      },
    },
  },
});
