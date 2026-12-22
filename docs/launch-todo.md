# Tubitle 上线后产品迭代与 SEO 待办清单（Launch TODO）

> 更新日期：2026-12-22（AI 语聊双模式版本已正式上线）  
> 配合文档：[目标用户群体与语音双模式策略](target-audience-and-voice-strategy.md) · [AI 会员规则与试用方案](ai-membership-trial-plan.md) · [SEO 冷启动执行计划](marketing/seo-cold-start-plan.md)

---

## P0：生产安全与上线验收（语聊版本已上线）

### 生产部署与成本安全
- [x] **执行生产 Cloudflare D1 数据库迁移**（已随语聊版本上线完成）
  - 按顺序执行 `web/migrations/sqlite/20261219_ai_membership_trial.sql`
  - 执行 `web/migrations/sqlite/20261220_drop_member_usage_translations.sql`（删除 `member_usage_day.translations` 字段）
- [x] **标准语音模式全站预算熔断**（已落地于 `web/src/server/voice/standard.ts`，含单轮预算预留与 30s/60s 语音缓冲上限）
- [x] **系统健康与财务运营监控**（已上线管理后台健康检查与财务运营看板）
- [ ] **确认 Azure Speech 已切换至 `Standard S0`**
  - 如尚未在 Azure Portal 切换，请立即确认 Speech 资源已从 `Free F0` 无痛升级为 `Standard S0`（Key 与 Region 保持不变），避免 50 万字符/5 小时免费额度耗尽导致线上报错。
- [ ] **全站 5 语种路由与分享卡片走查**
  - 实测 `/en`、`/ja`、`/ko`、`/zh-TW`、`/zh` 首页与 `/pricing` 页面，确认无漏翻、无英文回退。
  - 验证 `og:image`（`/images/product/workspace-bbc-earth.jpg`）在 X / LINE / KakaoTalk / 微信分享卡片中正常加载。

---

## P1：上线首周核心转化、ASO 与技术 SEO 补齐

### 产品转化优化（已随语聊版本上线）
- [x] **首页视觉对齐「AI 语音陪聊 + 实时发音纠错」第一卖点**
  - 已更新 `web/src/blocks/product-tour.tsx` 截图与真实演示视频。
- [x] **开放年付套餐、早鸟价与积分加油包**
  - 已在 `web/src/config/pricing.ts`、`web/src/blocks/pricing.tsx` 与 `web/src/routes/settings/membership.tsx` 上线月付/年付切换（早鸟价 `$6.90/月`、`$59/年`）及 `1,000 / 3,000` 积分加油包。
- [x] **本地币种参考价展示**
  - 已在 `web/src/lib/currency-reference.ts` 与定价页支持 JPY / KRW / TWD / CNY 参考价展示。
- [x] **新用户“前 60 秒”冷启动引导页**
  - 已在 `extension/src/welcome.tsx` 与 `extension/src/background.ts` 落地首次安装引导页，支持确认学习语言/母语并直达精选起步视频。

### 技术 SEO 补齐与站长平台提交（本周优先）
- [x] **补齐剩余页面的结构化数据（JSON-LD）与 Open Graph**
  - [x] `/pricing` 页面已注入 `SoftwareApplication` + `FAQPage` Schema（`web/src/routes/pricing.tsx`）。
  - [x] 首页 `/` 已补充 `SoftwareApplication` + `FAQPage` Schema（`web/src/routes/index.tsx`）。
  - [x] 博客详情页 `/blog/$slug` 已补充 `Article` Schema 与 `og:title` / `og:description` / `og:image` / `twitter:card`（`web/src/routes/blog/$slug.tsx`）。
  - [x] 已增强 `/llms.txt` 与 `/llms-full.txt`，补全 AI 语聊双模式、定价、7 天免绑卡试用与核心功能说明，提升 ChatGPT / Perplexity / Google AI Overviews（GEO）引用率。
- [x] **立即更新现有 3 篇竞品对比文（修复过期信息）**
  - 已更新 `language-reactor-alternative.en.mdx`、`language-reactor-alternative.ja.mdx`、`trancy-alternative.en.mdx`，修正为早鸟价 `$6.90/月` / `$59/年` + 7 天免绑卡 Pro 试用，并将「AI 实时语音陪聊（标准 + Live 双模式）」升级为第一核心差异卖点。
- [x] **提交 Sitemap 至三大搜索引擎**
  - **Google Search Console**：已验证域名并提交 `https://tubitle.com/sitemap.xml`（建议再手动对 `/youtube-ai-speaking`、`/pricing` 及 `speak-vs-tubitle` 等核心多语种 URL 点一次「请求编入索引」加速收录）。
  - **Bing Webmaster Tools**：已提交 Sitemap（覆盖 Bing / Edge / ChatGPT 搜索源）。
  - **Naver Search Advisor**：已提交 Sitemap，打通韩国自然搜索收录。

### Chrome Web Store 商店页 ASO
- [ ] **将已准备好的多语言商店文案与截图同步至 Chrome Web Store 后台**
  - 代码与素材已就绪：`extension/public/_locales/`（15 语种标题/简介）、`docs/marketing/chrome-web-store/store-descriptions.md`、`docs/marketing/chrome-web-store/ai-english-tutor/`（5 张核心截图 + 2 张 Promo 图）。待确认已在 Chrome Web Store 后台全语种发布上线。
- [ ] **种子评价冷启动**
  - 上线第一周邀请 15~30 位种子用户留下真实 5 星图文评价，拉升 Chrome 商店内搜索排名。

---

## P2：内容 SEO 扩张、外链冷启动与商业化进阶

> 详细 0→90 天节奏与关键词/外链清单见：[SEO 冷启动执行计划](marketing/seo-cold-start-plan.md)

### 高购买意图内容页（聚焦第一梯队市场：日 / 韩 / 台 + 英文）
- [x] **补齐竞品替代对比文（`web/src/content/posts/`）**
  - `Language Reactor Alternative`：已覆盖 `en / ja / ko / zh-TW`。
  - `Trancy Alternative`：已覆盖 `en / ja / ko / zh-TW`。
  - `Speak / ELSA Speak vs Tubitle`（`speak-vs-tubitle`）：已上线 `en / ja / ko / zh-TW`（主打「看喜欢的 YouTube 开口练 vs 枯燥固定教材」）。
- [x] **新增独立功能落地页并加入 `sitemap.xml` 的 `STATIC_PATHS`**
  - 已上线 5 语种 `/youtube-ai-speaking`（`en / ja / ko / zh-TW / zh`，含 `SoftwareApplication` + `FAQPage` JSON-LD、演示视频、双语音模式对比、对话场景预览与页脚内链），并已加入 `sitemap.xml` 与 `llms.txt`。
- [ ] **中漏斗实用指南（第 2~3 个月）**
  - 围绕「最适合练口语的 YouTube 频道推荐」「YouTube 影子跟读 + AI 纠音法」产出 `en / ja / ko / zh-TW` 教程文，与 `/offline-dictionary`、`/youtube-ai-speaking`、`/pricing` 形成内链闭环。

### 外部平台发布与高质量外链（破新站沙盒期）
- [ ] **英文/全球**：提交至 **AlternativeTo**（关联 Language Reactor / Trancy / eJOY / Speak 替代品）、**Product Hunt**、主流 AI 工具导航站（TAAFT / Futurepedia / Toolify）、Reddit（`r/languagelearning`、`r/EnglishLearning`）。
- [ ] **日本**：在 **Note** / **Qiita** / **Zenn** 发布真实体验评测文，配合 X（Twitter）30 秒语聊纠音短视频分发。
- [ ] **韩国**：发布至 **Disquiet**（韩国版 Product Hunt）与 **Naver Blog**。
- [ ] **台湾/华语区**：发布至 **Dcard**、**PTT**、**小红书**、**B 站**、**V2EX**。

### 商业化体验与多端闭环
- [ ] **快捷支付方式**：在结账页接入 Apple Pay / Google Pay，进一步降低日/韩/台/美市场结账流失。
- [x] **移动端闭环**：已在 Android / iOS 双端同步标准语音（4 积分/分）与 Live 实时发音纠错（20 积分/分）双模式通话、新版早鸟定价/年付/加油包，以及选择题/听力/语境填空复习模式，并已完成真机验收。
