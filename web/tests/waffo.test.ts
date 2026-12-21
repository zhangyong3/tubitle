import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const dir = await mkdtemp(join(tmpdir(), 'tubitle-waffo-'));
Object.assign(process.env, {
  DATABASE_PROVIDER: 'sqlite',
  DATABASE_URL: `file:${dir}/test.db`,
  AUTH_SECRET: 'test-only-not-a-real-secret',
  NODE_ENV: 'test',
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
  { stdio: 'pipe' }
);
const { db } = await import('../src/core/db');
const { user, order, subscription } = await import('../src/config/db/schema');
const { WaffoProvider, waffoConfigured } =
  await import('../src/core/payment/waffo');
const { settleCheckoutOrder } = await import('../src/modules/payment/service');
const {
  CREDITS_1000_PRODUCT_ID,
  CREDITS_3000_PRODUCT_ID,
  getPricingProduct,
  PRO_MONTHLY_PRODUCT_ID,
  PRO_YEARLY_PRODUCT_ID,
} = await import('../src/config/pricing');
const { getMembershipCredits } = await import('../src/lib/membership-credits');
const { activeProSubscription, planFor } =
  await import('../src/lib/learning-plan');
const { isSecretConfigKey, filterPublicConfigs, saveConfigs, getAdminConfigs } =
  await import('../src/modules/config/service');
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const configs = {
  waffo_enabled: 'true',
  waffo_environment: 'test',
  waffo_merchant_id: 'MER_0000000000000000000000',
  waffo_store_id: 'store',
  waffo_pro_product_id: 'product',
  waffo_pro_yearly_product_id: 'product-yearly',
  waffo_credits_1000_product_id: 'product-topup-1000',
  waffo_credits_3000_product_id: 'product-topup-3000',
  waffo_private_key: keys.privateKey
    .export({ type: 'pkcs8', format: 'pem' })
    .toString(),
  waffo_webhook_public_key: keys.publicKey
    .export({ type: 'spki', format: 'pem' })
    .toString(),
};
const provider = new WaffoProvider(configs);
const remote = {
  id: 'remote-order',
  status: 'active',
  billingPeriod: 'monthly',
  buyerEmail: 'member@example.test',
  currentPeriodStart: new Date(Date.now() - 86400000).toISOString(),
  currentPeriodEnd: new Date(Date.now() + 86400000).toISOString(),
  subscriptionProduct: { id: 'product' },
  priceSnapshot: {
    currency: 'USD',
    regularPhase: { subtotal: '3.50', total: '3.50' },
  },
  payments: [
    {
      id: 'payment',
      status: 'succeeded',
      createdAt: new Date().toISOString(),
      snapshotAmountDetails: { total: '3.50', currency: 'USD' },
    },
  ],
};
const client = (provider as any).client;
client.graphql.query = async () => ({ data: { subscriptionOrder: remote } });
await db()
  .insert(user)
  .values({ id: 'member', name: 'Member', email: 'member@example.test' });
await db().insert(order).values({
  id: 'local-order',
  orderNo: 'local-order',
  userId: 'member',
  status: 'created',
  amount: 350,
  currency: 'usd',
  productId: PRO_MONTHLY_PRODUCT_ID,
  paymentProvider: 'waffo',
  paymentSessionId: 'checkout',
  checkoutInfo: '{}',
  paymentType: 'subscription',
  planName: 'Pro',
});
after(async () => {
  await rm(dir, { recursive: true, force: true });
});
function request(
  overrides: Record<string, unknown> = {},
  badSignature = false
) {
  const payload = JSON.stringify({
    id: 'evt',
    eventId: 'evt',
    eventType: 'subscription.activated',
    storeId: 'store',
    mode: 'test',
    timestamp: new Date().toISOString(),
    data: {
      orderId: remote.id,
      orderMerchantExternalId: 'local-order',
      merchantProvidedBuyerIdentity: 'member',
    },
    ...overrides,
  });
  const timestamp = Date.now().toString();
  const signature = sign(
    'RSA-SHA256',
    Buffer.from(`${timestamp}.${payload}`),
    keys.privateKey
  ).toString('base64');
  return new Request('https://app.example.test/api/payment/notify/waffo', {
    method: 'POST',
    body: payload,
    headers: {
      'X-Waffo-Signature': `t=${timestamp},v1=${badSignature ? 'invalid' : signature}`,
    },
  });
}
test('catalog prices match Scheme A early bird + top-ups; disabled or incomplete Waffo cannot sell', () => {
  const monthly = getPricingProduct(PRO_MONTHLY_PRODUCT_ID)!;
  assert.equal(monthly.priceInCents, 690);
  assert.equal(monthly.originalPriceInCents, 990);
  assert.equal(monthly.currency, 'usd');
  assert.equal(monthly.plan?.interval, 'month');

  const yearly = getPricingProduct(PRO_YEARLY_PRODUCT_ID)!;
  assert.equal(yearly.priceInCents, 5900);
  assert.equal(yearly.originalPriceInCents, 7900);
  assert.equal(yearly.plan?.interval, 'year');

  const topup1000 = getPricingProduct(CREDITS_1000_PRODUCT_ID)!;
  assert.equal(topup1000.priceInCents, 690);
  assert.equal(topup1000.credits, 1000);
  assert.equal(topup1000.creditsValidDays, 180);

  const topup3000 = getPricingProduct(CREDITS_3000_PRODUCT_ID)!;
  assert.equal(topup3000.priceInCents, 1690);
  assert.equal(topup3000.credits, 3000);
  assert.equal(topup3000.creditsValidDays, 180);

  assert.equal(waffoConfigured(configs), true);
  assert.equal(waffoConfigured({ ...configs, waffo_enabled: 'false' }), false);
  assert.equal(waffoConfigured({ ...configs, waffo_private_key: '' }), false);
});
test('private key is secret, masked in admin and excluded from public config', async () => {
  assert.equal(isSecretConfigKey('waffo_private_key'), true);
  await saveConfigs({ waffo_private_key: configs.waffo_private_key });
  assert.notEqual(
    (await getAdminConfigs()).waffo_private_key,
    configs.waffo_private_key
  );
  assert.deepEqual(
    filterPublicConfigs(configs, Object.keys(configs)).waffo_private_key,
    undefined
  );
});
test('rejects bad signature, wrong store, wrong environment and wrong member', async () => {
  await assert.rejects(provider.getPaymentEvent({ req: request({}, true) }));
  await assert.rejects(
    provider.getPaymentEvent({ req: request({ storeId: 'other' }) })
  );
  await assert.rejects(
    provider.getPaymentEvent({ req: request({ mode: 'prod' }) })
  );
  await assert.rejects(
    provider.getPaymentEvent({
      req: request({
        data: {
          orderId: remote.id,
          orderMerchantExternalId: 'local-order',
          merchantProvidedBuyerIdentity: 'other',
        },
      }),
    })
  );
});
test('verified activation settles once under duplicate delivery and grants Pro', async () => {
  const event = await provider.getPaymentEvent({ req: request() });
  assert.equal(event.eventType, 'checkout.success');
  const [local] = await db().select().from(order);
  await Promise.all([
    settleCheckoutOrder(local, event.paymentSession, 'waffo'),
    settleCheckoutOrder(local, event.paymentSession, 'waffo'),
  ]);
  assert.equal((await db().select().from(subscription)).length, 1);
  assert.equal(await planFor('member'), 'pro');
  assert.equal(
    (await activeProSubscription('member'))?.productId,
    PRO_MONTHLY_PRODUCT_ID
  );
});
test('reads cancellation at the original price after switching the checkout product', async () => {
  remote.status = 'canceled';
  const newProvider = new WaffoProvider({
    ...configs,
    waffo_pro_product_id: 'product-5-usd',
  });
  (newProvider as any).client.graphql.query = client.graphql.query;
  const event = await newProvider.getPaymentEvent({ req: request() });
  assert.equal(event.eventType, 'subscribe.canceled');
  assert.equal(event.paymentSession?.subscriptionInfo?.status, 'canceled');
  assert.equal(event.paymentSession?.subscriptionInfo?.amount, 350);
});
test('browser return cannot activate membership', async () => {
  assert.equal(
    (await provider.getPaymentSession()).paymentStatus,
    'processing'
  );
});

test('checkout binds member identity and forces USD 6.90 without trial', async () => {
  const originalQuery = client.graphql.query;
  const originalCreate = client.checkout.authenticated.create;
  let params: any;
  client.graphql.query = async () => ({
    data: {
      subscriptionProducts: [
        {
          id: 'product',
          billingPeriod: 'monthly',
          prices: [
            {
              currency: 'USD',
              priceInfo: { amount: '6.90', taxCategory: 'saas' },
            },
          ],
        },
      ],
    },
  });
  client.checkout.authenticated.create = async (input: any) => {
    params = input;
    return {
      sessionId: 'session',
      checkoutUrl: 'https://pancake.waffo.ai/checkout#token=short-lived',
    };
  };
  try {
    const result = await provider.createPayment({
      order: {
        type: 'subscription' as any,
        productId: PRO_MONTHLY_PRODUCT_ID,
        orderNo: 'new-order',
        price: { amount: 690, currency: 'usd' },
        customer: {
          email: 'member@example.test',
          metadata: { userId: 'member' },
        },
      },
    });
    assert.equal(params.buyerIdentity, 'member');
    assert.equal(params.orderMerchantExternalId, 'new-order');
    assert.deepEqual(params.priceSnapshot, {
      amount: '6.90',
      taxCategory: 'saas',
    });
    assert.equal(params.withTrial, false);
    assert.equal(params.allowPromotionCodes, false);
    assert.equal(
      JSON.stringify(result.checkoutResult).includes('token='),
      false
    );
    await assert.rejects(
      provider.createPayment({
        order: {
          type: 'subscription' as any,
          productId: PRO_MONTHLY_PRODUCT_ID,
          price: { amount: 1, currency: 'usd' },
        },
      })
    );
  } finally {
    client.graphql.query = originalQuery;
    client.checkout.authenticated.create = originalCreate;
  }
});
test('pending cancellation retains paid access; expired and canceled members become Free', async () => {
  const { eq } = await import('drizzle-orm');
  const sub = (await db().select().from(subscription))[0];
  await db()
    .update(subscription)
    .set({ status: 'pending_cancel' })
    .where(eq(subscription.id, sub.id));
  assert.equal(await planFor('member'), 'pro');
  await db()
    .update(subscription)
    .set({ currentPeriodEnd: new Date(Date.now() - 1000) })
    .where(eq(subscription.id, sub.id));
  assert.equal(await planFor('member'), 'free');
  await db()
    .update(subscription)
    .set({
      currentPeriodEnd: new Date(Date.now() + 86400000),
      status: 'canceled',
    })
    .where(eq(subscription.id, sub.id));
  assert.equal(await planFor('member'), 'free');
});

test('Waffo provides a merchant refund adapter', () => {
  assert.equal(typeof (provider as any).refundPayment, 'function');
});

test('merchant refund signs the exact body, uses paid currency/amount and reuses existing tickets', async () => {
  const { verify } = await import('node:crypto');
  const originalFetch = globalThis.fetch;
  const refundProvider = new WaffoProvider({
    ...configs,
    waffo_private_key: configs.waffo_private_key.replace(/\n/g, '\\n'),
  });
  const refundClient = (refundProvider as any).client;
  const originalQuery = refundClient.graphql.query;
  let calls = 0;
  let ticket: any;
  const input = {
    orderNo: 'refund-order',
    transactionId: 'PAY_original',
    amount: 500,
    currency: 'usd',
  };
  refundClient.graphql.query = async ({ query }: { query: string }) => {
    // Contract captured from Waffo live introspection on 2026-12-02.
    // The SDK docs show fields that the deployed GraphQL API rejects.
    assert.doesNotMatch(query, /\bpayment\s*\{|\brequestedAmountDetails\s*\{/);
    assert.match(query, /subjectId/);
    assert.match(query, /versionData\s*\{\s*requestedAmount\s*\{/);
    return { data: { refundTickets: ticket ? [ticket] : [] } };
  };
  globalThis.fetch = async (url, init) => {
    calls++;
    assert.equal(
      url,
      'https://api.waffo.ai/v1/actions/refund-ticket/create-ticket'
    );
    assert.equal(init?.redirect, 'manual');
    const body = String(init?.body);
    const headers = new Headers(init?.headers);
    const { createHash } = await import('node:crypto');
    const canonical = `POST\n/v1/actions/refund-ticket/create-ticket\n${headers.get('X-Timestamp')}\n${createHash('sha256').update(body).digest('base64')}`;
    assert.ok(
      verify(
        'sha256',
        Buffer.from(canonical),
        keys.publicKey,
        Buffer.from(headers.get('X-Signature')!, 'base64')
      )
    );
    assert.equal(headers.get('X-Idempotency-Key'), 'refund_refund-order');
    assert.equal(
      headers.has('Authorization'),
      false,
      'merchant signing, no customer impersonation'
    );
    const params = JSON.parse(body);
    assert.equal(params.paymentId, input.transactionId);
    assert.deepEqual(params.requestedAmount, {
      amount: '5.00',
      currency: 'USD',
    });
    ticket = {
      id: 'ticket',
      status: 'processing',
      subjectId: input.transactionId,
      versionData: { requestedAmount: params.requestedAmount },
    };
    return Response.json({ data: { ticket } });
  };
  try {
    assert.equal((await refundProvider.refundPayment(input)).status, 'pending');
    assert.equal((await refundProvider.refundPayment(input)).status, 'pending');
    assert.equal(calls, 1, 'retry does not create another ticket');
    ticket.status = 'succeeded';
    assert.equal(
      (await refundProvider.refundPayment(input)).status,
      'succeeded'
    );
    ticket.subjectId = 'other-payment';
    await assert.rejects(refundProvider.refundPayment(input), /does not match/);
    assert.equal(calls, 1);
    ticket = undefined;
    globalThis.fetch = async () =>
      Response.json(
        { errors: [{ message: 'Insufficient balance' }] },
        { status: 409 }
      );
    await assert.rejects(
      refundProvider.refundPayment(input),
      /Insufficient balance/
    );
    await assert.rejects(
      refundProvider.refundPayment({ ...input, transactionId: undefined }),
      /paid transaction/
    );
  } finally {
    globalThis.fetch = originalFetch;
    refundClient.graphql.query = originalQuery;
  }
});

test('async Waffo refund waits for verified success, keeps options and settles duplicate notifications once', async () => {
  const { eq } = await import('drizzle-orm');
  const { credit } = await import('../src/config/db/schema');
  const { refundOrder, handleWebhook } =
    await import('../src/modules/payment/service');
  const { getBalance } = await import('../src/modules/credits/service');
  await saveConfigs(configs);
  await db().insert(order).values({
    id: 'refund-local',
    orderNo: 'refund-local',
    userId: 'member',
    status: 'paid',
    amount: 500,
    paymentAmount: 350,
    currency: 'usd',
    paymentCurrency: 'usd',
    transactionId: 'PAY_refund',
    paymentProvider: 'waffo',
    checkoutInfo: '{}',
    paymentType: 'subscription',
    productId: PRO_MONTHLY_PRODUCT_ID,
    creditsAmount: 10,
  });
  await db().insert(credit).values({
    id: 'refund-credit',
    userId: 'member',
    orderNo: 'refund-local',
    transactionNo: 'refund-grant',
    transactionType: 'grant',
    transactionScene: 'payment',
    credits: 10,
    remainingCredits: 10,
    status: 'active',
  });
  const original = WaffoProvider.prototype.refundPayment;
  const originalQuery = client.graphql.query;
  let status = 'processing';
  let requests = 0;
  client.graphql.query = async () => ({
    data: {
      refundTickets: [
        {
          id: 'refund-ticket',
          status,
          subjectId: 'PAY_refund',
          versionData: { requestedAmount: { amount: '3.50', currency: 'USD' } },
        },
      ],
    },
  });
  WaffoProvider.prototype.refundPayment = async function (input) {
    requests++;
    assert.equal(input.amount, 350, 'refund actual charge, not list price');
    return original.call(provider, input);
  };
  const row = async () =>
    (
      await db().select().from(order).where(eq(order.orderNo, 'refund-local'))
    )[0];
  const notify = () =>
    handleWebhook({
      provider: 'waffo',
      req: request({
        eventType: 'refund.succeeded',
        data: {
          orderId: remote.id,
          orderMerchantExternalId: 'refund-local',
          paymentId: 'PAY_refund',
        },
      }),
    });
  try {
    const pending = await refundOrder({
      orderNo: 'refund-local',
      operatorId: 'admin',
      deductCredits: 4,
    });
    assert.equal(pending.refundStatus, 'pending');
    assert.equal(pending.creditsDeducted, 0);
    assert.equal((await row()).status, 'refunding');
    assert.equal((await row()).refundedAt, null);
    assert.equal(await getBalance('member'), 10);
    await assert.rejects(
      refundOrder({ orderNo: 'refund-local', operatorId: 'admin' }),
      /already in progress/
    );
    await assert.rejects(notify(), /not yet confirmed/);
    assert.equal((await row()).status, 'refunding');
    assert.equal(await getBalance('member'), 10);
    status = 'succeeded';
    await notify();
    assert.equal((await row()).status, 'refunded');
    assert.equal((await row()).refundAmount, 350);
    assert.equal(await getBalance('member'), 6);
    assert.equal(JSON.parse((await row()).refundResult!).operatorId, 'admin');
    await notify();
    assert.equal(await getBalance('member'), 6);
    assert.equal(
      requests,
      3,
      'initial request, lagging query and completion query'
    );
  } finally {
    WaffoProvider.prototype.refundPayment = original;
    client.graphql.query = originalQuery;
  }
});

test('Waffo one-time top-up pack settles via order.completed and adds to membership credits balance', async () => {
  const { eq } = await import('drizzle-orm');
  await db().insert(order).values({
    id: 'topup-order-1',
    orderNo: 'topup-order-1',
    userId: 'member',
    userEmail: 'member@example.test',
    status: 'created',
    amount: 690,
    currency: 'usd',
    productId: CREDITS_1000_PRODUCT_ID,
    productName: '1,000 Credits Top-up Pack',
    planName: 'Credits Top-up',
    creditsAmount: 1000,
    creditsValidDays: 180,
    paymentProvider: 'waffo',
    paymentSessionId: 'checkout-topup-1',
    checkoutInfo: '{}',
    paymentType: 'one-time',
  });
  const beforeCredits = await getMembershipCredits('member');
  const event = await provider.getPaymentEvent({
    req: request({
      eventType: 'order.completed',
      data: {
        orderId: 'ORD_topup_remote',
        orderStatus: 'completed',
        orderMerchantExternalId: 'topup-order-1',
        merchantProvidedBuyerIdentity: 'member',
        paymentId: 'PAY_topup_1',
        currency: 'USD',
        chargedAmount: '6.90',
        amount: '6.90',
        buyerEmail: 'member@example.test',
      },
    }),
  });
  assert.equal(event.eventType, 'checkout.success');
  const [local] = await db()
    .select()
    .from(order)
    .where(eq(order.orderNo, 'topup-order-1'));
  await settleCheckoutOrder(local, event.paymentSession, 'waffo');
  const afterCredits = await getMembershipCredits('member');
  assert.equal(afterCredits.topupBalance, 1000 + beforeCredits.topupBalance);
  assert.equal(afterCredits.balance, beforeCredits.balance + 1000);
});
