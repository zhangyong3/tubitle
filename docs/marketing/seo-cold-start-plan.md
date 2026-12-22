# Tubitle SEO 冷启动执行计划（0 → 90 天）

> 制定日期：2026-12-22  
> 适用阶段：AI 语音陪聊（Standard + Live 双模式）已正式上线，官网与 Chrome 扩展处于自然流量冷启动期  
> 关联文档：[Launch TODO](../launch-todo.md) · [目标用户与语音双模式策略](../target-audience-and-voice-strategy.md) · [日本市场关键词](japan-seo.md)

---

## 一、现状诊断：已有什么、缺什么？

### 1. 已具备的良好基础
- **产品差异化成型**：从“看字幕插件”升级为“看 YouTube 直接开口练英语的 AI 口语私教”（标准语音 4 积分/分钟 + Live 原生发音纠错 20 积分/分钟），配合免登录体验、7 天免绑卡 Pro 试用、早鸟价（`$6.90/月`、`$59/年`）和 JPY/KRW/TWD/CNY 本地参考价，落地页转化闭环已经完整。
- **多语种与基础爬虫结构已就位**：官网支持 5 语种（`en / ja / ko / zh-TW / zh`），具备 `hreflang`、`canonical`、`sitemap.xml`、`robots.txt`、`llms.txt`、`llms-full.txt`；`/pricing` 已部署 `SoftwareApplication` + `FAQPage` JSON-LD。
- **Chrome 商店 ASO 素材齐备**：15 语种 `_locales`、商店多语言描述文档、AI 语聊新截图及首装 60 秒引导页均已就绪。

### 2. 当前最致命的 4 个 SEO 卡点
1. **已有内容与新版本脱节**：站内目前只有 3 篇博客（`language-reactor-alternative` en/ja、`trancy-alternative` en），仍写着旧定价 `$5/month`，且未突出最新上线的核心武器「AI 实时语音陪聊与发音纠错」。
2. **高意图词覆盖面过薄**：可索引营销页仅首页、定价页、离线词典和 2 个对比 slug，缺失日/韩/台/英 4 市场最赚钱的「竞品替代词」与「YouTube AI 练口语」独立落地页。
3. **技术 SEO 与 GEO 仍有漏项**：首页 `/` 缺少 `SoftwareApplication` + `FAQPage` JSON-LD；博客详情页 `/blog/$slug` 缺少 `Article` JSON-LD 与 OG/Twitter 卡片元信息；`llms.txt` 信息过于简略，不利于 ChatGPT / Perplexity / Google AI Overviews 引用推荐。
4. **新站权重处于沙盒期**：域名早期缺乏外链与品牌搜索词，单靠站内发文章在 Google 通常需要 2~3 个月才能起量；冷启动期必须用 **Chrome Web Store ASO + 外部高权重目录/对比站外链 + 日韩台中文社区内容** 同步拉起第一批流量与外链信号。

---

## 二、冷启动核心策略：三线并行，先打“离钱最近”的词

1. **目标市场优先级**：严格对齐产品第一/二梯队——主攻 **日本（`ja`）、韩国（`ko`）、台湾（`zh-TW`）、英文全球/美国 ESL（`en`）**，中文社区（小红书/B站/V2EX）作为种子用户与首批评价引擎。
2. **关键词漏斗顺序（倒着做）**：
   - **第一阶段（Day 1–30）打底漏斗（Bottom of Funnel）**：竞品替代词（`Language Reactor alternative`、`Trancy alternative`、`Speak / ELSA Speak vs`）+ 强工具意图词（`YouTube AI speaking tutor`、`YouTube 英語 スピーキング AI`、`유튜브 영어 회화 AI`、`YouTube AI 練口說`）。搜索量虽不如大词，但安装和付费转化率最高，且竞争度低得多。
   - **第二阶段（Day 31–90）打中漏斗（Middle of Funnel）**：场景方法词（`YouTube 影子跟读`、`YouTube 英語学習 やり方`、`最适合练口语的 YouTube 频道`），扩大自然曝光池并向落地页与定价页导流。
3. **SEO + ASO + GEO 三位一体**：
   - **Chrome Web Store ASO** 是冷启动前 30 天见效最快的免费自然流量源，必须优先拿评价和关键词排名。
   - **GEO（AI 搜索引擎优化）**：结构化对比表 + `FAQPage` Schema + 清晰的 `llms.txt`，让用户问 ChatGPT / Perplexity “有什么可以边看 YouTube 边练英语口语的插件？”时优先推荐 Tubitle。

---

## 三、分阶段执行计划

### 第一阶段（第 1 周：Day 1–7）—— 修补地基、提交索引、同步商店

**目标**：让搜索引擎与 AI 爬虫正确理解“AI 语聊新定位”，完成全站建档与商店页焕新。

| 序号 | 任务 | 具体动作 | 验收标准 |
| :--- | :--- | :--- | :--- |
| 1 | **修补技术 SEO & GEO** | ① 首页 `/` 注入 `SoftwareApplication` + `FAQPage` JSON-LD；② `/blog/$slug` 补充 `Article` JSON-LD 与 `og:image` / `twitter:card`；③ 丰富 `/llms.txt` 与 `/llms-full.txt`（写入产品定位、双语聊模式、7 天免绑卡试用、早鸟定价、Chrome 商店链接与核心对比点）。 | 用 Google Rich Results Test 验证 `/`、`/pricing`、`/blog/language-reactor-alternative` 无报错。 |
| 2 | **重写/更新现有 3 篇对比文** | 更新 `language-reactor-alternative.en.mdx`、`language-reactor-alternative.ja.mdx`、`trancy-alternative.en.mdx`：将过期价格 `$5/month` 改为早鸟价 `$6.90/月`（`$59/年`）+ 7 天免绑卡试用，并把「AI 实时语音陪聊 + Live 发音纠错」放到首屏与对比表第 1 行。 | 站内无任何旧定价残留，3 篇文章全部突出 AI 语聊差异化。 |
| 3 | **三大站长平台提交** | 验证域名并提交 `https://tubitle.com/sitemap.xml` 至：① **Google Search Console**；② **Bing Webmaster Tools**（ChatGPT Search 数据源）；③ **Naver Search Advisor**（韩国流量刚需）。 | 三个平台均显示 Sitemap 读取成功，手动请求索引 5 语种首页、`/pricing` 与对比文。 |
| 4 | **Chrome Web Store ASO 同步** | 确认 15 语种 `_locales`、商店多语种描述（`store-descriptions.md`）与 `ai-english-tutor/` 新截图已全部在 Chrome 商店上线；发动首批 15~30 位种子用户留下真实 5 星图文评价。 | 商店页首图展示“YouTube + AI 语聊”，首周新增 ≥15 条真实好评。 |

---

### 第二阶段（第 2–4 周：Day 8–30）—— 底部漏斗内容矩阵 + 首批外链破沙盒

**目标**：上线高转化多语种落地页与竞品对比文，通过外部高权重站点与社区分发拿到首批 20+ 高质量外链，打破新站沙盒。

#### 1. 站内内容上线清单（优先 4 语种：`en / ja / ko / zh-TW`）

| 页面 / 文章 | 目标核心关键词 | 差异化切入角度 |
| :--- | :--- | :--- |
| **独立功能落地页** `/youtube-ai-speaking`（加入 `sitemap.xml`） | `YouTube AI English speaking tutor` / `YouTube 英語 スピーキング AI` / `유튜브 영어 회화 AI` / `YouTube AI 練口說` | 专打“看了很多年 YouTube 还是开不了口”：嵌入 30 秒真实语聊演示视频 + 双模式说明 + 7 天免绑卡试用 CTA。 |
| `language-reactor-alternative` 补齐 `ko`、`zh-TW` | `Language Reactor 대안` / `Language Reactor 替代` | Language Reactor 偏“看字幕查词”，Tubitle 在双语字幕与离线 MDX 词典之外，多了「AI 语音陪聊 + 难句拆解 + 复习播客」。 |
| `trancy-alternative` 补齐 `ja`、`ko`、`zh-TW` | `Trancy 代替` / `Trancy 대안` / `Trancy 替代` | 对比价格与核心能力：Tubitle 支持自带离线 MDX 词典、视频语境 AI 实时语聊与 Live 发音纠错。 |
| **新增对比文** `speak-vs-tubitle`（`en / ja / ko / zh-TW`） | `Speak app alternative` / `スピーク 比較` / `스픽 대체` / `Speak AI 比較` | 精准截流日韩台爆火的 Speak / ELSA Speak 付费人群：主打“不用背枯燥固定教材，用你本来每天就在看的 YouTube 直接练口语，价格仅为其一半左右”。 |

> 写作规范：每篇文章顶部提供「一句话结论 + 真实对比表 + 带 UTM 的 Chrome 安装按钮」，文末加 3~5 条针对该词的 FAQ，避免空洞 AI 腔，必须配真实产品截图。

#### 2. 站外发布与高质量外链清单（按渠道节奏推进）

- **第 2 周（高权重产品目录 + 替代品站，最快拿 DR 外链与精准点击）**
  - **AlternativeTo**（必做）：创建 Tubitle 条目，关联 `Language Reactor`、`Trancy`、`eJOY`、`Speak` 为同类替代品，并引导早期用户点 Like。
  - **AI 工具导航站**：提交至 There's An AI For That (TAAFT)、Futurepedia、Toolify、SaaSHub、Chrome-Stats / Extension 目录站。
  - **Product Hunt**（准备 1 条 45 秒真实语聊演示视频 + Maker 首评，挑周二~周四发布，同时借势拿大量天然外链与英文品牌曝光）。
- **第 3 周（中文种子盘 + 台湾社区，低成本拿安装与评价）**
  - **V2EX**（分享创造）与 **小红书 / B 站**：发 30 秒实拍短视频——看一段喜欢的英文访谈/美剧片段，遇到地道表达直接暂停，在旁边和 AI 语音老师用中英混说造句 + Live 纠音。
  - **台湾社区**：**Dcard**（語言板 / 留學板）、**PTT**（Eng-Class）发干货实测贴（如“我把 YouTube 改造成免费 AI 英文口說家教的工作流”），自然附官网链接。
- **第 4 周（日韩高 ARPU 市场破冰，打通本地搜索引擎）**
  - **日本**：在 **Note.com**、**Qiita / Zenn** 发布日语真实使用评测（参考 `japan-seo.md` 中的自然词 `YouTube 英語学習`、`日英字幕`、`AI英会話`），同步在 **X（Twitter）** 发带字幕的 30 秒日语演示短视频。
  - **韩国**：发布至 **Disquiet**（韩国版 Product Hunt），并在 **Naver Blog** 发布韩语图文教程（Naver 极度偏好自家生态内容，能直接带来韩国自然搜索点击）。
  - **英文社区**：在 Reddit `r/languagelearning`、`r/EnglishLearning`、`r/SideProject` 分享学习方法论与工具自荐（严格遵守各版块自推规则，提供真实价值）。

---

### 第三阶段（第 2–3 个月：Day 31–90）—— 中漏斗扩张与数据驱动迭代

**目标**：建立稳定的月度自然搜索增长曲线，跑通「搜索进站 → 安装插件 → 触发语聊 → 试用 → Pro 付费」的 ROI 闭环。

1. **中漏斗实用内容（每两周产出 1 篇核心主题 × 4 语种）**
   - 《最适合练英语口语的 10 个 YouTube 频道（附跟读与 AI 对练步骤）》（覆盖 `en / ja / ko / zh-TW`，承接高搜索量的“频道推荐”词）。
   - 《YouTube 影子跟读（Shadowing）完整指南：自动暂停 + AI 实时发音纠错》。
   - 《如何在 YouTube 字幕中用本地 MDX 词典离线查词》（与现有 `/offline-dictionary` 强内链联动）。
   - 《如何把 YouTube 看到的生词自动做成通勤复习播客》（切入通勤学习长尾词）。
2. **站内内链网优化**
   - 首页 Footer / 博客侧边栏增加“热门对比与指南”入口，确保新页面距离首页 ≤ 2 次点击。
   - 所有博客内安装按钮统一加 UTM 参数（如 `utm_source=blog&utm_medium=seo&utm_campaign=<slug>`），在后台漏斗看板追踪哪篇文章真正带来安装和付费。
3. **每周一次数据复盘与“二刷优化”**
   - 在 GSC 中按国家筛选 **JP / KR / TW / US**，导出**排名在第 8~20 位（第一页末尾到第二页）且有曝光**的关键词：
     - 曝光高、CTR < 2%：重写 Title 与 Meta Description（加入“Free / 7-Day Trial / 2026 / AI Speaking”等吸睛锚点）。
     - 排名卡在 11~20 位：在对应文章中补充该关键词的独立 H2 小节与 FAQ，并从新文章增加指向它的内链。

---

## 四、核心里程碑与衡量指标（KPI）

| 阶段 | 时间节点 | 核心观察指标 |
| :--- | :--- | :--- |
| **地基期** | Day 7 | GSC / Bing / Naver 全部收录核心页；现有 3 篇对比文更新完毕；Chrome 商店新图与文案上线，好评 ≥15 条 |
| **破冰期** | Day 30 | 可索引高意图内容页 ≥ 12 篇（含 4 语种对比文与 `/youtube-ai-speaking`）；高质量外链 ≥ 20 条（AlternativeTo / PH / Note / Disquiet / AI 导航站等）；日均自然曝光稳定爬坡 |
| **增长期** | Day 90 | Google + Naver + Chrome 商店三渠道均有稳定每日安装；至少 3~5 个长尾高意图词进入目标国家 Google 前 5；通过管理后台转化漏斗明确 Top 3 高付费转化落地页并加倍复制 |
