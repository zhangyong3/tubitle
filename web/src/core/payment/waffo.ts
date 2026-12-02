import { createHash, createSign } from 'node:crypto';
import {
  verifyWebhook,
  WaffoPancake,
  type TaxCategory,
} from '@waffo/pancake-ts';
import { and, eq } from 'drizzle-orm';

import { db } from '@/core/db';
import { order as orders } from '@/config/db/schema';
import { pricingCatalog, PRO_MONTHLY_PRODUCT_ID } from '@/config/pricing';

import {
  PaymentEventType,
  PaymentInterval,
  PaymentStatus,
  PaymentType,
  RefundStatus,
  SubscriptionCycleType,
  SubscriptionStatus,
  WebhookIgnoredError,
  type PaymentEvent,
  type PaymentOrder,
  type PaymentProvider,
  type PaymentRefund,
  type PaymentRefundRequest,
  type PaymentSession,
} from './types';

const proProduct = pricingCatalog[PRO_MONTHLY_PRODUCT_ID];
const proCurrency = proProduct.currency.toUpperCase();
const proAmount = (proProduct.priceInCents / 100).toFixed(2);

export function waffoCredentialsConfigured(c: Record<string, string>) {
  return (
    ['test', 'prod'].includes(c.waffo_environment) &&
    !!c.waffo_merchant_id &&
    !!c.waffo_private_key &&
    !!c.waffo_store_id &&
    !!c.waffo_pro_product_id
  );
}

export function waffoConfigured(c: Record<string, string>) {
  return c.waffo_enabled === 'true' && waffoCredentialsConfigured(c);
}

type RemoteOrder = {
  id: string;
  status: string;
  billingPeriod: string;
  buyerEmail: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  canceledAt?: string;
  subscriptionProduct: { id: string };
  priceSnapshot: {
    currency: string;
    regularPhase: { subtotal: string; total: string };
  };
  payments: {
    id: string;
    status: string;
    refundStatus?: string;
    createdAt: string;
    snapshotAmountDetails: { currency: string; total: string };
  }[];
};

type WaffoRefundTicket = {
  id: string;
  status: string;
  subjectId: string;
  versionData: {
    requestedAmount: { amount: string; currency: string } | null;
  } | null;
};

// Use the same PEM representation for SDK requests and the merchant refund endpoint.
function normalizeWaffoPrivateKey(raw: string): string {
  const pem = raw.replace(/\\n/g, '\n');
  const label = pem.includes('-----BEGIN RSA PRIVATE KEY-----')
    ? 'RSA PRIVATE KEY'
    : 'PRIVATE KEY';
  const body = pem
    .replace(`-----BEGIN ${label}-----`, '')
    .replace(`-----END ${label}-----`, '')
    .replace(/\s+/g, '');
  const lines = body.match(/.{1,64}/g)?.join('\n') ?? '';
  return `-----BEGIN ${label}-----\n${lines}\n-----END ${label}-----`;
}

export class WaffoProvider implements PaymentProvider {
  readonly name = 'waffo';
  private client: WaffoPancake;
  private readonly signingKey: string;
  constructor(public configs: Record<string, string>) {
    this.signingKey = normalizeWaffoPrivateKey(configs.waffo_private_key);
    this.client = new WaffoPancake({
      merchantId: configs.waffo_merchant_id,
      privateKey: this.signingKey,
      environment: configs.waffo_environment as 'test' | 'prod',
    });
  }
  async checkProduct() {
    const products = await this.client.graphql.query<{
      subscriptionProducts: {
        id: string;
        billingPeriod: string;
        prices: {
          currency: string;
          priceInfo: { amount: string; taxCategory: TaxCategory };
        }[];
      }[];
    }>({
      query: `query ($storeId: String!) { subscriptionProducts(storeId: $storeId) {
      id billingPeriod prices { currency priceInfo { amount taxCategory } } } }`,
      variables: { storeId: this.configs.waffo_store_id },
    });
    const product = products.data?.subscriptionProducts.find(
      (p) => p.id === this.configs.waffo_pro_product_id
    );
    if (products.errors?.length) throw new Error('Waffo product query failed');
    const price = product?.prices.find(
      (p) =>
        p.currency.toUpperCase() === proCurrency &&
        Number(p.priceInfo.amount) === Number(proAmount)
    );
    if (!product || product.billingPeriod !== 'monthly' || !price) {
      throw new Error(
        `Configure a Waffo ${proCurrency} ${proAmount} monthly subscription product`
      );
    }
    return { product, price };
  }
  async createPayment({ order }: { order: PaymentOrder }) {
    if (
      order.productId !== PRO_MONTHLY_PRODUCT_ID ||
      order.type !== PaymentType.SUBSCRIPTION ||
      order.price?.amount !== proProduct.priceInCents ||
      order.price.currency.toLowerCase() !== proProduct.currency
    ) {
      throw new Error(
        `Waffo supports only Tubitle Pro at ${proCurrency} ${proAmount}/month`
      );
    }
    const { product, price } = await this.checkProduct();
    const identity = order.customer?.metadata?.userId;
    if (!identity || !order.orderNo) throw new Error('Missing member identity');
    const result = await this.client.checkout.authenticated.create(
      {
        productId: product.id,
        currency: proCurrency,
        buyerIdentity: identity,
        priceSnapshot: {
          amount: proAmount,
          taxCategory: price.priceInfo.taxCategory,
        },
        buyerEmail: order.customer?.email,
        withTrial: false,
        allowPromotionCodes: false,
        successUrl: order.successUrl,
        orderMerchantExternalId: order.orderNo,
        metadata: { order_no: order.orderNo },
      },
      { idempotencyKey: order.orderNo }
    );
    // The URL contains a short-lived customer token; persistence strips it in payment/service.
    return {
      provider: this.name,
      checkoutParams: { productId: product.id },
      checkoutInfo: {
        sessionId: result.sessionId,
        checkoutUrl: result.checkoutUrl,
      },
      checkoutResult: { sessionId: result.sessionId },
      metadata: { order_no: order.orderNo },
    };
  }
  async getPaymentSession(): Promise<PaymentSession> {
    // A return URL is not proof of payment. Signed webhooks settle this provider.
    return { provider: this.name, paymentStatus: PaymentStatus.PROCESSING };
  }
  private async snapshot(
    id: string,
    linkedSubscriptionId?: string | null
  ): Promise<RemoteOrder> {
    const response = await this.client.graphql.query<{
      subscriptionOrder: RemoteOrder;
    }>({
      query: `query ($id: String!) { subscriptionOrder(id: $id) {
        id status buyerEmail billingPeriod currentPeriodStart currentPeriodEnd canceledAt
        subscriptionProduct { id } priceSnapshot { currency regularPhase { subtotal total } }
        payments { id status refundStatus createdAt snapshotAmountDetails { currency total } }
      } }`,
      variables: { id },
    });
    if (response.errors?.length)
      throw new Error('Waffo subscription query failed');
    const remote = response.data?.subscriptionOrder;
    if (
      !remote ||
      remote.id !== id ||
      (remote.id !== linkedSubscriptionId &&
        remote.subscriptionProduct.id !== this.configs.waffo_pro_product_id) ||
      remote.billingPeriod !== 'monthly' ||
      remote.priceSnapshot.currency.toUpperCase() !== 'USD'
    ) {
      throw new Error(
        'Waffo subscription does not match configured Pro product'
      );
    }
    return remote;
  }
  private session(remote: RemoteOrder): PaymentSession {
    const start = new Date(remote.currentPeriodStart),
      end = new Date(remote.currentPeriodEnd);
    if (
      !Number.isFinite(start.getTime()) ||
      !Number.isFinite(end.getTime()) ||
      end <= start
    )
      throw new Error('Invalid subscription period');
    const payment = remote.payments
      .filter((p) => p.status === 'succeeded')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    const status =
      remote.status === 'canceling'
        ? SubscriptionStatus.PENDING_CANCEL
        : ['canceled', 'closed', 'expired'].includes(remote.status)
          ? SubscriptionStatus.CANCELED
          : remote.status === 'active'
            ? SubscriptionStatus.ACTIVE
            : SubscriptionStatus.PAUSED;
    return {
      provider: this.name,
      paymentStatus: payment ? PaymentStatus.SUCCESS : PaymentStatus.PROCESSING,
      paymentInfo: payment
        ? {
            transactionId: payment.id,
            paymentAmount: Math.round(
              Number(payment.snapshotAmountDetails.total) * 100
            ),
            paymentCurrency:
              payment.snapshotAmountDetails.currency.toLowerCase(),
            paymentEmail: remote.buyerEmail,
            paidAt: new Date(payment.createdAt),
            subscriptionCycleType: SubscriptionCycleType.RENEWAL,
          }
        : undefined,
      subscriptionId: remote.id,
      subscriptionInfo: {
        subscriptionId: remote.id,
        productId: PRO_MONTHLY_PRODUCT_ID,
        status,
        amount: Math.round(
          Number(remote.priceSnapshot.regularPhase.subtotal) * 100
        ),
        currency: 'usd',
        interval: PaymentInterval.MONTH,
        intervalCount: 1,
        currentPeriodStart: start,
        currentPeriodEnd: end,
        canceledAt: remote.canceledAt ? new Date(remote.canceledAt) : undefined,
        canceledEndAt:
          status === SubscriptionStatus.PENDING_CANCEL ? end : undefined,
      },
      subscriptionResult: { id: remote.id, status: remote.status },
    };
  }
  async getPaymentEvent({ req }: { req: Request }): Promise<PaymentEvent> {
    const event = verifyWebhook(
      await req.text(),
      req.headers.get('X-Waffo-Signature'),
      {
        environment: this.configs.waffo_environment as 'test' | 'prod',
        ...(this.configs.waffo_webhook_public_key
          ? { publicKey: this.configs.waffo_webhook_public_key }
          : {}),
      }
    );
    if (
      event.storeId !== this.configs.waffo_store_id ||
      event.mode !== this.configs.waffo_environment
    )
      throw new Error('Wrong Waffo store or environment');
    const supported = [
      'subscription.activated',
      'subscription.renewed',
      'subscription.recovered',
      'subscription.canceling',
      'subscription.uncanceled',
      'subscription.canceled',
      'subscription.past_due',
    ];
    const isRefund = event.eventType === 'refund.succeeded';
    if (!supported.includes(event.eventType) && !isRefund)
      throw new WebhookIgnoredError(
        `Unhandled Waffo event: ${event.eventType}`
      );
    const data = event.data;
    if (
      typeof data.orderMerchantExternalId !== 'string' ||
      typeof data.orderId !== 'string'
    )
      throw new Error('Missing Waffo order identity');
    if (isRefund) {
      if (typeof data.paymentId !== 'string')
        throw new Error('Missing refunded payment identity');
      const [paid] = await db()
        .select()
        .from(orders)
        .where(
          and(
            eq(orders.transactionId, data.paymentId),
            eq(orders.paymentProvider, this.name)
          )
        )
        .limit(1);
      if (
        !paid ||
        (paid.orderNo !== data.orderMerchantExternalId &&
          paid.paymentType !== 'renew')
      )
        throw new Error('Refunded Waffo payment not found');
      return {
        eventType: PaymentEventType.PAYMENT_REFUNDED,
        eventResult: { eventId: event.eventId },
        paymentSession: {
          provider: this.name,
          paymentResult: { orderNo: paid.orderNo },
        },
      };
    }
    const [local] = await db()
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.orderNo, data.orderMerchantExternalId),
          eq(orders.paymentProvider, this.name)
        )
      )
      .limit(1);
    if (!local || local.productId !== PRO_MONTHLY_PRODUCT_ID)
      throw new Error('Waffo order not found');
    const remote = await this.snapshot(data.orderId, local.subscriptionId);
    if (data.merchantProvidedBuyerIdentity !== local.userId)
      throw new Error('Wrong Waffo member identity');
    if (local.subscriptionId && local.subscriptionId !== remote.id)
      throw new Error('Wrong Waffo subscription');
    const session = this.session(remote);
    session.paymentResult = { id: local.paymentSessionId };
    const initial = local.status === 'created' || local.status === 'pending';
    if (initial && !['active', 'canceling'].includes(remote.status))
      throw new Error('Waffo subscription is not paid and active');
    let eventType = initial
      ? PaymentEventType.CHECKOUT_SUCCESS
      : PaymentEventType.SUBSCRIBE_UPDATED;
    if (
      !initial &&
      ['subscription.renewed', 'subscription.recovered'].includes(
        event.eventType
      ) &&
      remote.status === 'active'
    )
      eventType = PaymentEventType.PAYMENT_SUCCESS;
    if (
      !initial &&
      session.subscriptionInfo?.status === SubscriptionStatus.CANCELED
    )
      eventType = PaymentEventType.SUBSCRIBE_CANCELED;
    return {
      eventType,
      eventResult: { eventId: event.eventId, eventType: event.eventType },
      paymentSession: session,
    };
  }
  async refundPayment(request: PaymentRefundRequest): Promise<PaymentRefund> {
    if (
      !request.transactionId ||
      !Number.isSafeInteger(request.amount) ||
      request.amount <= 0
    )
      throw new Error(
        'Waffo refund requires a paid transaction and a positive amount'
      );
    const ref = `refund_${request.orderNo}`;
    // Business references are not unique at Waffo. Read before writing, and also
    // use the gateway idempotency key to cover timeouts and concurrent delivery.
    const response = await this.client.graphql.query<{
      refundTickets: WaffoRefundTicket[];
    }>({
      query: `query ($ref: String!) {
        refundTickets(filter: { refundTicketMerchantExternalId: { eq: $ref } }) {
          id status subjectId versionData { requestedAmount { amount currency } }
        }
      }`,
      variables: { ref },
    });
    if (response.errors?.length || !response.data?.refundTickets)
      throw new Error('Could not verify existing Waffo refund tickets');
    const tickets = response.data.refundTickets;
    if (tickets.length > 1)
      throw new Error('Multiple Waffo refund tickets require reconciliation');
    let ticket = tickets[0];
    if (
      ticket &&
      (ticket.subjectId !== request.transactionId ||
        !ticket.versionData?.requestedAmount ||
        Math.round(Number(ticket.versionData.requestedAmount.amount) * 100) !==
          request.amount ||
        ticket.versionData.requestedAmount.currency.toLowerCase() !==
          request.currency.toLowerCase())
    )
      throw new Error('Waffo refund ticket does not match this payment');
    if (!ticket) {
      // SDK 0.28 exposes this endpoint only on customer sessions. Use the
      // documented merchant API with the same canonical RSA signature as SDK.
      const path = '/v1/actions/refund-ticket/create-ticket';
      const body = JSON.stringify({
        paymentId: request.transactionId,
        reason: request.reason?.trim() || 'Refund requested by administrator',
        requestedAmount: {
          amount: (request.amount / 100).toFixed(2),
          currency: request.currency.toUpperCase(),
        },
        refundTicketMerchantExternalId: ref,
      });
      const timestamp = Math.floor(Date.now() / 1000).toString();
      const hash = createHash('sha256').update(body).digest('base64');
      const signature = createSign('sha256')
        .update(`POST\n${path}\n${timestamp}\n${hash}`)
        .sign(this.signingKey, 'base64');
      const result = await fetch(`https://api.waffo.ai${path}`, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'Content-Type': 'application/json',
          'X-Merchant-Id': this.configs.waffo_merchant_id,
          'X-Timestamp': timestamp,
          'X-Signature': signature,
          'X-Idempotency-Key': ref,
        },
        body,
      });
      const envelope = (await result.json()) as {
        data?: { ticket: WaffoRefundTicket };
        errors?: { message: string }[];
      };
      if (!result.ok || envelope.errors?.length || !envelope.data?.ticket?.id)
        throw new Error(
          envelope.errors?.[0]?.message || 'Waffo refund request failed'
        );
      ticket = envelope.data.ticket;
    }
    if (
      ![
        'pending',
        'approved',
        'processing',
        'under_review',
        'succeeded',
      ].includes(ticket.status)
    )
      throw new Error(
        `Waffo refund ticket is ${ticket.status}; check the Waffo dashboard`
      );
    return {
      refundId: ticket.id,
      amount: request.amount,
      status:
        ticket.status === 'succeeded'
          ? RefundStatus.SUCCEEDED
          : RefundStatus.PENDING,
      refundResult: { id: ticket.id, status: ticket.status },
    };
  }
  async cancelSubscription({ subscriptionId }: { subscriptionId: string }) {
    await this.client.orders.cancelSubscription({ orderId: subscriptionId });
    return this.session(await this.snapshot(subscriptionId, subscriptionId));
  }
}
