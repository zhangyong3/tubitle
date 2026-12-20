# 早鸟价结束与切回正价操作手册

> 适用场景：当 Tubitle Pro 早鸟特惠活动结束，需要将价格从早鸟价（月付 $6.90 / 年付 $59.00）切换回正价（月付 $9.90 / 年付 $79.00）时，按本文档顺序执行即可。

---

## 一、核心原则

1. **后端价格强校验**：`WaffoProvider.checkProduct()` 会在发起结账前校验 **Waffo 远端商品的 USD 价格 === 代码中 `pricing.ts` 的 `priceInCents`**。因此 **Waffo 商品** 与 **代码定价** 必须同步切换，否则新订单结账会被拦截。
2. **老用户不受影响**：`web/src/core/payment/waffo.ts` 已通过 `linkedSubscriptionId` 兼容旧商品 ID。切换新商品后，之前以早鸟价订阅的老用户，后续自动续费、取消订阅、管理员退款均按其原早鸟价正常流转，不会报错也不会被强行涨价。
3. **加油包无需改动**：Pro 专属积分加油包（`tubitle-credits-1000` $6.90、`tubitle-credits-3000` $16.90）不参与早鸟活动，切换期间无需改动。

---

## 二、切换步骤（推荐顺序：先准备 Waffo 商品 → 再发版代码 → 同步切换后台 ID）

### 第 1 步：在 Waffo 控制台新建正价商品（推荐）

> 相比直接编辑旧商品价格，**新建商品并替换后台 ID** 在财务对账（区分早鸟用户与正价用户）和紧急回滚时更清晰稳妥。

1. 登录 Waffo Pancake 控制台，在对应环境（先在 `test` 验证，再发布到 `prod`）创建 2 个新的订阅商品：
   - **Pro 月付正价**：`USD 9.90`，计费周期 `monthly`（月付），不开启免费试用。
   - **Pro 年付正价**：`USD 79.00`，计费周期 `yearly`（年付），不开启免费试用。
2. 记录两个新商品的 ID（格式如 `PROD_...`）。
3. **不要删除或停用旧的早鸟商品**，以免影响老订阅的续费记录查询。

### 第 2 步：修改代码定价目录

编辑 `web/src/config/pricing.ts`：

- 将 `PRO_MONTHLY_PRODUCT_ID`（`tubitle-pro-monthly`）的：
  - `priceInCents` 从 `690` 改为 `990`
  - `description` 改为 `'Tubitle Pro monthly membership'`
  - **删除 `originalPriceInCents: 990`**
- 将 `PRO_YEARLY_PRODUCT_ID`（`tubitle-pro-yearly`）的：
  - `priceInCents` 从 `5900` 改为 `7900`
  - `description` 改为 `'Tubitle Pro annual membership'`
  - **删除 `originalPriceInCents: 7900`**

示例修改后片段：

```ts
  [PRO_MONTHLY_PRODUCT_ID]: {
    productId: PRO_MONTHLY_PRODUCT_ID,
    productName: 'Tubitle Pro',
    planName: 'Pro',
    description: 'Tubitle Pro monthly membership',
    type: PaymentType.SUBSCRIPTION,
    priceInCents: 990,
    currency: 'usd',
    credits: 0,
    plan: { name: 'Pro', interval: PaymentInterval.MONTH, intervalCount: 1 },
  },
  [PRO_YEARLY_PRODUCT_ID]: {
    productId: PRO_YEARLY_PRODUCT_ID,
    productName: 'Tubitle Pro (Yearly)',
    planName: 'Pro',
    description: 'Tubitle Pro annual membership',
    type: PaymentType.SUBSCRIPTION,
    priceInCents: 7900,
    currency: 'usd',
    credits: 0,
    plan: { name: 'Pro', interval: PaymentInterval.YEAR, intervalCount: 1 },
  },
```

> **前端 UI 自动联动（无需改组件代码）**：
> 删除 `originalPriceInCents` 后，以下内容会自动同步：
> - 官网首页与 `/pricing` 页面的**划线原价**和**「早鸟特惠」标签**自动隐藏；
> - 会员中心 `/settings/membership` 的升级卡片同步隐藏划线原价和早鸟标签；
> - 各语言当地参考价（JPY / KRW / TWD / CNY）自动按 $9.90 / $79.00 重新计算；
> - `/pricing` 页面的 `SoftwareApplication` JSON-LD 结构化数据自动更新为 `9.90` / `79.00`。
> - 如需同步更新年付「立省百分比」文案（从 $6.90→$59 的 29% 变为 $9.90→$79 的 33%），可按需修改 5 个语言文件中的 `tubitle.pricing.saveYearly` 并重新执行 Paraglide 编译。

### 第 3 步：更新单元测试并验证

同步更新 `web/tests/waffo.test.ts` 中对 `PRO_MONTHLY_PRODUCT_ID` / `PRO_YEARLY_PRODUCT_ID` 价格的断言（`690` → `990`、`5900` → `7900`），然后运行：

```bash
cd web && node --import tsx --test tests/waffo.test.ts tests/refund.test.ts tests/payment-guards.test.ts
```

### 第 4 步：部署代码并替换管理后台商品 ID

1. 部署新版本 `web` 服务。
2. 登录 Tubitle 管理后台 → **系统设置 → 支付 → Waffo Pancake**：
   - 将 **Pro 月度订阅商品 ID**（`waffo_pro_product_id`）替换为新的 $9.90 月付商品 ID；
   - 将 **Pro 年度订阅商品 ID**（`waffo_pro_yearly_product_id`）替换为新的 $79.00 年付商品 ID；
   - 点击保存（`PaymentManager` 会检测到配置哈希变化并自动重建实例，立即生效，无需重启服务）。

---

## 三、上线后验收清单

- [ ] 打开 `/pricing` 与首页，确认 Pro 显示 `$9.90/月` 与 `$79.00/年`（折合 `$6.58/月`），且「早鸟特惠」标签和划线原价已消失。
- [ ] 切换日语 / 韩语 / 繁中 / 简中，确认当地参考价随之更新。
- [ ] 使用测试账号在 `/settings/membership` 分别点击月付与年付升级，确认能正常跳转到 Waffo 收银台且显示对应正价金额。
- [ ] 抽查一个早鸟老订阅账号，确认会员状态与取消订阅入口仍正常工作。
