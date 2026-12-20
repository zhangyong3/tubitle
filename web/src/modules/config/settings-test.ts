/**
 * Server-side runner for settings tests.
 *
 * Safe side effects only: no orders are persisted, no webhooks fire —
 * just raw provider SDK calls to prove credentials work.
 *
 * Spec data lives in ./settings-test-specs so the client bundle can
 * import it without pulling provider SDKs.
 */

import { FalProvider } from '@/core/ai/fal';
import { ReplicateProvider } from '@/core/ai/replicate';
import { AIMediaType } from '@/core/ai/types';
import { ResendProvider } from '@/core/email/resend';
import {
  AlipayProvider,
  CreemProvider,
  PayPalProvider,
  StripeProvider,
  WechatPayProvider,
} from '@/core/payment';
import { PaymentType, type PaymentOrder } from '@/core/payment/types';
import {
  waffoCredentialsConfigured,
  WaffoProvider,
} from '@/core/payment/waffo';
import { R2Provider } from '@/core/storage/r2';
import { envConfigs } from '@/config';
import { getUniSeq } from '@/lib/hash';
import { generateAnalysis } from '@/core/ai/openai-analysis';

import type { TestResult } from './settings-test-specs';

export { getTestSpec, getTestableGroups } from './settings-test-specs';
export type { TestField, TestSpec, TestResult } from './settings-test-specs';

export async function runTest(
  group: string,
  inputs: Record<string, string>,
  configs: Record<string, string>
): Promise<TestResult> {
  try {
    switch (group) {
      case 'waffo': {
        if (!waffoCredentialsConfigured(configs))
          return {
            success: false,
            message:
              'Complete Waffo merchant, store, private key, environment and Pro product settings first.',
          };
        await new WaffoProvider(configs).checkProduct();
        return {
          success: true,
          message:
            'Waffo credentials and the configured monthly Pro price verified. No checkout or charge was created.',
          details: { environment: configs.waffo_environment },
        };
      }
      case 'resend':
        return await testResend(inputs, configs);
      case 'stripe':
        return await testStripe(inputs, configs);
      case 'creem':
        return await testCreem(inputs, configs);
      case 'paypal':
        return await testPaypal(inputs, configs);
      case 'alipay':
        return await testAlipay(inputs, configs);
      case 'wechat':
        return await testWechat(inputs, configs);
      case 'r2':
        return await testR2(inputs, configs);
      case 'openai':
        return await testOpenAI(inputs, configs);
      case 'anthropic':
        return await testAnthropic(inputs, configs);
      case 'replicate':
        return await testReplicate(inputs, configs);
      case 'fal':
        return await testFal(inputs, configs);
      default:
        return { success: false, message: `No test available for "${group}"` };
    }
  } catch (error: any) {
    return {
      success: false,
      message: error?.message || 'Test failed with unknown error',
    };
  }
}

function need(configs: Record<string, string>, keys: string[]): string | null {
  const missing = keys.filter((k) => !configs[k]);
  return missing.length ? `Missing config: ${missing.join(', ')}` : null;
}

function configuredAppName(configs: Record<string, string>) {
  return configs.app_name || envConfigs.app_name;
}

function configuredSuccessUrl(group: string, configs: Record<string, string>) {
  return `${configs.app_url || envConfigs.app_url || 'http://localhost:3000'}/admin/settings?test=${group}`;
}

function isPrivateOrLocalHostname(rawHost: string): {
  blocked: boolean;
  isLocalhost: boolean;
} {
  const host = rawHost.toLowerCase().replace(/^\[|\]$/g, '');
  const isLocalhost =
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '::1' ||
    /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host);
  if (isLocalhost) return { blocked: true, isLocalhost: true };
  if (host === '0.0.0.0' || host === '::') {
    return { blocked: true, isLocalhost: false };
  }

  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      a === 0
    ) {
      return { blocked: true, isLocalhost: false };
    }
  }

  if (
    /^(fc|fd)[0-9a-f]{2}:/i.test(host) ||
    /^fe[89ab][0-9a-f]:/i.test(host) ||
    host.startsWith('::ffff:')
  ) {
    return { blocked: true, isLocalhost: false };
  }

  return { blocked: false, isLocalhost: false };
}

function assertSafeCustomEndpoint(rawUrl: string, label: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error(`Invalid ${label} URL`);
  }
  const allowLocalhost = process.env.NODE_ENV !== 'production';
  const { blocked, isLocalhost } = isPrivateOrLocalHostname(parsed.hostname);

  if (parsed.protocol !== 'https:') {
    if (!(allowLocalhost && isLocalhost && parsed.protocol === 'http:')) {
      throw new Error(`${label} must use HTTPS`);
    }
  }
  if (blocked && !(allowLocalhost && isLocalhost)) {
    throw new Error(`${label} cannot point to a private or local address`);
  }
  return parsed.toString().replace(/\/+$/, '');
}

// --- Resend ---------------------------------------------------------------

async function testResend(
  inputs: Record<string, string>,
  configs: Record<string, string>
): Promise<TestResult> {
  const missing = need(configs, ['resend_api_key', 'resend_sender_email']);
  if (missing) return { success: false, message: missing };

  const provider = new ResendProvider({
    apiKey: configs.resend_api_key,
    defaultFrom: configs.resend_sender_email,
  });

  const result = await provider.sendEmail({
    to: inputs.to,
    subject: `[${configuredAppName(configs)}] Test email`,
    text: `This is a test email from ${configuredAppName(configs)} admin settings. If you received it, Resend is configured correctly.`,
  });

  if (!result.success) {
    return { success: false, message: result.error || 'Send failed' };
  }

  return {
    success: true,
    message: 'Email sent successfully',
    details: result.messageId ? { 'Message ID': result.messageId } : undefined,
  };
}

// --- Stripe ---------------------------------------------------------------

async function testStripe(
  inputs: Record<string, string>,
  configs: Record<string, string>
): Promise<TestResult> {
  const key = configs.stripe_secret_key || configs.stripe_api_key;
  if (!key)
    return { success: false, message: 'Missing config: stripe_secret_key' };

  const provider = new StripeProvider({
    secretKey: key,
    publishableKey: configs.stripe_publishable_key || '',
    signingSecret:
      configs.stripe_signing_secret ||
      configs.stripe_webhook_secret ||
      undefined,
    allowedPaymentMethods: ['card'],
  });

  const order: PaymentOrder = {
    type: PaymentType.ONE_TIME,
    orderNo: getUniSeq('TEST'),
    price: {
      amount: Number(inputs.amount) || 100,
      currency: (inputs.currency || 'usd').toLowerCase(),
    },
    description: inputs.description || 'Test checkout',
    successUrl: configuredSuccessUrl('stripe', configs),
    cancelUrl: configuredSuccessUrl('stripe', configs),
  };

  const session = await provider.createPayment({ order });
  return {
    success: true,
    message: 'Checkout session created',
    details: {
      'Session ID': session.checkoutInfo.sessionId,
      'Checkout URL': session.checkoutInfo.checkoutUrl,
    },
  };
}

// --- Creem ----------------------------------------------------------------

async function testCreem(
  inputs: Record<string, string>,
  configs: Record<string, string>
): Promise<TestResult> {
  const missing = need(configs, ['creem_api_key']);
  if (missing) return { success: false, message: missing };

  const provider = new CreemProvider({
    apiKey: configs.creem_api_key,
    signingSecret: configs.creem_signing_secret || undefined,
    environment:
      configs.creem_environment === 'production' ? 'production' : 'sandbox',
  });

  const order: PaymentOrder = {
    type: PaymentType.ONE_TIME,
    orderNo: getUniSeq('TEST'),
    productId: inputs.productId,
    description: inputs.description || 'Test checkout',
    successUrl: configuredSuccessUrl('creem', configs),
    cancelUrl: configuredSuccessUrl('creem', configs),
  };

  const session = await provider.createPayment({ order });
  return {
    success: true,
    message: 'Checkout session created',
    details: {
      'Session ID': session.checkoutInfo.sessionId,
      'Checkout URL': session.checkoutInfo.checkoutUrl,
    },
  };
}

// --- PayPal ---------------------------------------------------------------

async function testPaypal(
  inputs: Record<string, string>,
  configs: Record<string, string>
): Promise<TestResult> {
  const missing = need(configs, ['paypal_client_id', 'paypal_client_secret']);
  if (missing) return { success: false, message: missing };

  const provider = new PayPalProvider({
    clientId: configs.paypal_client_id,
    clientSecret: configs.paypal_client_secret,
    environment:
      configs.paypal_environment === 'live' ? 'production' : 'sandbox',
    webhookId: configs.paypal_webhook_id || undefined,
  });

  const order: PaymentOrder = {
    type: PaymentType.ONE_TIME,
    orderNo: getUniSeq('TEST'),
    price: {
      amount: Number(inputs.amount) || 100,
      currency: (inputs.currency || 'USD').toUpperCase(),
    },
    description: inputs.description || 'Test checkout',
    successUrl: configuredSuccessUrl('paypal', configs),
    cancelUrl: configuredSuccessUrl('paypal', configs),
  };

  const session = await provider.createPayment({ order });
  return {
    success: true,
    message: 'Checkout session created',
    details: {
      'Order ID': session.checkoutInfo.sessionId,
      'Approval URL': session.checkoutInfo.checkoutUrl,
    },
  };
}

// --- Alipay ---------------------------------------------------------------

async function testAlipay(
  inputs: Record<string, string>,
  configs: Record<string, string>
): Promise<TestResult> {
  const missing = need(configs, [
    'alipay_app_id',
    'alipay_private_key',
    'alipay_public_key',
  ]);
  if (missing) return { success: false, message: missing };

  const provider = new AlipayProvider({
    appId: configs.alipay_app_id,
    privateKey: configs.alipay_private_key,
    alipayPublicKey: configs.alipay_public_key,
    notifyUrl: configs.alipay_notify_url || undefined,
  });

  const order: PaymentOrder = {
    type: PaymentType.ONE_TIME,
    orderNo: getUniSeq('TEST'),
    price: { amount: Number(inputs.amount) || 1, currency: 'CNY' },
    description: inputs.description || 'Test checkout',
    successUrl: configuredSuccessUrl('alipay', configs),
  };

  const session = await provider.createPayment({ order });
  return {
    success: true,
    message: 'Checkout created',
    details: {
      'Order No': session.checkoutInfo.sessionId,
      'Checkout URL': session.checkoutInfo.checkoutUrl,
    },
  };
}

// --- WeChat Pay -----------------------------------------------------------

async function testWechat(
  inputs: Record<string, string>,
  configs: Record<string, string>
): Promise<TestResult> {
  const missing = need(configs, [
    'wechat_app_id',
    'wechat_mch_id',
    'wechat_private_key',
    'wechat_api_v3_key',
    'wechat_serial_no',
  ]);
  if (missing) return { success: false, message: missing };

  const provider = new WechatPayProvider({
    appId: configs.wechat_app_id,
    mchId: configs.wechat_mch_id,
    apiV3Key: configs.wechat_api_v3_key,
    privateKey: configs.wechat_private_key,
    serialNo: configs.wechat_serial_no,
    notifyUrl: configs.wechat_notify_url || undefined,
  });

  const order: PaymentOrder = {
    type: PaymentType.ONE_TIME,
    orderNo: getUniSeq('TEST'),
    price: { amount: Number(inputs.amount) || 1, currency: 'CNY' },
    description: inputs.description || 'Test checkout',
  };

  const session = await provider.createPayment({ order });
  return {
    success: true,
    message: 'Checkout created',
    details: {
      'Order No': session.checkoutInfo.sessionId,
      'Checkout URL': session.checkoutInfo.checkoutUrl,
    },
  };
}

// --- Storage --------------------------------------------------------------

async function testR2(
  inputs: Record<string, string>,
  configs: Record<string, string>
): Promise<TestResult> {
  const missing = need(configs, [
    'r2_access_key',
    'r2_secret_key',
    'r2_bucket_name',
  ]);
  if (missing) return { success: false, message: missing };

  const endpoint = configs.r2_endpoint?.trim()
    ? assertSafeCustomEndpoint(configs.r2_endpoint, 'R2 endpoint')
    : undefined;

  const provider = new R2Provider({
    accountId: configs.r2_account_id || '',
    accessKeyId: configs.r2_access_key,
    secretAccessKey: configs.r2_secret_key,
    bucket: configs.r2_bucket_name,
    uploadPath: configs.r2_upload_path,
    region: 'auto',
    endpoint,
    publicDomain: configs.r2_domain || undefined,
  });

  const safeName = (inputs.filename || 'shipany-settings-test.txt').replace(
    /[^a-zA-Z0-9._-]/g,
    '_'
  );
  const key = `settings-test/${Date.now()}-${safeName}`;
  const body = Buffer.from(
    `ShipAny settings test\nTimestamp: ${new Date().toISOString()}\n`,
    'utf-8'
  );

  const result = await provider.uploadFile({
    body,
    key,
    contentType: 'text/plain',
  });

  if (!result.success) {
    return { success: false, message: result.error || 'Upload failed' };
  }

  const details: Record<string, string> = { Key: key };
  if (result.url) details['URL'] = result.url;
  if (result.location) details['Location'] = result.location;
  return { success: true, message: 'Uploaded test object', details };
}

// --- AI -------------------------------------------------------------------

async function testOpenAI(
  inputs: Record<string, string>,
  configs: Record<string, string>
): Promise<TestResult> {
  if (configs.openai_base_url?.trim()) {
    assertSafeCustomEndpoint(configs.openai_base_url, 'OpenAI base URL');
  }
  const model = inputs.model?.trim() || configs.openai_model;
  const { text, streamFailure } = await generateAnalysis(inputs.prompt, 'zh', { ...configs, openai_model: model });
  return {
    success: true,
    message: 'Sentence analysis completed',
    details: {
      Model: model,
      Reply: text.trim().slice(0, 200),
      ...(streamFailure && { Recovery: `Non-streaming retry (${streamFailure})` }),
    },
  };
}

async function testAnthropic(
  inputs: Record<string, string>,
  configs: Record<string, string>
): Promise<TestResult> {
  const missing = need(configs, ['anthropic_api_key']);
  if (missing) return { success: false, message: missing };

  const baseUrl = configs.anthropic_base_url?.trim()
    ? assertSafeCustomEndpoint(configs.anthropic_base_url, 'Anthropic base URL')
    : 'https://api.anthropic.com';
  const resp = await fetch(`${baseUrl}/v1/messages`, {
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(10_000),
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': configs.anthropic_api_key,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: inputs.model,
      max_tokens: 64,
      messages: [{ role: 'user', content: inputs.prompt }],
    }),
  });

  const data: any = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return {
      success: false,
      message: data?.error?.message || `Request failed (${resp.status})`,
    };
  }

  const reply = Array.isArray(data?.content)
    ? data.content
        .map((b: any) => b?.text || '')
        .join('')
        .trim()
    : '';
  return {
    success: true,
    message: 'Anthropic accepted the request',
    details: {
      Model: data?.model || inputs.model,
      Reply: reply.slice(0, 200) || '(empty)',
    },
  };
}

async function testReplicate(
  inputs: Record<string, string>,
  configs: Record<string, string>
): Promise<TestResult> {
  const missing = need(configs, ['replicate_api_token']);
  if (missing) return { success: false, message: missing };

  const provider = new ReplicateProvider({
    apiToken: configs.replicate_api_token,
  });
  const result = await provider.generate({
    params: {
      mediaType: AIMediaType.IMAGE,
      model: inputs.model,
      prompt: inputs.prompt,
    },
  });
  return {
    success: true,
    message: 'Replicate accepted the request',
    details: { 'Task ID': result.taskId, Status: result.taskStatus },
  };
}

async function testFal(
  inputs: Record<string, string>,
  configs: Record<string, string>
): Promise<TestResult> {
  const missing = need(configs, ['fal_api_key']);
  if (missing) return { success: false, message: missing };

  const provider = new FalProvider({ apiKey: configs.fal_api_key });
  const result = await provider.generate({
    params: {
      mediaType: AIMediaType.IMAGE,
      model: inputs.model,
      prompt: inputs.prompt,
    },
  });
  return {
    success: true,
    message: 'Fal accepted the request',
    details: { 'Task ID': result.taskId, Status: result.taskStatus },
  };
}
