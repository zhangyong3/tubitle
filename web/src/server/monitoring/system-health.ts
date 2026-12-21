import { createHash, createHmac } from 'node:crypto';
import { and, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';

import { envConfigs } from '@/config';
import {
  podcastEpisode,
  subtitleTranslation,
  systemErrorEvent,
  systemErrorGroup,
} from '@/config/db/schema';
import { db } from '@/core/db';
import { sqliteErrorCode } from '@/core/db/sqlite-retry';
import { getAllConfigs, saveConfigs } from '@/modules/config/service';
import { getUuid } from '@/lib/hash';

export const SYSTEM_ERROR_SOURCES = [
  'voice',
  'podcast',
  'subtitle',
  'payment',
  'database',
  'background',
  'api',
  'auth',
  'other',
] as const;
export type SystemErrorSource = (typeof SYSTEM_ERROR_SOURCES)[number];

export const SYSTEM_ERROR_SEVERITIES = ['critical', 'error', 'warning'] as const;
export type SystemErrorSeverity = (typeof SYSTEM_ERROR_SEVERITIES)[number];

export const SYSTEM_ERROR_STATUSES = [
  'open',
  'acknowledged',
  'resolved',
  'muted',
] as const;
export type SystemErrorStatus = (typeof SYSTEM_ERROR_STATUSES)[number];

export const WEBHOOK_FORMATS = [
  'auto',
  'generic',
  'feishu',
  'dingtalk',
  'wecom',
  'slack',
  'discord',
] as const;
export type WebhookFormat = (typeof WEBHOOK_FORMATS)[number];

export type HealthWindowHours = 24 | 168 | 720;

export interface RecordSystemErrorInput {
  source: SystemErrorSource;
  severity?: SystemErrorSeverity;
  code: string;
  title?: string;
  message?: string;
  error?: unknown;
  context?: Record<string, unknown>;
  now?: Date;
  skipWebhook?: boolean;
}

export interface SubsystemHealth {
  id: string;
  name: string;
  status: 'healthy' | 'degraded' | 'critical' | 'unconfigured';
  latencyMs?: number;
  summary: string;
  detail: string;
  errorCount: number;
  metrics?: Record<string, string | number>;
}

export interface HealthTimelineBucket {
  bucket: string;
  label: string;
  critical: number;
  error: number;
  warning: number;
  total: number;
}

export interface HealthSourceBreakdown {
  source: SystemErrorSource;
  count: number;
  openGroups: number;
  criticalCount: number;
  sharePct: number;
}

export interface ErrorGroupSummary {
  id: string;
  fingerprint: string;
  source: SystemErrorSource;
  severity: SystemErrorSeverity;
  code: string;
  title: string;
  sampleMessage: string;
  sampleStack: string | null;
  sampleContext: Record<string, unknown> | null;
  status: SystemErrorStatus;
  occurrences: number;
  windowOccurrences: number;
  firstSeenAt: string;
  lastSeenAt: string;
  lastAlertedAt: string | null;
  resolvedAt: string | null;
}

export interface ErrorGroupDetail extends ErrorGroupSummary {
  recentEvents: {
    id: string;
    severity: SystemErrorSeverity;
    code: string;
    message: string;
    context: Record<string, unknown> | null;
    occurredAt: string;
  }[];
}

export interface WebhookConfigSummary {
  enabled: boolean;
  url: string;
  format: WebhookFormat;
  resolvedFormat: Exclude<WebhookFormat, 'auto'>;
  hasSecret: boolean;
  minSeverity: SystemErrorSeverity;
  cooldownMinutes: number;
  lastStatus: string | null;
  lastAt: string | null;
  lastError: string | null;
}

export interface SystemHealthReport {
  generatedAt: string;
  windowHours: HealthWindowHours;
  overallStatus: 'healthy' | 'degraded' | 'critical';
  healthScore: number;
  kpis: {
    totalErrors: number;
    criticalErrors: number;
    openGroups: number;
    affectedSources: number;
    failedJobs: number;
    dbLatencyMs: number;
  };
  subsystems: SubsystemHealth[];
  timeline: HealthTimelineBucket[];
  sourceBreakdown: HealthSourceBreakdown[];
  groups: ErrorGroupSummary[];
  webhook: WebhookConfigSummary;
}

export interface WebhookDeliveryResult {
  ok: boolean;
  status: number | null;
  latencyMs: number;
  format: Exclude<WebhookFormat, 'auto'>;
  error?: string;
}

const SEVERITY_RANK: Record<SystemErrorSeverity, number> = {
  warning: 1,
  error: 2,
  critical: 3,
};

const SENSITIVE_KEY_RE =
  /secret|token|password|passwd|private|api[-_]?key|auth|cookie|authorization|credential|signature|email/i;

const SECRET_VALUE_PATTERNS: [RegExp, string][] = [
  [/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]'],
  [/\b(?:sk|sa_admin|pk|rk|whsec)_[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_KEY]'],
  [
    /((?:api[_-]?key|token|secret|password|authorization)\s*[:=]\s*["']?)[^\s"',;}{]+/gi,
    '$1[REDACTED]',
  ],
];

const EVENT_RETENTION_MS = 30 * 24 * 3600_000;
const PRUNE_INTERVAL_MS = 3600_000;
let lastPrunedAt = 0;
let recordingDepth = 0;

export function sanitizeErrorText(raw: string, maxLength = 1000): string {
  let text = String(raw ?? '').trim();
  for (const [pattern, replacement] of SECRET_VALUE_PATTERNS) {
    text = text.replace(pattern, replacement);
  }
  if (text.length > maxLength) {
    text = text.slice(0, maxLength - 1) + '…';
  }
  return text;
}

export function sanitizeContext(
  ctx?: Record<string, unknown>
): Record<string, unknown> | null {
  if (!ctx) return null;
  const clean: Record<string, unknown> = {};
  let count = 0;
  for (const [key, value] of Object.entries(ctx)) {
    if (count >= 20) break;
    if (value === undefined) continue;
    if (SENSITIVE_KEY_RE.test(key)) {
      clean[key] = '[REDACTED]';
    } else if (typeof value === 'string') {
      clean[key] = sanitizeErrorText(value, 240);
    } else if (
      typeof value === 'number' ||
      typeof value === 'boolean' ||
      value === null
    ) {
      clean[key] = value;
    } else {
      try {
        clean[key] = sanitizeErrorText(JSON.stringify(value), 240);
      } catch {
        clean[key] = '[unserializable]';
      }
    }
    count++;
  }
  return Object.keys(clean).length ? clean : null;
}

/**
 * Normalize dynamic tokens (UUIDs, hex hashes, timestamps, long numbers, IPs)
 * so recurring instances of the same underlying failure collapse into one group.
 */
export function normalizeForFingerprint(message: string): string {
  return message
    .toLowerCase()
    .replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g,
      '<uuid>'
    )
    .replace(/\b[0-9a-f]{16,}\b/g, '<hex>')
    .replace(/\b\d{4}-\d{2}-\d{2}[t ]\d{2}:\d{2}:\d{2}(?:\.\d+)?z?\b/g, '<ts>')
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '<ip>')
    .replace(/(?<![a-z0-9])\d{3,}/g, '<num>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

export function computeErrorFingerprint(
  source: SystemErrorSource,
  code: string,
  message: string
): string {
  const normalized = normalizeForFingerprint(message);
  return createHash('sha256')
    .update(JSON.stringify([source, code.toUpperCase(), normalized]))
    .digest('hex');
}

function extractErrorDetails(error: unknown): {
  code?: string;
  message: string;
  stack?: string;
} {
  const sqlCode = sqliteErrorCode(error);
  if (error instanceof Error) {
    const rawCode =
      sqlCode ||
      ('code' in error && typeof (error as { code?: unknown }).code === 'string'
        ? (error as { code: string }).code
        : undefined);
    const causeMsg =
      error.cause instanceof Error &&
      error.cause.message &&
      !error.message.includes(error.cause.message)
        ? ` (${error.cause.message})`
        : '';
    return {
      code: rawCode,
      message: `${error.message || error.name}${causeMsg}`,
      stack: error.stack,
    };
  }
  if (typeof error === 'string') {
    return { message: error };
  }
  if (error && typeof error === 'object') {
    const msg =
      'message' in error && typeof (error as any).message === 'string'
        ? (error as any).message
        : JSON.stringify(error);
    return { code: sqlCode, message: msg };
  }
  return { message: 'Unknown error' };
}

export function resolveWebhookFormat(
  format: WebhookFormat,
  url: string
): Exclude<WebhookFormat, 'auto'> {
  if (format !== 'auto') return format;
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes('feishu.cn') || host.includes('larksuite.com')) {
      return 'feishu';
    }
    if (host.includes('dingtalk.com')) {
      return 'dingtalk';
    }
    if (host.includes('qyapi.weixin.qq.com')) {
      return 'wecom';
    }
    if (host.includes('hooks.slack.com')) {
      return 'slack';
    }
    if (host.includes('discord.com') || host.includes('discordapp.com')) {
      return 'discord';
    }
  } catch {
    /* fallback to generic */
  }
  return 'generic';
}

export function validateWebhookUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Webhook URL 格式无效，请输入完整的 http:// 或 https:// 地址');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Webhook URL 仅支持 http:// 或 https:// 协议');
  }
  if (process.env.NODE_ENV === 'production') {
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('169.254.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      throw new Error('生产环境禁止配置内网或回环地址作为 Webhook 目标');
    }
  }
  return parsed.toString();
}

export interface AlertPayloadData {
  appName: string;
  event: 'system.error.alert' | 'system.error.test';
  isNew: boolean;
  isRegression: boolean;
  groupId: string;
  source: SystemErrorSource;
  severity: SystemErrorSeverity;
  code: string;
  title: string;
  message: string;
  occurrences: number;
  occurredAt: string;
  dashboardUrl: string;
  context?: Record<string, unknown> | null;
}

const SEVERITY_LABEL: Record<SystemErrorSeverity, string> = {
  critical: '严重 (CRITICAL)',
  error: '错误 (ERROR)',
  warning: '警告 (WARNING)',
};

export function buildWebhookPayload(
  format: Exclude<WebhookFormat, 'auto'>,
  data: AlertPayloadData,
  secret?: string
): Record<string, unknown> {
  const tag =
    data.event === 'system.error.test'
      ? '测试告警'
      : data.isRegression
        ? '已恢复错误复发'
        : data.isNew
          ? '新错误告警'
          : '持续错误告警';

  const heading = `[${data.appName}] ${tag} · ${SEVERITY_LABEL[data.severity]}`;
  const contextLine =
    data.context && Object.keys(data.context).length > 0
      ? `\n上下文: ${JSON.stringify(data.context).slice(0, 300)}`
      : '';
  const summaryLines = [
    `模块: ${data.source} | 错误码: ${data.code} | 累计次数: ${data.occurrences}`,
    `标题: ${data.title}`,
    `详情: ${data.message}${contextLine}`,
    `时间: ${data.occurredAt}`,
    `控制台: ${data.dashboardUrl}`,
  ].join('\n');

  if (format === 'feishu') {
    const template =
      data.severity === 'critical'
        ? 'red'
        : data.severity === 'error'
          ? 'orange'
          : 'blue';
    const body: Record<string, unknown> = {
      msg_type: 'interactive',
      card: {
        header: {
          title: { tag: 'plain_text', content: heading },
          template,
        },
        elements: [
          {
            tag: 'div',
            text: {
              tag: 'lark_md',
              content: [
                `**模块**：\`${data.source}\`　**错误码**：\`${data.code}\`　**累计次数**：${data.occurrences}`,
                `**标题**：${data.title}`,
                `**详情**：${data.message}`,
                `**时间**：${data.occurredAt}`,
                `[打开系统健康控制台](${data.dashboardUrl})`,
              ].join('\n'),
            },
          },
        ],
      },
    };
    if (secret) {
      const ts = String(Math.floor(Date.now() / 1000));
      const sign = createHmac('sha256', `${ts}\n${secret}`)
        .update('')
        .digest('base64');
      body.timestamp = ts;
      body.sign = sign;
    }
    return body;
  }

  if (format === 'dingtalk') {
    return {
      msgtype: 'markdown',
      markdown: {
        title: heading,
        text: `### ${heading}\n\n${summaryLines
          .split('\n')
          .map((l) => `- ${l}`)
          .join('\n')}`,
      },
    };
  }

  if (format === 'wecom') {
    return {
      msgtype: 'markdown',
      markdown: {
        content: `### ${heading}\n${summaryLines
          .split('\n')
          .map((l) => `> ${l}`)
          .join('\n')}`,
      },
    };
  }

  if (format === 'slack') {
    const color =
      data.severity === 'critical'
        ? '#e11d48'
        : data.severity === 'error'
          ? '#f59e0b'
          : '#0284c7';
    return {
      text: heading,
      attachments: [
        {
          color,
          title: `${data.code} — ${data.title}`,
          title_link: data.dashboardUrl,
          text: data.message,
          fields: [
            { title: 'Source', value: data.source, short: true },
            { title: 'Severity', value: data.severity.toUpperCase(), short: true },
            { title: 'Occurrences', value: String(data.occurrences), short: true },
            { title: 'Occurred At', value: data.occurredAt, short: true },
          ],
        },
      ],
    };
  }

  if (format === 'discord') {
    const color =
      data.severity === 'critical'
        ? 0xe11d48
        : data.severity === 'error'
          ? 0xf59e0b
          : 0x0284c7;
    return {
      content: heading,
      embeds: [
        {
          title: `${data.code} — ${data.title}`,
          url: data.dashboardUrl,
          description: data.message,
          color,
          fields: [
            { name: 'Source', value: data.source, inline: true },
            { name: 'Severity', value: data.severity, inline: true },
            { name: 'Occurrences', value: String(data.occurrences), inline: true },
          ],
          timestamp: data.occurredAt,
        },
      ],
    };
  }

  // Generic structured JSON webhook
  return {
    event: data.event,
    app: data.appName,
    tag,
    isNew: data.isNew,
    isRegression: data.isRegression,
    severity: data.severity,
    source: data.source,
    code: data.code,
    title: data.title,
    message: data.message,
    groupId: data.groupId,
    occurrences: data.occurrences,
    occurredAt: data.occurredAt,
    dashboardUrl: data.dashboardUrl,
    context: data.context ?? null,
  };
}

export async function dispatchWebhookRequest(
  url: string,
  format: WebhookFormat,
  secret: string,
  data: AlertPayloadData,
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<WebhookDeliveryResult> {
  const resolvedFormat = resolveWebhookFormat(format, data.event ? url : url);
  const validatedUrl = validateWebhookUrl(url);
  if (!validatedUrl) {
    return {
      ok: false,
      status: null,
      latencyMs: 0,
      format: resolvedFormat,
      error: 'Webhook URL 未配置',
    };
  }

  const payload = buildWebhookPayload(resolvedFormat, data, secret || undefined);
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'User-Agent': 'Tubitle-Health-Alert/1.0',
    'X-Tubitle-Event': data.event,
    'X-Tubitle-Timestamp': timestamp,
  };

  if (secret) {
    const signature = createHmac('sha256', secret)
      .update(`${timestamp}.${body}`)
      .digest('hex');
    headers['X-Tubitle-Signature'] = `sha256=${signature}`;
  }

  const started = Date.now();
  try {
    const response = await fetchImpl(validatedUrl, {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.timeout(8_000),
    });
    const latencyMs = Date.now() - started;
    if (!response.ok) {
      const snippet = await response.text().catch(() => '');
      return {
        ok: false,
        status: response.status,
        latencyMs,
        format: resolvedFormat,
        error: `HTTP ${response.status}${snippet ? `: ${snippet.slice(0, 160)}` : ''}`,
      };
    }
    return {
      ok: true,
      status: response.status,
      latencyMs,
      format: resolvedFormat,
    };
  } catch (error) {
    return {
      ok: false,
      status: null,
      latencyMs: Date.now() - started,
      format: resolvedFormat,
      error:
        error instanceof Error ? error.message.slice(0, 200) : 'Network error',
    };
  }
}

function parseMinSeverity(raw?: string): SystemErrorSeverity {
  if (raw === 'critical' || raw === 'error' || raw === 'warning') return raw;
  return 'error';
}

function parseWebhookFormat(raw?: string): WebhookFormat {
  if (raw && (WEBHOOK_FORMATS as readonly string[]).includes(raw)) {
    return raw as WebhookFormat;
  }
  return 'auto';
}

function parseCooldownMinutes(raw?: string): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 15;
  return Math.min(1440, Math.floor(n));
}

function webhookSummaryFromConfigs(
  configs: Record<string, string>
): WebhookConfigSummary {
  const url = (configs.alert_webhook_url || '').trim();
  const format = parseWebhookFormat(configs.alert_webhook_format);
  return {
    enabled: configs.alert_webhook_enabled === 'true',
    url,
    format,
    resolvedFormat: resolveWebhookFormat(format, url),
    hasSecret: Boolean(configs.alert_webhook_secret),
    minSeverity: parseMinSeverity(configs.alert_webhook_min_severity),
    cooldownMinutes: parseCooldownMinutes(
      configs.alert_webhook_cooldown_minutes
    ),
    lastStatus: configs.alert_webhook_last_status || null,
    lastAt: configs.alert_webhook_last_at || null,
    lastError: configs.alert_webhook_last_error || null,
  };
}

async function recordWebhookDeliveryOutcome(result: WebhookDeliveryResult) {
  try {
    await saveConfigs({
      alert_webhook_last_status: result.ok
        ? `ok (${result.status ?? 200} · ${result.latencyMs}ms)`
        : `failed (${result.status ?? 'network'})`,
      alert_webhook_last_at: new Date().toISOString(),
      alert_webhook_last_error: result.ok ? '' : result.error || 'Delivery failed',
    });
  } catch {
    /* telemetry write is best-effort */
  }
}

async function maybePruneOldEvents(now: Date) {
  const ts = now.getTime();
  if (lastPrunedAt > 0 && ts - lastPrunedAt < PRUNE_INTERVAL_MS) return;
  lastPrunedAt = ts;
  try {
    const cutoff = new Date(ts - EVENT_RETENTION_MS);
    await db()
      .delete(systemErrorEvent)
      .where(lt(systemErrorEvent.occurredAt, cutoff));
  } catch {
    /* pruning is best-effort */
  }
}

/**
 * Record a runtime system error, group by deterministic fingerprint,
 * and dispatch a Webhook alert if alerting is enabled and cooldown permits.
 * Never throws back into business logic.
 */
export async function recordSystemError(
  input: RecordSystemErrorInput,
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<{ groupId: string; alerted: boolean } | null> {
  if (recordingDepth >= 3) return null;
  recordingDepth++;
  try {
    const now = input.now ?? new Date();
    const extracted = input.error
      ? extractErrorDetails(input.error)
      : { message: input.message || input.code };
    const code = sanitizeErrorText(
      (input.code || extracted.code || 'INTERNAL_ERROR').toUpperCase(),
      80
    );
    const message = sanitizeErrorText(
      input.message || extracted.message || code,
      1000
    );
    const title = sanitizeErrorText(
      input.title || `${input.source}: ${code}`,
      160
    );
    const stack = extracted.stack
      ? sanitizeErrorText(extracted.stack, 2000)
      : null;
    const contextObj = sanitizeContext(input.context);
    const contextJson = contextObj ? JSON.stringify(contextObj) : null;
    const severity: SystemErrorSeverity = input.severity ?? 'error';

    const fingerprint = computeErrorFingerprint(input.source, code, message);
    const groupId = 'err_' + fingerprint.slice(0, 24);

    const [existing] = await db()
      .select()
      .from(systemErrorGroup)
      .where(eq(systemErrorGroup.id, groupId))
      .limit(1);

    let isNew = false;
    let isRegression = false;
    let occurrences = 1;
    let currentStatus: SystemErrorStatus = 'open';
    let lastAlertedAt: Date | null = null;
    let effectiveSeverity: SystemErrorSeverity = severity;

    if (!existing) {
      isNew = true;
      const insert = db()
        .insert(systemErrorGroup)
        .values({
          id: groupId,
          fingerprint,
          source: input.source,
          severity,
          code,
          title,
          sampleMessage: message,
          sampleStack: stack,
          sampleContext: contextJson,
          status: 'open',
          occurrences: 1,
          firstSeenAt: now,
          lastSeenAt: now,
          lastAlertedAt: null,
          resolvedAt: null,
        });
      if (typeof insert.onConflictDoNothing === 'function') {
        await insert.onConflictDoNothing();
      } else {
        await insert.onDuplicateKeyUpdate({
          set: { occurrences: sql`${systemErrorGroup.occurrences} + 1` },
        });
      }
      const [inserted] = await db()
        .select()
        .from(systemErrorGroup)
        .where(eq(systemErrorGroup.id, groupId))
        .limit(1);
      if (inserted) {
        occurrences = inserted.occurrences;
        currentStatus = inserted.status as SystemErrorStatus;
        lastAlertedAt = inserted.lastAlertedAt ?? null;
      }
    } else {
      isRegression = existing.status === 'resolved';
      effectiveSeverity =
        SEVERITY_RANK[severity] >
        SEVERITY_RANK[(existing.severity as SystemErrorSeverity) || 'error']
          ? severity
          : ((existing.severity as SystemErrorSeverity) || 'error');
      currentStatus = isRegression
        ? 'open'
        : ((existing.status as SystemErrorStatus) || 'open');
      occurrences = (existing.occurrences || 0) + 1;
      lastAlertedAt = existing.lastAlertedAt ?? null;

      await db()
        .update(systemErrorGroup)
        .set({
          severity: effectiveSeverity,
          title,
          sampleMessage: message,
          ...(stack ? { sampleStack: stack } : {}),
          ...(contextJson ? { sampleContext: contextJson } : {}),
          status: currentStatus,
          ...(isRegression ? { resolvedAt: null } : {}),
          occurrences: sql`${systemErrorGroup.occurrences} + 1`,
          lastSeenAt: now,
        })
        .where(eq(systemErrorGroup.id, groupId));
    }

    await db().insert(systemErrorEvent).values({
      id: getUuid(),
      groupId,
      source: input.source,
      severity,
      code,
      message,
      context: contextJson,
      occurredAt: now,
    });

    void maybePruneOldEvents(now);

    let alerted = false;
    if (!input.skipWebhook && currentStatus !== 'muted') {
      const configs = await getAllConfigs();
      const webhook = webhookSummaryFromConfigs(configs);
      const cooldownMs = webhook.cooldownMinutes * 60_000;
      const meetsSeverity =
        SEVERITY_RANK[effectiveSeverity] >= SEVERITY_RANK[webhook.minSeverity];
      const cooldownElapsed =
        !lastAlertedAt || now.getTime() - lastAlertedAt.getTime() >= cooldownMs;
      const shouldAlert =
        webhook.enabled &&
        Boolean(webhook.url) &&
        meetsSeverity &&
        (isNew || isRegression || cooldownElapsed);

      if (shouldAlert) {
        // Stamp lastAlertedAt before dispatching to suppress concurrent alert storms.
        await db()
          .update(systemErrorGroup)
          .set({ lastAlertedAt: now })
          .where(eq(systemErrorGroup.id, groupId));

        const appUrl = (configs.app_url || envConfigs.app_url || '').replace(
          /\/+$/,
          ''
        );
        const delivery = await dispatchWebhookRequest(
          webhook.url,
          webhook.format,
          configs.alert_webhook_secret || '',
          {
            appName: configs.app_name || envConfigs.app_name || 'Tubitle',
            event: 'system.error.alert',
            isNew,
            isRegression,
            groupId,
            source: input.source,
            severity: effectiveSeverity,
            code,
            title,
            message,
            occurrences,
            occurredAt: now.toISOString(),
            dashboardUrl: `${appUrl}/admin/health`,
            context: contextObj,
          },
          fetchImpl
        );
        alerted = delivery.ok;
        await recordWebhookDeliveryOutcome(delivery);
      }
    }

    return { groupId, alerted };
  } catch (err) {
    console.warn('[system-health] failed to record system error', err);
    return null;
  } finally {
    recordingDepth--;
  }
}

function safeJsonParse(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function buildTimeline(
  events: { severity: string; occurredAt: Date }[],
  windowHours: HealthWindowHours,
  now: Date
): HealthTimelineBucket[] {
  const isHourly = windowHours <= 24;
  const bucketCount = isHourly ? 24 : Math.round(windowHours / 24);
  const bucketMs = isHourly ? 3600_000 : 24 * 3600_000;
  const endAligned = Math.floor(now.getTime() / bucketMs) * bucketMs;
  const startMs = endAligned - (bucketCount - 1) * bucketMs;

  const buckets: HealthTimelineBucket[] = [];
  const indexByKey = new Map<number, HealthTimelineBucket>();

  for (let i = 0; i < bucketCount; i++) {
    const ts = startMs + i * bucketMs;
    const d = new Date(ts);
    const iso = d.toISOString();
    const label = isHourly
      ? `${String(d.getHours()).padStart(2, '0')}:00`
      : iso.slice(5, 10);
    const entry: HealthTimelineBucket = {
      bucket: iso,
      label,
      critical: 0,
      error: 0,
      warning: 0,
      total: 0,
    };
    buckets.push(entry);
    indexByKey.set(ts, entry);
  }

  for (const ev of events) {
    const ts = Math.floor(ev.occurredAt.getTime() / bucketMs) * bucketMs;
    const bucket = indexByKey.get(ts);
    if (!bucket) continue;
    if (ev.severity === 'critical') bucket.critical++;
    else if (ev.severity === 'warning') bucket.warning++;
    else bucket.error++;
    bucket.total++;
  }

  return buckets;
}

export async function getSystemHealthReport(options?: {
  hours?: HealthWindowHours;
  status?: string;
  source?: string;
  severity?: string;
  search?: string;
  sort?: 'last_seen' | 'occurrences';
  limit?: number;
}): Promise<SystemHealthReport> {
  const now = new Date();
  const windowHours: HealthWindowHours =
    options?.hours === 720 ? 720 : options?.hours === 168 ? 168 : 24;
  const since = new Date(now.getTime() - windowHours * 3600_000);

  // 1. Live Database Probe
  let dbLatencyMs = 0;
  let dbHealthy = true;
  let dbDetail = envConfigs.database_provider.toUpperCase();
  const dbProbeStart = Date.now();
  try {
    await db().run(sql`SELECT 1`);
    dbLatencyMs = Date.now() - dbProbeStart;
    if (
      ['sqlite', 'turso'].includes(envConfigs.database_provider) &&
      (!envConfigs.database_url || envConfigs.database_url.startsWith('file:'))
    ) {
      try {
        const journalRows = await db().all(sql`PRAGMA journal_mode`);
        const timeoutRows = await db().all(sql`PRAGMA busy_timeout`);
        const mode = String(
          Object.values(journalRows?.[0] ?? {})[0] || 'unknown'
        ).toUpperCase();
        const timeout = Number(Object.values(timeoutRows?.[0] ?? {})[0] || 0);
        dbDetail = `SQLite · ${mode} · busy_timeout ${timeout}ms`;
      } catch {
        dbDetail = 'SQLite (local)';
      }
    }
  } catch (err) {
    dbHealthy = false;
    dbLatencyMs = Date.now() - dbProbeStart;
    dbDetail = err instanceof Error ? err.message.slice(0, 100) : 'Probe failed';
  }

  // 2. Load configs, queue states, error groups, and window events in parallel
  const [configs, allGroups, windowEvents, podcastRows, subtitleRows] =
    await Promise.all([
      getAllConfigs().catch(() => ({} as Record<string, string>)),
      db()
        .select()
        .from(systemErrorGroup)
        .orderBy(desc(systemErrorGroup.lastSeenAt))
        .limit(200),
      db()
        .select({
          groupId: systemErrorEvent.groupId,
          source: systemErrorEvent.source,
          severity: systemErrorEvent.severity,
          occurredAt: systemErrorEvent.occurredAt,
        })
        .from(systemErrorEvent)
        .where(gte(systemErrorEvent.occurredAt, since))
        .orderBy(desc(systemErrorEvent.occurredAt))
        .limit(5000),
      db()
        .select({
          status: podcastEpisode.status,
          leaseUntil: podcastEpisode.leaseUntil,
        })
        .from(podcastEpisode)
        .where(
          inArray(podcastEpisode.status, ['queued', 'working', 'retry', 'failed'])
        ),
      db()
        .select({
          status: subtitleTranslation.status,
          leaseUntil: subtitleTranslation.leaseUntil,
        })
        .from(subtitleTranslation)
        .where(inArray(subtitleTranslation.status, ['queued', 'running', 'failed'])),
    ]);

  // 3. Aggregate window events by group and source
  const windowCountByGroup = new Map<string, number>();
  const sourceStats = new Map<
    SystemErrorSource,
    { count: number; criticalCount: number; openGroups: number }
  >();

  let criticalErrors = 0;
  for (const ev of windowEvents) {
    windowCountByGroup.set(
      ev.groupId,
      (windowCountByGroup.get(ev.groupId) ?? 0) + 1
    );
    const src = (
      (SYSTEM_ERROR_SOURCES as readonly string[]).includes(ev.source)
        ? ev.source
        : 'other'
    ) as SystemErrorSource;
    const entry = sourceStats.get(src) ?? {
      count: 0,
      criticalCount: 0,
      openGroups: 0,
    };
    entry.count++;
    if (ev.severity === 'critical') {
      entry.criticalCount++;
      criticalErrors++;
    }
    sourceStats.set(src, entry);
  }

  let openGroups = 0;
  for (const g of allGroups) {
    if (g.status === 'open') {
      openGroups++;
      const src = (
        (SYSTEM_ERROR_SOURCES as readonly string[]).includes(g.source)
          ? g.source
          : 'other'
      ) as SystemErrorSource;
      const entry = sourceStats.get(src) ?? {
        count: 0,
        criticalCount: 0,
        openGroups: 0,
      };
      entry.openGroups++;
      sourceStats.set(src, entry);
    }
  }

  const totalErrors = windowEvents.length;
  const sourceBreakdown: HealthSourceBreakdown[] = Array.from(
    sourceStats.entries()
  )
    .map(([source, stats]) => ({
      source,
      count: stats.count,
      openGroups: stats.openGroups,
      criticalCount: stats.criticalCount,
      sharePct:
        totalErrors > 0 ? Math.round((stats.count / totalErrors) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count || b.openGroups - a.openGroups);

  // 4. Queue metrics
  const podcastQueued = podcastRows.filter((r: any) =>
    ['queued', 'working', 'retry'].includes(r.status)
  ).length;
  const podcastFailed = podcastRows.filter(
    (r: any) => r.status === 'failed'
  ).length;
  const subtitleQueued = subtitleRows.filter((r: any) =>
    ['queued', 'running'].includes(r.status)
  ).length;
  const subtitleFailed = subtitleRows.filter(
    (r: any) => r.status === 'failed'
  ).length;
  const staleLeases =
    podcastRows.filter(
      (r: any) => r.status === 'working' && r.leaseUntil && r.leaseUntil < now
    ).length +
    subtitleRows.filter(
      (r: any) => r.status === 'running' && r.leaseUntil && r.leaseUntil < now
    ).length;
  const failedJobs = podcastFailed + subtitleFailed;

  // 5. Subsystem health probes
  const webhook = webhookSummaryFromConfigs(configs);
  const dbErrors = sourceStats.get('database')?.count ?? 0;
  const voiceErrors = sourceStats.get('voice')?.count ?? 0;
  const bgErrors =
    (sourceStats.get('background')?.count ?? 0) +
    (sourceStats.get('podcast')?.count ?? 0) +
    (sourceStats.get('subtitle')?.count ?? 0);
  const paymentErrors = sourceStats.get('payment')?.count ?? 0;

  const hasLiveVoice = Boolean(
    configs.gemini_live_api_key || envConfigs.gemini_live_api_key
  );
  const hasStdVoice = Boolean(
    (configs.voice_llm_api_key || envConfigs.voice_llm_api_key) &&
      (configs.voice_tts_api_key || envConfigs.voice_tts_api_key)
  );
  const hasPayment =
    configs.waffo_enabled === 'true' ||
    configs.stripe_enabled === 'true' ||
    Boolean(configs.waffo_merchant_id);

  const subsystems: SubsystemHealth[] = [
    {
      id: 'database',
      name: '数据库存储',
      status: !dbHealthy
        ? 'critical'
        : dbErrors > 0 || dbLatencyMs > 250
          ? 'degraded'
          : 'healthy',
      latencyMs: dbLatencyMs,
      summary: !dbHealthy
        ? '连接探针异常'
        : dbErrors > 0
          ? `近 ${windowHours >= 48 ? `${windowHours / 24}天` : `${windowHours}h`} 有 ${dbErrors} 次数据库错误`
          : `探针响应 ${dbLatencyMs}ms`,
      detail: dbDetail,
      errorCount: dbErrors,
    },
    {
      id: 'voice',
      name: 'AI 语音引擎',
      status:
        !hasLiveVoice && !hasStdVoice
          ? 'unconfigured'
          : (sourceStats.get('voice')?.criticalCount ?? 0) > 0
            ? 'critical'
            : voiceErrors >= 5
              ? 'degraded'
              : 'healthy',
      summary:
        !hasLiveVoice && !hasStdVoice
          ? '未配置语音密钥'
          : voiceErrors > 0
            ? `窗口内 ${voiceErrors} 次语音异常`
            : 'Live 与标准语音正常',
      detail: `Live: ${hasLiveVoice ? '就绪' : '未配'} · 标准: ${hasStdVoice ? '就绪' : '未配'}`,
      errorCount: voiceErrors,
    },
    {
      id: 'background',
      name: '后台任务队列',
      status:
        staleLeases > 0 || (sourceStats.get('background')?.criticalCount ?? 0) > 0
          ? 'critical'
          : bgErrors > 0 || failedJobs > 0
            ? 'degraded'
            : 'healthy',
      summary:
        staleLeases > 0
          ? `${staleLeases} 个任务租约超时`
          : failedJobs > 0
            ? `${failedJobs} 个失败任务待关注`
            : `待处理 ${podcastQueued + subtitleQueued} 个任务`,
      detail: `播客 待办 ${podcastQueued}/失败 ${podcastFailed} · 字幕 待办 ${subtitleQueued}/失败 ${subtitleFailed}`,
      errorCount: bgErrors,
    },
    {
      id: 'payment',
      name: '支付与回调',
      status: !hasPayment
        ? 'unconfigured'
        : paymentErrors > 0
          ? 'critical'
          : 'healthy',
      summary: !hasPayment
        ? '未启用支付渠道'
        : paymentErrors > 0
          ? `支付回调异常 ${paymentErrors} 次`
          : '支付与回调校验正常',
      detail:
        configs.waffo_enabled === 'true'
          ? 'Waffo 已启用'
          : configs.stripe_enabled === 'true'
            ? 'Stripe 已启用'
            : '尚未开启线上支付',
      errorCount: paymentErrors,
    },
    {
      id: 'webhook',
      name: 'Webhook 告警通道',
      status:
        !webhook.enabled || !webhook.url
          ? 'unconfigured'
          : webhook.lastStatus?.startsWith('failed')
            ? 'degraded'
            : 'healthy',
      summary:
        !webhook.enabled || !webhook.url
          ? '未启用外部告警回调'
          : webhook.lastStatus?.startsWith('failed')
            ? `最近投递失败: ${webhook.lastError || '未知错误'}`
            : `已启用 (${webhook.resolvedFormat}) · 冷却 ${webhook.cooldownMinutes}m`,
      detail: webhook.lastAt
        ? `上次投递 ${webhook.lastStatus} · ${new Date(webhook.lastAt).toLocaleTimeString()}`
        : '配置后出现新错误或复发将自动推送',
      errorCount: webhook.lastStatus?.startsWith('failed') ? 1 : 0,
    },
  ];

  // 6. Composite status & score
  let healthScore = 100;
  if (!dbHealthy) healthScore -= 50;
  if (dbLatencyMs > 250) healthScore -= 10;
  healthScore -= Math.min(35, criticalErrors * 12);
  healthScore -= Math.min(20, Math.max(0, totalErrors - criticalErrors) * 2);
  healthScore -= Math.min(15, staleLeases * 8 + Math.min(5, failedJobs) * 2);
  healthScore = Math.max(0, Math.min(100, healthScore));

  const hasCriticalSubsystem = subsystems.some((s) => s.status === 'critical');
  const hasDegradedSubsystem = subsystems.some((s) => s.status === 'degraded');
  const overallStatus: SystemHealthReport['overallStatus'] =
    !dbHealthy || hasCriticalSubsystem || criticalErrors > 0
      ? 'critical'
      : hasDegradedSubsystem || openGroups > 0
        ? 'degraded'
        : 'healthy';

  // 7. Filter & sort grouped errors
  const searchLower = options?.search?.trim().toLowerCase() || '';
  const statusFilter =
    options?.status && options.status !== 'all' ? options.status : null;
  const sourceFilter =
    options?.source && options.source !== 'all' ? options.source : null;
  const severityFilter =
    options?.severity && options.severity !== 'all' ? options.severity : null;

  let groups: ErrorGroupSummary[] = allGroups
    .filter((g: any) => {
      if (statusFilter && g.status !== statusFilter) return false;
      if (sourceFilter && g.source !== sourceFilter) return false;
      if (severityFilter && g.severity !== severityFilter) return false;
      if (searchLower) {
        const hay =
          `${g.code} ${g.title} ${g.sampleMessage} ${g.source}`.toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    })
    .map((g: any) => ({
      id: g.id,
      fingerprint: g.fingerprint,
      source: g.source as SystemErrorSource,
      severity: g.severity as SystemErrorSeverity,
      code: g.code,
      title: g.title,
      sampleMessage: g.sampleMessage,
      sampleStack: g.sampleStack ?? null,
      sampleContext: safeJsonParse(g.sampleContext),
      status: g.status as SystemErrorStatus,
      occurrences: g.occurrences,
      windowOccurrences: windowCountByGroup.get(g.id) ?? 0,
      firstSeenAt: g.firstSeenAt.toISOString(),
      lastSeenAt: g.lastSeenAt.toISOString(),
      lastAlertedAt: g.lastAlertedAt ? g.lastAlertedAt.toISOString() : null,
      resolvedAt: g.resolvedAt ? g.resolvedAt.toISOString() : null,
    }));

  if (options?.sort === 'occurrences') {
    groups.sort(
      (a, b) =>
        b.windowOccurrences - a.windowOccurrences ||
        b.occurrences - a.occurrences
    );
  }

  const limit = Math.min(100, Math.max(10, options?.limit ?? 50));
  groups = groups.slice(0, limit);

  return {
    generatedAt: now.toISOString(),
    windowHours,
    overallStatus,
    healthScore,
    kpis: {
      totalErrors,
      criticalErrors,
      openGroups,
      affectedSources: sourceBreakdown.filter((s) => s.count > 0).length,
      failedJobs,
      dbLatencyMs,
    },
    subsystems,
    timeline: buildTimeline(windowEvents, windowHours, now),
    sourceBreakdown,
    groups,
    webhook,
  };
}

export async function getSystemErrorGroupDetail(
  id: string
): Promise<ErrorGroupDetail | null> {
  const [group] = await db()
    .select()
    .from(systemErrorGroup)
    .where(eq(systemErrorGroup.id, id))
    .limit(1);
  if (!group) return null;

  const events = await db()
    .select()
    .from(systemErrorEvent)
    .where(eq(systemErrorEvent.groupId, id))
    .orderBy(desc(systemErrorEvent.occurredAt))
    .limit(25);

  return {
    id: group.id,
    fingerprint: group.fingerprint,
    source: group.source as SystemErrorSource,
    severity: group.severity as SystemErrorSeverity,
    code: group.code,
    title: group.title,
    sampleMessage: group.sampleMessage,
    sampleStack: group.sampleStack ?? null,
    sampleContext: safeJsonParse(group.sampleContext),
    status: group.status as SystemErrorStatus,
    occurrences: group.occurrences,
    windowOccurrences: events.length,
    firstSeenAt: group.firstSeenAt.toISOString(),
    lastSeenAt: group.lastSeenAt.toISOString(),
    lastAlertedAt: group.lastAlertedAt
      ? group.lastAlertedAt.toISOString()
      : null,
    resolvedAt: group.resolvedAt ? group.resolvedAt.toISOString() : null,
    recentEvents: events.map((ev: any) => ({
      id: ev.id,
      severity: ev.severity as SystemErrorSeverity,
      code: ev.code,
      message: ev.message,
      context: safeJsonParse(ev.context),
      occurredAt: ev.occurredAt.toISOString(),
    })),
  };
}

export async function updateSystemErrorGroup(input: {
  id?: string;
  action:
    | 'acknowledge'
    | 'resolve'
    | 'reopen'
    | 'mute'
    | 'delete'
    | 'resolve_all_open';
}) {
  const now = new Date();
  if (input.action === 'resolve_all_open') {
    await db()
      .update(systemErrorGroup)
      .set({ status: 'resolved', resolvedAt: now })
      .where(inArray(systemErrorGroup.status, ['open', 'acknowledged']));
    return { updated: true };
  }
  if (!input.id) throw new Error('Missing error group id');

  if (input.action === 'delete') {
    await db()
      .delete(systemErrorGroup)
      .where(eq(systemErrorGroup.id, input.id));
    return { deleted: true };
  }

  const nextStatus: SystemErrorStatus =
    input.action === 'acknowledge'
      ? 'acknowledged'
      : input.action === 'resolve'
        ? 'resolved'
        : input.action === 'mute'
          ? 'muted'
          : 'open';

  await db()
    .update(systemErrorGroup)
    .set({
      status: nextStatus,
      resolvedAt: nextStatus === 'resolved' ? now : null,
    })
    .where(eq(systemErrorGroup.id, input.id));

  return { id: input.id, status: nextStatus };
}

export async function saveAlertWebhookConfig(input: {
  enabled: boolean;
  url: string;
  format: WebhookFormat;
  secret?: string;
  clearSecret?: boolean;
  minSeverity: SystemErrorSeverity;
  cooldownMinutes: number;
}): Promise<WebhookConfigSummary> {
  const validatedUrl = input.url.trim() ? validateWebhookUrl(input.url) : '';
  if (input.enabled && !validatedUrl) {
    throw new Error('启用告警前请先填写有效的 Webhook URL');
  }
  const updates: Record<string, string> = {
    alert_webhook_enabled: input.enabled ? 'true' : 'false',
    alert_webhook_url: validatedUrl,
    alert_webhook_format: parseWebhookFormat(input.format),
    alert_webhook_min_severity: parseMinSeverity(input.minSeverity),
    alert_webhook_cooldown_minutes: String(
      parseCooldownMinutes(String(input.cooldownMinutes))
    ),
  };
  if (input.clearSecret) {
    updates.alert_webhook_secret = '';
  } else if (input.secret && input.secret.trim()) {
    updates.alert_webhook_secret = input.secret.trim();
  }
  await saveConfigs(updates);
  const configs = await getAllConfigs();
  return webhookSummaryFromConfigs(configs);
}

export async function sendTestWebhookAlert(
  override?: {
    url?: string;
    format?: WebhookFormat;
    secret?: string;
  },
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<WebhookDeliveryResult> {
  const configs = await getAllConfigs();
  const url = (override?.url ?? configs.alert_webhook_url ?? '').trim();
  const format = parseWebhookFormat(
    override?.format ?? configs.alert_webhook_format
  );
  const secret =
    override?.secret !== undefined && override.secret.trim()
      ? override.secret.trim()
      : configs.alert_webhook_secret || '';
  const appUrl = (configs.app_url || envConfigs.app_url || '').replace(
    /\/+$/,
    ''
  );
  const result = await dispatchWebhookRequest(
    url,
    format,
    secret,
    {
      appName: configs.app_name || envConfigs.app_name || 'Tubitle',
      event: 'system.error.test',
      isNew: true,
      isRegression: false,
      groupId: 'err_test_ping',
      source: 'api',
      severity: 'warning',
      code: 'WEBHOOK_TEST',
      title: 'Tubitle 系统健康告警通道测试',
      message:
        '这是一条来自 Tubitle 系统健康监控台的测试回调消息，收到即代表 Webhook 配置正常。',
      occurrences: 1,
      occurredAt: new Date().toISOString(),
      dashboardUrl: `${appUrl}/admin/health`,
      context: { test: true },
    },
    fetchImpl
  );
  await recordWebhookDeliveryOutcome(result);
  return result;
}
