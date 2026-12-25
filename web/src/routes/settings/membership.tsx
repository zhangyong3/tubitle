import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { toast } from 'sonner';

import { Link } from '@/core/i18n/navigation';
import {
  MONTHLY_PODCAST_LIMITS,
} from '@/config/learning-plans';
import {
  CREDITS_3000_PRODUCT_ID,
  getPricingProduct,
  listCreditTopupPackages,
  PRO_MONTHLY_PRODUCT_ID,
  PRO_YEARLY_PRODUCT_ID,
} from '@/config/pricing';
import { apiGet, apiPost } from '@/lib/api-client';
import {
  formatLocalReferencePrice,
  formatUsd,
} from '@/lib/currency-reference';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Membership = {
  plan: 'free' | 'pro';
  analysisDaily: number | null;
  libraryDaily: number | null;
  libraryTotal: number | null;
  credits: {
    balance: number;
    allowance: number;
    resetsAt: string;
    topupBalance?: number;
  };
  checkoutAvailable: boolean;
  yearlyCheckoutAvailable?: boolean;
  topupCheckoutAvailable?: Record<string, boolean>;
  betaEndsAt: string | null;
  trialEndsAt: string | null;
  trialOffer: { eligible: boolean } | null;
  referral?: {
    canBindCode: boolean;
    bound: {
      code: string;
      partnerName: string;
      attributionType: string;
      trialPerkDays: number;
      trialPerkCredits: number;
      fastTrack: boolean;
    } | null;
  } | null;
  subscription: {
    status: string;
    currentPeriodEnd: string;
    subscriptionNo: string;
  } | null;
};

function MembershipPage() {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [betaCode, setBetaCode] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [billing, setBilling] = useState<'yearly' | 'monthly'>('yearly');
  const [pendingProductId, setPendingProductId] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['membership'],
    queryFn: () => apiGet<Membership>('/api/user/membership'),
    refetchInterval: 15000,
  });
  const checkout = useMutation({
    mutationFn: (productId: string) => {
      setPendingProductId(productId);
      return apiPost<{ checkout_url: string }>('/api/payment/checkout', {
        product_id: productId,
        payment_provider: 'waffo',
        redirect: '/settings/membership',
        locale: getLocale(),
      });
    },
    onSuccess: ({ checkout_url }) => {
      window.location.assign(checkout_url);
    },
    onError: () => {
      setPendingProductId(null);
      toast.error(m['tubitle.membership.checkoutError']());
    },
  });
  const cancel = useMutation({
    mutationFn: () =>
      apiPost('/api/user/subscriptions/cancel', {
        subscriptionNo: query.data!.subscription!.subscriptionNo,
      }),
    onSuccess: () => {
      setCancelOpen(false);
      queryClient.invalidateQueries({ queryKey: ['membership'] });
      queryClient.invalidateQueries({ queryKey: ['billing'] });
      toast.success(m['settings.billing.cancel_success']());
    },
    onError: () => toast.error(m['settings.billing.cancel_failed']()),
  });
  const redeem = useMutation({
    mutationFn: (code: string) =>
      apiPost<{ proEndsAt: string; bonusCredits: number }>(
        '/api/invite-codes/redeem-beta',
        { code }
      ),
    onSuccess: () => {
      setBetaCode('');
      queryClient.invalidateQueries({ queryKey: ['membership'] });
      queryClient.invalidateQueries({ queryKey: ['user-credits'] });
      toast.success(m['tubitle.membership.beta_redeemed']());
    },
    onError: (error: Error) => {
      const messages: Record<string, () => string> = {
        INVALID_BETA_CODE: m['tubitle.membership.beta_invalid'],
        BETA_CODE_EXPIRED: m['tubitle.membership.beta_expired'],
        BETA_CODE_EXHAUSTED: m['tubitle.membership.beta_exhausted'],
        BETA_ALREADY_REDEEMED: m['tubitle.membership.beta_used'],
        BETA_ACTIVE_PRO: m['tubitle.membership.beta_active_pro'],
      };
      toast.error(
        (messages[error.message] ?? m['tubitle.membership.beta_failed'])()
      );
    },
  });
  const bindReferral = useMutation({
    mutationFn: (code: string) =>
      apiPost<{
        code: string;
        partnerName: string;
        trialPerkDays: number;
        trialPerkCredits: number;
      }>('/api/affiliate/bind', { code }),
    onSuccess: () => {
      setReferralCode('');
      queryClient.invalidateQueries({ queryKey: ['membership'] });
      toast.success(m['tubitle.membership.referral_applied']());
    },
    onError: (error: Error) => {
      const messages: Record<string, () => string> = {
        INVALID_CODE: m['tubitle.membership.referral_err_invalid'],
        CODE_NOT_FOUND: m['tubitle.membership.referral_err_not_found'],
        SELF_REFERRAL_FORBIDDEN: m['tubitle.membership.referral_err_self'],
        BIND_WINDOW_EXPIRED: m['tubitle.membership.referral_err_expired'],
        ALREADY_PAID: m['tubitle.membership.referral_err_paid'],
        ALREADY_BOUND: m['tubitle.membership.referral_err_bound'],
        ATTRIBUTION_LOCKED: m['tubitle.membership.referral_err_bound'],
      };
      toast.error(
        (
          messages[error.message] ?? m['tubitle.membership.referral_err_invalid']
        )()
      );
    },
  });
  const trial = useMutation({
    mutationFn: () => apiPost('/api/user/membership', {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['membership'] });
      queryClient.invalidateQueries({ queryKey: ['user-credits'] });
    },
    onError: (error: Error) => {
      toast.error(
        error.message === 'AI_TRIAL_DAILY_LIMIT'
          ? m['tubitle.membership.trial_daily_limit']()
          : m['tubitle.membership.trial_unavailable']()
      );
      queryClient.invalidateQueries({ queryKey: ['membership'] });
    },
  });
  const member = query.data;
  const locale = getLocale();
  const numFmt = new Intl.NumberFormat(locale);
  const memberDate = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
  });
  const monthlyProduct = getPricingProduct(PRO_MONTHLY_PRODUCT_ID)!;
  const yearlyProduct = getPricingProduct(PRO_YEARLY_PRODUCT_ID)!;
  const effectiveBilling =
    billing === 'yearly' && member?.yearlyCheckoutAvailable === false
      ? 'monthly'
      : billing;
  const selectedProProduct =
    effectiveBilling === 'yearly' ? yearlyProduct : monthlyProduct;
  const selectedProAvailable =
    effectiveBilling === 'yearly'
      ? !!member?.yearlyCheckoutAvailable
      : !!member?.checkoutAvailable;
  const price = formatUsd(selectedProProduct.priceInCents, locale);
  const originalPrice = selectedProProduct.originalPriceInCents
    ? formatUsd(selectedProProduct.originalPriceInCents, locale)
    : null;
  const localRef = formatLocalReferencePrice(
    selectedProProduct.priceInCents,
    locale
  );
  const topupPacks = listCreditTopupPackages();
  return (
    <div className="w-full max-w-4xl space-y-6 p-4 sm:p-6">
      <h1 className="text-2xl font-semibold">
        {m['tubitle.membership.title']()}
      </h1>
      {query.isPending ? (
        <p role="status">{m['tubitle.membership.loading']()}</p>
      ) : query.isError ? (
        <div role="alert">
          <p>{m['tubitle.membership.loadError']()}</p>
          <Button onClick={() => query.refetch()}>
            {m['tubitle.membership.retry']()}
          </Button>
        </div>
      ) : (
        member && (
          <>
            <Card>
              <CardHeader>
                <CardTitle>
                  {member.plan === 'pro' ? 'Pro' : m['tubitle.pricing.free']()}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {member.subscription && (
                  <p>
                    {member.subscription.status === 'pending_cancel'
                      ? m['tubitle.membership.expires']()
                      : m['tubitle.membership.paidThrough']()}{' '}
                    {memberDate.format(
                      new Date(member.subscription.currentPeriodEnd)
                    )}
                  </p>
                )}
                {member.trialEndsAt && (
                  <p>
                    {m['tubitle.membership.trial_until']({
                      date: memberDate.format(new Date(member.trialEndsAt)),
                    })}
                  </p>
                )}
                {member.trialOffer?.eligible && (
                  <div className="space-y-2">
                    <p>{m['tubitle.membership.trial_description']()}</p>
                    <Button
                      disabled={trial.isPending}
                      onClick={() => trial.mutate()}
                    >
                      {member.referral?.bound?.fastTrack &&
                      member.referral.bound.trialPerkDays > 7
                        ? m['tubitle.membership.trial_claim_days']({
                            days: member.referral.bound.trialPerkDays,
                            credits: member.referral.bound.trialPerkCredits,
                          })
                        : m['tubitle.membership.trial_claim']()}
                    </Button>
                  </div>
                )}
                {!member.subscription && member.betaEndsAt && (
                  <p>
                    {m['tubitle.membership.beta_until']({
                      date: memberDate.format(new Date(member.betaEndsAt)),
                    })}
                  </p>
                )}
                <ul className="list-disc space-y-2 pl-5">
                  {member.plan === 'pro' ? (
                    <>
                      <li>{m['tubitle.pricing.proVoice']()}</li>
                      <li>{m['tubitle.pricing.pro1']()}</li>
                      <li>{m['tubitle.pricing.pro2']()}</li>
                      <li>{m['tubitle.pricing.reviewModes']()}</li>
                      <li>{m['tubitle.pricing.freeCore6']()}</li>
                      <li>{m['tubitle.pricing.proPodcast']()}</li>
                      <li>
                        {m['tubitle.pricing.podcastLimit']({
                          count: MONTHLY_PODCAST_LIMITS.pro,
                        })}
                      </li>
                    </>
                  ) : (
                    <>
                      <li>{m['tubitle.pricing.freeCore1']()}</li>
                      <li>{m['tubitle.pricing.freeCore2']()}</li>
                      <li>{m['tubitle.pricing.freeCore3']()}</li>
                      <li>{m['tubitle.pricing.reviewModes']()}</li>
                      <li>{m['tubitle.pricing.offlineLookup']()}</li>
                      <li>{m['tubitle.pricing.freeCore6']()}</li>
                    </>
                  )}
                </ul>
                {member.credits?.topupBalance ? (
                  <p className="text-muted-foreground text-sm">
                    {m['tubitle.membership.topupBalance']({
                      count: numFmt.format(member.credits.topupBalance),
                    })}
                  </p>
                ) : null}
                {member.subscription?.status === 'active' && (
                  <div>
                    <Button
                      variant="outline"
                      onClick={() => setCancelOpen(true)}
                    >
                      {m['tubitle.membership.cancel']()}
                    </Button>
                  </div>
                )}
                {member.subscription && (
                  <Link href="/settings/billing" className="underline">
                    {m['tubitle.membership.manage']()}
                  </Link>
                )}
              </CardContent>
            </Card>
            {member.plan === 'free' &&
              (member.referral?.canBindCode || member.referral?.bound) && (
                <Card>
                  <CardHeader>
                    <CardTitle>
                      {m['tubitle.membership.referral_title']()}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {member.referral?.bound && (
                      <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">
                        {m['tubitle.membership.referral_bound']({
                          code: member.referral.bound.code,
                          partner: member.referral.bound.partnerName,
                          days: member.referral.bound.trialPerkDays,
                          credits: member.referral.bound.trialPerkCredits,
                        })}
                      </p>
                    )}
                    {member.referral?.canBindCode && (
                      <form
                        className="space-y-3"
                        onSubmit={(event) => {
                          event.preventDefault();
                          if (referralCode.trim() && !bindReferral.isPending)
                            bindReferral.mutate(referralCode.trim());
                        }}
                      >
                        <p className="text-muted-foreground text-sm">
                          {m['tubitle.membership.referral_desc']()}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Input
                            id="referral-code"
                            className="w-full sm:max-w-64"
                            placeholder={m[
                              'tubitle.membership.referral_placeholder'
                            ]()}
                            autoComplete="off"
                            autoCapitalize="characters"
                            spellCheck={false}
                            maxLength={32}
                            required
                            value={referralCode}
                            onChange={(event) =>
                              setReferralCode(event.target.value)
                            }
                          />
                          <Button
                            type="submit"
                            disabled={
                              !referralCode.trim() || bindReferral.isPending
                            }
                          >
                            {m['tubitle.membership.referral_apply']()}
                          </Button>
                        </div>
                      </form>
                    )}
                  </CardContent>
                </Card>
              )}
            {member.plan === 'free' && (
              <Card>
                <CardHeader>
                  <CardTitle>{m['tubitle.membership.beta_title']()}</CardTitle>
                </CardHeader>
                <CardContent>
                  <form
                    className="space-y-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (betaCode.trim() && !redeem.isPending)
                        redeem.mutate(betaCode.trim());
                    }}
                  >
                    <Label htmlFor="beta-code">
                      {m['tubitle.membership.beta_label']()}
                    </Label>
                    <div className="flex flex-wrap gap-2">
                      <Input
                        id="beta-code"
                        className="w-full sm:max-w-64"
                        autoComplete="off"
                        autoCapitalize="characters"
                        spellCheck={false}
                        maxLength={24}
                        required
                        value={betaCode}
                        onChange={(event) => setBetaCode(event.target.value)}
                      />
                      <Button
                        type="submit"
                        disabled={!betaCode.trim() || redeem.isPending}
                      >
                        {m['tubitle.membership.beta_submit']()}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}
            {member.plan === 'pro' && (
              <Card id="topups">
                <CardHeader>
                  <CardTitle>{m['tubitle.membership.topupTitle']()}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-muted-foreground text-sm">
                    {m['tubitle.membership.topupDescription']()}
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {topupPacks.map((pack) => {
                      const available =
                        !!member.topupCheckoutAvailable?.[pack.productId];
                      const packLocalRef = formatLocalReferencePrice(
                        pack.priceInCents,
                        locale
                      );
                      const isBest =
                        pack.productId === CREDITS_3000_PRODUCT_ID;
                      const isPendingThis =
                        checkout.isPending &&
                        pendingProductId === pack.productId;
                      return (
                        <div
                          key={pack.productId}
                          className="flex flex-col justify-between gap-4 rounded-xl border border-border p-4"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-semibold">
                                {m['tubitle.pricing.topupCredits']({
                                  count: numFmt.format(pack.credits),
                                })}
                              </p>
                              {isBest && (
                                <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary">
                                  {m['tubitle.pricing.topupBestValue']()}
                                </span>
                              )}
                            </div>
                            <p className="mt-2 text-2xl font-bold">
                              {formatUsd(pack.priceInCents, locale)}
                            </p>
                            {packLocalRef && (
                              <p className="text-muted-foreground text-xs">
                                {packLocalRef}
                              </p>
                            )}
                            <p className="text-muted-foreground mt-1 text-xs">
                              {m['tubitle.pricing.topupMinutes']({
                                standard: numFmt.format(
                                  Math.floor(pack.credits / 4)
                                ),
                                live: numFmt.format(
                                  Math.floor(pack.credits / 20)
                                ),
                              })}
                            </p>
                            <p className="text-muted-foreground mt-0.5 text-xs">
                              {m['tubitle.pricing.topupValidDays']()}
                            </p>
                          </div>
                          <Button
                            disabled={!available || checkout.isPending}
                            onClick={() => checkout.mutate(pack.productId)}
                          >
                            {isPendingThis
                              ? m['tubitle.membership.opening']()
                              : available
                                ? m['tubitle.membership.topupBuy']()
                                : m['tubitle.membership.topupUnavailable']()}
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                  {formatLocalReferencePrice(100, locale) && (
                    <p className="text-muted-foreground text-xs">
                      {m['tubitle.pricing.localPriceNote']()}
                    </p>
                  )}
                </CardContent>
              </Card>
            )}
            {member.plan === 'free' && (
              <Card>
                <CardHeader className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <CardTitle>
                        Pro · {price}
                        {effectiveBilling === 'yearly'
                          ? m['tubitle.membership.perYear']()
                          : m['tubitle.membership.perMonth']()}
                      </CardTitle>
                      {originalPrice && (
                        <>
                          <span className="text-muted-foreground text-sm line-through">
                            {originalPrice}
                          </span>
                          <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary">
                            {m['tubitle.pricing.earlyBirdBadge']()}
                          </span>
                        </>
                      )}
                    </div>
                    <div
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 p-0.5 text-xs"
                      role="group"
                    >
                      <button
                        type="button"
                        onClick={() => setBilling('monthly')}
                        className={`min-h-9 rounded-full px-3 py-1.5 font-medium transition ${
                          effectiveBilling === 'monthly'
                            ? 'bg-background text-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {m['tubitle.pricing.billingMonthly']()}
                      </button>
                      <button
                        type="button"
                        disabled={!member.yearlyCheckoutAvailable}
                        onClick={() => setBilling('yearly')}
                        className={`inline-flex min-h-9 items-center gap-1 rounded-full px-3 py-1.5 font-medium transition disabled:opacity-50 ${
                          effectiveBilling === 'yearly'
                            ? 'bg-background text-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <span>{m['tubitle.pricing.billingYearly']()}</span>
                        <span className="text-primary font-semibold">
                          {m['tubitle.pricing.saveYearly']()}
                        </span>
                      </button>
                    </div>
                  </div>
                  {localRef && (
                    <p className="text-muted-foreground text-xs">
                      {localRef}
                      {effectiveBilling === 'yearly'
                        ? m['tubitle.membership.perYear']()
                        : m['tubitle.membership.perMonth']()}{' '}
                      · {m['tubitle.pricing.localPriceNote']()}
                    </p>
                  )}
                </CardHeader>
                <CardContent className="space-y-4">
                  <p>
                    {effectiveBilling === 'yearly'
                      ? m['tubitle.membership.recurringYearly']()
                      : m['tubitle.membership.recurring']()}
                  </p>
                  <ul className="list-disc space-y-2 pl-5">
                    <li>{m['tubitle.pricing.proIncludesFree']()}</li>
                    <li>{m['tubitle.pricing.proVoice']()}</li>
                    <li>{m['tubitle.pricing.pro1']()}</li>
                    <li>{m['tubitle.pricing.pro2']()}</li>
                    <li>{m['tubitle.pricing.proPodcast']()}</li>
                    <li>
                      {m['tubitle.pricing.podcastLimit']({
                        count: MONTHLY_PODCAST_LIMITS.pro,
                      })}
                    </li>
                  </ul>
                  <Button
                    disabled={!selectedProAvailable || checkout.isPending}
                    onClick={() => checkout.mutate(selectedProProduct.productId)}
                  >
                    {checkout.isPending &&
                    pendingProductId === selectedProProduct.productId
                      ? m['tubitle.membership.opening']()
                      : selectedProAvailable
                        ? m['tubitle.membership.upgrade']()
                        : m['tubitle.membership.unavailable']()}
                  </Button>
                  {!selectedProAvailable && (
                    <p className="text-muted-foreground text-sm">
                      {m['tubitle.membership.paymentPending']()}
                    </p>
                  )}
                </CardContent>
              </Card>
            )}
          </>
        )
      )}
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{m['tubitle.membership.cancel']()}</DialogTitle>
            <DialogDescription>
              {m['tubitle.membership.cancelDescription']()}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setCancelOpen(false)}
              disabled={cancel.isPending}
            >
              {m['tubitle.membership.keep']()}
            </Button>
            <Button disabled={cancel.isPending} onClick={() => cancel.mutate()}>
              {m['tubitle.membership.confirmCancel']()}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
export const Route = createFileRoute('/settings/membership')({
  head: () => ({
    meta: [
      { title: m['tubitle.membership.title']() },
      { name: 'robots', content: 'noindex' },
    ],
  }),
  component: MembershipPage,
});
