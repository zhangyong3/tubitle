import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const directory = await mkdtemp(join(tmpdir(), 'tubitle-system-health-'));
const dbUrl = `file:${directory}/test.db`;

Object.assign(process.env, {
  DATABASE_PROVIDER: 'sqlite',
  DATABASE_URL: dbUrl,
  AUTH_SECRET: 'isolated-system-health-test-secret-not-a-real-credential',
  NODE_ENV: 'test',
  VITE_APP_URL: 'http://localhost:3100',
});

execFileSync(
  process.execPath,
  [
    'node_modules/drizzle-kit/bin.cjs',
    'push',
    '--dialect=sqlite',
    '--schema=./src/config/db/schema.sqlite.ts',
    `--url=${dbUrl}`,
    '--force',
  ],
  { stdio: 'pipe', env: process.env }
);

const {
  buildWebhookPayload,
  computeErrorFingerprint,
  getSystemErrorGroupDetail,
  getSystemHealthReport,
  recordSystemError,
  resolveWebhookFormat,
  saveAlertWebhookConfig,
  sendTestWebhookAlert,
  updateSystemErrorGroup,
} = await import('../src/server/monitoring/system-health');

after(async () => {
  await rm(directory, { recursive: true, force: true });
});

test('fingerprinting collapses dynamic IDs and redacts sensitive fields', async () => {
  const fp1 = computeErrorFingerprint(
    'podcast',
    'TTS_FAILED',
    'Episode 550e8400-e29b-41d4-a716-446655440000 failed after 12345ms from 10.0.0.1'
  );
  const fp2 = computeErrorFingerprint(
    'podcast',
    'TTS_FAILED',
    'Episode 6ba7b810-9dad-11d1-80b4-00c04fd430c8 failed after 98765ms from 10.0.0.2'
  );
  assert.equal(fp1, fp2);

  const r1 = await recordSystemError({
    source: 'voice',
    severity: 'error',
    code: 'VOICE_SESSION_FAILED',
    title: '语音会话异常 (live)',
    message: 'Upstream rejected Bearer secret_abc123token for job 550e8400-e29b-41d4-a716-446655440000',
    context: {
      mode: 'live',
      apiKey: 'should-be-redacted',
      userEmail: 'private@example.com',
    },
    skipWebhook: true,
  });
  const r2 = await recordSystemError({
    source: 'voice',
    severity: 'error',
    code: 'VOICE_SESSION_FAILED',
    title: '语音会话异常 (live)',
    message: 'Upstream rejected Bearer another_token_xyz for job 6ba7b810-9dad-11d1-80b4-00c04fd430c8',
    context: { mode: 'live' },
    skipWebhook: true,
  });

  assert.ok(r1?.groupId);
  assert.equal(r1?.groupId, r2?.groupId);

  const detail = await getSystemErrorGroupDetail(r1!.groupId);
  assert.ok(detail);
  assert.equal(detail!.occurrences, 2);
  assert.equal(detail!.recentEvents.length, 2);
  assert.match(detail!.sampleMessage, /Bearer \[REDACTED\]/);
  assert.doesNotMatch(detail!.sampleMessage, /another_token_xyz/);
  assert.equal(detail!.recentEvents[1]?.context?.apiKey, '[REDACTED]');
  assert.equal(detail!.recentEvents[1]?.context?.userEmail, '[REDACTED]');
});

test('webhook alerting signs payload, enforces cooldown, fires on regression, and respects mute', async () => {
  const deliveries: { url: string; headers: Record<string, string>; body: any }[] = [];
  const mockFetch = (async (url: any, init: any) => {
    deliveries.push({
      url: String(url),
      headers: Object.fromEntries(
        Object.entries(init?.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)])
      ),
      body: JSON.parse(String(init?.body || '{}')),
    });
    return new Response('ok', { status: 200 });
  }) as typeof fetch;

  const secret = 'wh-hmac-test-secret';
  const saved = await saveAlertWebhookConfig({
    enabled: true,
    url: 'https://alerts.example.test/hook',
    format: 'generic',
    secret,
    minSeverity: 'error',
    cooldownMinutes: 30,
  });
  assert.equal(saved.enabled, true);
  assert.equal(saved.hasSecret, true);

  const t0 = new Date('2026-12-21T02:00:00.000Z');
  // 1) Warning below minSeverity='error' should NOT alert.
  const warnRes = await recordSystemError(
    {
      source: 'subtitle',
      severity: 'warning',
      code: 'AI_RETRY',
      message: 'Transient subtitle retry',
      now: t0,
    },
    mockFetch
  );
  assert.equal(warnRes?.alerted, false);
  assert.equal(deliveries.length, 0);

  // 2) Brand-new critical error triggers alert immediately with valid HMAC signature.
  const first = await recordSystemError(
    {
      source: 'payment',
      severity: 'critical',
      code: 'PAYMENT_WEBHOOK_WAFFO',
      title: '支付回调处理失败 (waffo)',
      message: 'Signature mismatch on order 123456',
      now: t0,
    },
    mockFetch
  );
  assert.equal(first?.alerted, true);
  assert.equal(deliveries.length, 1);
  const firstDelivery = deliveries[0];
  assert.equal(firstDelivery.body.event, 'system.error.alert');
  assert.equal(firstDelivery.body.isNew, true);
  assert.equal(firstDelivery.body.code, 'PAYMENT_WEBHOOK_WAFFO');

  const ts = firstDelivery.headers['x-tubitle-timestamp'];
  const expectedSig =
    'sha256=' +
    createHmac('sha256', secret)
      .update(`${ts}.${JSON.stringify(firstDelivery.body)}`)
      .digest('hex');
  assert.equal(firstDelivery.headers['x-tubitle-signature'], expectedSig);

  // 3) Same error 2 minutes later (inside 30m cooldown) must NOT re-alert.
  const second = await recordSystemError(
    {
      source: 'payment',
      severity: 'critical',
      code: 'PAYMENT_WEBHOOK_WAFFO',
      title: '支付回调处理失败 (waffo)',
      message: 'Signature mismatch on order 789012',
      now: new Date(t0.getTime() + 2 * 60_000),
    },
    mockFetch
  );
  assert.equal(second?.alerted, false);
  assert.equal(deliveries.length, 1);

  // 4) Resolve group, then error recurs 3 minutes later -> reopens & fires regression alert!
  await updateSystemErrorGroup({ id: first!.groupId, action: 'resolve' });
  const regressed = await recordSystemError(
    {
      source: 'payment',
      severity: 'critical',
      code: 'PAYMENT_WEBHOOK_WAFFO',
      title: '支付回调处理失败 (waffo)',
      message: 'Signature mismatch on order 345678',
      now: new Date(t0.getTime() + 3 * 60_000),
    },
    mockFetch
  );
  assert.equal(regressed?.alerted, true);
  assert.equal(deliveries.length, 2);
  assert.equal(deliveries[1].body.isRegression, true);
  const reopened = await getSystemErrorGroupDetail(first!.groupId);
  assert.equal(reopened?.status, 'open');

  // 5) Mute group -> never alerts even after cooldown expires.
  await updateSystemErrorGroup({ id: first!.groupId, action: 'mute' });
  const mutedRes = await recordSystemError(
    {
      source: 'payment',
      severity: 'critical',
      code: 'PAYMENT_WEBHOOK_WAFFO',
      title: '支付回调处理失败 (waffo)',
      message: 'Signature mismatch on order 999999',
      now: new Date(t0.getTime() + 120 * 60_000),
    },
    mockFetch
  );
  assert.equal(mutedRes?.alerted, false);
  assert.equal(deliveries.length, 2);

  // 6) Test webhook ping records delivery telemetry.
  const ping = await sendTestWebhookAlert(undefined, mockFetch);
  assert.equal(ping.ok, true);
  assert.equal(ping.status, 200);
  assert.equal(deliveries.length, 3);
  assert.equal(deliveries[2].body.event, 'system.error.test');
});

test('webhook auto-format detection builds Feishu, DingTalk, WeCom, Slack and Discord payloads', () => {
  assert.equal(
    resolveWebhookFormat('auto', 'https://open.feishu.cn/open-apis/bot/v2/hook/abc'),
    'feishu'
  );
  assert.equal(
    resolveWebhookFormat('auto', 'https://oapi.dingtalk.com/robot/send?access_token=abc'),
    'dingtalk'
  );
  assert.equal(
    resolveWebhookFormat('auto', 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=abc'),
    'wecom'
  );
  assert.equal(
    resolveWebhookFormat('auto', 'https://hooks.slack.com/services/T0/B0/XX'),
    'slack'
  );
  assert.equal(
    resolveWebhookFormat('auto', 'https://discord.com/api/webhooks/123/abc'),
    'discord'
  );

  const sample = {
    appName: 'Tubitle',
    event: 'system.error.alert' as const,
    isNew: true,
    isRegression: false,
    groupId: 'err_1',
    source: 'database' as const,
    severity: 'critical' as const,
    code: 'SQLITE_BUSY',
    title: 'Database busy',
    message: 'database is locked',
    occurrences: 3,
    occurredAt: '2026-12-21T02:00:00.000Z',
    dashboardUrl: 'http://localhost:3100/admin/health',
  };

  const feishu = buildWebhookPayload('feishu', sample, 'sec');
  assert.equal(feishu.msg_type, 'interactive');
  assert.ok(feishu.sign);
  assert.equal(buildWebhookPayload('dingtalk', sample).msgtype, 'markdown');
  assert.equal(buildWebhookPayload('wecom', sample).msgtype, 'markdown');
  assert.ok(Array.isArray(buildWebhookPayload('slack', sample).attachments));
  assert.ok(Array.isArray(buildWebhookPayload('discord', sample).embeds));
});

test('getSystemHealthReport aggregates KPIs, probes, timeline, and source breakdown', async () => {
  const report = await getSystemHealthReport({ hours: 24, status: 'all' });
  assert.equal(report.windowHours, 24);
  assert.equal(report.subsystems.length, 5);
  assert.equal(report.timeline.length, 24);
  assert.ok(report.kpis.totalErrors >= 2);
  assert.ok(report.sourceBreakdown.length >= 2);
  assert.ok(report.groups.length >= 2);
  assert.ok(report.webhook.lastStatus?.startsWith('ok'));

  await updateSystemErrorGroup({ action: 'resolve_all_open' });
  const afterResolve = await getSystemHealthReport({
    hours: 24,
    status: 'open',
  });
  assert.equal(afterResolve.kpis.openGroups, 0);
  assert.equal(afterResolve.groups.length, 0);
});

test('admin health handlers parse Request query and JSON body cleanly', async () => {
  const healthHandler = await import('../src/server/admin/handlers/health');
  const actor = { userId: 'admin-1', permissions: ['admin.*'] };

  const getResp = await healthHandler.GET({
    request: new Request('http://localhost:3100/api/admin/health?hours=168&status=all'),
    params: {},
    actor,
  });
  assert.equal(getResp.status, 200);
  const getJson = (await getResp.json()) as any;
  assert.equal(getJson.code, 0);
  assert.equal(getJson.data.windowHours, 168);

  const saveResp = await healthHandler.saveWebhook({
    request: new Request('http://localhost:3100/api/admin/health/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        enabled: true,
        url: 'https://open.feishu.cn/open-apis/bot/v2/hook/test-123',
        format: 'auto',
        minSeverity: 'error',
        cooldownMinutes: 10,
      }),
    }),
    params: {},
    actor,
  });
  assert.equal(saveResp.status, 200);
  const saveJson = (await saveResp.json()) as any;
  assert.equal(saveJson.code, 0);
  assert.equal(saveJson.data.resolvedFormat, 'feishu');
  assert.equal(saveJson.data.cooldownMinutes, 10);

  const patchResp = await healthHandler.patchGroup({
    request: new Request('http://localhost:3100/api/admin/health/group', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'resolve_all_open' }),
    }),
    params: {},
    actor,
  });
  assert.equal(patchResp.status, 200);
  const patchJson = (await patchResp.json()) as any;
  assert.equal(patchJson.code, 0);
  assert.equal(patchJson.data.updated, true);
});
