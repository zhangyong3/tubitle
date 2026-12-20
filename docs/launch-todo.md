# Tubitle 上线前产品与 SEO 待办清单（Launch TODO）

> 配合文档：[目标用户群体与语音双模式策略](target-audience-and-voice-strategy.md) · [AI 会员规则与试用方案](ai-membership-trial-plan.md)

---

## P0：上线前必做（生产安全与基础验收）

### 生产部署与成本安全
- [ ] **执行生产 Cloudflare D1 数据库迁移**
  - 按顺序执行 `web/migrations/sqlite/20261219_ai_membership_trial.sql`
  - 执行 `web/migrations/sqlite/20261220_drop_member_usage_translations.sql`（删除 `member_usage_day.translations` 字段）
- [ ] **Azure Speech 切换至 `Standard S0`**
  - 上线对外前在 Azure Portal 将 Speech 资源从 `Free F0` 无痛升级为 `Standard S0`（Key 与 Region 保持不变），避免 50 万字符/5 小时免费额度耗尽导致线上报错。
- [ ] **标准语音模式全站预算熔断**
  - 参照 `web/src/server/voice/budget.ts`，为标准语音模式（Deepgram / Azure / DeepSeek）补充全站每日成本上限与单用户频控保护。
- [ ] **全站 5 语种路由与分享卡片走查**
  - 实测 `/en`、`/ja`、`/ko`、`/zh-TW`、`/zh` 首页与 `/pricing` 页面，确认无漏翻、无英文回退。
  - 验证 `og:image`（`/images/product/workspace-bbc-earth.jpg`）在 X / LINE / KakaoTalk / 微信分享卡片中正常加载。

---

## P1：上线首周核心转化与 SEO 落地

### 产品转化优化
- [ ] **首页视觉对齐「AI 语音陪聊 + 实时发音纠错」第一卖点**
  - 更新 `web/src/blocks/product-tour.tsx`：将第 1 个 Tab 换成「AI 语音陪聊」，配上 YouTube 视频 + 侧边栏语音对话同框的高清真实截图。
  - 录制一段 15 秒真实演示视频/动图（展示标准模式对话 + Live 发音纠错）嵌入首屏或产品导览。
- [ ] **开放年付套餐（Annual Plan）**
  - 在 `web/src/blocks/pricing.tsx` 与 `web/src/routes/settings/membership.tsx` 中接入 `tubitle-pro-yearly` 月付/年付切换（主打年付立省 30%~40%），提升日/韩/台市场 LTV。
- [ ] **新用户“前 60 秒”冷启动引导页**
  - 首次安装扩展后自动打开轻量欢迎页，提供 3 个精选优质英文字幕 YouTube 视频直达卡片（TED / 日常 Vlog / 科技访谈），帮助新用户在 1 分钟内跑通「免登录看双语字幕 → 登录试聊」。

### 技术 SEO 与站长平台提交
- [ ] **补充结构化数据（JSON-LD）**
  - 在首页和 `/pricing` 注入 `SoftwareApplication` Schema（Chrome 扩展、免费版 + Pro 价格）。
  - 在 `web/src/blocks/faq.tsx` 输出 `FAQPage` Schema，提升 Google 富摘要及 ChatGPT / Perplexity / Google AI Overviews 引用率。
- [ ] **提交 Sitemap 至三大搜索引擎**
  - **Google Search Console**：验证域名、提交 `https://tubitle.com/sitemap.xml` 并手动请求索引首页与 `/pricing`。
  - **Bing Webmaster Tools**：提交 Sitemap（覆盖 Bing / Edge / ChatGPT 搜索源）。
  - **Naver Search Advisor**（韩国必做）：验证域名并提交 Sitemap，打通韩国自然搜索流量。

### Chrome Web Store 商店页 ASO
- [ ] **多语言商店标题与简介优化**
  - 针对 `en / ja / ko / zh_TW / zh_CN` 分别优化 `_locales` 标题与描述，自然融入高意图核心词（如 `YouTube Dual Subtitles & AI Speaking Tutor`）。
- [ ] **更新商店前 2 张核心截图**
  - 第 1~2 张截图直接展示「YouTube 视频 + 双语字幕 + AI 语音陪聊/发音纠错」同框画面。
- [ ] **种子评价冷启动**
  - 上线第一周邀请 15~30 位种子用户留下真实 5 星图文评价，拉升 Chrome 商店内搜索排名。

---

## P2：内容 SEO 扩张与外链冷启动

### 高购买意图内容页（聚焦第一梯队市场：日 / 韩 / 台 + 英文）
- [ ] **补齐竞品替代对比文（`web/src/content/posts/`）**
  - `Language Reactor Alternative`：补齐 `ko`、`zh-TW` 版本。
  - `Trancy Alternative`：补齐 `ja`、`ko`、`zh-TW` 版本。
  - 新增 `Speak / ELSA Speak vs Tubitle`（主打「看喜欢的 YouTube 开口练 vs 枯燥固定教材」），覆盖 `en / ja / ko / zh-TW`。
- [ ] **新增独立功能落地页并加入 `sitemap.xml` 的 `STATIC_PATHS`**
  - 如 `/youtube-ai-speaking`，精准承接 `YouTube 英語 スピーキング AI`、`유튜브 영어 회화 AI`、`YouTube AI 練口說` 等高转化长尾词。

### 外部平台发布与高质量外链（破新站沙盒期）
- [ ] **英文/全球**：提交至 **AlternativeTo**（关联 Language Reactor / Trancy / eJOY 替代品）、**Product Hunt**、Reddit（`r/languagelearning`、`r/EnglishLearning`）。
- [ ] **日本**：在 **Note** / **Qiita** / **Zenn** 发布真实体验评测文，配合 X（Twitter）分发。
- [ ] **韩国**：发布至 **Disquiet**（韩国版 Product Hunt）与 **Naver Blog**。
- [ ] **台湾/华语区**：发布至 **Dcard**、**PTT**、**小红书**、**B 站**、**V2EX**。

### 商业化体验进阶
- [ ] **本地币种参考价与快捷支付**：在价格页或结账页支持展示 JPY / KRW / TWD 参考价，并支持 Apple Pay / Google Pay 降低结账流失。
- [ ] **移动端闭环**：在 Android / iOS 端复用同一套 WebSocket 标准语音后端，承接通勤复习与随时开口练场景。
