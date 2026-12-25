import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Copy, Plus } from 'lucide-react';
import { toast } from 'sonner';

import {
  AFFILIATE_CHANNELS,
  AFFILIATE_PAYOUT_METHODS,
  defaultCurrencyForMethod,
  defaultMinPayoutCentsForMethod,
  formatMoneyCents,
  type AffiliateChannel,
  type AffiliatePayoutMethod,
} from '@/lib/affiliate';
import { apiGet, apiPatch, apiPost } from '@/lib/api-client';
import { formatDateTime } from '@/lib/time';
import { m } from '@/paraglide/messages.js';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface AffiliateDashboardData {
  appUrl: string;
  dashboard: {
    partner: {
      id: string;
      status: 'pending' | 'active' | 'paused' | 'banned';
      tier: string;
      defaultCode: string;
      commissionBps: number;
      recurringMonths: number;
      cookieDays: number;
      trialPerkDays: number;
      trialFastTrack: boolean;
      channelType: string;
      channelUrl: string;
      contactInfo: string;
      payoutMethod: string;
      payoutCurrency: 'USD' | 'CNY';
      payoutAccountMask: string;
      minPayoutCents: number;
      approvedAt: string | null;
      createdAt: string;
    };
    stats: {
      totalClicks: number;
      totalSignups: number;
      totalTrials: number;
      totalPaidCustomers: number;
      pendingCents: number;
      approvedCents: number;
      paidCents: number;
      lifetimeEarnedCents: number;
    };
    links: Array<{
      id: string;
      code: string;
      label: string;
      targetPath: string;
      isPromoCode: number;
      clicks: number;
    }>;
    commissions: Array<{
      id: string;
      orderNo: string;
      entryType: string;
      productId: string;
      buyerMask: string;
      grossCents: number;
      netBaseCents: number;
      commissionBps: number;
      commissionCents: number;
      status: string;
      maturedAt: string;
      voidReason: string;
      createdAt: string;
    }>;
    payouts: Array<{
      id: string;
      payoutNo: string;
      periodLabel: string;
      amountUsdCents: number;
      payoutCurrency: 'USD' | 'CNY';
      fxRateMicros: number;
      payoutMinor: number;
      payoutMethod: string;
      payoutAccountMask: string;
      status: string;
      externalRef: string;
      paidAt: string | null;
      createdAt: string;
    }>;
  } | null;
}

const CHANNEL_LABELS: Record<AffiliateChannel, string> = {
  youtube: 'YouTube',
  bilibili: 'Bilibili (B站)',
  xiaohongshu: 'Xiaohongshu (小红书)',
  blog: 'Blog / Newsletter',
  other: 'Other',
};

const PAYOUT_METHOD_LABELS: Record<AffiliatePayoutMethod, string> = {
  alipay: 'Alipay / 支付宝 (CNY, $20 min)',
  wechat: 'WeChat Pay / 微信 (CNY, $20 min)',
  bank_cn: 'CN Bank Card / 国内银行卡 (CNY, $20 min)',
  wise: 'Wise (USD, $50 min)',
  paypal: 'PayPal (USD, $50 min)',
};

function AffiliateSettingsPage() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['affiliate-me'],
    queryFn: () => apiGet<AffiliateDashboardData>('/api/affiliate/me'),
  });

  // Application form state
  const [desiredCode, setDesiredCode] = useState('');
  const [channelType, setChannelType] = useState<AffiliateChannel>('youtube');
  const [channelUrl, setChannelUrl] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [notes, setNotes] = useState('');

  // Toolkit & payout state
  const [subTag, setSubTag] = useState('');
  const [newLinkCode, setNewLinkCode] = useState('');
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [payoutMethod, setPayoutMethod] =
    useState<AffiliatePayoutMethod>('alipay');
  const [payoutAccount, setPayoutAccount] = useState('');
  const [payoutContact, setPayoutContact] = useState('');

  const applyMutation = useMutation({
    mutationFn: () =>
      apiPost('/api/affiliate/me', {
        desiredCode,
        channelType,
        channelUrl,
        contactInfo,
        notes,
      }),
    onSuccess: () => {
      toast.success(m['settings.affiliate.apply_success']());
      queryClient.invalidateQueries({ queryKey: ['affiliate-me'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const createLinkMutation = useMutation({
    mutationFn: () =>
      apiPost('/api/affiliate/links', {
        code: newLinkCode,
        label: newLinkLabel,
      }),
    onSuccess: () => {
      setNewLinkCode('');
      setNewLinkLabel('');
      queryClient.invalidateQueries({ queryKey: ['affiliate-me'] });
      toast.success(m['settings.affiliate.create_link_btn']());
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const savePayoutMutation = useMutation({
    mutationFn: () =>
      apiPatch('/api/affiliate/me', {
        payoutMethod,
        payoutCurrency: defaultCurrencyForMethod(payoutMethod),
        payoutAccount,
        contactInfo: payoutContact || undefined,
      }),
    onSuccess: () => {
      setPayoutAccount('');
      toast.success(m['settings.affiliate.payout_saved']());
      queryClient.invalidateQueries({ queryKey: ['affiliate-me'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const copyText = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(m['settings.affiliate.copied']());
    } catch {
      toast.error('Copy failed');
    }
  };

  if (query.isPending) {
    return (
      <div className="w-full max-w-4xl p-6 text-sm text-muted-foreground">
        Loading...
      </div>
    );
  }

  const data = query.data;
  const dashboard = data?.dashboard ?? null;
  const baseUrl =
    data?.appUrl ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://tubitle.com');

  if (!dashboard) {
    return (
      <div className="w-full max-w-3xl space-y-6 p-4 sm:p-6">
        <div>
          <h1 className="text-2xl font-semibold">
            {m['settings.affiliate.title']()}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {m['settings.affiliate.subtitle']()}
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>{m['settings.affiliate.apply_title']()}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
              <li>{m['settings.affiliate.apply_rule_1']()}</li>
              <li>{m['settings.affiliate.apply_rule_2']()}</li>
              <li>{m['settings.affiliate.apply_rule_3']()}</li>
              <li>{m['settings.affiliate.apply_rule_4']()}</li>
            </ul>

            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (!applyMutation.isPending) applyMutation.mutate();
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="aff-code">
                    {m['settings.affiliate.field_code']()}
                  </Label>
                  <Input
                    id="aff-code"
                    placeholder="LILY"
                    maxLength={32}
                    required
                    value={desiredCode}
                    onChange={(e) => setDesiredCode(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="aff-channel">
                    {m['settings.affiliate.field_channel']()}
                  </Label>
                  <select
                    id="aff-channel"
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                    value={channelType}
                    onChange={(e) =>
                      setChannelType(e.target.value as AffiliateChannel)
                    }
                  >
                    {AFFILIATE_CHANNELS.map((c) => (
                      <option key={c} value={c}>
                        {CHANNEL_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="aff-url">
                  {m['settings.affiliate.field_channel_url']()}
                </Label>
                <Input
                  id="aff-url"
                  placeholder="https://youtube.com/@yourchannel"
                  required
                  value={channelUrl}
                  onChange={(e) => setChannelUrl(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="aff-contact">
                  {m['settings.affiliate.field_contact']()}
                </Label>
                <Input
                  id="aff-contact"
                  placeholder="WeChat ID / email"
                  required
                  value={contactInfo}
                  onChange={(e) => setContactInfo(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="aff-notes">
                  {m['settings.affiliate.field_notes']()}
                </Label>
                <Input
                  id="aff-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <Button type="submit" disabled={applyMutation.isPending}>
                {m['settings.affiliate.apply_submit']()}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { partner, stats, links, commissions, payouts } = dashboard;
  const ratePct = (partner.commissionBps / 100).toFixed(0);
  const monthsLabel =
    partner.recurringMonths === 0
      ? m['settings.affiliate.recurring_lifetime']()
      : m['settings.affiliate.recurring_months']({
          count: partner.recurringMonths,
        });
  const defaultLink = `${baseUrl}/r/${partner.defaultCode}${
    subTag.trim() ? `?sub=${encodeURIComponent(subTag.trim())}` : ''
  }`;
  const selectedCurrency = defaultCurrencyForMethod(payoutMethod);
  const selectedMin = (
    defaultMinPayoutCentsForMethod(payoutMethod) / 100
  ).toFixed(0);

  return (
    <div className="w-full max-w-5xl space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-semibold">
          {m['settings.affiliate.title']()}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {partner.status === 'pending' &&
            m['settings.affiliate.status_pending']()}
          {partner.status === 'active' &&
            m['settings.affiliate.status_active']({
              rate: ratePct,
              months: monthsLabel,
            })}
          {partner.status === 'paused' &&
            m['settings.affiliate.status_paused']()}
          {partner.status === 'banned' &&
            m['settings.affiliate.status_banned']()}
        </p>
      </div>

      {/* KPI Summary */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              {m['settings.affiliate.kpi_pending']()}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">
            {formatMoneyCents(stats.pendingCents, 'USD')}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              {m['settings.affiliate.kpi_approved']()}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {formatMoneyCents(stats.approvedCents, 'USD')}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              {m['settings.affiliate.kpi_paid']()}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">
            {formatMoneyCents(stats.paidCents, 'USD')}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              {m['settings.affiliate.kpi_funnel']()}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-lg font-semibold">
            {stats.totalClicks} / {stats.totalSignups} / {stats.totalTrials} /{' '}
            {stats.totalPaidCustomers}
          </CardContent>
        </Card>
      </div>

      {/* Promotion Toolkit */}
      <Card>
        <CardHeader>
          <CardTitle>{m['settings.affiliate.tools_title']()}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{m['settings.affiliate.promo_code_label']()}</Label>
              <div className="flex gap-2">
                <Input readOnly value={partner.defaultCode} />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => copyText(partner.defaultCode)}
                >
                  <Copy className="mr-1.5 h-4 w-4" />
                  {m['settings.affiliate.copy']()}
                </Button>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sub-tag">
                {m['settings.affiliate.sub_id_label']()}
              </Label>
              <Input
                id="sub-tag"
                placeholder="bili_ep1"
                value={subTag}
                onChange={(e) => setSubTag(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>{m['settings.affiliate.short_link_label']()}</Label>
            <div className="flex gap-2">
              <Input readOnly value={defaultLink} />
              <Button
                type="button"
                variant="outline"
                onClick={() => copyText(defaultLink)}
              >
                <Copy className="mr-1.5 h-4 w-4" />
                {m['settings.affiliate.copy']()}
              </Button>
            </div>
          </div>

          {partner.status === 'active' && (
            <div className="border-t pt-4">
              <p className="mb-2 text-sm font-medium">
                {m['settings.affiliate.create_link_title']()}
              </p>
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newLinkCode.trim() && !createLinkMutation.isPending)
                    createLinkMutation.mutate();
                }}
              >
                <Input
                  className="w-40"
                  placeholder="LILY_BILI"
                  value={newLinkCode}
                  onChange={(e) => setNewLinkCode(e.target.value)}
                />
                <Input
                  className="w-56"
                  placeholder="Bilibili Dec Video"
                  value={newLinkLabel}
                  onChange={(e) => setNewLinkLabel(e.target.value)}
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={!newLinkCode.trim() || createLinkMutation.isPending}
                >
                  <Plus className="mr-1 h-4 w-4" />
                  {m['settings.affiliate.create_link_btn']()}
                </Button>
              </form>
              {links.length > 0 && (
                <div className="mt-3 space-y-1.5 text-sm">
                  {links.map((l) => (
                    <div
                      key={l.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-1.5"
                    >
                      <div>
                        <span className="font-mono font-semibold">
                          {l.code}
                        </span>
                        {l.label ? (
                          <span className="ml-2 text-muted-foreground">
                            {l.label}
                          </span>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-muted-foreground">
                          {l.clicks} clicks
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => copyText(`${baseUrl}/r/${l.code}`)}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Payout Settings */}
      <Card>
        <CardHeader>
          <CardTitle>{m['settings.affiliate.payout_title']()}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {partner.payoutAccountMask && (
            <p className="text-sm text-muted-foreground">
              {m['settings.affiliate.payout_account_current']({
                mask: `${partner.payoutMethod.toUpperCase()} · ${partner.payoutAccountMask}`,
              })}
            </p>
          )}
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (payoutAccount.trim() && !savePayoutMutation.isPending)
                savePayoutMutation.mutate();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="payout-method">
                {m['settings.affiliate.payout_method']()}
              </Label>
              <select
                id="payout-method"
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                value={payoutMethod}
                onChange={(e) =>
                  setPayoutMethod(e.target.value as AffiliatePayoutMethod)
                }
              >
                {AFFILIATE_PAYOUT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {PAYOUT_METHOD_LABELS[pm]}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                {m['settings.affiliate.payout_min']({
                  amount: selectedMin,
                  currency: selectedCurrency,
                })}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="payout-account">
                {m['settings.affiliate.payout_account']()}
              </Label>
              <Input
                id="payout-account"
                placeholder="Alipay / Wise email / Bank card + Name"
                required
                value={payoutAccount}
                onChange={(e) => setPayoutAccount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="payout-contact">
                {m['settings.affiliate.field_contact']()}
              </Label>
              <Input
                id="payout-contact"
                placeholder={partner.contactInfo || 'WeChat / email'}
                value={payoutContact}
                onChange={(e) => setPayoutContact(e.target.value)}
              />
            </div>
            <div className="flex items-end">
              <Button
                type="submit"
                disabled={!payoutAccount.trim() || savePayoutMutation.isPending}
              >
                {m['settings.affiliate.payout_save']()}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Commission Ledger */}
      <Card>
        <CardHeader>
          <CardTitle>{m['settings.affiliate.commissions_title']()}</CardTitle>
        </CardHeader>
        <CardContent>
          {commissions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {m['settings.affiliate.commissions_empty']()}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Buyer</th>
                    <th className="py-2 pr-3">Net Base</th>
                    <th className="py-2 pr-3">Commission</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Matures</th>
                  </tr>
                </thead>
                <tbody>
                  {commissions.map((c) => (
                    <tr key={c.id} className="border-b last:border-0">
                      <td className="py-2 pr-3 whitespace-nowrap text-xs">
                        {formatDateTime(c.createdAt)}
                      </td>
                      <td className="py-2 pr-3">{c.entryType}</td>
                      <td className="py-2 pr-3 font-mono text-xs">
                        {c.buyerMask}
                      </td>
                      <td className="py-2 pr-3">
                        {formatMoneyCents(c.netBaseCents, 'USD')}
                      </td>
                      <td className="py-2 pr-3 font-semibold">
                        {formatMoneyCents(c.commissionCents, 'USD')}
                      </td>
                      <td className="py-2 pr-3">{c.status}</td>
                      <td className="py-2 whitespace-nowrap text-xs text-muted-foreground">
                        {formatDateTime(c.maturedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Payout History */}
      <Card>
        <CardHeader>
          <CardTitle>{m['settings.affiliate.payouts_title']()}</CardTitle>
        </CardHeader>
        <CardContent>
          {payouts.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {m['settings.affiliate.payouts_empty']()}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="py-2 pr-3">Payout No</th>
                    <th className="py-2 pr-3">Period</th>
                    <th className="py-2 pr-3">USD</th>
                    <th className="py-2 pr-3">Paid Amount</th>
                    <th className="py-2 pr-3">Channel</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Ref</th>
                  </tr>
                </thead>
                <tbody>
                  {payouts.map((p) => (
                    <tr key={p.id} className="border-b last:border-0">
                      <td className="py-2 pr-3 font-mono text-xs">
                        {p.payoutNo}
                      </td>
                      <td className="py-2 pr-3">{p.periodLabel}</td>
                      <td className="py-2 pr-3">
                        {formatMoneyCents(p.amountUsdCents, 'USD')}
                      </td>
                      <td className="py-2 pr-3 font-semibold">
                        {formatMoneyCents(p.payoutMinor, p.payoutCurrency)}
                      </td>
                      <td className="py-2 pr-3">
                        {p.payoutMethod} ({p.payoutAccountMask})
                      </td>
                      <td className="py-2 pr-3">{p.status}</td>
                      <td className="py-2 font-mono text-xs">
                        {p.externalRef || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export const Route = createFileRoute('/settings/affiliate')({
  head: () => ({
    meta: [
      { title: m['settings.affiliate.title']() },
      { name: 'robots', content: 'noindex' },
    ],
  }),
  component: AffiliateSettingsPage,
});
