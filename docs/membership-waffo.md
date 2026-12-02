# Pro 会员与 Waffo 配置

更新：2026-12-02。

## 已实现

- Pro 商品 ID：`tubitle-pro-monthly`；服务端定价每月 500 美分（USD 5.00），无试用、无优惠码；适用税费由收银台显示。
- 会员中心：`/settings/membership`，显示当前会员、权益及到期时间；支持取消自动续费，权益保留至已付费周期结束。
- Pro 每天可使用 30 次平台 AI 句子解析，学习库记录数不限，支持带旁批的 PDF 字幕脚本下载。免费版每天可使用 2 次平台 AI 句子解析，学习库每天新增 5 条、最多保留 100 条。超额历史不因降级删除。
- 商店文案发布前，从 [`ANALYSIS_DAILY_LIMITS`](../web/src/config/learning-plans.ts) 核对每日解析次数，从 [`pricingCatalog`](../web/src/config/pricing.ts) 核对月费。网站定价页、会员中心及服务端使用这些配置。
- 使用 Waffo 官方 `@waffo/pancake-ts` SDK 0.28.0 创建实名关联的收银台，以内部用户 ID 绑定订单，不通过买家填写的邮箱认领会员。
- 后台 Settings → Payment → Waffo Pancake：启用开关、环境、商户 ID、店铺 ID、完整 PEM 签名私钥、Pro 商品 ID、可选验签公钥。
- “测试”按钮只读取商品并核对每月 USD 5.00，不产生订单或扣款。
- 下单始终由服务端固定商品、金额、周期及 Waffo 渠道。未配置或未启用时拒绝下单。
- 回调校验 RSA 签名、45 分钟签名有效期、店铺、环境、用户和订单；查询 Waffo 最新订阅状态后更新本地。重复激活复用现有原子结算，续费沿用交易/周期去重。
- 浏览器成功跳转不作为付款证明；签名回调开通后会员中心每 15 秒刷新状态。
- 关闭 Waffo 启用开关会停止新购买，已保存完整凭据仍用于处理回调及取消订阅。请勿清空凭据，否则无法同步现有订阅。

## 开通后的配置

1. 在 Waffo 开通商户与店铺，先使用 Test 环境。
2. 创建并发布 USD 5.00、monthly 的订阅商品，填入对应环境的商品 ID、Merchant ID、Store ID、私钥。如需替换旧商品 ID，先处理旧商品中尚未确认的结账订单。
3. 先配置稳定的 `CONFIG_ENCRYPTION_KEY`，让后台私钥通过现有机制加密落库。未配置该变量时项目原有行为是明文存储；后台响应始终脱敏，公开配置不返回私钥。
4. 点击“测试”检查凭据和商品。测试/正式环境必须使用各自的密钥和商品，切换环境不负责迁移已存在的订阅。
5. 在 Waffo 配置公开 HTTPS 回调：`https://你的域名/api/payment/notify/waffo`。本地 `127.0.0.1` 不能被 Waffo 回调，测试需要 HTTPS 隧道或测试部署。
6. 订阅这些事件：`subscription.activated`、`subscription.renewed`、`subscription.recovered`、`subscription.canceling`、`subscription.uncanceled`、`subscription.canceled`、`subscription.past_due`、`refund.succeeded`。
7. 确认测试环境的支付、重复投递、续费、取消及到期降级，再启用正式环境。Waffo 必须通过自己的店铺/域名审核；本次没有执行开通、创建远端商品或真实支付。

## 当前边界

- 未取得 Waffo 商户凭据，远端收银台、GraphQL 字段及真实回调尚未联调；本地测试使用官方 SDK 验签和隔离数据库，远端 API 响应由测试替身提供。
- 当前接入仅售卖 Pro 月度方案；不新增年费、赠送会员或其他商品支付。
- 管理后台支持 Waffo 全额退款，调用商户签名接口 `POST /v1/actions/refund-ticket/create-ticket`；金额使用订单实际支付金额和货币，交易 ID 对应具体首付或续费付款。
- Waffo 创建退款工单后通常返回 processing。订单保持 refunding，不提前扣积分、取消订阅或标记退款完成。需订阅 `refund.succeeded`，签名通知按 paymentId 找到具体订单，查询远端工单确认成功后结算；重复通知不会重复扣积分。管理员选择的扣积分数、取消订阅选项保留至完成。
- 业务退款号用于查询已有工单，另发送幂等键防止请求超时重试导致重复提交。工单失败、被拒绝或已存在其他退款时，检查 Waffo 后台处理，不自动重复创建。
- 目前自动结算限于从 Tubitle 管理后台提交的全额退款。直接在 Waffo 后台发起的退款、部分退款仍需人工核对本地权益；回调返回错误以提示待对账。
- 没有新增数据表，也无需数据库迁移。账单/付款记录页面默认开启，管理员已显式关闭的设置仍被尊重；会员中心可直接取消续费，不依赖账单页开关。

官方参考：[集成说明](https://docs.waffo.ai/zh/features/integrations)、[回调格式与验签](https://docs.waffo.ai/zh/api-reference/webhooks)。

退款接口参考：[创建退款工单](https://docs.waffo.ai/zh/api-reference/endpoints/refunds/create-refund-ticket)、[退款规则](https://docs.waffo.ai/zh/api-reference/endpoints/refunds/overview)。Waffo 支持退款；原“not supported”报错源于本项目未实现 refundPayment，并非平台限制。

### 退款查询字段核验（2026-12-02）

Waffo 在线 GraphQL introspection 已确认：RefundTicket 使用 `subjectId` 关联付款，金额在 `versionData.requestedAmount { amount currency }`。SDK 文档示例中的 `payment` 与 `requestedAmountDetails` 不属于当前 RefundTicket 字段，不能直接照搬。退款发布前须用真实接口执行只读查询，单纯模拟返回值无法发现字段不兼容。
