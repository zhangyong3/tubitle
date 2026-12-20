import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  DollarSign,
  Flame,
  Pause,
  Play,
  RefreshCw,
  Settings,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import type {
  AllowanceGauge,
  FinanceOperationsReport,
  FinancePeriodDays,
  FinanceRecommendation,
  FinanceSceneBreakdown,
  FinanceSkuBreakdown,
} from '@/server/admin/finance-report';
import { Link } from '@/core/i18n/navigation';
import { apiGet } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const PERIODS: readonly FinancePeriodDays[] = [7, 14, 30];

const ALLOWANCE_LABELS: Record<
  AllowanceGauge['key'],
  { title: string; subtitle: string }
> = {
  ai_guest_analysis_budget: {
    title: '匿名分析每日预算',
    subtitle: '未登录访客语句分析（单 IP 限 5 令牌/天）',
  },
  ai_free_voice_budget: {
    title: '免费语音每日预算',
    subtitle: '免费账号标准语音（ASR + LLM + TTS）',
  },
  ai_trial_budget: {
    title: 'Pro 试用每日预算',
    subtitle: '7 天试用期全功能 AI 消耗',
  },
  ai_trial_daily_claims: {
    title: 'Pro 试用每日名额',
    subtitle: '全站当日新增试用账号上限',
  },
};

const SKU_LABELS: Record<FinanceSkuBreakdown['sku'], string> = {
  pro_monthly: 'Pro 月付（早鸟 $6.90）',
  pro_yearly: 'Pro 年付（早鸟 $59.00）',
  credits_1000: '1,000 积分包（$6.90）',
  credits_3000: '3,000 积分包（$16.90）',
  other: '其他订单',
};

const SCENE_LABELS: Record<FinanceSceneBreakdown['scene'], string> = {
  voice_standard: '标准语音（4 分/分）',
  voice_live: '实时语音（20 分/分）',
  analysis: 'AI 语句分析',
  podcast: '个性化播客',
  subtitle: '全片 AI 字幕',
  pdf: 'PDF 导出（零上游成本）',
};

const STAGE_META: Record<
  FinanceOperationsReport['stage'],
  { label: string; tone: string }
> = {
  cold_start: {
    label: '阶段 1 · 冷启动首发',
    tone: 'bg-sky-500/10 text-sky-700 border-sky-500/25 dark:text-sky-300',
  },
  scaling: {
    label: '阶段 2 · 小幅起量',
    tone: 'bg-amber-500/10 text-amber-700 border-amber-500/25 dark:text-amber-300',
  },
  growth: {
    label: '阶段 3 · 稳定增长',
    tone: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/25 dark:text-emerald-300',
  },
};

function fmtUsd(value: number, digits = 2): string {
  const sign = value < 0 ? '-' : '';
  return `${sign}$${Math.abs(value).toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

function fmtShortDay(day: string): string {
  return day.slice(5);
}

function fmtResetClock(iso?: string): string {
  if (!iso) return '—';
  const diffMs = Math.max(0, Date.parse(iso) - Date.now());
  const hours = Math.floor(diffMs / 3_600_000);
  const mins = Math.floor((diffMs % 3_600_000) / 60_000);
  return `${hours}h ${mins}m 后重置`;
}

function recommendationTone(severity: FinanceRecommendation['severity']) {
  switch (severity) {
    case 'critical':
      return {
        border: 'border-l-rose-500 bg-rose-500/[0.04] dark:bg-rose-500/[0.08]',
        badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
        label: '紧急处理',
        Icon: ShieldAlert,
        iconClass: 'text-rose-600 dark:text-rose-400',
      };
    case 'warning':
      return {
        border: 'border-l-amber-500 bg-amber-500/[0.04] dark:bg-amber-500/[0.08]',
        badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
        label: '风险预警',
        Icon: AlertTriangle,
        iconClass: 'text-amber-600 dark:text-amber-400',
      };
    case 'opportunity':
      return {
        border: 'border-l-sky-500 bg-sky-500/[0.04] dark:bg-sky-500/[0.08]',
        badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
        label: '增长优化',
        Icon: Sparkles,
        iconClass: 'text-sky-600 dark:text-sky-400',
      };
    default:
      return {
        border:
          'border-l-emerald-500 bg-emerald-500/[0.04] dark:bg-emerald-500/[0.08]',
        badge:
          'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
        label: '运行健康',
        Icon: CheckCircle2,
        iconClass: 'text-emerald-600 dark:text-emerald-400',
      };
  }
}

function gaugeBarColor(pct: number): string {
  if (pct >= 90) return 'bg-rose-500';
  if (pct >= 70) return 'bg-amber-500';
  return 'bg-emerald-500';
}

function AdminFinancePage() {
  const [days, setDays] = useState<FinancePeriodDays>(7);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const query = useQuery({
    queryKey: ['admin-analytics-finance', days],
    queryFn: () =>
      apiGet<FinanceOperationsReport>(
        `/api/admin/analytics/finance?days=${days}`
      ),
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) => {
      if (!autoRefresh || state.status === 'error') return false;
      if (typeof document !== 'undefined' && document.hidden) return false;
      return 60_000;
    },
  });

  const data = query.data;
  const kpis = data?.kpis;
  const stageMeta = data ? STAGE_META[data.stage] : null;
  const totalSkuNet = (data?.skuBreakdown ?? []).reduce(
    (sum, s) => sum + Math.max(0, s.netUsd),
    0
  );
  const totalSceneCost = (data?.sceneBreakdown ?? []).reduce(
    (sum, s) => sum + s.estimatedCostUsd,
    0
  );

  return (
    <div className="space-y-6 p-6">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight">
              财务与 AI 运营实时监控
            </h1>
            {stageMeta && (
              <Badge
                variant="outline"
                className={cn('font-medium', stageMeta.tone)}
              >
                {stageMeta.label}
              </Badge>
            )}
          </div>
          <p className="text-muted-foreground text-sm">
            实时追踪每日 AI 硬预算水位、营收毛利、试用转化率与高消耗 Pro 账号，并自动生成调参建议。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="bg-muted inline-flex items-center rounded-lg p-0.5"
            role="group"
            aria-label="统计周期"
          >
            {PERIODS.map((p) => (
              <Button
                key={p}
                type="button"
                size="sm"
                variant={days === p ? 'default' : 'ghost'}
                className="h-7 px-3 text-xs font-medium"
                onClick={() => setDays(p)}
              >
                近 {p} 天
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
            {autoRefresh ? '自动刷新 60s' : '已暂停自动刷新'}
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs"
            onClick={() => query.refetch()}
            disabled={query.isFetching}
          >
            <RefreshCw
              className={cn('size-3.5', query.isFetching && 'animate-spin')}
              aria-hidden="true"
            />
            刷新
          </Button>

          <Link
            href="/admin/settings"
            className={cn(
              buttonVariants({ size: 'sm', variant: 'default' }),
              'h-8 gap-1.5 text-xs'
            )}
          >
            <Settings className="size-3.5" aria-hidden="true" />
            调整预算参数
          </Link>
        </div>
      </div>

      {query.isError && (
        <Card className="border-rose-500/40 bg-rose-500/5">
          <CardContent className="flex items-center justify-between py-4 text-sm text-rose-700 dark:text-rose-300">
            <span>
              加载财务监控数据失败：{(query.error as Error)?.message || '请稍后重试'}
            </span>
            <Button size="sm" variant="outline" onClick={() => query.refetch()}>
              重试
            </Button>
          </CardContent>
        </Card>
      )}

      {/* ⭐ Prominent Hero Section: Dynamic Operations Recommendations */}
      <Card className="border-primary/20 shadow-sm">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <Sparkles
                className="text-primary size-4"
                aria-hidden="true"
              />
              实时运营建议
            </CardTitle>
            <CardDescription className="text-xs">
              基于当前 4 项每日硬预算水位、近 {days} 天人均试用实耗、转化率与高消耗 Pro 实时动态计算
            </CardDescription>
          </div>
          {data?.generatedAt && (
            <span className="text-muted-foreground hidden text-xs tabular-nums sm:inline">
              更新于 {new Date(data.generatedAt).toLocaleTimeString()}
            </span>
          )}
        </CardHeader>
        <CardContent className="space-y-3">
          {!data ? (
            <div className="bg-muted/50 h-20 animate-pulse rounded-lg" />
          ) : (
            data.recommendations.map((rec) => {
              const tone = recommendationTone(rec.severity);
              const ToneIcon = tone.Icon;
              return (
                <div
                  key={rec.id}
                  className={cn(
                    'flex flex-col gap-3 rounded-lg border border-l-4 p-4 sm:flex-row sm:items-start sm:justify-between',
                    tone.border
                  )}
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <ToneIcon
                        className={cn('size-4 shrink-0', tone.iconClass)}
                        aria-hidden="true"
                      />
                      <Badge
                        variant="outline"
                        className={cn('px-1.5 py-0 text-[11px]', tone.badge)}
                      >
                        {tone.label}
                      </Badge>
                      <h3 className="text-sm font-semibold">{rec.title}</h3>
                    </div>
                    <p className="text-muted-foreground text-xs leading-relaxed">
                      {rec.summary}
                    </p>
                    {rec.metrics && rec.metrics.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {rec.metrics.map((item) => (
                          <span
                            key={item}
                            className="bg-background/80 border-border text-foreground rounded-md border px-2 py-0.5 text-[11px] font-medium tabular-nums"
                          >
                            {item}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {rec.actionHref && rec.actionLabel && (
                    <Link
                      href={rec.actionHref}
                      className={cn(
                        buttonVariants({ size: 'sm', variant: 'outline' }),
                        'shrink-0 gap-1 text-xs'
                      )}
                    >
                      {rec.actionLabel}
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Row 2: 4 Executive Financial KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-muted-foreground text-xs font-medium">
              近 {days} 天净收入（扣退款）
            </CardTitle>
            <DollarSign
              className="text-muted-foreground size-4"
              aria-hidden="true"
            />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {kpis ? fmtUsd(kpis.netRevenueUsd) : '—'}
            </div>
            <p className="text-muted-foreground mt-1 text-xs tabular-nums">
              {kpis
                ? `扣通道费预估实收 ${fmtUsd(kpis.netAfterFeesUsd)} · ${kpis.periodPaidOrders} 笔订单`
                : '加载中…'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-muted-foreground text-xs font-medium">
              近 {days} 天 AI 总成本
            </CardTitle>
            <Cpu
              className="text-muted-foreground size-4"
              aria-hidden="true"
            />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {kpis ? fmtUsd(kpis.totalAiCostUsd) : '—'}
            </div>
            <p className="text-muted-foreground mt-1 text-xs tabular-nums">
              {kpis
                ? `预算池 ${fmtUsd(kpis.budgetSpendUsd)} + 付费 Pro 预估 ${fmtUsd(kpis.estimatedProCostUsd)}`
                : '加载中…'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-muted-foreground text-xs font-medium">
              近 {days} 天预估毛利 / 毛利率
            </CardTitle>
            <TrendingUp
              className="text-muted-foreground size-4"
              aria-hidden="true"
            />
          </CardHeader>
          <CardContent>
            <div
              className={cn(
                'text-2xl font-bold tabular-nums',
                kpis && kpis.estimatedGrossProfitUsd >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : kpis
                    ? 'text-rose-600 dark:text-rose-400'
                    : ''
              )}
            >
              {kpis ? fmtUsd(kpis.estimatedGrossProfitUsd) : '—'}
            </div>
            <p className="text-muted-foreground mt-1 text-xs tabular-nums">
              {kpis
                ? kpis.estimatedMarginPct !== null
                  ? `预估毛利率 ${kpis.estimatedMarginPct.toFixed(1)}% · 在订 Pro ${kpis.activeProTotal}（月 ${kpis.activeProMonthly} / 年 ${kpis.activeProYearly}）`
                  : `暂无周期收入 · 在订 Pro ${kpis.activeProTotal} 人`
                : '加载中…'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-muted-foreground text-xs font-medium">
              试用转化与 LTV / CAC
            </CardTitle>
            <Users
              className="text-muted-foreground size-4"
              aria-hidden="true"
            />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {kpis
                ? kpis.trialConversionPct !== null
                  ? `${kpis.trialConversionPct.toFixed(1)}%`
                  : '—'
                : '—'}
            </div>
            <p className="text-muted-foreground mt-1 text-xs tabular-nums">
              {kpis
                ? `在期试用 ${kpis.activeTrials} 人 · LTV ${fmtUsd(kpis.estimatedLtvUsd, 0)}${
                    kpis.ltvToCac !== null
                      ? ` · LTV/CAC ${kpis.ltvToCac.toFixed(1)}x`
                      : kpis.avgCostPerTrialUsd !== null
                        ? ` · 人均试用 ${fmtUsd(kpis.avgCostPerTrialUsd)}`
                        : ''
                  }`
                : '加载中…'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Row 3: Today's 4 AI Budget Circuit Breaker Gauges */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <Activity className="size-4" aria-hidden="true" />
              今日 4 项硬预算实时水位（北京时间零点重置）
            </CardTitle>
            <CardDescription className="text-xs">
              实时监控共享账本 `ai_allowance` 的已用、预留与剩余额度，避免预算提前熔断或闲置浪费
            </CardDescription>
          </div>
          <Badge variant="outline" className="text-xs tabular-nums">
            {fmtResetClock(data?.resetsAt)}
          </Badge>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {(data?.todayAllowances ?? []).map((item) => {
              const meta = ALLOWANCE_LABELS[item.key];
              const isUsd = item.unit === 'usd';
              const usedStr = isUsd
                ? fmtUsd(item.used, 2)
                : `${item.used} 人`;
              const limitStr = isUsd
                ? fmtUsd(item.limit, 2)
                : `${item.limit} 人`;
              const remainingStr = isUsd
                ? fmtUsd(item.remaining, 2)
                : `${item.remaining} 人`;
              return (
                <div
                  key={item.key}
                  className="bg-muted/30 flex flex-col justify-between space-y-3 rounded-lg border p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold">{meta.title}</div>
                      <div className="text-muted-foreground mt-0.5 text-[11px]">
                        {meta.subtitle}
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className={cn(
                        'shrink-0 text-[11px] tabular-nums',
                        item.utilizationPct >= 90
                          ? 'border-rose-500/40 text-rose-600 dark:text-rose-400'
                          : item.utilizationPct >= 70
                            ? 'border-amber-500/40 text-amber-600 dark:text-amber-400'
                            : 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                      )}
                    >
                      {item.utilizationPct.toFixed(0)}%
                    </Badge>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between text-xs tabular-nums">
                      <span className="font-semibold">{usedStr}</span>
                      <span className="text-muted-foreground">
                        上限 {limitStr}
                      </span>
                    </div>
                    <div
                      className="bg-secondary h-2 w-full overflow-hidden rounded-full"
                      role="progressbar"
                      aria-valuenow={Math.round(item.utilizationPct)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={meta.title}
                    >
                      <div
                        className={cn(
                          'h-full rounded-full transition-all',
                          gaugeBarColor(item.utilizationPct)
                        )}
                        style={{
                          width: `${Math.min(100, item.utilizationPct)}%`,
                        }}
                      />
                    </div>
                    <div className="text-muted-foreground flex items-center justify-between text-[11px] tabular-nums">
                      <span>剩余 {remainingStr}</span>
                      <span>7 日均耗 {item.avg7dUtilizationPct.toFixed(0)}%</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Row 4: Revenue vs AI Cost Trend + SKU & Scene Breakdown */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold">
              每日净收入 vs AI 成本趋势（USD）
            </CardTitle>
            <CardDescription className="text-xs">
              对比每日净收入、预算池实耗（匿名/免费语音/试用）与付费 Pro 预估成本
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              {data && data.daily.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={data.daily}
                    margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      className="stroke-border"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="day"
                      tickFormatter={fmtShortDay}
                      tick={{ fontSize: 11 }}
                      className="fill-muted-foreground"
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(v) => `$${v}`}
                      tick={{ fontSize: 11 }}
                      className="fill-muted-foreground"
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--popover)',
                        borderColor: 'var(--border)',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                      formatter={(value: unknown, name: unknown) => [
                        fmtUsd(Number(value ?? 0), 3),
                        name === 'netRevenueUsd'
                          ? '净收入'
                          : name === 'budgetSpendUsd'
                            ? '预算池实耗'
                            : '付费 Pro 预估成本',
                      ]}
                      labelFormatter={(label) => `日期：${label}`}
                    />
                    <Bar
                      dataKey="budgetSpendUsd"
                      stackId="cost"
                      fill="#f59e0b"
                      radius={[0, 0, 0, 0]}
                      maxBarSize={28}
                    />
                    <Bar
                      dataKey="estimatedProCostUsd"
                      stackId="cost"
                      fill="#f43f5e"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={28}
                    />
                    <Line
                      type="monotone"
                      dataKey="netRevenueUsd"
                      stroke="#10b981"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                      activeDot={{ r: 5 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : (
                <div className="text-muted-foreground flex h-full items-center justify-center text-sm">
                  暂无趋势数据
                </div>
              )}
            </div>
            <div className="text-muted-foreground mt-3 flex flex-wrap items-center gap-4 text-xs">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-emerald-500" />
                净收入（折线）
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-amber-500" />
                预算池实耗（柱状）
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-rose-500" />
                付费 Pro 预估成本（柱状）
              </span>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4 lg:col-span-5">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-semibold">
                收入来源结构（按 SKU）
              </CardTitle>
              <CardDescription className="text-xs">
                观察早鸟月付、年付与积分加油包的净收入占比
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {(data?.skuBreakdown ?? []).map((row) => {
                const pct =
                  totalSkuNet > 0
                    ? Math.max(0, (row.netUsd / totalSkuNet) * 100)
                    : 0;
                return (
                  <div key={row.sku} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">
                        {SKU_LABELS[row.sku]}
                      </span>
                      <span className="tabular-nums">
                        <strong>{fmtUsd(row.netUsd)}</strong>
                        <span className="text-muted-foreground ml-1.5">
                          ({row.orders} 笔)
                        </span>
                      </span>
                    </div>
                    <div className="bg-secondary h-1.5 w-full overflow-hidden rounded-full">
                      <div
                        className="h-full rounded-full bg-emerald-500"
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-semibold">
                AI 成本结构（按功能场景）
              </CardTitle>
              <CardDescription className="text-xs">
                近 {days} 天各功能消耗积分与预估 API 成本分布
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {(data?.sceneBreakdown ?? []).map((row) => {
                const pct =
                  totalSceneCost > 0
                    ? (row.estimatedCostUsd / totalSceneCost) * 100
                    : 0;
                return (
                  <div key={row.scene} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">
                        {SCENE_LABELS[row.scene]}
                      </span>
                      <span className="tabular-nums">
                        <strong>{fmtUsd(row.estimatedCostUsd, 3)}</strong>
                        <span className="text-muted-foreground ml-1.5">
                          ({row.credits.toLocaleString()} 分)
                        </span>
                      </span>
                    </div>
                    <div className="bg-secondary h-1.5 w-full overflow-hidden rounded-full">
                      <div
                        className="h-full rounded-full bg-sky-500"
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Row 5: Heavy Pro Fair-Use Watchlist */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base font-semibold">
            <Flame className="size-4 text-amber-500" aria-hidden="true" />
            高消耗付费 Pro 账号监控（Fair-Use Watchlist）
          </CardTitle>
          <CardDescription className="text-xs">
            付费 Pro 不受全站每日硬预算限制，此处按近 {days} 天预估 API 成本排序，快速定位异常刷量或逼近毛利警戒线（$4.50）的账号
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!data || data.heavyProUsers.length === 0 ? (
            <div className="text-muted-foreground py-8 text-center text-sm">
              近 {days} 天暂无活跃付费 Pro 积分消耗记录
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>用户</TableHead>
                    <TableHead className="text-right">消耗积分</TableHead>
                    <TableHead className="text-right">标准语音</TableHead>
                    <TableHead className="text-right">实时语音</TableHead>
                    <TableHead className="text-right">分析 / 播客 / 字幕</TableHead>
                    <TableHead className="text-right">预估 API 成本</TableHead>
                    <TableHead className="text-right">状态</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.heavyProUsers.map((u) => (
                    <TableRow key={u.userId}>
                      <TableCell>
                        <Link
                          href={`/admin/users/${u.userId}`}
                          className="hover:underline"
                        >
                          <div className="text-sm font-medium">{u.name}</div>
                          <div className="text-muted-foreground text-xs">
                            {u.email}
                          </div>
                        </Link>
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {u.creditsUsed.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums">
                        {u.voiceStandardCredits.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums">
                        {u.voiceLiveCredits.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-right text-xs tabular-nums">
                        {u.analysisCredits} / {u.podcastCredits} /{' '}
                        {u.subtitleCredits}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {fmtUsd(u.estimatedCostUsd)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge
                          variant="outline"
                          className={cn(
                            'text-[11px]',
                            u.risk === 'high'
                              ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                              : u.risk === 'watch'
                                ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          )}
                        >
                          {u.risk === 'high'
                            ? '超警戒'
                            : u.risk === 'watch'
                              ? '关注'
                              : '正常'}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export const Route = createFileRoute('/admin/finance')({
  component: AdminFinancePage,
});
