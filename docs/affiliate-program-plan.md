# Tubitle Affiliate（推广联盟与分成结算系统）定稿方案

> 定稿日期：2026-12-25  
> 适用范围：Tubitle Web（Cloudflare Workers + D1 SQLite + Drizzle + Better Auth + Waffo 支付）、Chrome 插件与移动端多端转化。  
> 配合文档：[AI 盈利估算与运营计划](ai-profitability-and-operations-plan.md) · [AI 会员规则与试用方案](ai-membership-trial-plan.md) · [定价目录](../web/src/config/pricing.ts)

---

## 一、最终敲定的核心商业规则

### 1.1 分成范围与比例（防毛利倒挂铁律）

- **计佣商品范围**：**仅限 Pro 会员订阅**（`tubitle-pro-monthly` 月付、`tubitle-pro-yearly` 年付，含首付及有效期内续费）。
- **明确不计佣商品**：**所有额外积分加油包（`tubitle-credits-1000`、`tubitle-credits-3000`）统一不参与分成**。
  - 原因：加油包属于按量代采的算力成本型商品，购买者均为已转换的高消耗 Pro 重度用户（零沉淀），若参与 30% 分成，在 Live 实时语音或高频场景下 1,000 包与 3,000 包均会出现毛利倒挂；且买加油包的用户已先为博主贡献了 Pro 订阅 30% 分成。
- **计佣基数（Net Revenue）**：订单实付金额扣除税费及固定 5% 支付通道折算费后的净收入（`netBaseCents = Math.round(grossCents * 0.95)`）。未来早鸟价（`$6.90 / $59`）切回原价（`$9.90 / $79`）时，佣金按实际成交净额自动上涨。
- **默认分成比例与周期**：
  - **标准合作博主**：**30% 循环分成 × 12 个月**（自该买家首笔 Pro 付费日起 365 天内的首付及所有续费均计佣；`recurring_months = 12`）。
  - **首批种子合伙人 / S 级头部（后台可按人单独配置）**：支持配置 `recurring_months = 0`（终身循环）或自定义 `commission_bps`（如 3500 = 35%）。

### 1.2 单品毛利与全链路盈利安全线

| SKU | 售价 | 实收净额（扣 5%） | 30% 佣金 | 扣佣留存 | 预估 AI API 成本 | 单笔净毛利（占售价） |
|---|---:|---:|---:|---:|---:|---:|
| **早鸟月付** | \$6.90 | \$6.55 | \$1.97 | \$4.58 | \$1.00–\$1.50/月 | **+\$3.08 ~ +\$3.58（45%–52%）** |
| **早鸟年付** | \$59.00 | \$56.05 | \$16.82 | \$39.23 | \$7.00–\$12.00/年 | **+\$27.23 ~ +\$32.23（46%–55%）** |
| **原价月付** | \$9.90 | \$9.41 | \$2.82 | \$6.59 | \$1.00–\$1.50/月 | **+\$5.09 ~ +\$5.59（51%–56%）** |
| **原价年付** | \$79.00 | \$75.05 | \$22.52 | \$52.53 | \$7.00–\$12.00/年 | **+\$40.53 ~ +\$45.53（51%–58%）** |

- **含前置未付费试用的全链路盈亏红线**（按保守单试用耗费 `$0.90`、65% 月付 + 35% 年付结构）：
  - **试用→付费率 15%（精准 YouTube 教程）**：早鸟单客纯利 `+$11.95`（35%） / 原价 `+$21.40`（45%）
  - **试用→付费率 10%（常规英语博主）**：早鸟单客纯利 `+$8.95`（26%） / 原价 `+$18.40`（38%）
  - **试用→付费率 5%（泛流量底线）**：早鸟单客约打平（`-$0.05`）/ 原价 `+$9.40`（20%）
- **运营核心风控 KPI**：后台持续监控单博主的「试用数 vs 付费数」。当某博主累计带来 ≥ 40 个试用但转化率 < 5% 时，一键关闭其 `trial_fast_track`（免排队延长试用特权），防止白烧 AI API 成本。

---

## 二、跨平台双轨归因与观众福利（适配 B站 / YouTube / 小红书 / 博文）

### 2.1 双轨归因规则

1. **轨道 A：短链与 Cookie 归因（适配 YouTube / 独立博客 / Newsletter / B站蓝链）**
   - 专属短链：`https://tubitle.com/r/<CODE>`（或任意页面带 `?ref=<CODE>&sub=<SUB_ID>`）。
   - Cloudflare Workers 入口拦截并写入 60 天（独立博客可配置为 90 天）的 `aff_ref` / `aff_sub` Cookie，并异步累加日级点击统计 `affiliate_click_daily`。
   - **Last-Click 覆盖规则**：Affiliate 之间后点覆盖先点；普通自然流量（无 `ref`）**永不覆盖**已有 `aff_ref` Cookie。
2. **轨道 B：专属口令补绑（解决小红书禁外链 & B站手机看、电脑装插件断链）**
   - 观众可在 **会员中心（`/settings/membership`）** 或 **Chrome 插件引导流程** 输入博主专属口令（如 `LILY`），**不区分大小写**。
   - **补绑条件**：注册时间在 **7 天以内**、历史**从未付费过 Pro**、且尚未锁定其他博主归因（或允许在未付费前由主动输入口令覆盖无意点击的 Cookie，但一旦产生付费永久锁定）。
3. **账号级永久锁客（一客一主）**
   - 新用户注册时（Better Auth `user.create.after`）自动读取 `aff_ref` Cookie 写入 `affiliate_attribution`（`user_id` 唯一键）。
   - 绑定完成后，即使用户跨设备登录（手机看 B站 → 电脑装插件 → 40 天后在网页买年卡），佣金依然 100% 归属该博主。

### 2.2 观众侧福利与 Affiliate 独立试用池

- **观众专属激励**：绑定有效博主（且 `trial_fast_track = 1`）的新用户，在会员中心领取 Pro 免费试用时：
  - 试用时长从普通 7 天升级为 **10 天**（后台可按博主调整为 10 天或 14 天，`trial_perk_days` 默认 `10`），积分升级为 **350 积分**（多 50 积分仅增约 `$0.18` 真实 API 成本，换来极高口令填写率）。
  - **独立试用配额解耦**：走 `ai_affiliate_trial_daily_claims`（默认 `100 人/天`）与 `ai_affiliate_trial_budget`（默认 `$30/天`），完全不受全站自然流量 `10 人/天` 名额限制，防止博主一条爆款视频把观众全挡在门外。

### 2.3 博文 / 图文内容合作模式

- **纯 CPS 分成（冷启动首选）**：零前置稿费，30% × 12 个月循环分成 + 免费 Pro 体验号 + 90 天 Cookie（针对 SEO 评测博文/Newsletter）。
- **混合保底（Hybrid）**：针对 3万~20万粉优质腰部号，低保底车马费（¥300~¥1,500 或 $50~$200）+ 25%~30% CPS 分成。
- **阶梯晋级与冲刺奖金**：支持后台对单个博主手动调高 `commission_bps`、调整 `tier`（`starter` / `partner` / `ambassador`）以及手动发放 `bonus` 冲刺奖励入账。

---

## 三、结算体系与国内个人主体实操规范

### 3.1 结算周期与退款风控（Net-30）

- **30 天锁定期**：订单结算成功时在 `affiliate_commission` 写入 `status = 'pending'`，`matured_at = paid_at + 30 days`。
- **自动解冻**：Background Worker 定时任务（或后台手动触发「刷新解冻」）每日将已满 30 天且原订单仍为 `paid` 的佣金转为 `approved`（可结算）。
- **退款与拒付处理**：
  - 30 天内退款（`pending` / 未打款 `approved`）：在 `refundOrder()` 原子事务内直接置为 `voided`，**零资金损失**。
  - 超期退款/信用卡拒付（已 `paid`）：自动插入一条负金额 `entry_type = 'clawback'`（`status = 'approved'`）记录，从该博主下期结算余额中自动扣抵。
- **每月结算节奏**：每月 1 日汇总所有 `approved` 余额，达到起付门槛的博主生成月度打款单（`draft`），站长核对风控后于每月 5~10 日统一打款并填写流水号标记 `paid`，未满门槛自动滚存下月永不过期。

### 3.2 国内个人主体收付款与合规指南

- **双轨渠道与起付门槛**：
  - **国内博主（B站 / 小红书 / 公众号）**：支持 `alipay`（支付宝）、`wechat`（微信）、`bank_cn`（银行卡），起付门槛 **`$20`（约 ¥145）**，账本以 USD 美分记账，生成月度结算单时按站长确认的结算汇率（`fx_rate_micros`）锁定 CNY 实付金额。
  - **海外博主（YouTube / 日韩台 / 欧美）**：支持 `wise`、`paypal`，起付门槛 **`$50`**，**直接用接收 Waffo 美元的海外收款账户（如 Payoneer / Airwallex / Wise / PayPal）原币种支付 USD**，不经过国内个人 5 万美元结汇/购汇额度，避免双向汇损。
- **税务简化与留痕**：
  - 作为中国大陆个人主体，无需向美国 IRS 申报 1099-NEC，不设 W-8BEN / W-9 强制提现卡点。
  - 每笔打款单固化脱敏订单明细、汇率和打款流水号，支持一键导出 CSV / 电子结算单留档；协议条款明确约定“结算金额为税前推广报酬，推广方依法自行申报缴纳其所在地个人所得税”。
- **成长期升级节点**：当月佣金总支出稳定超过 **¥1.5万 ~ ¥2万元** 或需要对接 MCN 对公打款时，再注册国内个体户/公司（接入灵活用工平台代发并获取 6% 专票）或香港公司，冷启动期零多余合规开销。

---

## 四、反作弊护栏

1. **自推自买拦截**：校验 `partner.userId === buyer.userId`、邮箱标准化归一化比对（去 `+alias` 及 Gmail 点号）、`order.paymentEmail` 与博主邮箱比对；命中直接跳过计佣（不报错阻断正常下单）。
2. **老客保护**：注册超过 7 天或历史上已有付费 Pro 订单/订阅的用户，禁止通过口令补绑新博主。
3. **品牌词投放与优惠券站禁令**：写入推广合作协议，发现购买 `Tubitle` 品牌词广告或向返利聚合站分发口令，后台一键暂停/封禁账号并作废未结佣金。
4. **试用薅羊毛熔断**：后台展示每个博主的「绑定用户数 / 试用人数 / 付费转化数 / 转化率 / 退款率」，低转化异常账号一键关闭 `trial_fast_track`。

---

## 五、技术架构与数据库设计（Phase 1 MVP 落地清单）

### 5.1 新增数据表（`web/migrations/sqlite/20261225_affiliate_system.sql`）

1. `affiliate_partner`：博主档案、审核状态、等级、默认代码、定制比例 `commission_bps`、循环月数 `recurring_months`、Cookie 天数、观众试用天数 `trial_perk_days`、免排队开关 `trial_fast_track`、收款渠道/币种/加密收款账号、最低起付门槛。
2. `affiliate_link`：博主名下可配置多条追踪代码/口令（如 `LILY`、`LILY_BILI`），支持自定义落地页路径。
3. `affiliate_click_daily`：按 `(link_id, day)` 聚合点击数，避免高并发刷点击撑爆 D1。
4. `affiliate_attribution`：`user_id` 主键唯一锁定归属、来源方式（`link_cookie` / `promo_code` / `manual_admin`）、`sub_id`、`first_paid_at` 与 `commission_until`。
5. `affiliate_commission`：不可变佣金账本，`UNIQUE(order_no, entry_type)` 绝对防重，记录毛额、手续费扣减、净额基数、快照比例、佣金美分、状态机、解冻时间与关联打款单。
6. `affiliate_payout`：月度结算打款批次，记录 USD 美分、结算币种、锁定汇率 `fx_rate_micros`、目标币种实付金额、渠道、脱敏账号、流水号及操作人。

### 5.2 核心挂载点

- **短链入口**：`GET /r/$code`（不加 locale 前缀）校验有效代码 → 累加日点击 → 写入 60/90 天 `aff_ref` Cookie → 302 跳转到目标落地页。
- **全站中间件**（`web/src/server.ts`）：支持任意 URL 带 `?ref=CODE&sub=TAG` 写入 `aff_ref` / `aff_sub` Cookie。
- **注册锁定**（`web/src/core/auth/index.ts`）：新用户创建后读取 `aff_ref` / `aff_sub` 自动绑定 `affiliate_attribution`。
- **试用免排队**（`web/src/lib/ai-trial.ts`）：检查用户是否绑定了 `active` 且 `trial_fast_track = 1` 的博主，若是则发放 `trial_perk_days`（默认 10 天）+ 350 积分并扣减独立的 `ai_affiliate_trial_daily_claims` / `ai_affiliate_trial_budget`。
- **支付与退款原子联动**（`web/src/modules/payment/service.ts`）：
  - `settleCheckoutOrder()` 原子写入 `initial` 佣金，并在首次 Pro 付费时锁定 `first_paid_at` 与 `commission_until`；
  - `handleSubscriptionRenewal()` 原子写入 `renewal` 佣金（自动校验是否在 `commission_until` 有效期内）；
  - `refundOrder()` 原子将未打款佣金置 `voided`，或为已打款佣金插入负数 `clawback`。
- **定时解冻**（`web/src/workers/background.ts`）：随小时级定时任务自动解冻所有满 30 天且原订单未退款的 `pending` 佣金，同时支持管理后台一键触发。
- **用户与管理界面**：
  - 会员中心 `/settings/membership`：新增「填写推荐人专属口令」卡片（注册 7 天内且未付费可见），并展示专属延长试用权益；
  - 博主工作台 `/settings/affiliate`：支持在线申请成为推广合伙人、查看数据看板、一键复制短链/生成子渠道链接/复制口令、查看佣金明细、设置收款方式（支付宝/微信/银行卡/Wise/PayPal）与历史打款单；
  - 管理后台 `/admin/affiliates`：博主审核与参数配置（比例/周期/试用特权）、佣金风控台（刷新解冻/作废/发奖金）、月度一键生成结算批次与打款确认/CSV 导出。
