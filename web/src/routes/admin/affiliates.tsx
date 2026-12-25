import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Download, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import {
  AFFILIATE_DEFAULT_CNY_FX_RATE,
  formatMoneyCents,
  type AffiliateStatus,
  type AffiliateTier,
} from '@/lib/affiliate';
import { apiGet, apiPost } from '@/lib/api-client';
import { formatDateTime } from '@/lib/time';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type AdminTab = 'partners' | 'commissions' | 'payouts';

interface AdminPartner {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  status: AffiliateStatus;
  tier: AffiliateTier;
  defaultCode: string;
  commissionBps: number;
  recurringMonths: number;
  cookieDays: number;
  trialPerkDays: number;
  trialFastTrack: number;
  channelType: string;
  channelUrl: string;
  contactInfo: string;
  payoutMethod: string;
  payoutCurrency: 'USD' | 'CNY';
  payoutAccountMask: string;
  payoutAccountPlain: string;
  minPayoutCents: number;
  notes: string;
  createdAt: string;
  metrics: {
    clicks: number;
    signups: number;
    trials: number;
    paidUsers: number;
    trialConversionRate: number;
    refundRate: number;
    pendingCents: number;
    approvedUnpaidCents: number;
    paidCents: number;
  };
}

interface AdminCommission {
  id: string;
  partnerId: string;
  partnerCode: string;
  buyerEmail: string;
  orderNo: string;
  entryType: string;
  productId: string;
  grossCents: number;
  netBaseCents: number;
  commissionBps: number;
  commissionCents: number;
  status: string;
  maturedAt: string;
  payoutId: string | null;
  voidReason: string;
  createdAt: string;
}

interface AdminPayout {
  id: string;
  payoutNo: string;
  partnerId: string;
  partnerCode: string;
  partnerName: string;
  partnerEmail: string;
  periodLabel: string;
  amountUsdCents: number;
  payoutCurrency: 'USD' | 'CNY';
  fxRateMicros: number;
  payoutMinor: number;
  feeMinor: number;
  payoutMethod: string;
  payoutAccountMask: string;
  payoutAccountPlain: string;
  status: string;
  externalRef: string;
  paidAt: string | null;
  note: string;
  createdAt: string;
}

function AdminAffiliatesPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<AdminTab>('partners');
  const [statusFilter, setStatusFilter] = useState('all');

  // Edit partner modal
  const [editing, setEditing] = useState<AdminPartner | null>(null);
  const [editCommissionPct, setEditCommissionPct] = useState('30');
  const [editMonths, setEditMonths] = useState('12');
  const [editTrialDays, setEditTrialDays] = useState('10');
  const [editFastTrack, setEditFastTrack] = useState(true);
  const [editTier, setEditTier] = useState<AffiliateTier>('partner');
  const [editNotes, setEditNotes] = useState('');

  // Bonus modal
  const [bonusPartner, setBonusPartner] = useState<AdminPartner | null>(null);
  const [bonusUsd, setBonusUsd] = useState('50');
  const [bonusNote, setBonusNote] = useState('');

  // Generate payout modal
  const [genOpen, setGenOpen] = useState(false);
  const [periodLabel, setPeriodLabel] = useState(() =>
    new Date().toISOString().slice(0, 7)
  );
  const [cnyFxRate, setCnyFxRate] = useState(
    String(AFFILIATE_DEFAULT_CNY_FX_RATE)
  );
  const [ignoreMinimum, setIgnoreMinimum] = useState(false);

  // Mark paid modal
  const [markingPayout, setMarkingPayout] = useState<AdminPayout | null>(null);
  const [externalRef, setExternalRef] = useState('');
  const [payoutNote, setPayoutNote] = useState('');

  const query = useQuery({
    queryKey: ['admin-affiliates', tab, statusFilter],
    queryFn: () =>
      apiGet<{
        partners?: AdminPartner[];
        commissions?: AdminCommission[];
        payouts?: AdminPayout[];
      }>(
        `/api/admin/affiliates?tab=${tab}&status=${encodeURIComponent(statusFilter)}`
      ),
  });

  const actionMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiPost<any>('/api/admin/affiliates', payload),
    onSuccess: (res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['admin-affiliates'] });
      if (vars.action === 'mature_commissions') {
        toast.success(
          `Matured ${res.matured} commissions (voided ${res.voided})`
        );
      } else if (vars.action === 'generate_payouts') {
        setGenOpen(false);
        toast.success(
          `Created ${res.created?.length || 0} payouts (skipped ${res.skipped?.length || 0})`
        );
      } else if (vars.action === 'mark_payout_paid') {
        setMarkingPayout(null);
        setExternalRef('');
        setPayoutNote('');
        toast.success('Payout marked as paid');
      } else if (vars.action === 'add_bonus') {
        setBonusPartner(null);
        setBonusNote('');
        toast.success('Bonus commission added');
      } else {
        setEditing(null);
        toast.success('Updated');
      }
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const openEdit = (p: AdminPartner) => {
    setEditing(p);
    setEditCommissionPct(String(p.commissionBps / 100));
    setEditMonths(String(p.recurringMonths));
    setEditTrialDays(String(p.trialPerkDays));
    setEditFastTrack(p.trialFastTrack === 1);
    setEditTier(p.tier);
    setEditNotes(p.notes);
  };

  const exportPayoutsCsv = (rows: AdminPayout[]) => {
    const header = [
      'payout_no',
      'period',
      'partner_code',
      'partner_name',
      'method',
      'account',
      'usd_amount',
      'currency',
      'fx_rate',
      'payout_amount',
      'status',
      'external_ref',
    ];
    const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      header.join(','),
      ...rows.map((p) =>
        [
          p.payoutNo,
          p.periodLabel,
          p.partnerCode,
          p.partnerName,
          p.payoutMethod,
          p.payoutAccountPlain || p.payoutAccountMask,
          (p.amountUsdCents / 100).toFixed(2),
          p.payoutCurrency,
          (p.fxRateMicros / 1_000_000).toFixed(4),
          (p.payoutMinor / 100).toFixed(2),
          p.status,
          p.externalRef,
        ]
          .map(escape)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tubitle-affiliate-payouts-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const partners = query.data?.partners ?? [];
  const commissions = query.data?.commissions ?? [];
  const payouts = query.data?.payouts ?? [];

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Affiliate Management</h1>
          <p className="text-sm text-muted-foreground">
            30% recurring on Pro subscriptions (12m default) · Net-30 hold ·
            Alipay/WeChat CNY & Wise/PayPal USD
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={actionMutation.isPending}
            onClick={() =>
              actionMutation.mutate({ action: 'mature_commissions' })
            }
          >
            <RefreshCw className="mr-1.5 h-4 w-4" />
            Run Net-30 Maturation
          </Button>
          <Button size="sm" onClick={() => setGenOpen(true)}>
            Generate Monthly Payouts
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
        <div className="flex gap-2">
          {(['partners', 'commissions', 'payouts'] as AdminTab[]).map((t) => (
            <Button
              key={t}
              size="sm"
              variant={tab === t ? 'default' : 'outline'}
              onClick={() => {
                setTab(t);
                setStatusFilter('all');
              }}
            >
              {t === 'partners'
                ? 'Partners & Risk'
                : t === 'commissions'
                  ? 'Commission Ledger'
                  : 'Monthly Payouts'}
            </Button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All statuses</option>
            {tab === 'partners' && (
              <>
                <option value="pending">Pending</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="banned">Banned</option>
              </>
            )}
            {tab === 'commissions' && (
              <>
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="paid">Paid</option>
                <option value="voided">Voided</option>
                <option value="disputed">Disputed</option>
              </>
            )}
            {tab === 'payouts' && (
              <>
                <option value="draft">Draft</option>
                <option value="paid">Paid</option>
              </>
            )}
          </select>
          {tab === 'payouts' && payouts.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => exportPayoutsCsv(payouts)}
            >
              <Download className="mr-1.5 h-4 w-4" />
              Export CSV
            </Button>
          )}
        </div>
      </div>

      {/* Partners Tab */}
      {tab === 'partners' && (
        <Card>
          <CardHeader>
            <CardTitle>Partners ({partners.length})</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="py-2 pr-3">Creator / Code</th>
                  <th className="py-2 pr-3">Channel</th>
                  <th className="py-2 pr-3">Terms</th>
                  <th className="py-2 pr-3">Funnel (Clk/Reg/Tri/Paid)</th>
                  <th className="py-2 pr-3">Conv / Refund</th>
                  <th className="py-2 pr-3">Pending / Ready / Paid</th>
                  <th className="py-2 pr-3">Payout Account</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {partners.map((p) => {
                  const lowConvRisk =
                    p.metrics.trials >= 40 && p.metrics.trialConversionRate < 5;
                  return (
                    <tr key={p.id} className="border-b align-top last:border-0">
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold">
                          {p.userName}{' '}
                          <span className="font-mono text-xs text-primary">
                            [{p.defaultCode}]
                          </span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {p.userEmail}
                        </div>
                        <div className="mt-0.5 text-xs">
                          <span className="rounded bg-muted px-1.5 py-0.5 font-medium">
                            {p.status}
                          </span>{' '}
                          <span className="text-muted-foreground">
                            {p.tier}
                          </span>
                          {lowConvRisk && (
                            <span className="ml-1 rounded bg-destructive/15 px-1.5 py-0.5 text-destructive">
                              Low Conv Risk
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-xs">
                        <div>{p.channelType}</div>
                        <div className="max-w-44 truncate text-muted-foreground">
                          {p.channelUrl}
                        </div>
                        <div className="text-muted-foreground">
                          {p.contactInfo}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-xs whitespace-nowrap">
                        <div>
                          {(p.commissionBps / 100).toFixed(0)}% ·{' '}
                          {p.recurringMonths === 0
                            ? 'Lifetime'
                            : `${p.recurringMonths}m`}
                        </div>
                        <div className="text-muted-foreground">
                          Trial: {p.trialPerkDays}d{' '}
                          {p.trialFastTrack ? '(Fast-Track)' : '(Standard)'}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-xs whitespace-nowrap">
                        {p.metrics.clicks} / {p.metrics.signups} /{' '}
                        {p.metrics.trials} / {p.metrics.paidUsers}
                      </td>
                      <td className="py-2.5 pr-3 text-xs whitespace-nowrap">
                        <div>Conv: {p.metrics.trialConversionRate}%</div>
                        <div className="text-muted-foreground">
                          Ref: {p.metrics.refundRate}%
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-xs whitespace-nowrap">
                        <div>
                          P: {formatMoneyCents(p.metrics.pendingCents, 'USD')}
                        </div>
                        <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                          R:{' '}
                          {formatMoneyCents(
                            p.metrics.approvedUnpaidCents,
                            'USD'
                          )}
                        </div>
                        <div className="text-muted-foreground">
                          Paid: {formatMoneyCents(p.metrics.paidCents, 'USD')}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-xs">
                        {p.payoutMethod ? (
                          <>
                            <div className="font-medium">
                              {p.payoutMethod} ({p.payoutCurrency})
                            </div>
                            <div className="font-mono text-muted-foreground">
                              {p.payoutAccountPlain || p.payoutAccountMask}
                            </div>
                          </>
                        ) : (
                          <span className="text-muted-foreground">Not set</span>
                        )}
                      </td>
                      <td className="py-2.5 whitespace-nowrap">
                        <div className="flex flex-wrap gap-1">
                          {p.status !== 'active' && (
                            <Button
                              size="sm"
                              onClick={() =>
                                actionMutation.mutate({
                                  action: 'update_partner',
                                  partnerId: p.id,
                                  status: 'active',
                                })
                              }
                            >
                              Approve
                            </Button>
                          )}
                          {p.status === 'active' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                actionMutation.mutate({
                                  action: 'update_partner',
                                  partnerId: p.id,
                                  status: 'paused',
                                })
                              }
                            >
                              Pause
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEdit(p)}
                          >
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setBonusPartner(p)}
                          >
                            +Bonus
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Commissions Tab */}
      {tab === 'commissions' && (
        <Card>
          <CardHeader>
            <CardTitle>Commissions ({commissions.length})</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Partner</th>
                  <th className="py-2 pr-3">Order / Type</th>
                  <th className="py-2 pr-3">Buyer</th>
                  <th className="py-2 pr-3">Gross / Net</th>
                  <th className="py-2 pr-3">Commission</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {commissions.map((c) => (
                  <tr key={c.id} className="border-b last:border-0">
                    <td className="py-2 pr-3 text-xs whitespace-nowrap">
                      {formatDateTime(c.createdAt)}
                    </td>
                    <td className="py-2 pr-3 font-mono text-xs font-semibold">
                      {c.partnerCode}
                    </td>
                    <td className="py-2 pr-3 text-xs">
                      <div className="font-mono">{c.orderNo}</div>
                      <div className="text-muted-foreground">
                        {c.entryType} · {c.productId}
                      </div>
                    </td>
                    <td className="py-2 pr-3 text-xs">{c.buyerEmail}</td>
                    <td className="py-2 pr-3 text-xs whitespace-nowrap">
                      {formatMoneyCents(c.grossCents, 'USD')} /{' '}
                      {formatMoneyCents(c.netBaseCents, 'USD')}
                    </td>
                    <td className="py-2 pr-3 font-semibold whitespace-nowrap">
                      {formatMoneyCents(c.commissionCents, 'USD')}
                    </td>
                    <td className="py-2 pr-3 text-xs">
                      <div>{c.status}</div>
                      {c.voidReason && (
                        <div className="text-muted-foreground">
                          {c.voidReason}
                        </div>
                      )}
                    </td>
                    <td className="py-2 whitespace-nowrap">
                      {!c.payoutId && c.status !== 'paid' && (
                        <div className="flex gap-1">
                          {c.status !== 'approved' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                actionMutation.mutate({
                                  action: 'update_commission',
                                  commissionId: c.id,
                                  status: 'approved',
                                })
                              }
                            >
                              Approve
                            </Button>
                          )}
                          {c.status !== 'voided' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                actionMutation.mutate({
                                  action: 'update_commission',
                                  commissionId: c.id,
                                  status: 'voided',
                                  reason: 'Admin voided',
                                })
                              }
                            >
                              Void
                            </Button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Payouts Tab */}
      {tab === 'payouts' && (
        <Card>
          <CardHeader>
            <CardTitle>Monthly Payouts ({payouts.length})</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="py-2 pr-3">Payout No</th>
                  <th className="py-2 pr-3">Period</th>
                  <th className="py-2 pr-3">Partner</th>
                  <th className="py-2 pr-3">USD / FX</th>
                  <th className="py-2 pr-3">Transfer Amount</th>
                  <th className="py-2 pr-3">Channel & Account</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {payouts.map((p) => (
                  <tr key={p.id} className="border-b last:border-0">
                    <td className="py-2 pr-3 font-mono text-xs">
                      {p.payoutNo}
                    </td>
                    <td className="py-2 pr-3">{p.periodLabel}</td>
                    <td className="py-2 pr-3 text-xs">
                      <div className="font-semibold">
                        {p.partnerName} [{p.partnerCode}]
                      </div>
                      <div className="text-muted-foreground">
                        {p.partnerEmail}
                      </div>
                    </td>
                    <td className="py-2 pr-3 text-xs whitespace-nowrap">
                      <div>{formatMoneyCents(p.amountUsdCents, 'USD')}</div>
                      <div className="text-muted-foreground">
                        FX: {(p.fxRateMicros / 1_000_000).toFixed(4)}
                      </div>
                    </td>
                    <td className="py-2 pr-3 font-semibold whitespace-nowrap">
                      {formatMoneyCents(p.payoutMinor, p.payoutCurrency)}
                    </td>
                    <td className="py-2 pr-3 text-xs">
                      <div>{p.payoutMethod}</div>
                      <div className="font-mono text-muted-foreground">
                        {p.payoutAccountPlain || p.payoutAccountMask}
                      </div>
                    </td>
                    <td className="py-2 pr-3 text-xs">
                      <div>{p.status}</div>
                      {p.externalRef && (
                        <div className="font-mono text-muted-foreground">
                          {p.externalRef}
                        </div>
                      )}
                    </td>
                    <td className="py-2 whitespace-nowrap">
                      {p.status !== 'paid' && (
                        <Button
                          size="sm"
                          onClick={() => {
                            setMarkingPayout(p);
                            setExternalRef('');
                            setPayoutNote('');
                          }}
                        >
                          Mark Paid
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Edit Partner Dialog */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Partner · {editing?.defaultCode}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 py-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Commission (%)</Label>
              <Input
                type="number"
                value={editCommissionPct}
                onChange={(e) => setEditCommissionPct(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Recurring Months (0 = Lifetime)</Label>
              <Input
                type="number"
                value={editMonths}
                onChange={(e) => setEditMonths(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Viewer Trial Days</Label>
              <Input
                type="number"
                value={editTrialDays}
                onChange={(e) => setEditTrialDays(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Tier</Label>
              <select
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={editTier}
                onChange={(e) => setEditTier(e.target.value as AffiliateTier)}
              >
                <option value="starter">Starter</option>
                <option value="partner">Partner</option>
                <option value="ambassador">Ambassador</option>
              </select>
            </div>
            <div className="col-span-2 flex items-center gap-2">
              <input
                id="edit-fast-track"
                type="checkbox"
                checked={editFastTrack}
                onChange={(e) => setEditFastTrack(e.target.checked)}
              />
              <Label htmlFor="edit-fast-track">
                Enable Fast-Track Extended Trial Quota
              </Label>
            </div>
            <div className="col-span-2 space-y-1">
              <Label>Admin Notes</Label>
              <Input
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button
              disabled={actionMutation.isPending}
              onClick={() =>
                editing &&
                actionMutation.mutate({
                  action: 'update_partner',
                  partnerId: editing.id,
                  tier: editTier,
                  commissionBps: Math.round(Number(editCommissionPct) * 100),
                  recurringMonths: Number(editMonths),
                  trialPerkDays: Number(editTrialDays),
                  trialFastTrack: editFastTrack,
                  notes: editNotes,
                })
              }
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bonus Dialog */}
      <Dialog
        open={!!bonusPartner}
        onOpenChange={(o) => !o && setBonusPartner(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Bonus · {bonusPartner?.defaultCode}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label>Bonus Amount (USD)</Label>
              <Input
                type="number"
                value={bonusUsd}
                onChange={(e) => setBonusUsd(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Note</Label>
              <Input
                placeholder="e.g. Monthly 10-sale sprint bonus"
                value={bonusNote}
                onChange={(e) => setBonusNote(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBonusPartner(null)}>
              Cancel
            </Button>
            <Button
              disabled={!bonusNote.trim() || actionMutation.isPending}
              onClick={() =>
                bonusPartner &&
                actionMutation.mutate({
                  action: 'add_bonus',
                  partnerId: bonusPartner.id,
                  amountCents: Math.round(Number(bonusUsd) * 100),
                  note: bonusNote.trim(),
                })
              }
            >
              Add Bonus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Generate Payouts Dialog */}
      <Dialog open={genOpen} onOpenChange={setGenOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Generate Monthly Payout Batch</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label>Period Label (YYYY-MM)</Label>
              <Input
                value={periodLabel}
                onChange={(e) => setPeriodLabel(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>USD → CNY Settlement FX Rate</Label>
              <Input
                type="number"
                step="0.01"
                value={cnyFxRate}
                onChange={(e) => setCnyFxRate(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                id="ignore-min"
                type="checkbox"
                checked={ignoreMinimum}
                onChange={(e) => setIgnoreMinimum(e.target.checked)}
              />
              <Label htmlFor="ignore-min">
                Ignore minimum threshold ($20 CNY / $50 USD)
              </Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGenOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={actionMutation.isPending}
              onClick={() =>
                actionMutation.mutate({
                  action: 'generate_payouts',
                  periodLabel: periodLabel.trim(),
                  cnyFxRate: Number(cnyFxRate),
                  ignoreMinimum,
                })
              }
            >
              Generate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Mark Paid Dialog */}
      <Dialog
        open={!!markingPayout}
        onOpenChange={(o) => !o && setMarkingPayout(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark Paid · {markingPayout?.payoutNo}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">
              Transfer{' '}
              <strong>
                {markingPayout
                  ? formatMoneyCents(
                      markingPayout.payoutMinor,
                      markingPayout.payoutCurrency
                    )
                  : ''}
              </strong>{' '}
              via <strong>{markingPayout?.payoutMethod}</strong> to{' '}
              <span className="font-mono">
                {markingPayout?.payoutAccountPlain ||
                  markingPayout?.payoutAccountMask}
              </span>
            </p>
            <div className="space-y-1">
              <Label>External Transaction Reference</Label>
              <Input
                placeholder="Alipay / Wise / PayPal transaction ID"
                value={externalRef}
                onChange={(e) => setExternalRef(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Note (optional)</Label>
              <Input
                value={payoutNote}
                onChange={(e) => setPayoutNote(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMarkingPayout(null)}>
              Cancel
            </Button>
            <Button
              disabled={!externalRef.trim() || actionMutation.isPending}
              onClick={() =>
                markingPayout &&
                actionMutation.mutate({
                  action: 'mark_payout_paid',
                  payoutId: markingPayout.id,
                  externalRef: externalRef.trim(),
                  note: payoutNote.trim(),
                })
              }
            >
              Confirm Paid
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export const Route = createFileRoute('/admin/affiliates')({
  component: AdminAffiliatesPage,
});
