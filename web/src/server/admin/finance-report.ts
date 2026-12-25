import {
  and,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  ne,
} from 'drizzle-orm';

import { db } from '@/core/db';
import {
  aiAllowance,
  aiProTrial,
  credit,
  order,
  subscription,
  user,
} from '@/config/db/schema';
import {
  AI_ALLOWANCE_DEFAULTS,
  allowanceValue,
  type AiAllowanceKey,
} from '@/config/ai-allowances';
import { analysisDay, analysisResetAt } from '@/config/learning-plans';
import {
  CREDITS_1000_PRODUCT_ID,
  CREDITS_3000_PRODUCT_ID,
  PRO_MONTHLY_PRODUCT_ID,
  PRO_YEARLY_PRODUCT_ID,
} from '@/config/pricing';
import { getAdminConfigs } from '@/modules/config/service';
import { CreditStatus, CreditTransactionType } from '@/modules/credits/service';

export type FinancePeriodDays = 7 | 14 | 30;

export interface AllowanceGauge {
  key: AiAllowanceKey;
  unit: 'usd' | 'claims';
  limit: number;
  used: number;
  reserved: number;
  remaining: number;
  utilizationPct: number;
  avg7dUtilizationPct: number;
}

export interface FinanceRecommendation {
  id: string;
  severity: 'critical' | 'warning' | 'opportunity' | 'healthy';
  title: string;
  summary: string;
  actionLabel?: string;
  actionHref?: string;
  metrics?: string[];
}

export interface FinanceDailyPoint {
  day: string;
  netRevenueUsd: number;
  budgetSpendUsd: number;
  estimatedProCostUsd: number;
  totalAiCostUsd: number;
  trialClaims: number;
  paidOrders: number;
}

export interface FinanceSkuBreakdown {
  sku: 'pro_monthly' | 'pro_yearly' | 'credits_1000' | 'credits_3000' | 'other';
  orders: number;
  grossUsd: number;
  refundsUsd: number;
  netUsd: number;
}

export interface FinanceSceneBreakdown {
  scene:
    | 'voice_standard'
    | 'voice_live'
    | 'analysis'
    | 'podcast'
    | 'subtitle'
    | 'pdf';
  credits: number;
  estimatedCostUsd: number;
}

export interface HeavyProUser {
  userId: string;
  name: string;
  email: string;
  creditsUsed: number;
  estimatedCostUsd: number;
  voiceStandardCredits: number;
  voiceLiveCredits: number;
  analysisCredits: number;
  podcastCredits: number;
  subtitleCredits: number;
  risk: 'normal' | 'watch' | 'high';
}

export interface FinanceOperationsReport {
  generatedAt: string;
  resetsAt: string;
  periodDays: FinancePeriodDays;
  stage: 'cold_start' | 'scaling' | 'growth';
  kpis: {
    grossRevenueUsd: number;
    refundsUsd: number;
    netRevenueUsd: number;
    netAfterFeesUsd: number;
    budgetSpendUsd: number;
    estimatedProCostUsd: number;
    totalAiCostUsd: number;
    estimatedGrossProfitUsd: number;
    estimatedMarginPct: number | null;
    activeProTotal: number;
    activeProMonthly: number;
    activeProYearly: number;
    activeTrials: number;
    periodTrialClaims: number;
    periodPaidOrders: number;
    trialConversionPct: number | null;
    avgCostPerTrialUsd: number | null;
    estimatedLtvUsd: number;
    estimatedCacUsd: number | null;
    ltvToCac: number | null;
  };
  todayAllowances: AllowanceGauge[];
  recommendations: FinanceRecommendation[];
  daily: FinanceDailyPoint[];
  skuBreakdown: FinanceSkuBreakdown[];
  sceneBreakdown: FinanceSceneBreakdown[];
  heavyProUsers: HeavyProUser[];
}

const PAYMENT_FEE_RATE = 0.05;

// Estimated unit API costs per credit (USD), aligned with docs/ai-profitability-and-operations-plan.md
const SCENE_USD_PER_CREDIT: Record<FinanceSceneBreakdown['scene'], number> = {
  voice_standard: 0.0038, // ~$0.015/min at 4 credits/min
  voice_live: 0.0045, // ~$0.09/min at 20 credits/min (6k/3k context window)
  analysis: 0.0012, // DeepSeek flash blended average
  podcast: 0.0028, // ~$0.11/40 credits for a 4-5 min episode + occasional retry
  subtitle: 0.00035, // DeepSeek flash full-video translation
  pdf: 0, // Client-side generation
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function beijingDays(count: number, now: Date): string[] {
  const days: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    days.push(analysisDay(new Date(now.getTime() - i * 86_400_000)));
  }
  return days;
}

function classifySku(
  productId: string | null
): FinanceSkuBreakdown['sku'] {
  if (productId === PRO_MONTHLY_PRODUCT_ID) return 'pro_monthly';
  if (productId === PRO_YEARLY_PRODUCT_ID) return 'pro_yearly';
  if (productId === CREDITS_1000_PRODUCT_ID) return 'credits_1000';
  if (productId === CREDITS_3000_PRODUCT_ID) return 'credits_3000';
  return 'other';
}

function classifyScene(
  scene: string | null,
  description: string | null
): FinanceSceneBreakdown['scene'] | null {
  if (scene === 'voice') {
    return description?.includes('(Standard)') ? 'voice_standard' : 'voice_live';
  }
  if (
    scene === 'analysis' ||
    scene === 'podcast' ||
    scene === 'subtitle' ||
    scene === 'pdf'
  ) {
    return scene;
  }
  return null;
}

function orderUsd(amount: number, currency: string | null): number {
  const cur = (currency || 'usd').toLowerCase();
  if (cur === 'jpy' || cur === 'krw') return amount / 150;
  if (cur === 'cny') return amount / 100 / 7.2;
  return amount / 100;
}

async function fetchAllowancesByIds(ids: string[]) {
  const map = new Map<string, { used: number; reserved: number }>();
  // Respect D1's 100 bound parameters per statement limit.
  for (let i = 0; i < ids.length; i += 80) {
    const chunk = ids.slice(i, i + 80);
    if (!chunk.length) continue;
    const rows = await db()
      .select({
        id: aiAllowance.id,
        used: aiAllowance.used,
        reserved: aiAllowance.reserved,
      })
      .from(aiAllowance)
      .where(inArray(aiAllowance.id, chunk));
    for (const r of rows) {
      map.set(r.id, { used: Number(r.used ?? 0), reserved: Number(r.reserved ?? 0) });
    }
  }
  return map;
}

function computeRecommendations(input: {
  stage: FinanceOperationsReport['stage'];
  periodDays: number;
  todayAllowances: AllowanceGauge[];
  avgCostPerTrialUsd: number | null;
  trialConversionPct: number | null;
  periodTrialClaims: number;
  activeProTotal: number;
  estimatedMarginPct: number | null;
  ltvToCac: number | null;
  heavyProUsers: HeavyProUser[];
}): FinanceRecommendation[] {
  const recs: FinanceRecommendation[] = [];
  const byKey = new Map(input.todayAllowances.map((a) => [a.key, a]));
  const guest = byKey.get('ai_guest_analysis_budget')!;
  const freeVoice = byKey.get('ai_free_voice_budget')!;
  const trialBudget = byKey.get('ai_trial_budget')!;
  const trialClaims = byKey.get('ai_trial_daily_claims')!;

  // 1. Trial budget hot / cost overrun
  if (
    trialBudget.utilizationPct >= 90 ||
    (input.avgCostPerTrialUsd !== null && input.avgCostPerTrialUsd > 1.2)
  ) {
    recs.push({
      id: 'trial_budget_hot',
      severity: trialBudget.utilizationPct >= 95 ? 'critical' : 'warning',
      title: 'Pro 试用预算消耗偏高，建议排查实时语音/长文本占比',
      summary:
        input.avgCostPerTrialUsd !== null && input.avgCostPerTrialUsd > 1.2
          ? `近 ${input.periodDays} 天单试用账号均耗达 $${input.avgCostPerTrialUsd.toFixed(2)}（健康红线 $0.80–$1.10）。建议检查试用用户的实时语音与超长文本分析占比，必要时将分析输入上限压至 3,000 字符或小幅下调每日名额。`
          : `今日 Pro 试用预算水位已达 ${trialBudget.utilizationPct.toFixed(0)}%（已用+预留 $${(trialBudget.used + trialBudget.reserved).toFixed(2)} / $${trialBudget.limit.toFixed(2)}），即将触发熔断暂停新领取。如转化表现健康，可阶梯扩容至下一档预算。`,
      actionLabel: '调整试用预算',
      actionHref: '/admin/settings',
      metrics: [
        `今日水位 ${trialBudget.utilizationPct.toFixed(0)}%`,
        ...(input.avgCostPerTrialUsd !== null
          ? [`人均实耗 $${input.avgCostPerTrialUsd.toFixed(2)}`]
          : []),
      ],
    });
  }

  // 2. Trial claims bottleneck (opportunity to grow)
  if (
    (trialClaims.utilizationPct >= 80 || trialClaims.avg7dUtilizationPct >= 75) &&
    trialBudget.utilizationPct < 80 &&
    (input.avgCostPerTrialUsd === null || input.avgCostPerTrialUsd <= 0.95)
  ) {
    const unitCost = Math.max(0.55, input.avgCostPerTrialUsd ?? 0.75);
    const suggestedClaims = Math.min(
      40,
      Math.max(trialClaims.limit + 5, Math.floor(trialBudget.limit / unitCost))
    );
    recs.push({
      id: 'trial_claims_bottleneck',
      severity: 'opportunity',
      title: `试用名额接近饱和，建议将每日名额从 ${trialClaims.limit} 提至 ${suggestedClaims}`,
      summary: `当前试用名额利用率高（今日 ${trialClaims.utilizationPct.toFixed(0)}%，近 7 日均值 ${trialClaims.avg7dUtilizationPct.toFixed(0)}%），但试用预算仍有充裕空间（今日仅用 ${trialBudget.utilizationPct.toFixed(0)}%）。提高名额可在不增加风险敞口的前提下直接放大付费转化漏斗。`,
      actionLabel: '提高试用名额',
      actionHref: '/admin/settings',
      metrics: [
        `当前名额 ${trialClaims.limit}/天`,
        `建议名额 ${suggestedClaims}/天`,
        `今日预算余量 $${trialBudget.remaining.toFixed(2)}`,
      ],
    });
  }

  // 3. Free voice saturation or idle waste
  if (freeVoice.utilizationPct >= 85) {
    const nextStep =
      freeVoice.limit < 3 ? 3 : freeVoice.limit < 5 ? 5 : Math.ceil(freeVoice.limit * 1.5);
    recs.push({
      id: 'free_voice_saturated',
      severity: 'warning',
      title: `免费语音预算水位达 ${freeVoice.utilizationPct.toFixed(0)}%，可按需阶梯扩容至 $${nextStep}/天`,
      summary: `免费用户走标准语音模式（约 $0.05/场）。当前 $${freeVoice.limit}/天 已接近饱和；若连续 3 天在晚 8 点前触顶，建议阶梯上调至 $${nextStep}/天 以保障自然注册与试用转化。`,
      actionLabel: '调整免费语音预算',
      actionHref: '/admin/settings',
      metrics: [
        `已用 $${freeVoice.used.toFixed(2)} / $${freeVoice.limit.toFixed(2)}`,
        `建议下档 $${nextStep}/天`,
      ],
    });
  } else if (freeVoice.limit > 2 && freeVoice.avg7dUtilizationPct < 25) {
    recs.push({
      id: 'free_voice_idle_waste',
      severity: 'opportunity',
      title: `免费语音预算存在闲置冗余，建议从 $${freeVoice.limit} 下调至 $2/天`,
      summary: `近 7 日免费语音平均仅消耗上限的 ${freeVoice.avg7dUtilizationPct.toFixed(0)}%。标准语音每场仅 ~$0.05，$2/天 已够 40 场/天；下调可降低无效风险敞口，将预算集中在转化率更高的试用池。`,
      actionLabel: '优化预算配比',
      actionHref: '/admin/settings',
      metrics: [
        `7 日均耗 ${freeVoice.avg7dUtilizationPct.toFixed(0)}%`,
        `建议下调至 $2/天`,
      ],
    });
  }

  // 4. Guest analysis budget hot
  if (guest.utilizationPct >= 85) {
    recs.push({
      id: 'guest_budget_saturated',
      severity: 'warning',
      title: `匿名分析预算已用 ${guest.utilizationPct.toFixed(0)}%，注意核查自然流量或异常刷量`,
      summary: `匿名访客单 IP 已限制每日 5 令牌（10 次分析）。若为正常推广放量，可将匿名分析预算从 $${guest.limit} 阶梯上调至 $${Math.max(2, Math.ceil(guest.limit * 1.5))}/天。`,
      actionLabel: '查看预算设置',
      actionHref: '/admin/settings',
      metrics: [`已用 $${guest.used.toFixed(2)} / $${guest.limit.toFixed(2)}`],
    });
  }

  // 5. Heavy Pro Fair-Use Outliers
  const highRiskUsers = input.heavyProUsers.filter((u) => u.risk === 'high');
  if (highRiskUsers.length > 0) {
    const top = highRiskUsers[0];
    recs.push({
      id: 'heavy_pro_outliers',
      severity: 'warning',
      title: `发现 ${highRiskUsers.length} 位高消耗 Pro 账号（单周期预估成本 >= $4.50）`,
      summary: `最高单账号（${top.email}）近 ${input.periodDays} 天消耗 ${top.creditsUsed.toLocaleString()} 积分，预估 API 成本 $${top.estimatedCostUsd.toFixed(2)}。建议核查是否存在长文本退分套利或高频脚本调用，必要时引导购买积分包或启用单账号 Fair Use 护栏。`,
      actionLabel: '查看高消耗用户',
      actionHref: `/admin/users/${top.userId}`,
      metrics: [
        `超警戒账号 ${highRiskUsers.length} 人`,
        `最高单客 $${top.estimatedCostUsd.toFixed(2)}`,
      ],
    });
  }

  // 6. Early Bird → List Price graduation
  if (
    input.activeProTotal >= 100 &&
    (input.trialConversionPct === null || input.trialConversionPct >= 8)
  ) {
    recs.push({
      id: 'early_bird_graduate',
      severity: 'opportunity',
      title: '已满足早鸟切原价条件，建议将 Pro 恢复至 $9.90/月 & $79/年',
      summary: `当前活跃付费 Pro 已达 ${input.activeProTotal} 人，试用转化率保持健康水平。切回原价预计可将单客 LTV 从 ~$34 提升至 ~$49，整体毛利提升约 45%。`,
      metrics: [
        `活跃 Pro ${input.activeProTotal} 人`,
        ...(input.trialConversionPct !== null
          ? [`试用转化 ${input.trialConversionPct.toFixed(1)}%`]
          : []),
      ],
    });
  }

  // 7. Low trial conversion warning
  if (
    input.periodTrialClaims >= 15 &&
    input.trialConversionPct !== null &&
    input.trialConversionPct < 5
  ) {
    recs.push({
      id: 'low_trial_conversion',
      severity: 'warning',
      title: `试用转付费率偏低（${input.trialConversionPct.toFixed(1)}%），建议优化试用激活与到期引导`,
      summary: `近 ${input.periodDays} 天已有 ${input.periodTrialClaims} 人领取试用，但付费转化率低于 5% 基准线。建议在试用第 5 天增加到期提醒、展示已学成果，并突出年付早鸟价（省 29%）提升转化。`,
      metrics: [
        `周期试用 ${input.periodTrialClaims} 人`,
        `转化率 ${input.trialConversionPct.toFixed(1)}%`,
      ],
    });
  }

  // 8. Healthy baseline / stage guidance when everything looks good
  if (recs.length === 0) {
    const stageLabel =
      input.stage === 'cold_start'
        ? '阶段 1 · 冷启动观察期'
        : input.stage === 'scaling'
          ? '阶段 2 · 小幅起量期'
          : '阶段 3 · 稳定增长期';
    const nextGoal =
      input.stage === 'cold_start'
        ? '当前 4 项每日硬预算水位均处于安全区间（< 80%）。建议维持当前低敞口配置（$1 / $2 / $8 / 10 名额），跑满首周后重点核对人均试用实耗是否 < $0.80 及试用转化率是否 >= 8%。'
        : '当前平台收入、AI 预算水位与单客毛利均处于健康区间，暂无异常预警。可继续关注 LTV/CAC（目标 >= 3）与年付占比以持续放大净利。';
    recs.push({
      id: 'operations_healthy',
      severity: 'healthy',
      title: `${stageLabel}：财务与 AI 预算运行健康`,
      summary: nextGoal,
      metrics: [
        `活跃 Pro ${input.activeProTotal} 人`,
        ...(input.estimatedMarginPct !== null
          ? [`预估毛利率 ${input.estimatedMarginPct.toFixed(1)}%`]
          : []),
        ...(input.ltvToCac !== null
          ? [`LTV/CAC ${input.ltvToCac.toFixed(1)}x`]
          : []),
      ],
    });
  }

  return recs;
}

export async function getFinanceOperationsReport(
  days: FinancePeriodDays = 7
): Promise<FinanceOperationsReport> {
  const now = new Date();
  const today = analysisDay(now);
  const periodDaysList = beijingDays(days, now);
  const last7DaysList = beijingDays(7, now);
  const allDaysSet = new Set([...periodDaysList, ...last7DaysList]);
  const allDays = Array.from(allDaysSet).sort();
  const sinceDate = new Date(
    Date.parse(`${periodDaysList[0]}T00:00:00+08:00`)
  );

  const allowanceKeys = Object.keys(AI_ALLOWANCE_DEFAULTS) as AiAllowanceKey[];
  const allowanceRowIds: string[] = [];
  for (const key of allowanceKeys) {
    for (const d of allDays) {
      allowanceRowIds.push(`${key}:${d}`);
    }
  }

  const [
    configs,
    allowanceMap,
    paidOrders,
    refundedOrders,
    activeSubs,
    activeTrialRows,
    allTrialUsers,
    periodCreditRows,
  ] = await Promise.all([
    getAdminConfigs(),
    fetchAllowancesByIds(allowanceRowIds),
    db()
      .select({
        id: order.id,
        userId: order.userId,
        productId: order.productId,
        amount: order.amount,
        currency: order.currency,
        paidAt: order.paidAt,
      })
      .from(order)
      .where(
        and(
          isNull(order.deletedAt),
          inArray(order.status, ['paid', 'refunding', 'refunded']),
          gte(order.paidAt, sinceDate)
        )
      ),
    db()
      .select({
        id: order.id,
        productId: order.productId,
        amount: order.amount,
        currency: order.currency,
        refundedAt: order.refundedAt,
      })
      .from(order)
      .where(
        and(
          isNull(order.deletedAt),
          eq(order.status, 'refunded'),
          gte(order.refundedAt, sinceDate)
        )
      ),
    db()
      .select({
        userId: subscription.userId,
        productId: subscription.productId,
        interval: subscription.interval,
      })
      .from(subscription)
      .where(
        and(
          eq(subscription.status, 'active'),
          gt(subscription.currentPeriodEnd, now)
        )
      ),
    db()
      .select({ userId: aiProTrial.userId })
      .from(aiProTrial)
      .where(gt(aiProTrial.endsAt, now)),
    db().select({ userId: aiProTrial.userId }).from(aiProTrial).limit(2000),
    db()
      .select({
        userId: credit.userId,
        credits: credit.credits,
        scene: credit.transactionScene,
        description: credit.description,
        createdAt: credit.createdAt,
      })
      .from(credit)
      .where(
        and(
          eq(credit.transactionType, CreditTransactionType.CONSUME),
          eq(credit.status, CreditStatus.ACTIVE),
          gte(credit.createdAt, sinceDate)
        )
      )
      .orderBy(desc(credit.createdAt))
      .limit(5000),
  ]);

  // Active Pro subscription breakdown
  const activeProUserIds = new Set<string>();
  let activeProMonthly = 0;
  let activeProYearly = 0;
  for (const sub of activeSubs) {
    activeProUserIds.add(sub.userId);
    if (
      sub.productId === PRO_YEARLY_PRODUCT_ID ||
      sub.interval === 'year'
    ) {
      activeProYearly++;
    } else {
      activeProMonthly++;
    }
  }
  const activeProTotal = activeProUserIds.size;

  // Trial -> Paid conversion (cohort of users who ever claimed trial and have a paid Pro order)
  let convertedTrialUsers = 0;
  if (allTrialUsers.length > 0) {
    const trialUserIds = allTrialUsers.map((r: { userId: string }) => r.userId);
    const convertedSet = new Set<string>();
    for (let i = 0; i < trialUserIds.length; i += 80) {
      const chunk = trialUserIds.slice(i, i + 80);
      const paidTrials = await db()
        .select({ userId: order.userId })
        .from(order)
        .where(
          and(
            inArray(order.userId, chunk),
            isNull(order.deletedAt),
            eq(order.status, 'paid'),
            inArray(order.productId, [
              PRO_MONTHLY_PRODUCT_ID,
              PRO_YEARLY_PRODUCT_ID,
            ])
          )
        );
      for (const p of paidTrials) convertedSet.add(p.userId);
    }
    convertedTrialUsers = convertedSet.size;
  }
  const trialConversionPct =
    allTrialUsers.length > 0
      ? round2((convertedTrialUsers / allTrialUsers.length) * 100)
      : null;

  // Today's 4 allowance gauges + 7d average utilization
  const todayAllowances: AllowanceGauge[] = allowanceKeys.map((key) => {
    const isClaims = key === 'ai_trial_daily_claims';
    const scale = isClaims ? 1 : 1_000_000;
    const limitRaw = allowanceValue(key, configs[key] || undefined);
    const todayRow = allowanceMap.get(`${key}:${today}`) ?? {
      used: 0,
      reserved: 0,
    };
    const limit = limitRaw / scale;
    const used = todayRow.used / scale;
    const reserved = todayRow.reserved / scale;
    const remaining = Math.max(0, limitRaw - todayRow.used - todayRow.reserved) / scale;
    const utilizationPct =
      limitRaw > 0
        ? Math.min(100, round2(((todayRow.used + todayRow.reserved) / limitRaw) * 100))
        : 0;
    const sum7d = last7DaysList.reduce((acc, d) => {
      const r = allowanceMap.get(`${key}:${d}`);
      return acc + (r?.used ?? 0);
    }, 0);
    const avg7dUtilizationPct =
      limitRaw > 0
        ? Math.min(100, round2((sum7d / (7 * limitRaw)) * 100))
        : 0;
    return {
      key,
      unit: isClaims ? 'claims' : 'usd',
      limit: round2(limit),
      used: isClaims ? used : round4(used),
      reserved: isClaims ? reserved : round4(reserved),
      remaining: isClaims ? remaining : round4(remaining),
      utilizationPct,
      avg7dUtilizationPct,
    };
  });

  // Daily series & SKU revenue breakdown
  const dailyMap = new Map<string, FinanceDailyPoint>();
  for (const d of periodDaysList) {
    const guestUsd =
      (allowanceMap.get(`ai_guest_analysis_budget:${d}`)?.used ?? 0) / 1_000_000;
    const freeVoiceUsd =
      (allowanceMap.get(`ai_free_voice_budget:${d}`)?.used ?? 0) / 1_000_000;
    const trialUsd =
      (allowanceMap.get(`ai_trial_budget:${d}`)?.used ?? 0) / 1_000_000;
    const claims =
      allowanceMap.get(`ai_trial_daily_claims:${d}`)?.used ?? 0;
    dailyMap.set(d, {
      day: d,
      netRevenueUsd: 0,
      budgetSpendUsd: round4(guestUsd + freeVoiceUsd + trialUsd),
      estimatedProCostUsd: 0,
      totalAiCostUsd: round4(guestUsd + freeVoiceUsd + trialUsd),
      trialClaims: claims,
      paidOrders: 0,
    });
  }

  const skuOrder: FinanceSkuBreakdown['sku'][] = [
    'pro_monthly',
    'pro_yearly',
    'credits_1000',
    'credits_3000',
    'other',
  ];
  const skuMap = new Map<FinanceSkuBreakdown['sku'], FinanceSkuBreakdown>(
    skuOrder.map((sku) => [
      sku,
      { sku, orders: 0, grossUsd: 0, refundsUsd: 0, netUsd: 0 },
    ])
  );

  let grossRevenueUsd = 0;
  let refundsUsd = 0;
  const newPaidUserIds = new Set<string>();

  for (const o of paidOrders) {
    const usd = orderUsd(Number(o.amount ?? 0), o.currency);
    grossRevenueUsd += usd;
    newPaidUserIds.add(o.userId);
    const sku = skuMap.get(classifySku(o.productId))!;
    sku.orders += 1;
    sku.grossUsd += usd;
    sku.netUsd += usd;
    if (o.paidAt) {
      const d = analysisDay(new Date(o.paidAt));
      const point = dailyMap.get(d);
      if (point) {
        point.netRevenueUsd += usd;
        point.paidOrders += 1;
      }
    }
  }

  for (const o of refundedOrders) {
    const usd = orderUsd(Number(o.amount ?? 0), o.currency);
    refundsUsd += usd;
    const sku = skuMap.get(classifySku(o.productId))!;
    sku.refundsUsd += usd;
    sku.netUsd -= usd;
    if (o.refundedAt) {
      const d = analysisDay(new Date(o.refundedAt));
      const point = dailyMap.get(d);
      if (point) {
        point.netRevenueUsd -= usd;
      }
    }
  }

  // Credit consumption by scene + paid Pro estimated cost + heavy user watchlist
  const sceneOrder: FinanceSceneBreakdown['scene'][] = [
    'voice_standard',
    'voice_live',
    'analysis',
    'podcast',
    'subtitle',
    'pdf',
  ];
  const sceneMap = new Map<
    FinanceSceneBreakdown['scene'],
    FinanceSceneBreakdown
  >(
    sceneOrder.map((scene) => [
      scene,
      { scene, credits: 0, estimatedCostUsd: 0 },
    ])
  );

  const proUserUsage = new Map<
    string,
    {
      creditsUsed: number;
      estimatedCostUsd: number;
      voiceStandardCredits: number;
      voiceLiveCredits: number;
      analysisCredits: number;
      podcastCredits: number;
      subtitleCredits: number;
    }
  >();

  let estimatedProCostUsd = 0;
  for (const row of periodCreditRows) {
    const absCredits = Math.abs(Number(row.credits ?? 0));
    if (!absCredits) continue;
    const scene = classifyScene(row.scene, row.description);
    if (!scene) continue;
    const costUsd = absCredits * SCENE_USD_PER_CREDIT[scene];

    const sceneAgg = sceneMap.get(scene)!;
    sceneAgg.credits += absCredits;
    sceneAgg.estimatedCostUsd += costUsd;

    if (activeProUserIds.has(row.userId)) {
      estimatedProCostUsd += costUsd;
      const d = analysisDay(new Date(row.createdAt));
      const point = dailyMap.get(d);
      if (point) {
        point.estimatedProCostUsd += costUsd;
      }
      let u = proUserUsage.get(row.userId);
      if (!u) {
        u = {
          creditsUsed: 0,
          estimatedCostUsd: 0,
          voiceStandardCredits: 0,
          voiceLiveCredits: 0,
          analysisCredits: 0,
          podcastCredits: 0,
          subtitleCredits: 0,
        };
        proUserUsage.set(row.userId, u);
      }
      u.creditsUsed += absCredits;
      u.estimatedCostUsd += costUsd;
      if (scene === 'voice_standard') u.voiceStandardCredits += absCredits;
      else if (scene === 'voice_live') u.voiceLiveCredits += absCredits;
      else if (scene === 'analysis') u.analysisCredits += absCredits;
      else if (scene === 'podcast') u.podcastCredits += absCredits;
      else if (scene === 'subtitle') u.subtitleCredits += absCredits;
    }
  }

  // Finalize daily points & totals
  let budgetSpendUsd = 0;
  let periodTrialSpendUsd = 0;
  let periodTrialClaims = 0;
  for (const d of periodDaysList) {
    periodTrialSpendUsd +=
      (allowanceMap.get(`ai_trial_budget:${d}`)?.used ?? 0) / 1_000_000;
    periodTrialClaims +=
      allowanceMap.get(`ai_trial_daily_claims:${d}`)?.used ?? 0;
  }

  const daily: FinanceDailyPoint[] = periodDaysList.map((d) => {
    const p = dailyMap.get(d)!;
    budgetSpendUsd += p.budgetSpendUsd;
    return {
      ...p,
      netRevenueUsd: round2(p.netRevenueUsd),
      budgetSpendUsd: round4(p.budgetSpendUsd),
      estimatedProCostUsd: round4(p.estimatedProCostUsd),
      totalAiCostUsd: round4(p.budgetSpendUsd + p.estimatedProCostUsd),
    };
  });

  // Top 8 heavy Pro users
  const topProEntries = Array.from(proUserUsage.entries())
    .sort((a, b) => b[1].estimatedCostUsd - a[1].estimatedCostUsd)
    .slice(0, 8);
  const topUserIds = topProEntries.map(([id]) => id);
  const userInfoMap = new Map<string, { name: string; email: string }>();
  if (topUserIds.length > 0) {
    const profiles = await db()
      .select({ id: user.id, name: user.name, email: user.email })
      .from(user)
      .where(and(inArray(user.id, topUserIds), ne(user.type, 'api')));
    for (const p of profiles) {
      userInfoMap.set(p.id, { name: p.name || '—', email: p.email });
    }
  }
  const heavyProUsers: HeavyProUser[] = topProEntries.map(([uid, u]) => {
    const info = userInfoMap.get(uid) ?? { name: '—', email: uid };
    const cost = round2(u.estimatedCostUsd);
    return {
      userId: uid,
      name: info.name,
      email: info.email,
      creditsUsed: u.creditsUsed,
      estimatedCostUsd: cost,
      voiceStandardCredits: u.voiceStandardCredits,
      voiceLiveCredits: u.voiceLiveCredits,
      analysisCredits: u.analysisCredits,
      podcastCredits: u.podcastCredits,
      subtitleCredits: u.subtitleCredits,
      risk: cost >= 4.5 ? 'high' : cost >= 3.0 ? 'watch' : 'normal',
    };
  });

  const netRevenueUsd = round2(grossRevenueUsd - refundsUsd);
  const netAfterFeesUsd = round2(
    Math.max(0, netRevenueUsd) * (1 - PAYMENT_FEE_RATE)
  );
  const totalAiCostUsd = round2(budgetSpendUsd + estimatedProCostUsd);
  const estimatedGrossProfitUsd = round2(netAfterFeesUsd - totalAiCostUsd);
  const estimatedMarginPct =
    netAfterFeesUsd > 0
      ? round2((estimatedGrossProfitUsd / netAfterFeesUsd) * 100)
      : null;

  const avgCostPerTrialUsd =
    periodTrialClaims > 0
      ? round2(periodTrialSpendUsd / periodTrialClaims)
      : null;

  // Blended LTV based on actual active Monthly/Yearly split (fallback 65/35 Early Bird)
  const yearlyShare =
    activeProTotal > 0 ? activeProYearly / activeProTotal : 0.35;
  const estimatedLtvUsd = round2(
    (1 - yearlyShare) * 24 + yearlyShare * 46 + 2
  );
  const estimatedCacUsd =
    newPaidUserIds.size > 0
      ? round2(budgetSpendUsd / newPaidUserIds.size)
      : null;
  const ltvToCac =
    estimatedCacUsd !== null && estimatedCacUsd > 0
      ? round2(estimatedLtvUsd / estimatedCacUsd)
      : null;

  const stage: FinanceOperationsReport['stage'] =
    activeProTotal >= 100
      ? 'growth'
      : activeProTotal >= 25 || periodTrialClaims >= 60
        ? 'scaling'
        : 'cold_start';

  const recommendations = computeRecommendations({
    stage,
    periodDays: days,
    todayAllowances,
    avgCostPerTrialUsd,
    trialConversionPct,
    periodTrialClaims,
    activeProTotal,
    estimatedMarginPct,
    ltvToCac,
    heavyProUsers,
  });

  return {
    generatedAt: now.toISOString(),
    resetsAt: analysisResetAt(now),
    periodDays: days,
    stage,
    kpis: {
      grossRevenueUsd: round2(grossRevenueUsd),
      refundsUsd: round2(refundsUsd),
      netRevenueUsd,
      netAfterFeesUsd,
      budgetSpendUsd: round2(budgetSpendUsd),
      estimatedProCostUsd: round2(estimatedProCostUsd),
      totalAiCostUsd,
      estimatedGrossProfitUsd,
      estimatedMarginPct,
      activeProTotal,
      activeProMonthly,
      activeProYearly,
      activeTrials: activeTrialRows.length,
      periodTrialClaims,
      periodPaidOrders: paidOrders.length,
      trialConversionPct,
      avgCostPerTrialUsd,
      estimatedLtvUsd,
      estimatedCacUsd,
      ltvToCac,
    },
    todayAllowances,
    recommendations,
    daily,
    skuBreakdown: skuOrder
      .map((s) => {
        const row = skuMap.get(s)!;
        return {
          ...row,
          grossUsd: round2(row.grossUsd),
          refundsUsd: round2(row.refundsUsd),
          netUsd: round2(row.netUsd),
        };
      })
      .filter((r) => r.orders > 0 || r.sku !== 'other'),
    sceneBreakdown: sceneOrder.map((s) => {
      const row = sceneMap.get(s)!;
      return {
        ...row,
        estimatedCostUsd: round4(row.estimatedCostUsd),
      };
    }),
    heavyProUsers,
  };
}
