import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { eq } from 'drizzle-orm';

const directory = await mkdtemp(join(tmpdir(), 'tubitle-affiliate-test-'));
Object.assign(process.env, {
  DATABASE_PROVIDER: 'sqlite',
  DATABASE_URL: `file:${directory}/test.db`,
  AUTH_SECRET: 'isolated-affiliate-test-secret-not-a-real-credential',
  CONFIG_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  NODE_ENV: 'test',
  VITE_APP_URL: 'http://localhost:3000',
});

execFileSync(
  process.execPath,
  [
    'node_modules/drizzle-kit/bin.cjs',
    'push',
    '--dialect=sqlite',
    '--schema=./src/config/db/schema.sqlite.ts',
    `--url=${process.env.DATABASE_URL}`,
    '--force',
  ],
  { stdio: 'pipe', env: process.env }
);

const { db } = await import('../src/core/db');
const {
  affiliateAttribution,
  affiliateCommission,
  affiliatePayout,
  aiProTrial,
  config,
  credit,
  order,
  user,
} = await import('../src/config/db/schema');
const {
  CREDITS_1000_PRODUCT_ID,
  CREDITS_3000_PRODUCT_ID,
  PRO_MONTHLY_PRODUCT_ID,
  PRO_YEARLY_PRODUCT_ID,
} = await import('../src/config/pricing');
const {
  applyForAffiliate,
  attributeUserOnSignup,
  bindAffiliatePromoCode,
  createPartnerLink,
  generateMonthlyPayouts,
  getCreatorDashboard,
  markPayoutPaid,
  matureEligibleCommissions,
  recordAffiliateClick,
  resolveActiveLinkByCode,
  updateAffiliatePartnerAdmin,
  updatePartnerPayoutSettings,
} = await import('../src/modules/affiliate/service');
const {
  handleSubscriptionRenewal,
  refundOrder,
  settleCheckoutOrder,
} = await import('../src/modules/payment/service');
const { claimAiTrial } = await import('../src/lib/ai-trial');
const { isSelfReferral } = await import('../src/lib/affiliate');

after(async () => {
  await rm(directory, { recursive: true, force: true });
});

const DAY = 86_400_000;

async function createUser(id: string, email: string, createdAt = new Date()) {
  await db().insert(user).values({
    id,
    name: id,
    email,
    createdAt,
  });
}

test('self-referral detection handles Gmail dot and plus aliases', () => {
  assert.equal(
    isSelfReferral({
      partnerUserId: 'p1',
      partnerEmail: 'lily.english@gmail.com',
      buyerUserId: 'b1',
      buyerEmail: 'lilyenglish+test@googlemail.com',
    }),
    true
  );
  assert.equal(
    isSelfReferral({
      partnerUserId: 'p1',
      partnerEmail: 'lily@gmail.com',
      buyerUserId: 'b1',
      buyerEmail: 'other@gmail.com',
      paymentEmail: 'lily+pay@gmail.com',
    }),
    true
  );
  assert.equal(
    isSelfReferral({
      partnerUserId: 'p1',
      partnerEmail: 'lily@gmail.com',
      buyerUserId: 'b1',
      buyerEmail: 'fan@example.com',
    }),
    false
  );
});

test('end-to-end affiliate lifecycle: apply, fast-track trial, 30% Pro subscription only, top-up excluded, renewal, refund void & clawback, CNY payout', async () => {
  const now = new Date('2026-12-01T00:00:00Z');
  await createUser('creator-1', 'lily@creator.test', now);
  await createUser('fan-monthly', 'fan1@example.test', now);
  await createUser('fan-yearly', 'fan2@example.test', now);
  await createUser('fan-organic', 'organic@example.test', now);
  await createUser(
    'fan-old',
    'old@example.test',
    new Date(now.getTime() - 10 * DAY)
  );
  await createUser('creator-alt', 'lily+alt@creator.test', now);

  // 1. Creator applies & admin approves
  const partner = await applyForAffiliate({
    userId: 'creator-1',
    desiredCode: 'lily',
    channelType: 'bilibili',
    channelUrl: 'https://space.bilibili.com/12345',
    contactInfo: 'wx_lily',
  });
  assert.equal(partner.defaultCode, 'LILY');
  assert.equal(partner.status, 'pending');
  assert.equal(await resolveActiveLinkByCode('LILY'), null);

  await updateAffiliatePartnerAdmin({
    partnerId: partner.id,
    status: 'active',
  });
  const resolved = await resolveActiveLinkByCode('lily');
  assert.ok(resolved);
  await recordAffiliateClick({
    partnerId: partner.id,
    linkId: resolved.link.id,
    now,
  });

  // Extra tracking link
  const biliLink = await createPartnerLink({
    userId: 'creator-1',
    code: 'lily_bili',
    label: 'B站12月口语教程',
  });
  assert.equal(biliLink.code, 'LILY_BILI');

  // Configure Alipay CNY payout ($20 min)
  const updatedPayoutCfg = await updatePartnerPayoutSettings({
    userId: 'creator-1',
    payoutMethod: 'alipay',
    payoutAccount: '13812348888',
  });
  assert.equal(updatedPayoutCfg.payoutCurrency, 'CNY');
  assert.equal(updatedPayoutCfg.minPayoutCents, 2000);
  assert.equal(updatedPayoutCfg.payoutAccountMask, '138****8888');

  // 2. Dual-track attribution
  await attributeUserOnSignup({
    userId: 'fan-monthly',
    userEmail: 'fan1@example.test',
    refCode: 'LILY',
    subId: 'yt_desc',
  });
  // Self-referral alias blocked
  await assert.rejects(
    bindAffiliatePromoCode({ userId: 'creator-alt', code: 'LILY', now }),
    { message: /own referral code/i }
  );
  // Old user (>7 days) blocked
  await assert.rejects(
    bindAffiliatePromoCode({ userId: 'fan-old', code: 'LILY', now }),
    { message: /7 days/i }
  );
  // Promo code binding for Xiaohongshu/Bilibili viewer
  const bound = await bindAffiliatePromoCode({
    userId: 'fan-yearly',
    code: 'lily_bili',
    now,
  });
  assert.equal(bound.code, 'LILY_BILI');
  assert.equal(bound.trialPerkDays, 10);
  assert.equal(bound.trialPerkCredits, 350);

  // 3. Affiliate fast-track extended trial bypasses organic daily cap
  await db()
    .insert(config)
    .values({ name: 'ai_trial_daily_claims', value: '0' });
  await assert.rejects(claimAiTrial('fan-organic', now), {
    message: 'AI_TRIAL_DAILY_LIMIT',
  });
  const affTrial = await claimAiTrial('fan-yearly', now);
  assert.ok(affTrial);
  assert.equal(affTrial.endsAt.getTime(), now.getTime() + 10 * DAY);
  const [trialCredit] = await db()
    .select()
    .from(credit)
    .where(eq(credit.id, 'ai-trial:fan-yearly'));
  assert.equal(trialCredit.credits, 350);

  // 4. Pro Monthly checkout ($6.90 -> net $6.55 -> 30% = $1.97 = 197 cents)
  await db().insert(order).values({
    id: 'ord-m-1',
    orderNo: 'ORD-M-1',
    userId: 'fan-monthly',
    userEmail: 'fan1@example.test',
    status: 'created',
    amount: 690,
    currency: 'usd',
    productId: PRO_MONTHLY_PRODUCT_ID,
    paymentType: 'subscription',
    paymentInterval: 'month',
    paymentProvider: 'waffo',
    paymentSessionId: 'sess-m-1',
    checkoutInfo: '{}',
  });
  const [ordM1] = await db()
    .select()
    .from(order)
    .where(eq(order.orderNo, 'ORD-M-1'));
  await settleCheckoutOrder(
    ordM1,
    {
      paymentStatus: 'paid',
      paymentResult: { id: 'sess-m-1' },
      paymentInfo: {
        transactionId: 'tx-m-1',
        paymentAmount: 690,
        paymentCurrency: 'usd',
        paidAt: now,
      },
      subscriptionId: 'sub-m-1',
      subscriptionResult: {},
      subscriptionInfo: {
        status: 'active',
        amount: 690,
        currency: 'usd',
        interval: 'month',
        intervalCount: 1,
        currentPeriodStart: now,
        currentPeriodEnd: new Date(now.getTime() + 30 * DAY),
      },
    },
    'waffo'
  );

  const [commM1] = await db()
    .select()
    .from(affiliateCommission)
    .where(eq(affiliateCommission.orderNo, 'ORD-M-1'));
  assert.ok(commM1);
  assert.equal(commM1.grossCents, 690);
  assert.equal(commM1.feeDeductCents, 35);
  assert.equal(commM1.netBaseCents, 655);
  assert.equal(commM1.commissionCents, 197);
  assert.equal(commM1.status, 'pending');

  // Verify 12-month window was locked on attribution
  const [attrM] = await db()
    .select()
    .from(affiliateAttribution)
    .where(eq(affiliateAttribution.userId, 'fan-monthly'));
  assert.ok(attrM.firstPaidAt);
  assert.ok(attrM.commissionUntil);

  // 5. Credit top-ups (1,000 and 3,000) MUST NOT generate commissions!
  for (const [idx, sku, amt] of [
    ['1', CREDITS_1000_PRODUCT_ID, 690],
    ['2', CREDITS_3000_PRODUCT_ID, 1690],
  ] as const) {
    const ordNo = `ORD-TOPUP-${idx}`;
    await db().insert(order).values({
      id: `ord-topup-${idx}`,
      orderNo: ordNo,
      userId: 'fan-monthly',
      userEmail: 'fan1@example.test',
      status: 'created',
      amount: amt,
      currency: 'usd',
      productId: sku,
      paymentType: 'one-time',
      paymentProvider: 'waffo',
      paymentSessionId: `sess-topup-${idx}`,
      checkoutInfo: '{}',
      creditsAmount: sku === CREDITS_1000_PRODUCT_ID ? 1000 : 3000,
      creditsValidDays: 180,
    });
    const [topupRow] = await db()
      .select()
      .from(order)
      .where(eq(order.orderNo, ordNo));
    await settleCheckoutOrder(
      topupRow,
      {
        paymentStatus: 'paid',
        paymentResult: { id: `sess-topup-${idx}` },
        paymentInfo: {
          transactionId: `tx-topup-${idx}`,
          paymentAmount: amt,
          paymentCurrency: 'usd',
          paidAt: now,
        },
      },
      'waffo'
    );
    const topupComms = await db()
      .select()
      .from(affiliateCommission)
      .where(eq(affiliateCommission.orderNo, ordNo));
    assert.equal(topupComms.length, 0, `${sku} must not earn commission`);
  }

  // 6. Pro Yearly checkout ($59.00 -> net $56.05 -> 30% = $16.82 = 1682 cents)
  await db().insert(order).values({
    id: 'ord-y-1',
    orderNo: 'ORD-Y-1',
    userId: 'fan-yearly',
    userEmail: 'fan2@example.test',
    status: 'created',
    amount: 5900,
    currency: 'usd',
    productId: PRO_YEARLY_PRODUCT_ID,
    paymentType: 'subscription',
    paymentInterval: 'year',
    paymentProvider: 'waffo',
    paymentSessionId: 'sess-y-1',
    checkoutInfo: '{}',
  });
  const [ordY1] = await db()
    .select()
    .from(order)
    .where(eq(order.orderNo, 'ORD-Y-1'));
  await settleCheckoutOrder(
    ordY1,
    {
      paymentStatus: 'paid',
      paymentResult: { id: 'sess-y-1' },
      paymentInfo: {
        transactionId: 'tx-y-1',
        paymentAmount: 5900,
        paymentCurrency: 'usd',
        paidAt: now,
      },
      subscriptionId: 'sub-y-1',
      subscriptionResult: {},
      subscriptionInfo: {
        status: 'active',
        amount: 5900,
        currency: 'usd',
        interval: 'year',
        intervalCount: 1,
        currentPeriodStart: now,
        currentPeriodEnd: new Date(now.getTime() + 365 * DAY),
      },
    },
    'waffo'
  );
  const [commY1] = await db()
    .select()
    .from(affiliateCommission)
    .where(eq(affiliateCommission.orderNo, 'ORD-Y-1'));
  assert.equal(commY1.commissionCents, 1682);

  // 7. Renewal inside 12-month window earns commission; renewal after 13 months does NOT
  const month2 = new Date(now.getTime() + 30 * DAY);
  await handleSubscriptionRenewal(
    {
      paymentStatus: 'paid',
      paymentResult: { id: 'ren-1' },
      paymentInfo: {
        transactionId: 'tx-ren-1',
        paymentAmount: 690,
        paymentCurrency: 'usd',
        paidAt: month2,
      },
      subscriptionId: 'sub-m-1',
      subscriptionInfo: {
        status: 'active',
        amount: 690,
        currency: 'usd',
        interval: 'month',
        intervalCount: 1,
        currentPeriodStart: month2,
        currentPeriodEnd: new Date(month2.getTime() + 30 * DAY),
      },
    },
    'waffo'
  );

  const month14 = new Date('2028-02-01T00:00:00Z');
  await handleSubscriptionRenewal(
    {
      paymentStatus: 'paid',
      paymentResult: { id: 'ren-14' },
      paymentInfo: {
        transactionId: 'tx-ren-14',
        paymentAmount: 690,
        paymentCurrency: 'usd',
        paidAt: month14,
      },
      subscriptionId: 'sub-m-1',
      subscriptionInfo: {
        status: 'active',
        amount: 690,
        currency: 'usd',
        interval: 'month',
        intervalCount: 1,
        currentPeriodStart: month14,
        currentPeriodEnd: new Date(month14.getTime() + 30 * DAY),
      },
    },
    'waffo'
  );

  const allCommsBeforeRefund = await db()
    .select()
    .from(affiliateCommission)
    .where(eq(affiliateCommission.partnerId, partner.id));
  // Expected: ORD-M-1 (197) + ORD-Y-1 (1682) + Month2 renewal (197) = 3 rows (Month14 excluded!)
  assert.equal(allCommsBeforeRefund.length, 3);
  const renewalComm = allCommsBeforeRefund.find(
    (c: any) => c.entryType === 'renewal'
  );
  assert.ok(renewalComm);
  assert.equal(renewalComm.commissionCents, 197);

  // 8. Refund during Net-30 hold voids pending commission (no clawback needed)
  // Mark renewal order amount = 0 so refundOrder skips external Waffo HTTP call in unit test
  await db()
    .update(order)
    .set({ paymentAmount: 0, amount: 0 })
    .where(eq(order.orderNo, renewalComm.orderNo));
  await refundOrder({
    orderNo: renewalComm.orderNo,
    operatorId: 'admin-1',
    reason: 'User requested refund',
  });
  const [voidedRenewal] = await db()
    .select()
    .from(affiliateCommission)
    .where(eq(affiliateCommission.id, renewalComm.id));
  assert.equal(voidedRenewal.status, 'voided');

  // 9. Net-30 maturation & Monthly CNY Payout generation
  // Total eligible after void: 197 + 1682 = 1879 cents ($18.79) < $20 min
  const after31Days = new Date(now.getTime() + 31 * DAY);
  const matured = await matureEligibleCommissions(after31Days);
  assert.equal(matured.matured, 2);

  const payoutAttempt1 = await generateMonthlyPayouts({
    periodLabel: '2026-12',
    cnyFxRate: 7.2,
    operatorId: 'admin-1',
    now: after31Days,
  });
  assert.equal(payoutAttempt1.created.length, 0);
  assert.equal(payoutAttempt1.skipped.length, 1);

  // Generate with ignoreMinimum=true (or after reaching $20)
  const payoutAttempt2 = await generateMonthlyPayouts({
    periodLabel: '2026-12',
    cnyFxRate: 7.2,
    ignoreMinimum: true,
    operatorId: 'admin-1',
    now: after31Days,
  });
  assert.equal(payoutAttempt2.created.length, 1);
  const draftPayout = payoutAttempt2.created[0];
  assert.equal(draftPayout.amountUsdCents, 1879);
  assert.equal(draftPayout.payoutCurrency, 'CNY');
  assert.equal(draftPayout.payoutMinor, Math.round(1879 * 7.2));

  await markPayoutPaid({
    payoutId: draftPayout.id,
    externalRef: 'ALIPAY-20270105-001',
    operatorId: 'admin-1',
  });

  const [paidPayout] = await db()
    .select()
    .from(affiliatePayout)
    .where(eq(affiliatePayout.id, draftPayout.id));
  assert.equal(paidPayout.status, 'paid');
  assert.equal(paidPayout.externalRef, 'ALIPAY-20270105-001');

  // 10. Post-payout refund creates negative clawback entry
  await db()
    .update(order)
    .set({ paymentAmount: 0, amount: 0 })
    .where(eq(order.orderNo, 'ORD-M-1'));
  await refundOrder({
    orderNo: 'ORD-M-1',
    operatorId: 'admin-1',
    reason: 'Late chargeback',
  });
  const clawbacks = await db()
    .select()
    .from(affiliateCommission)
    .where(eq(affiliateCommission.entryType, 'clawback'));
  assert.equal(clawbacks.length, 1);
  assert.equal(clawbacks[0].commissionCents, -197);
  assert.equal(clawbacks[0].status, 'approved');

  // 11. Creator dashboard reflects accurate funnel & balances
  const dash = await getCreatorDashboard('creator-1');
  assert.ok(dash);
  assert.equal(dash.stats.totalClicks, 1);
  assert.equal(dash.stats.totalSignups, 2);
  assert.equal(dash.stats.totalTrials, 1);
  assert.equal(dash.stats.totalPaidCustomers, 2);
  assert.equal(dash.stats.paidCents, 1879);
  assert.equal(dash.stats.approvedCents, -197);
  assert.equal(dash.payouts.length, 1);
});
