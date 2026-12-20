import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { toast } from 'sonner';

import { Link } from '@/core/i18n/navigation';
import {
  MONTHLY_MEMBERSHIP_CREDITS,
  MONTHLY_PODCAST_LIMITS,
} from '@/config/learning-plans';
import { getPricingProduct, PRO_MONTHLY_PRODUCT_ID } from '@/config/pricing';
import { apiGet, apiPost } from '@/lib/api-client';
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
  checkoutAvailable: boolean;
  betaEndsAt: string | null;
  trialEndsAt: string | null;
  trialOffer: { eligible: boolean; available: boolean } | null;
  subscription: {
    status: string;
    currentPeriodEnd: string;
    subscriptionNo: string;
  } | null;
};

function MembershipPage() {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [betaCode, setBetaCode] = useState('');
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['membership'],
    queryFn: () => apiGet<Membership>('/api/user/membership'),
    refetchInterval: 15000,
  });
  const checkout = useMutation({
    mutationFn: () =>
      apiPost<{ checkout_url: string }>('/api/payment/checkout', {
        product_id: PRO_MONTHLY_PRODUCT_ID,
        payment_provider: 'waffo',
        redirect: '/settings/membership',
        locale: getLocale(),
      }),
    onSuccess: ({ checkout_url }) => {
      window.location.assign(checkout_url);
    },
    onError: () => toast.error(m['tubitle.membership.checkoutError']()),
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
  const trial = useMutation({
    mutationFn: () => apiPost('/api/user/membership', {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['membership'] });
      queryClient.invalidateQueries({ queryKey: ['user-credits'] });
    },
    onError: () => {
      toast.error(m['tubitle.membership.trial_unavailable']());
      queryClient.invalidateQueries({ queryKey: ['membership'] });
    },
  });
  const member = query.data;
  const memberDate = new Intl.DateTimeFormat(getLocale(), {
    dateStyle: 'medium',
  });
  const price = new Intl.NumberFormat(getLocale(), {
    style: 'currency',
    currency: 'USD',
  }).format(getPricingProduct(PRO_MONTHLY_PRODUCT_ID)!.priceInCents / 100);
  return (
    <div className="w-full max-w-4xl space-y-6 p-6">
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
                      disabled={!member.trialOffer.available || trial.isPending}
                      onClick={() => trial.mutate()}
                    >
                      {member.trialOffer.available
                        ? m['tubitle.membership.trial_claim']()
                        : m['tubitle.membership.trial_unavailable']()}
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
                  {member.plan !== 'pro' && (
                    <li>{m['tubitle.pricing.freeSubtitle']()}</li>
                  )}
                  <li>
                    {member.analysisDaily === null
                      ? m['tubitle.pricing.pro1']()
                      : m['tubitle.membership.analysis']({
                          count: member.analysisDaily,
                        })}
                  </li>
                  <li>
                    {member.plan === 'pro'
                      ? m['tubitle.pricing.pro2']()
                      : m['tubitle.pricing.free2']()}
                  </li>
                  <li>{m['tubitle.pricing.reviewModes']()}</li>
                  <li>
                    {member.plan === 'pro'
                      ? m['tubitle.membership.voice_pro']()
                      : m['tubitle.membership.voice_free']()}
                  </li>
                  <li>{m['tubitle.pricing.pro3']()}</li>
                  <li>{m['tubitle.pricing.ankiExport']()}</li>
                  <li>
                    {member.plan === 'pro'
                      ? m['tubitle.pricing.proPodcast']()
                      : m['tubitle.pricing.freePodcast']()}
                  </li>
                  <li>
                    {m['tubitle.pricing.podcastLimit']({
                      count: MONTHLY_PODCAST_LIMITS[member.plan],
                    })}
                  </li>
                </ul>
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
            {member.plan === 'free' && (
              <Card>
                <CardHeader>
                  <CardTitle>
                    Pro · {price}
                    {m['tubitle.membership.perMonth']()}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p>{m['tubitle.membership.recurring']()}</p>
                  <ul className="list-disc space-y-2 pl-5">
                    <li>{m['tubitle.pricing.pro1']()}</li>
                    <li>
                      {m['tubitle.pricing.monthlyCredits']({
                        count: MONTHLY_MEMBERSHIP_CREDITS.pro,
                      })}
                    </li>
                    <li>{m['tubitle.pricing.pro2']()}</li>
                    <li>{m['tubitle.pricing.reviewModes']()}</li>
                    <li>{m['tubitle.membership.voice_pro']()}</li>
                    <li>{m['tubitle.pricing.pro3']()}</li>
                    <li>{m['tubitle.pricing.ankiExport']()}</li>
                    <li>{m['tubitle.pricing.proPodcast']()}</li>
                    <li>
                      {m['tubitle.pricing.podcastLimit']({
                        count: MONTHLY_PODCAST_LIMITS.pro,
                      })}
                    </li>
                  </ul>
                  <Button
                    disabled={!member.checkoutAvailable || checkout.isPending}
                    onClick={() => checkout.mutate()}
                  >
                    {checkout.isPending
                      ? m['tubitle.membership.opening']()
                      : member.checkoutAvailable
                        ? m['tubitle.membership.upgrade']()
                        : m['tubitle.membership.unavailable']()}
                  </Button>
                  {!member.checkoutAvailable && (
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
