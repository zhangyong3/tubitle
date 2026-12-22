import { useEffect, useState } from 'react';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Database,
  Eye,
  HeartPulse,
  Info,
  Mic,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Server,
  ShieldAlert,
  Trash2,
  Webhook,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';

import type {
  ErrorGroupDetail,
  ErrorGroupSummary,
  HealthWindowHours,
  SubsystemHealth,
  SystemErrorSeverity,
  SystemErrorSource,
  SystemErrorStatus,
  SystemHealthReport,
  WebhookConfigSummary,
  WebhookDeliveryResult,
  WebhookFormat,
} from '@/server/monitoring/system-health';
import { apiGet, apiPatch, apiPost } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const WINDOWS: readonly { hours: HealthWindowHours; label: string }[] = [
  { hours: 24, label: '近 24 小时' },
  { hours: 168, label: '近 7 天' },
  { hours: 720, label: '近 30 天' },
];

const SOURCE_LABELS: Record<SystemErrorSource, string> = {
  voice: 'AI 语音',
  podcast: '播客生成',
  subtitle: 'AI 字幕',
  payment: '支付回调',
  database: '数据库',
  background: '后台任务',
  api: '服务端 API',
  auth: '认证授权',
  other: '其他模块',
};

const STATUS_TABS: { value: string; label: string }[] = [
  { value: 'open', label: '未解决' },
  { value: 'all', label: '全部' },
  { value: 'acknowledged', label: '已确认' },
  { value: 'resolved', label: '已解决' },
  { value: 'muted', label: '已静音' },
];

const FORMAT_LABELS: Record<WebhookFormat, string> = {
  auto: '自动识别（推荐）',
  feishu: '飞书 / Lark 卡片',
  dingtalk: '钉钉 Markdown',
  wecom: '企业微信 Markdown',
  slack: 'Slack Attachment',
  discord: 'Discord Embed',
  generic: '通用 JSON Webhook',
};

function fmtRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return `${diffSec}s 前`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m 前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h 前`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d 前`;
}

function fmtExactTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function overallMeta(status: SystemHealthReport['overallStatus']) {
  switch (status) {
    case 'critical':
      return {
        label: '存在严重异常',
        badge:
          'bg-rose-500/15 text-rose-700 border-rose-500/30 dark:text-rose-300',
        dot: 'bg-rose-500',
        Icon: ShieldAlert,
        bar: 'bg-rose-500',
      };
    case 'degraded':
      return {
        label: '部分能力降级',
        badge:
          'bg-amber-500/15 text-amber-700 border-amber-500/30 dark:text-amber-300',
        dot: 'bg-amber-500',
        Icon: AlertTriangle,
        bar: 'bg-amber-500',
      };
    default:
      return {
        label: '系统运行健康',
        badge:
          'bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-300',
        dot: 'bg-emerald-500',
        Icon: CheckCircle2,
        bar: 'bg-emerald-500',
      };
  }
}

function subsystemMeta(status: SubsystemHealth['status']) {
  switch (status) {
    case 'critical':
      return {
        label: '异常',
        badge:
          'bg-rose-500/15 text-rose-700 border-rose-500/30 dark:text-rose-300',
        border: 'border-rose-500/35 bg-rose-500/[0.03] dark:bg-rose-500/[0.06]',
        dot: 'bg-rose-500',
      };
    case 'degraded':
      return {
        label: '降级',
        badge:
          'bg-amber-500/15 text-amber-700 border-amber-500/30 dark:text-amber-300',
        border:
          'border-amber-500/35 bg-amber-500/[0.03] dark:bg-amber-500/[0.06]',
        dot: 'bg-amber-500',
      };
    case 'unconfigured':
      return {
        label: '未启用',
        badge: 'bg-muted text-muted-foreground border-border',
        border: 'border-border/80 bg-muted/20',
        dot: 'bg-muted-foreground/50',
      };
    default:
      return {
        label: '正常',
        badge:
          'bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-300',
        border: 'border-border bg-card',
        dot: 'bg-emerald-500',
      };
  }
}

function subsystemIcon(id: string) {
  switch (id) {
    case 'database':
      return Database;
    case 'voice':
      return Mic;
    case 'background':
      return Server;
    case 'payment':
      return CreditCard;
    case 'webhook':
      return Webhook;
    default:
      return Activity;
  }
}

function severityMeta(severity: SystemErrorSeverity) {
  switch (severity) {
    case 'critical':
      return {
        label: '严重',
        badge:
          'bg-rose-500/15 text-rose-700 border-rose-500/30 dark:text-rose-300',
        Icon: ShieldAlert,
        iconClass: 'text-rose-600 dark:text-rose-400',
      };
    case 'warning':
      return {
        label: '警告',
        badge: 'bg-sky-500/15 text-sky-700 border-sky-500/30 dark:text-sky-300',
        Icon: Info,
        iconClass: 'text-sky-600 dark:text-sky-400',
      };
    default:
      return {
        label: '错误',
        badge:
          'bg-amber-500/15 text-amber-700 border-amber-500/30 dark:text-amber-300',
        Icon: AlertCircle,
        iconClass: 'text-amber-600 dark:text-amber-400',
      };
  }
}

function statusMeta(status: SystemErrorStatus) {
  switch (status) {
    case 'acknowledged':
      return {
        label: '已确认',
        badge: 'bg-sky-500/10 text-sky-700 border-sky-500/25 dark:text-sky-300',
      };
    case 'resolved':
      return {
        label: '已解决',
        badge:
          'bg-emerald-500/10 text-emerald-700 border-emerald-500/25 dark:text-emerald-300',
      };
    case 'muted':
      return {
        label: '已静音',
        badge: 'bg-muted text-muted-foreground border-border',
      };
    default:
      return {
        label: '未解决',
        badge:
          'bg-rose-500/10 text-rose-700 border-rose-500/25 dark:text-rose-300',
      };
  }
}

function AdminHealthPage() {
  const queryClient = useQueryClient();
  const [hours, setHours] = useState<HealthWindowHours>(24);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('open');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'last_seen' | 'occurrences'>(
    'last_seen'
  );
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [webhookDialogOpen, setWebhookDialogOpen] = useState(false);

  // Webhook form state
  const [whEnabled, setWhEnabled] = useState(false);
  const [whUrl, setWhUrl] = useState('');
  const [whFormat, setWhFormat] = useState<WebhookFormat>('auto');
  const [whSecret, setWhSecret] = useState('');
  const [whClearSecret, setWhClearSecret] = useState(false);
  const [whMinSeverity, setWhMinSeverity] =
    useState<SystemErrorSeverity>('error');
  const [whCooldown, setWhCooldown] = useState('15');
  const [lastTestResult, setLastTestResult] =
    useState<WebhookDeliveryResult | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const queryParams = new URLSearchParams({
    hours: String(hours),
    status: statusFilter,
    source: sourceFilter,
    severity: severityFilter,
    sort: sortBy,
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
  });

  const healthQuery = useQuery({
    queryKey: [
      'admin-system-health',
      hours,
      statusFilter,
      sourceFilter,
      severityFilter,
      sortBy,
      debouncedSearch,
    ],
    queryFn: () =>
      apiGet<SystemHealthReport>(`/api/admin/health?${queryParams.toString()}`),
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) => {
      if (!autoRefresh || state.status === 'error') return false;
      if (typeof document !== 'undefined' && document.hidden) return false;
      return 30_000;
    },
  });

  const detailQuery = useQuery({
    queryKey: ['admin-system-health-group', selectedGroupId],
    enabled: Boolean(selectedGroupId),
    queryFn: () =>
      apiGet<ErrorGroupDetail>(
        `/api/admin/health/group?id=${encodeURIComponent(selectedGroupId!)}`
      ),
  });

  const data = healthQuery.data;

  function openWebhookDialog() {
    if (data?.webhook) {
      setWhEnabled(data.webhook.enabled);
      setWhUrl(data.webhook.url);
      setWhFormat(data.webhook.format);
      setWhSecret('');
      setWhClearSecret(false);
      setWhMinSeverity(data.webhook.minSeverity);
      setWhCooldown(String(data.webhook.cooldownMinutes));
    }
    setLastTestResult(null);
    setWebhookDialogOpen(true);
  }

  const updateGroupMutation = useMutation({
    mutationFn: (payload: {
      id?: string;
      action:
        | 'acknowledge'
        | 'resolve'
        | 'reopen'
        | 'mute'
        | 'delete'
        | 'resolve_all_open';
    }) => apiPatch('/api/admin/health/group', payload),
    onSuccess: (_res, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['admin-system-health'] });
      if (vars.id) {
        if (vars.action === 'delete') {
          setSelectedGroupId(null);
        } else {
          void queryClient.invalidateQueries({
            queryKey: ['admin-system-health-group', vars.id],
          });
        }
      }
      const labels: Record<typeof vars.action, string> = {
        acknowledge: '已确认该错误分组',
        resolve: '已标记为解决',
        reopen: '已重新打开',
        mute: '已静音该分组的 Webhook 告警',
        delete: '已删除该错误分组',
        resolve_all_open: '已将所有未解决错误标记为已解决',
      };
      toast.success(labels[vars.action]);
    },
    onError: (err: Error) => {
      toast.error(err.message || '操作失败');
    },
  });

  const saveWebhookMutation = useMutation({
    mutationFn: () =>
      apiPost<WebhookConfigSummary>('/api/admin/health/webhook', {
        enabled: whEnabled,
        url: whUrl.trim(),
        format: whFormat,
        secret: whSecret.trim() || undefined,
        clearSecret: whClearSecret,
        minSeverity: whMinSeverity,
        cooldownMinutes: Math.max(0, Math.min(1440, Number(whCooldown) || 0)),
      }),
    onSuccess: () => {
      toast.success('Webhook 告警配置已保存');
      setWhSecret('');
      setWhClearSecret(false);
      void queryClient.invalidateQueries({ queryKey: ['admin-system-health'] });
      setWebhookDialogOpen(false);
    },
    onError: (err: Error) => {
      toast.error(err.message || '保存 Webhook 配置失败');
    },
  });

  const testWebhookMutation = useMutation({
    mutationFn: () =>
      apiPost<WebhookDeliveryResult>('/api/admin/health/webhook-test', {
        url: whUrl.trim() || undefined,
        format: whFormat,
        secret: whSecret.trim() || undefined,
      }),
    onSuccess: (result) => {
      setLastTestResult(result);
      void queryClient.invalidateQueries({ queryKey: ['admin-system-health'] });
      if (result.ok) {
        toast.success(
          `测试告警投递成功 (HTTP ${result.status ?? 200} · ${result.latencyMs}ms)`
        );
      } else {
        toast.error(`测试告警投递失败：${result.error || '未知错误'}`);
      }
    },
    onError: (err: Error) => {
      toast.error(err.message || '发送测试告警失败');
    },
  });

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('已复制到剪贴板');
    } catch {
      toast.error('复制失败');
    }
  }

  const overall = overallMeta(data?.overallStatus ?? 'healthy');
  const OverallIcon = overall.Icon;
  const maxSourceCount = Math.max(
    1,
    ...(data?.sourceBreakdown ?? []).map((s) => s.count)
  );

  return (
    <div className="space-y-6 p-6">
      {/* Header & Top Actions */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
              <HeartPulse
                className="text-primary size-6 shrink-0"
                aria-hidden="true"
              />
              系统健康与错误监控
            </h1>
            {data && (
              <Badge
                variant="outline"
                className={cn('gap-1.5 font-medium', overall.badge)}
              >
                <span className="relative flex size-2" aria-hidden="true">
                  <span
                    className={cn(
                      'absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 motion-reduce:animate-none',
                      overall.dot
                    )}
                  />
                  <span
                    className={cn(
                      'relative inline-flex size-2 rounded-full',
                      overall.dot
                    )}
                  />
                </span>
                <OverallIcon className="size-3.5" aria-hidden="true" />
                {overall.label} · {data.healthScore}/100
              </Badge>
            )}
          </div>
          <p className="text-muted-foreground text-sm">
            实时巡检数据库、语音引擎、后台队列与支付回调健康状态，按指纹自动聚合系统错误并支持 Webhook 告警回调。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="bg-muted inline-flex items-center rounded-lg p-0.5"
            role="group"
            aria-label="统计时间窗口"
          >
            {WINDOWS.map((w) => (
              <Button
                key={w.hours}
                type="button"
                size="sm"
                variant={hours === w.hours ? 'default' : 'ghost'}
                className="h-7 px-3 text-xs font-medium"
                onClick={() => setHours(w.hours)}
              >
                {w.label}
              </Button>
            ))}
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs"
            onClick={() => setAutoRefresh((v) => !v)}
            aria-pressed={autoRefresh}
          >
            {autoRefresh ? (
              <Pause className="size-3.5" aria-hidden="true" />
            ) : (
              <Play className="size-3.5" aria-hidden="true" />
            )}
            {autoRefresh ? '自动刷新 30s' : '已暂停刷新'}
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs"
            onClick={() => healthQuery.refetch()}
            disabled={healthQuery.isFetching}
          >
            <RefreshCw
              className={cn('size-3.5', healthQuery.isFetching && 'animate-spin')}
              aria-hidden="true"
            />
            刷新
          </Button>

          <Button
            type="button"
            size="sm"
            variant="default"
            className="h-8 gap-1.5 text-xs"
            onClick={openWebhookDialog}
          >
            <Webhook className="size-3.5" aria-hidden="true" />
            Webhook 告警
            {data?.webhook.enabled && data.webhook.url && (
              <span
                className="inline-block size-1.5 rounded-full bg-emerald-300"
                aria-hidden="true"
              />
            )}
          </Button>
        </div>
      </div>

      {healthQuery.isError && (
        <Card className="border-rose-500/40 bg-rose-500/5">
          <CardContent className="flex items-center justify-between py-4 text-sm text-rose-700 dark:text-rose-300">
            <span>
              加载系统健康数据失败：
              {(healthQuery.error as Error)?.message || '请稍后重试'}
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => healthQuery.refetch()}
            >
              重试
            </Button>
          </CardContent>
        </Card>
      )}

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-muted-foreground text-xs font-medium">
              窗口错误总数
            </CardTitle>
            <AlertCircle
              className="text-muted-foreground size-4"
              aria-hidden="true"
            />
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold tabular-nums">
                {data ? data.kpis.totalErrors.toLocaleString() : '—'}
              </span>
              {data && data.kpis.criticalErrors > 0 && (
                <Badge
                  variant="outline"
                  className="border-rose-500/30 bg-rose-500/15 text-[11px] text-rose-700 dark:text-rose-300"
                >
                  严重 {data.kpis.criticalErrors}
                </Badge>
              )}
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              波及 {data?.kpis.affectedSources ?? 0} 个系统模块
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-muted-foreground text-xs font-medium">
              未解决错误分组
            </CardTitle>
            <ShieldAlert
              className="text-muted-foreground size-4"
              aria-hidden="true"
            />
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between gap-2">
              <span className="text-2xl font-bold tabular-nums">
                {data ? data.kpis.openGroups : '—'}
              </span>
              {data && data.kpis.openGroups > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 gap-1 px-2 text-xs"
                  disabled={updateGroupMutation.isPending}
                  onClick={() =>
                    updateGroupMutation.mutate({ action: 'resolve_all_open' })
                  }
                >
                  <CheckCheck className="size-3.5" aria-hidden="true" />
                  全部解决
                </Button>
              )}
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              相同错误指纹已自动折叠去重
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-muted-foreground text-xs font-medium">
              后台失败任务
            </CardTitle>
            <Server
              className="text-muted-foreground size-4"
              aria-hidden="true"
            />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {data ? data.kpis.failedJobs : '—'}
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              播客生成与 AI 字幕翻译当前失败队列数
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-muted-foreground text-xs font-medium">
              数据库探针延迟
            </CardTitle>
            <Database
              className="text-muted-foreground size-4"
              aria-hidden="true"
            />
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold tabular-nums">
                {data ? `${data.kpis.dbLatencyMs}` : '—'}
              </span>
              <span className="text-muted-foreground text-xs">ms</span>
            </div>
            <p className="text-muted-foreground mt-1 truncate text-xs">
              {data?.subsystems.find((s) => s.id === 'database')?.detail ||
                '实时连通性探针'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Live Subsystems Probe Strip */}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        {(data?.subsystems ?? []).map((sub) => {
          const meta = subsystemMeta(sub.status);
          const Icon = subsystemIcon(sub.id);
          const isWebhookCard = sub.id === 'webhook';
            const detailText =
              isWebhookCard && data?.webhook.lastAt
                ? `上次投递 ${data.webhook.lastStatus} · ${fmtExactTime(data.webhook.lastAt)}`
                : sub.detail;
            return (
              <div
                key={sub.id}
                className={cn(
                  'rounded-xl border p-3.5 transition-colors',
                  meta.border,
                  isWebhookCard && 'hover:border-primary/40 cursor-pointer'
                )}
                onClick={isWebhookCard ? openWebhookDialog : undefined}
                role={isWebhookCard ? 'button' : undefined}
                tabIndex={isWebhookCard ? 0 : undefined}
                onKeyDown={
                  isWebhookCard
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openWebhookDialog();
                        }
                      }
                    : undefined
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon
                      className="text-muted-foreground size-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-sm font-semibold">{sub.name}</span>
                  </div>
                  <Badge
                    variant="outline"
                    className={cn('gap-1 px-2 py-0 text-[11px]', meta.badge)}
                  >
                    <span
                      className={cn('size-1.5 rounded-full', meta.dot)}
                      aria-hidden="true"
                    />
                    {meta.label}
                  </Badge>
                </div>
                <p className="mt-2 text-xs font-medium">{sub.summary}</p>
                <p
                  className="text-muted-foreground mt-0.5 truncate text-[11px]"
                  title={detailText}
                >
                  {detailText}
                </p>
              </div>
            );
        })}
      </div>

      {/* Charts Row: Timeline + Source Breakdown */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <div>
              <CardTitle className="text-base font-semibold">
                错误发生趋势
              </CardTitle>
              <CardDescription className="text-xs">
                按严重级别堆叠统计（{hours === 24 ? '按小时' : '按天'}）
              </CardDescription>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="flex items-center gap-1.5">
                <span
                  className="inline-block size-2.5 rounded-sm bg-rose-500"
                  aria-hidden="true"
                />
                严重
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  className="inline-block size-2.5 rounded-sm bg-amber-500"
                  aria-hidden="true"
                />
                错误
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  className="inline-block size-2.5 rounded-sm bg-sky-500"
                  aria-hidden="true"
                />
                警告
              </span>
            </div>
          </CardHeader>
          <CardContent className="pt-2">
            {!data ? (
              <div className="bg-muted/40 h-56 animate-pulse rounded-lg" />
            ) : data.kpis.totalErrors === 0 ? (
              <div className="border-border/70 bg-muted/20 flex h-56 flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center">
                <CheckCircle2
                  className="size-8 text-emerald-500"
                  aria-hidden="true"
                />
                <p className="text-sm font-medium">
                  当前时间窗口内无系统错误记录
                </p>
                <p className="text-muted-foreground max-w-sm text-xs">
                  数据库、AI 语音、播客、字幕与支付回调均处于健康状态。你也可以点击右上角「Webhook 告警」测试回调通知。
                </p>
              </div>
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.timeline}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="currentColor"
                      opacity={0.12}
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={16}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'currentColor', opacity: 0.06 }}
                      contentStyle={{
                        backgroundColor: 'var(--popover)',
                        borderColor: 'var(--border)',
                        borderRadius: '0.5rem',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="critical"
                      name="严重"
                      stackId="err"
                      fill="#e11d48"
                      radius={[0, 0, 0, 0]}
                    />
                    <Bar
                      dataKey="error"
                      name="错误"
                      stackId="err"
                      fill="#f59e0b"
                      radius={[0, 0, 0, 0]}
                    />
                    <Bar
                      dataKey="warning"
                      name="警告"
                      stackId="err"
                      fill="#0284c7"
                      radius={[3, 3, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold">
              模块错误分布
            </CardTitle>
            <CardDescription className="text-xs">
              点击任意模块可快速筛选下方错误分组
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-2">
            {!data || data.sourceBreakdown.length === 0 ? (
              <div className="text-muted-foreground flex h-48 items-center justify-center text-xs">
                暂无模块错误统计
              </div>
            ) : (
              data.sourceBreakdown.map((item) => {
                const active = sourceFilter === item.source;
                const widthPct = Math.max(
                  6,
                  Math.round((item.count / maxSourceCount) * 100)
                );
                return (
                  <button
                    key={item.source}
                    type="button"
                    onClick={() =>
                      setSourceFilter(active ? 'all' : item.source)
                    }
                    className={cn(
                      'hover:bg-muted/60 w-full rounded-lg p-2 text-left transition-colors',
                      active && 'bg-primary/10 ring-primary/30 ring-1'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium">
                        {SOURCE_LABELS[item.source] ?? item.source}
                      </span>
                      <div className="flex items-center gap-2 tabular-nums">
                        {item.openGroups > 0 && (
                          <span className="text-rose-600 dark:text-rose-400">
                            {item.openGroups} 未解决
                          </span>
                        )}
                        <span className="font-semibold">{item.count} 次</span>
                        <span className="text-muted-foreground w-10 text-right">
                          {item.sharePct}%
                        </span>
                      </div>
                    </div>
                    <div className="bg-muted mt-1.5 h-1.5 w-full overflow-hidden rounded-full">
                      <div
                        className={cn(
                          'h-full rounded-full transition-all',
                          item.criticalCount > 0
                            ? 'bg-rose-500'
                            : 'bg-amber-500'
                        )}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </button>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Grouped Errors Workbench */}
      <Card>
        <CardHeader className="space-y-4 pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base font-semibold">
                错误分组与统计
              </CardTitle>
              <CardDescription className="text-xs">
                自动按「模块 + 错误码 + 归一化消息」聚合；已解决的错误如果再次发生将自动重开并触发 Webhook 告警。
              </CardDescription>
            </div>
            {data?.generatedAt && (
              <span className="text-muted-foreground flex items-center gap-1 text-xs tabular-nums">
                <Clock className="size-3.5" aria-hidden="true" />
                更新于{' '}
                {new Date(data.generatedAt).toLocaleTimeString(undefined, {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                  hour12: false,
                })}
              </span>
            )}
          </div>

          {/* Filter Toolbar */}
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div
              className="bg-muted inline-flex flex-wrap items-center rounded-lg p-0.5"
              role="tablist"
              aria-label="错误状态筛选"
            >
              {STATUS_TABS.map((tab) => (
                <Button
                  key={tab.value}
                  type="button"
                  size="sm"
                  role="tab"
                  aria-selected={statusFilter === tab.value}
                  variant={statusFilter === tab.value ? 'default' : 'ghost'}
                  className="h-7 px-3 text-xs font-medium"
                  onClick={() => setStatusFilter(tab.value)}
                >
                  {tab.label}
                </Button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1 sm:w-56 sm:flex-none">
                <Search
                  className="text-muted-foreground pointer-events-none absolute top-2 left-2.5 size-3.5"
                  aria-hidden="true"
                />
                <Input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="搜索错误码、标题或内容..."
                  aria-label="搜索错误分组"
                  className="h-8 pl-8 text-xs"
                />
              </div>

              <Select
                value={sourceFilter}
                onValueChange={(v) => setSourceFilter(v ?? 'all')}
              >
                <SelectTrigger className="h-8 w-[128px] text-xs" aria-label="按模块筛选">
                  <SelectValue placeholder="全部模块" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部模块</SelectItem>
                  {Object.entries(SOURCE_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={severityFilter}
                onValueChange={(v) => setSeverityFilter(v ?? 'all')}
              >
                <SelectTrigger className="h-8 w-[112px] text-xs" aria-label="按级别筛选">
                  <SelectValue placeholder="全部级别" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部级别</SelectItem>
                  <SelectItem value="critical">严重</SelectItem>
                  <SelectItem value="error">错误</SelectItem>
                  <SelectItem value="warning">警告</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={sortBy}
                onValueChange={(v) =>
                  setSortBy(v === 'occurrences' ? 'occurrences' : 'last_seen')
                }
              >
                <SelectTrigger className="h-8 w-[124px] text-xs" aria-label="排序方式">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="last_seen">按最近发生</SelectItem>
                  <SelectItem value="occurrences">按发生次数</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {!data ? (
            <div className="space-y-2 p-6">
              <div className="bg-muted/40 h-12 animate-pulse rounded-lg" />
              <div className="bg-muted/40 h-12 animate-pulse rounded-lg" />
            </div>
          ) : data.groups.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
              <CheckCircle2
                className="size-8 text-emerald-500"
                aria-hidden="true"
              />
              <p className="text-sm font-medium">没有符合条件的错误分组</p>
              <p className="text-muted-foreground text-xs">
                {statusFilter === 'open'
                  ? '所有错误已处理完毕，或尝试切换至「全部」查看历史记录。'
                  : '尝试放宽搜索词或模块/级别筛选条件。'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[88px] pl-6">级别</TableHead>
                    <TableHead>错误分组与摘要</TableHead>
                    <TableHead className="w-[100px]">模块</TableHead>
                    <TableHead className="w-[92px]">状态</TableHead>
                    <TableHead className="w-[116px] text-right">
                      次数（窗口/总）
                    </TableHead>
                    <TableHead className="w-[116px] text-right">
                      最近发生
                    </TableHead>
                    <TableHead className="w-[144px] pr-6 text-right">
                      操作
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.groups.map((group: ErrorGroupSummary) => {
                    const sev = severityMeta(group.severity);
                    const st = statusMeta(group.status);
                    const SevIcon = sev.Icon;
                    return (
                      <TableRow
                        key={group.id}
                        className="hover:bg-muted/40 group cursor-pointer"
                        onClick={() => setSelectedGroupId(group.id)}
                      >
                        <TableCell className="pl-6 align-top">
                          <Badge
                            variant="outline"
                            className={cn('gap-1 text-[11px]', sev.badge)}
                          >
                            <SevIcon className="size-3" aria-hidden="true" />
                            {sev.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="max-w-[420px] align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <code className="bg-muted rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold">
                              {group.code}
                            </code>
                            <span className="text-sm font-medium">
                              {group.title}
                            </span>
                          </div>
                          <p
                            className="text-muted-foreground mt-1 truncate text-xs"
                            title={group.sampleMessage}
                          >
                            {group.sampleMessage}
                          </p>
                        </TableCell>
                        <TableCell className="align-top">
                          <Badge variant="secondary" className="text-[11px]">
                            {SOURCE_LABELS[group.source] ?? group.source}
                          </Badge>
                        </TableCell>
                        <TableCell className="align-top">
                          <Badge
                            variant="outline"
                            className={cn('text-[11px]', st.badge)}
                          >
                            {st.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right align-top tabular-nums">
                          <span className="text-sm font-semibold">
                            {group.windowOccurrences}
                          </span>
                          <span className="text-muted-foreground text-xs">
                            {' '}
                            / {group.occurrences}
                          </span>
                        </TableCell>
                        <TableCell
                          className="text-muted-foreground text-right align-top text-xs tabular-nums"
                          title={fmtExactTime(group.lastSeenAt)}
                        >
                          {fmtRelativeTime(group.lastSeenAt)}
                        </TableCell>
                        <TableCell
                          className="pr-6 text-right align-top"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="size-7"
                              aria-label="查看详情"
                              title="查看详情"
                              onClick={() => setSelectedGroupId(group.id)}
                            >
                              <Eye className="size-3.5" aria-hidden="true" />
                            </Button>
                            {group.status !== 'resolved' ? (
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="size-7 text-emerald-600 hover:text-emerald-700"
                                aria-label="标记已解决"
                                title="标记已解决"
                                disabled={updateGroupMutation.isPending}
                                onClick={() =>
                                  updateGroupMutation.mutate({
                                    id: group.id,
                                    action: 'resolve',
                                  })
                                }
                              >
                                <Check className="size-3.5" aria-hidden="true" />
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="size-7"
                                aria-label="重新打开"
                                title="重新打开"
                                disabled={updateGroupMutation.isPending}
                                onClick={() =>
                                  updateGroupMutation.mutate({
                                    id: group.id,
                                    action: 'reopen',
                                  })
                                }
                              >
                                <RotateCcw
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="size-7"
                              aria-label={
                                group.status === 'muted'
                                  ? '取消静音'
                                  : '静音告警'
                              }
                              title={
                                group.status === 'muted'
                                  ? '取消静音'
                                  : '静音告警'
                              }
                              disabled={updateGroupMutation.isPending}
                              onClick={() =>
                                updateGroupMutation.mutate({
                                  id: group.id,
                                  action:
                                    group.status === 'muted' ? 'reopen' : 'mute',
                                })
                              }
                            >
                              {group.status === 'muted' ? (
                                <Bell className="size-3.5" aria-hidden="true" />
                              ) : (
                                <BellOff
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                              )}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Error Group Detail Dialog */}
      <Dialog
        open={Boolean(selectedGroupId)}
        onOpenChange={(open) => {
          if (!open) setSelectedGroupId(null);
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-x-hidden overflow-y-auto sm:max-w-3xl">
          {detailQuery.isLoading || !detailQuery.data ? (
            <div className="space-y-3 py-8">
              <div className="bg-muted/50 h-6 w-2/3 animate-pulse rounded" />
              <div className="bg-muted/40 h-32 animate-pulse rounded" />
            </div>
          ) : (
            (() => {
              const g = detailQuery.data;
              const sev = severityMeta(g.severity);
              const st = statusMeta(g.status);
              return (
                <div className="min-w-0 space-y-4">
                  <DialogHeader className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className={sev.badge}>
                        {sev.label}
                      </Badge>
                      <Badge variant="outline" className={st.badge}>
                        {st.label}
                      </Badge>
                      <Badge variant="secondary">
                        {SOURCE_LABELS[g.source] ?? g.source}
                      </Badge>
                      <code className="bg-muted rounded px-1.5 py-0.5 font-mono text-xs">
                        {g.code}
                      </code>
                    </div>
                    <DialogTitle className="mt-2 break-words text-lg leading-snug">
                      {g.title}
                    </DialogTitle>
                    <DialogDescription className="break-all font-mono text-xs">
                      Fingerprint: {g.fingerprint.slice(0, 24)}
                    </DialogDescription>
                  </DialogHeader>

                  {/* Quick Triage Actions */}
                  <div className="flex flex-wrap items-center gap-2 border-y py-3">
                    {g.status === 'open' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1.5 text-xs"
                        disabled={updateGroupMutation.isPending}
                        onClick={() =>
                          updateGroupMutation.mutate({
                            id: g.id,
                            action: 'acknowledge',
                          })
                        }
                      >
                        <Check className="size-3.5" aria-hidden="true" />
                        确认知悉
                      </Button>
                    )}
                    {g.status !== 'resolved' ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="default"
                        className="h-7 gap-1.5 text-xs"
                        disabled={updateGroupMutation.isPending}
                        onClick={() =>
                          updateGroupMutation.mutate({
                            id: g.id,
                            action: 'resolve',
                          })
                        }
                      >
                        <CheckCircle2 className="size-3.5" aria-hidden="true" />
                        标记已解决
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1.5 text-xs"
                        disabled={updateGroupMutation.isPending}
                        onClick={() =>
                          updateGroupMutation.mutate({
                            id: g.id,
                            action: 'reopen',
                          })
                        }
                      >
                        <RotateCcw className="size-3.5" aria-hidden="true" />
                        重新打开
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1.5 text-xs"
                      disabled={updateGroupMutation.isPending}
                      onClick={() =>
                        updateGroupMutation.mutate({
                          id: g.id,
                          action: g.status === 'muted' ? 'reopen' : 'mute',
                        })
                      }
                    >
                      {g.status === 'muted' ? (
                        <Bell className="size-3.5" aria-hidden="true" />
                      ) : (
                        <BellOff className="size-3.5" aria-hidden="true" />
                      )}
                      {g.status === 'muted' ? '恢复告警' : '静音此分组'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="ml-auto h-7 gap-1.5 text-xs text-rose-600 hover:bg-rose-500/10 hover:text-rose-700"
                      disabled={updateGroupMutation.isPending}
                      onClick={() =>
                        updateGroupMutation.mutate({
                          id: g.id,
                          action: 'delete',
                        })
                      }
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      删除
                    </Button>
                  </div>

                  {/* Metadata Grid */}
                  <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                    <div className="bg-muted/30 rounded-lg border p-2.5">
                      <div className="text-muted-foreground">累计发生</div>
                      <div className="mt-0.5 text-base font-bold tabular-nums">
                        {g.occurrences} 次
                      </div>
                    </div>
                    <div className="bg-muted/30 rounded-lg border p-2.5">
                      <div className="text-muted-foreground">首次出现</div>
                      <div className="mt-1 font-medium tabular-nums">
                        {fmtExactTime(g.firstSeenAt)}
                      </div>
                    </div>
                    <div className="bg-muted/30 rounded-lg border p-2.5">
                      <div className="text-muted-foreground">最近出现</div>
                      <div className="mt-1 font-medium tabular-nums">
                        {fmtExactTime(g.lastSeenAt)}
                      </div>
                    </div>
                    <div className="bg-muted/30 rounded-lg border p-2.5">
                      <div className="text-muted-foreground">上次 Webhook</div>
                      <div className="mt-1 font-medium tabular-nums">
                        {g.lastAlertedAt ? fmtExactTime(g.lastAlertedAt) : '未推送'}
                      </div>
                    </div>
                  </div>

                  {/* Sample Error Message */}
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">错误消息样本</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-6 shrink-0 gap-1 px-2 text-xs"
                        onClick={() => copyText(g.sampleMessage)}
                      >
                        <Copy className="size-3" aria-hidden="true" />
                        复制
                      </Button>
                    </div>
                    <pre className="bg-muted/50 max-w-full overflow-hidden rounded-lg border p-3 font-mono text-xs whitespace-pre-wrap break-all">
                      {g.sampleMessage}
                    </pre>
                  </div>

                  {/* Sample Context */}
                  {g.sampleContext && (
                    <div className="min-w-0 space-y-1.5">
                      <span className="text-xs font-semibold">
                        脱敏上下文 (Context)
                      </span>
                      <pre className="bg-muted/50 max-w-full overflow-hidden rounded-lg border p-3 font-mono text-xs whitespace-pre-wrap break-all">
                        {JSON.stringify(g.sampleContext, null, 2)}
                      </pre>
                    </div>
                  )}

                  {/* Sample Stack Trace */}
                  {g.sampleStack && (
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">调用堆栈</span>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-6 shrink-0 gap-1 px-2 text-xs"
                          onClick={() => copyText(g.sampleStack || '')}
                        >
                          <Copy className="size-3" aria-hidden="true" />
                          复制堆栈
                        </Button>
                      </div>
                      <pre className="bg-muted/50 max-h-48 max-w-full overflow-x-hidden overflow-y-auto rounded-lg border p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-all">
                        {g.sampleStack}
                      </pre>
                    </div>
                  )}

                  {/* Recent Events Timeline */}
                  <div className="min-w-0 space-y-2">
                    <div className="text-xs font-semibold">
                      最近发生记录（最多 25 条）
                    </div>
                    <div className="max-h-56 divide-y overflow-x-hidden overflow-y-auto rounded-lg border">
                      {g.recentEvents.map((ev) => (
                        <div
                          key={ev.id}
                          className="flex min-w-0 flex-col gap-1 px-3 py-2 text-xs sm:flex-row sm:items-start sm:justify-between sm:gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-mono text-[11px] break-all">
                              {ev.message}
                            </p>
                            {ev.context && (
                              <p className="text-muted-foreground mt-0.5 font-mono text-[10px] break-all">
                                {JSON.stringify(ev.context)}
                              </p>
                            )}
                          </div>
                          <span className="text-muted-foreground shrink-0 text-[11px] tabular-nums">
                            {fmtExactTime(ev.occurredAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()
          )}
        </DialogContent>
      </Dialog>

      {/* Webhook Configuration Dialog */}
      <Dialog open={webhookDialogOpen} onOpenChange={setWebhookDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Webhook className="text-primary size-5" aria-hidden="true" />
              Webhook 错误告警配置
            </DialogTitle>
            <DialogDescription className="text-xs">
              系统出现新错误或已解决错误复发时立即回调推送；同一错误分组在冷却时间内不会重复刷屏。
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <Label
                  htmlFor="webhook-enabled-switch"
                  className="text-sm font-medium"
                >
                  启用 Webhook 回调告警
                </Label>
                <p className="text-muted-foreground text-xs">
                  支持飞书、钉钉、企业微信、Slack、Discord 及任意 HTTP JSON 接收端
                </p>
              </div>
              <Switch
                id="webhook-enabled-switch"
                checked={whEnabled}
                onCheckedChange={setWhEnabled}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="webhook-url" className="text-xs font-medium">
                Webhook URL
              </Label>
              <Input
                id="webhook-url"
                type="url"
                value={whUrl}
                onChange={(e) => setWhUrl(e.target.value)}
                placeholder="https://open.feishu.cn/open-apis/bot/v2/hook/..."
                className="font-mono text-xs"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="webhook-format" className="text-xs font-medium">
                  消息格式
                </Label>
                <Select
                  value={whFormat}
                  onValueChange={(v) =>
                    setWhFormat((v as WebhookFormat) || 'auto')
                  }
                >
                  <SelectTrigger id="webhook-format" className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(FORMAT_LABELS).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="webhook-severity"
                  className="text-xs font-medium"
                >
                  最低告警级别
                </Label>
                <Select
                  value={whMinSeverity}
                  onValueChange={(v) =>
                    setWhMinSeverity((v as SystemErrorSeverity) || 'error')
                  }
                >
                  <SelectTrigger id="webhook-severity" className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="critical">仅严重 (Critical)</SelectItem>
                    <SelectItem value="error">错误及以上 (Error+)</SelectItem>
                    <SelectItem value="warning">全部含警告 (Warning+)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label
                  htmlFor="webhook-cooldown"
                  className="text-xs font-medium"
                >
                  同分组静默冷却（分钟）
                </Label>
                <Input
                  id="webhook-cooldown"
                  type="number"
                  min={0}
                  max={1440}
                  value={whCooldown}
                  onChange={(e) => setWhCooldown(e.target.value)}
                  className="text-xs tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label
                    htmlFor="webhook-secret"
                    className="text-xs font-medium"
                  >
                    签名密钥（可选）
                  </Label>
                  {data?.webhook.hasSecret && !whClearSecret && (
                    <button
                      type="button"
                      className="text-[11px] text-rose-600 hover:underline"
                      onClick={() => setWhClearSecret(true)}
                    >
                      清除已存密钥
                    </button>
                  )}
                </div>
                <Input
                  id="webhook-secret"
                  type="password"
                  value={whSecret}
                  onChange={(e) => {
                    setWhSecret(e.target.value);
                    if (e.target.value) setWhClearSecret(false);
                  }}
                  placeholder={
                    data?.webhook.hasSecret && !whClearSecret
                      ? '已加密保存（留空保持不变）'
                      : '用于 HMAC-SHA256 签名或飞书签名校验'
                  }
                  className="text-xs"
                />
              </div>
            </div>

            {/* Live test result or last delivery status */}
            {lastTestResult ? (
              <div
                className={cn(
                  'flex items-start gap-2 rounded-lg border p-3 text-xs',
                  lastTestResult.ok
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                )}
              >
                {lastTestResult.ok ? (
                  <CheckCircle2
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <XCircle
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <div className="space-y-0.5">
                  <div className="font-medium">
                    {lastTestResult.ok
                      ? `测试投递成功 · HTTP ${lastTestResult.status ?? 200} · ${lastTestResult.latencyMs}ms (${lastTestResult.format})`
                      : `测试投递失败 (${lastTestResult.format})`}
                  </div>
                  {lastTestResult.error && (
                    <div className="opacity-90">{lastTestResult.error}</div>
                  )}
                </div>
              </div>
            ) : (
              data?.webhook.lastAt && (
                <div className="bg-muted/40 text-muted-foreground rounded-lg border px-3 py-2 text-xs">
                  最近一次投递：{data.webhook.lastStatus}（
                  {fmtExactTime(data.webhook.lastAt)}）
                  {data.webhook.lastError ? ` · ${data.webhook.lastError}` : ''}
                </div>
              )
            )}
          </div>

          <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={testWebhookMutation.isPending || !whUrl.trim()}
              onClick={() => testWebhookMutation.mutate()}
            >
              <Send className="size-3.5" aria-hidden="true" />
              {testWebhookMutation.isPending ? '发送中...' : '发送测试告警'}
            </Button>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setWebhookDialogOpen(false)}
              >
                取消
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={saveWebhookMutation.isPending}
                onClick={() => saveWebhookMutation.mutate()}
              >
                {saveWebhookMutation.isPending ? '保存中...' : '保存配置'}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export const Route = createFileRoute('/admin/health')({
  component: AdminHealthPage,
});
