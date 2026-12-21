import { respData, respErr } from '@/lib/resp';
import {
  getSystemErrorGroupDetail,
  getSystemHealthReport,
  saveAlertWebhookConfig,
  sendTestWebhookAlert,
  updateSystemErrorGroup,
  type HealthWindowHours,
  type SystemErrorSeverity,
  type WebhookFormat,
} from '@/server/monitoring/system-health';

import type { AdminHandlerContext } from '../types';

const noStore = {
  headers: {
    'Cache-Control': 'no-store, no-cache, must-revalidate',
  },
};

export async function GET({ request }: AdminHandlerContext) {
  try {
    const sp = new URL(request.url).searchParams;
    const rawHours = Number(sp.get('hours') || '24');
    const hours: HealthWindowHours =
      rawHours === 720 ? 720 : rawHours === 168 ? 168 : 24;
    const status = sp.get('status') || undefined;
    const source = sp.get('source') || undefined;
    const severity = sp.get('severity') || undefined;
    const search = sp.get('search') || undefined;
    const sort =
      sp.get('sort') === 'occurrences' ? 'occurrences' : 'last_seen';
    const limit = sp.get('limit') ? Number(sp.get('limit')) : undefined;

    return respData(
      await getSystemHealthReport({
        hours,
        status,
        source,
        severity,
        search,
        sort,
        limit,
      }),
      noStore
    );
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}

export async function getGroup({ request }: AdminHandlerContext) {
  try {
    const id = new URL(request.url).searchParams.get('id')?.trim();
    if (!id) return respErr('Missing id', { status: 400 });
    const detail = await getSystemErrorGroupDetail(id);
    if (!detail) return respErr('Error group not found', { status: 404 });
    return respData(detail, noStore);
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}

export async function patchGroup({ request }: AdminHandlerContext) {
  try {
    const payload = ((await request.json().catch(() => ({}))) ?? {}) as {
      id?: string;
      action?:
        | 'acknowledge'
        | 'resolve'
        | 'reopen'
        | 'mute'
        | 'delete'
        | 'resolve_all_open';
    };
    if (!payload.action) {
      return respErr('Missing action', { status: 400 });
    }
    return respData(
      await updateSystemErrorGroup({
        id: payload.id,
        action: payload.action,
      }),
      noStore
    );
  } catch (error: any) {
    return respErr(error.message || 'Internal error', { status: 400 });
  }
}

export async function saveWebhook({ request }: AdminHandlerContext) {
  try {
    const payload = ((await request.json().catch(() => ({}))) ?? {}) as {
      enabled?: boolean;
      url?: string;
      format?: WebhookFormat;
      secret?: string;
      clearSecret?: boolean;
      minSeverity?: SystemErrorSeverity;
      cooldownMinutes?: number;
    };
    const saved = await saveAlertWebhookConfig({
      enabled: Boolean(payload.enabled),
      url: String(payload.url ?? ''),
      format: payload.format ?? 'auto',
      secret: payload.secret,
      clearSecret: Boolean(payload.clearSecret),
      minSeverity: payload.minSeverity ?? 'error',
      cooldownMinutes: Number(payload.cooldownMinutes ?? 15),
    });
    return respData(saved, noStore);
  } catch (error: any) {
    return respErr(error.message || 'Failed to save webhook config', {
      status: 400,
    });
  }
}

export async function testWebhook({ request }: AdminHandlerContext) {
  try {
    const payload = ((await request.json().catch(() => ({}))) ?? {}) as {
      url?: string;
      format?: WebhookFormat;
      secret?: string;
    };
    const result = await sendTestWebhookAlert({
      url: payload.url,
      format: payload.format,
      secret: payload.secret,
    });
    return respData(result, noStore);
  } catch (error: any) {
    return respErr(error.message || 'Failed to test webhook', { status: 400 });
  }
}
