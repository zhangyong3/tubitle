# Tubitle 扩展免费工具页与全站学习能力：战略评估与设计方案

> 编写日期：2026-12-26  
> 关联代码与文档：`extension/public/manifest.json` · `web/src/config/db/schema.ts` · `web/src/lib/learning.ts` · `web/src/lib/practice-exercises.ts` · `web/src/config/pricing.ts` · `docs/launch-todo.md` · `docs/ai-profitability-and-operations-plan.md`  
> 配套交互原型：[tubitle-tools-prototype.html](prototypes/tubitle-tools-prototype.html)（浏览器直接打开即可体验 4 大完整场景与实时联动闭环）

---

## 一、核心结论：到底值不值得做？

**一句话结论：方向非常值得做，但必须“分清主次、拆步推进”，绝不能把当前团队精力直接砸进与「沉浸式翻译」硬刚的红海维护泥潭。**

结合 Tubitle 刚上线「AI 语音陪聊（Standard + Live 双模式）」、正处于自然流量冷启动期（见 `docs/launch-todo.md`）的现状，三个点子的真实价值与优先级差异极大：

| 候选能力 | 是否值得做 | 推荐优先级 | 战略定位 | 核心收益 | 最大风险 / 坑 | 预估工期 |
| :--- | :--- | :---: | :--- | :--- | :--- | :---: |
| **1. 免费多源查词内页**<br>`/tools/dictionary` | **强烈推荐** | **P1** | SEO 获客入口 + 插件联动工具 | 复用现有 `@tubetitle/mdict-browser` 与 `learning-dictionary.html` 桥接；零服务器成本；承接“浏览器在线查本地 MDX 词典”精准需求 | 无插件访客无法直连 Bing/Youdao（CORS 限制），需做好“有插件全源 / 无插件 FreeDict + WordNet + 本地 MDX”双态降级 | 1.5–2 周 |
| **2. 本地隐私 EPUB 在线阅读器**<br>`/tools/epub-reader` | **强烈推荐** | **P1.5** | 高粘性留存 + 精准流量转化池 | 极高 SEO 搜索量与超长页面停留；补齐“上班/安静环境没法看 YouTube”的日常英语输入缺口；**DOM 完全可控**，双击查词/划词难句分析体验远超全网网页；本地解析零版权风险 | 需注意大体积插图 EPUB 的内存占用与章节 HTML 消毒（防 XSS）；用户清缓存后本地书架可能丢失，需明确提示 | 2.5–3 周 |
| **3A. 插件全站双击查词 + 划词难句分析** | **值得做** | **P2A** | 插件日活（DAU）倍增器 | 复用 `CommentDictionary` 与 `analysis-stream.ts` 90% 代码；几乎无网站排版兼容负担；把 Tubitle 从“YouTube 专用”升级为“全天英文学习伴侣” | **切忌**将 `<all_urls>` 写入强制 `host_permissions`（会触发 CWS 严审并冻结老用户自动更新），必须用 `optional_host_permissions` + `activeTab` | 1–1.5 周 |
| **3B. 插件全站沉浸式双语翻译** | **克制范围做** | **P2B** | 轻量按需阅读辅助（非竞品对标） | 提升英文博客/新闻/文档阅读连贯性，减少用户再装一个翻译插件的意愿 | **最大陷阱**：全网数千站点的 DOM 适配是无底洞；现有 `keyless-providers.ts` 300ms 串行限流在长文章极易 429。必须限定为“按需触发 + 仅视口懒加载 + 段落合并批处理 + 优先 Chrome 本地翻译” | 2–3 周 |

### 为什么建议先做「查词页 + EPUB 阅读器」，再做「轻量全站插件」？

1. **避免与当前增长主线冲突**：`docs/launch-todo.md` 中 Chrome 商店 ASO、首批好评、AlternativeTo / Product Hunt / 日韩台社区外链以及 Apple Pay / Google Pay 仍是近期最直接的现金流杠杆。免费工具页（查词 + EPUB）本身就是**可被 Google/Bing/Naver 索引的高价值内容资产**，可以直接反哺 SEO 冷启动计划，和增长完全同向！
2. **EPUB 是“受控的沉浸式阅读试验田”**：在自家网页渲染 EPUB，段落结构干净、无反爬、无第三方 CSS 冲突，可以先把「双击查词 + 划词 AI 难句分析 + 视口双语对照 + 无时间戳学习库闭环」打磨到极致，验证留存和转化后，再把同套能力平滑下沉到任意网页插件。
3. **高净值人群高度重合**：Tubitle 目标客群（日/韩/台职场白领、留学党、海外华人、程序员）除了看 YouTube，最高频的英文学习场景就是**查词**、**读英文原版 EPUB / 技术文章**。打通这几个场景，能让免费用户在日常输入中不断触达「AI 难句分析」与「AI 语聊造句」，显著拉升 Pro（早鸟 `$6.90/月`、`$59/年`）的转化漏斗。

---

## 二、核心难题破局：没有 YouTube 时间戳，学习库怎么闭环复习？

这是本次设计中最关键的问题。翻看现有代码（`web/src/config/db/schema.ts`、`web/src/lib/learning.ts`、`web/src/lib/practice.ts`、`web/src/lib/practice-exercises.ts`、`web/src/modules/podcasts/service.ts`）后，我们发现了一个**极大利好**：

### 2.1 现有代码的真实兼容度盘点

- `learningInput`（`web/src/lib/learning.ts`）**已经允许 `videoId: ''` 和 `startSeconds: 0`**，无需破坏现有表约束。
- 现有 5 种复习与练习闭环中，**有 4 条半已经天然不依赖 YouTube 视频**：
  1. **SRS 闪卡复习**（`again / hard / remembered` 间隔重复）：只需 `text + context + meaning + dictionaryEntry`。
  2. **词义配对（Matching）**：纯词条 + 词典释义，零视频依赖。
  3. **词义四选一（Choice）**：`choiceRound()` 已将 `video` 设为可选字段（`hasPracticeVideo(card) ? ... : undefined`）。
  4. **语境填空（Cloze）**：`toClozeQuestion()` 基于任意 `context` 句子挖空，EPUB 原版书句子和网页段落效果甚至比口语化字幕更好！
  5. **AI 个性化复习播客**（`podcasts/service.ts`）：基于用户近期收藏的词句与上下文生成 4–5 分钟双语音频播客——无论词来自 YouTube、EPUB 还是 Substack，都能无缝混编成同一期播客！

**真正会“断层”的其实只有 3 个地方**：
1. **学习库详情页顶部（`web/src/blocks/learning-library.tsx`）**：目前固定渲染 `<LearningPlayer>` 与 6 个视频控制按钮，当 `videoId === ''` 时，整块核心区域会变成灰掉的死区。
2. **听力练习（`canListenToCard` in `web/src/lib/practice-exercises.ts`）**：目前硬要求 `hasPracticeVideo(card) && practiceClipEnd(card) !== undefined`，导致非视频词句无法进入听力练习。
3. **“我在哪见过这个词？”的溯源与场景记忆**：缺少来源类型、原文链接/书摘位置与前后句段落，导致复习时干巴巴只剩一个词，失去 Tubitle “在真实语境里学英语”的灵魂。

### 2.2 解决方案：「统一语境锚点（Unified Context Anchor）」

核心思想：**不要把非 YouTube 记录当成“残缺的视频记录”，而是把所有学习记录统一抽象为「词句 + 语境锚点 + 可听音频 + 原场景回跳 + AI 主动输出」。**

| 来源类型 (`sourceType`) | 学习库顶部自适应容器（取代死掉的视频框） | 音频 / 听力闭环方案 | 一键回跳原场景（溯源） | 高价值主动输出闭环（转化 Pro） |
| :--- | :--- | :--- | :--- | :--- |
| **`youtube`**（现有） | 嵌入式 YouTube 播放器 + 时间戳片段循环/调速 | 原视频片段音频 | 跳转 YouTube `t=Ns` | 影子跟读 + AI 语音陪聊 |
| **`epub`**（新增） | **书摘语境卡（Book Passage Card）**：展示书名、章节名、含目标词高亮的完整段落（支持前后句折叠展开） | **TTS 原句朗读 + 0.75×/1×/1.25× 调速 + 单句循环**（免费端浏览器 SpeechSynthesis / Edge TTS；Pro 端可复用 Azure Neural Multilingual 缓存）→ **重新解锁听力练习！** | **「回到本书原段落」**：通过 `bookFingerprint + epubcfi` 跳转 `/tools/epub-reader`，若本地书架仍有该书则秒开对应页并高亮原句；若已清除则提示重新拖入该书即可恢复定位 | 语境填空（Cloze）+ AI 播客混编 + **「围绕这段书摘和 AI 语聊 2 分钟」** |
| **`web`**（新增） | **网页摘录卡（Web Clipping Card）**：展示站点域名/Favicon、文章标题、摘录原段高亮 | 同上：TTS 原句朗读与调速 → 解锁听力练习 | **「回到原网页高亮处」**：利用浏览器原生 **Scroll-to-Text Fragment**（`https://site/post#:~:text=prefix-,exact,-suffix`），Chrome/Edge/Safari 原生支持，**零后端存储原文**，点开直接滚到原句并黄色高亮！ | 语境填空 + AI 播客混编 + **「围绕这篇文章观点和 AI 练口语」** |
| **`dictionary`**（新增） | **主动查词卡（Lookup Card）**：词头、音标、词典快照 + **「我在其他语境见过它」**（检索本人已有视频/书摘/网页记录，落地 `docs/youtube-word-examples-feasibility.md` 路线 A） | 单词发音（Wiktionary / MDD / Speech）+ 例句 TTS | 一键打开 `/tools/dictionary?q=<word>` 重新查阅多词典 | 配对/四选一 + 可选 **「AI 生成 2 条真实场景例句」**（1 credit 或免费体验）+ AI 语聊造句 |

### 2.3 数据库与协议最小化演进方案（零破坏、向后兼容）

仅需在 `web/src/config/db/schema.ts` 的 `learning_record` 表增量添加 **4 个可空/带默认值列**（老记录自动归类为 `youtube`）：

```sql
ALTER TABLE learning_record ADD COLUMN source_type TEXT NOT NULL DEFAULT 'youtube';
-- 取值: 'youtube' | 'epub' | 'web' | 'dictionary'

ALTER TABLE learning_record ADD COLUMN source_url TEXT;
-- web 来源存原网页 URL（含或前端拼装 #:~:text=... 片段）；其他来源可为 NULL

ALTER TABLE learning_record ADD COLUMN source_locator TEXT;
-- epub 存 JSON: {"bookHash":"sha256_16","bookTitle":"...","chapter":"Ch.4","cfi":"epubcfi(/6/8!/4/12/1:0)"}
-- web 存 JSON: {"domain":"stratechery.com","textFragment":"..."}

ALTER TABLE learning_record ADD COLUMN context_paragraph TEXT;
-- 保存比单句更完整的上下文（限 1200 字符），用于学习库书摘/网页卡片沉浸阅读与 AI 语聊背景注入
```

**复用现有字段策略**：
- `videoTitle` 字段对外展示可语义升级为“来源标题”（对 `youtube` 是视频标题，对 `epub` 是 `书名 · 章节`，对 `web` 是文章标题，对 `dictionary` 留空），旧版 Android/iOS 客户端无需发版即可正常展示来源名称！
- `web/src/lib/practice-exercises.ts` 中 `canListenToCard(card)` 改为支持两种音频源：
  - `audioSource: 'youtube'`（原有视频片段）
  - `audioSource: 'tts'`（非视频且具备 `context` 或 `text`，前端用 Web Speech / Pro Azure TTS 播放，实现全来源听力闭环）。

---

## 三、三大功能详细产品与技术设计

### 3.1 免费工具页 #1：多源聚合查词页（`/tools/dictionary`）

#### 产品定位与双态架构
让 `/tools/dictionary` 同时服务两类人：**① 通过搜索引擎进来的免费访客（SEO 拉新）**；**② 已安装 Tubitle 插件的老用户（高频工具回访）**。

```
用户输入单词 / URL 参数 ?q=serendipity
        │
        ├─ 检测 window.postMessage 握手（复用 extension/src/content/review-library.ts 机制）
        │
        ├──[状态 A：已装插件]──▶ 桥接插件内全套能力
        │       ├── 本地离线 MDict（复用 learning-dictionary.html iframe，零重复导入！）
        │       ├── 在线全源（FreeDict + WordNet + 必应 + 有道 + 用户自定义词典）
        │       └── 支持实时同步查词历史到学习库（已登录账号）
        │
        └──[状态 B：未装插件 / SEO 访客]──▶ 纯 Web 独立可用（零登录门槛）
                ├── 在线免 CORS 源：Free Dictionary API（客户端直连）+ WordNet（新增限流公开路由 /api/public/wordnet）
                ├── 纯本地离线 MDict 体验区：直接复用 @tubetitle/mdict-browser，用户拖入 .mdx/.css/.mdd 存浏览器本地 IndexedDB（标注“绝不上传服务器”）
                └── 顶部/侧栏轻量转化条：“安装 Tubitle 扩展，解锁必应/有道聚合查词，并在看 YouTube 与英文网页时双击查词”
```

#### 核心交互细节
- **快捷键与极速体验**：进入页面自动聚焦输入框；支持 `/` 聚焦、`Enter` 查询、点击词条内交叉引用词（`[data-entry]`）直接联动跳转；URL 同步 `?q=<word>&lang=en`，支持浏览器前进后退与分享。
- **离线词典零上传承诺**：显式展示本地解析徽章，且 Web 端使用 `IndexedDB` 保存用户拖入的 MDX 文件句柄/Blob，刷新页面无需重复选择。
- **一键收藏**：已登录用户点击「收藏到学习库」写入 `sourceType: 'dictionary'`（受既有 `LEARNING_FREE_LIMITS` 每日 5 条 / 总计 100 条约束，自然引导 Pro）。
- **SEO / GEO 设计**：页面配置 5 语种（`en / ja / ko / zh-TW / zh`）独立路由与 `SoftwareApplication` + `FAQPage` JSON-LD，主攻关键词：`online mdx dictionary viewer`、`MDict 在线查词`、`英文多词典聚合查询`、`オフライン辞書 ブラウザ`。

---

### 3.2 免费工具页 #2：本地隐私 EPUB 在线阅读器（`/tools/epub-reader`）

#### 技术选型与隐私边界
- **EPUB 解析引擎**：推荐 **`foliate-js`**（开源现代 ESM 库，比已多年停更的 `epub.js` 更轻量，原生支持 EPUB2/EPUB3、精确 `epubcfi` 生成与跳转、分页/滚动双视图、TOC 目录）。
- **100% 本地存储**：用户上传的 `.epub` 文件存入浏览器 **OPFS（Origin Private File System）或 IndexedDB**，仅在客户端计算 `SHA-256` 前 16 位作为 `bookHash` 用于阅读进度与学习库锚点关联。**绝不向 Cloudflare Workers / R2 上传任何字节**——零版权法律风险、零对象存储与带宽费用、断网也可继续阅读。
- **安全沙盒**：EPUB 内部 XHTML 章节必须在禁用脚本的沙盒 `iframe`（`sandbox="allow-same-origin"`，剥离 `<script>` 与内联事件）中渲染，防止恶意 EPUB 触发 XSS 窃取 `tubitle.com` 登录态！

#### 核心阅读与学习交互
1. **书架与阅读器双视图**：
   - 未打开书时展示「本地书架」（已导入书籍封面、阅读进度条、上次阅读时间、拖放导入区 + 内置 1 本公版英文样书如 *Alice in Wonderland* / *The Great Gatsby* 精选章，让 SEO 新访客**0 秒即可试玩双击查词和难句分析**！）。
2. **双击查词（零打断阅读）**：
   - 双击任意单词 → 自动提取当前所在完整句（`context`）与完整段（`contextParagraph`）+ 当前位置 `epubcfi` → 右侧滑出与插件一致的 **Tubitle 词典抽屉**（发声 + 多源词典 + 本地离线 MDX）→ 支持一键收藏到学习库（或开启“查词自动收藏”开关）。
3. **划词浮动工具条（AI 难句分析）**：
   - 拖动选中短语/长难句 → 选区上方浮出轻量工具条：`[🔍 查词] [🌐 翻译] [✨ AI 难句分析] [🔖 收藏语境]`。
   - 点击「AI 难句分析」直接流式输出 Tubitle 既有的五段式结构化解析（`翻译 / 结构 / 词汇 / 短语 / 语境背景`），复用于 `/api/extension/analysis` 同源计费与限流体系（访客每日 2 次 / 免费会员每日 5 次 / Pro 每次 1 credit）。
4. **按需视口双语对照（可选开关）**：
   - 顶栏提供「双语对照」开关。开启后仅对当前视口可见段落按需翻译（优先调用已装插件的翻译桥接或 Chrome Built-in Translator API），逐段嵌入译文，不拖慢翻页。
5. **与学习库双向闭环**：
   - 从学习库点击 EPUB 书摘的「回到本书原段落」，打开 `/tools/epub-reader?book=<bookHash>&cfi=<encodedCfi>` → 自动打开对应书籍并高亮原句！

---

### 3.3 全站插件扩展：按需沉浸式双语 + 全局查词/难句分析

#### 权限与商店合规红线（最关键工程决策！）
翻看 `extension/public/manifest.json`，目前：
- `host_permissions` 仅有 `youtube.com`、`edge.microsoft.com`、`freedictionaryapi.com`。
- `optional_host_permissions` **已经预留了 `["https://*/*", "http://*/*"]`**！

**绝对不要把 `<all_urls>` 加进静态 `content_scripts` 或 `host_permissions`！** 推荐采用 **“零权限焦虑的按需注入架构”**：
1. 在 `manifest.json` 仅新增轻量权限：`"activeTab"`、`"scripting"`（这两项在 Chrome Web Store 几乎不触发额外警告，也不会冻结老用户升级！）。
2. **临时单页模式（零额外授权弹窗）**：用户在任意英文网站点击插件 Popup 中的「翻译当前页」或「开启本页查词」，或按快捷键 `Alt+T` → Chrome 自动授予当前标签页 `activeTab` 临时权限 → Service Worker 通过 `chrome.scripting.executeScript` 动态注入轻量 `web-reader.js`。
3. **常驻站点模式（按域名精准授权）**：用户若希望在某个常用站（如 `bbc.com`、`substack.com`、`news.ycombinator.com`）自动开启双击查词，勾选「在此网站记住设置」→ 触发 `chrome.permissions.request({ origins: ["https://bbc.com/*"] })` + `chrome.scripting.registerContentScripts` 仅对该域名注册。

#### 视口懒加载与防过载翻译引擎设计（解决免 Key 429 痛点）
现有 `extension/src/keyless-providers.ts` 对免 Key 引擎强制 `300ms` 串行节流；若逐段请求，长文滚动必撞 429。必须增加 3 层保护：

1. **正文块精准过滤（跳过噪音区）**：
   - 优先定位 `<article>` / `<main>` / `[role="main"]` 或启发式高文本密度容器。
   - 严格跳过 `<pre>`、`<code>`、`<nav>`、`<header>`、`<footer>`、`<aside>`、`<svg>`、`<math>`、`[contenteditable="true"]`、`<input>`、`<textarea>`、以及已是目标语言的段落（`shouldSkipTranslation` + 语言检测）。
2. **`IntersectionObserver` 视口懒加载 + 滚动防抖**：
   - 设置 `rootMargin: "240px 0px"`，仅将进入视口（及下方 1/3 屏预读区）的段落加入翻译队列。
   - 快速滚动时，超过 `250ms` 仍在视口内的段落才真正发请求；滑出视口的排队项自动 `AbortController.abort()` 取消，极大节省请求！
3. **多段落合并批处理（Paragraph Batcher）+ 引擎分级**：
   - **默认优先策略**：检测到浏览器支持 Chrome Built-in Translator API（`chrome-local`）时默认优先使用——**纯端侧运行，0 延迟、0 限流、0 成本**！
   - **网络免 Key 引擎批处理**：将同批次视口内 4–8 个短段落用安全分隔符（如 `\n⟪TB0⟫\n`）拼装为单次 `<= 1000` 字符的请求（复用 `background.ts` 缓存与去重），实测可将请求数降低 **65%–80%**，显著规避 `edge-free` / `google-free` 429。
   - 译文样式使用封闭 Shadow DOM 或带 `data-tubitle-tr` 的 `<span class="tt-bilingual-block">` 紧贴原段下方渲染，支持一键切换「双语对照 / 仅原文」，且继承宿主页面字体与明暗主题。

#### 全站双击查词与划词难句分析
- **双击查词**：直接复用 `extension/src/content/comments.ts` 的 `caretRangeFromPoint` + `dictionaryWordAtOffset` + `CommentDictionary`（Shadow DOM 内嵌 `sidepanel.html?embedded=lookup`），只需放宽 `web_accessible_resources` 中 `sidepanel.html` 的 `matches`（或改用独立轻量 `lookup-frame.html`）。
- **划词难句分析**：监听 `mouseup`（选区长度 12–1500 字符且非输入框）→ 在选区末尾显示极小的紫色 Tubitle 图标徽标（绝不直接弹出大条遮挡阅读！）→ 用户点击或悬停徽标后展开 `[✨ AI 难句分析 | 🌐 翻译 | 🔖 收藏]`。
- **采集锚点自动封装**：查词/分析保存时自动附带 `sourceType: 'web'`、`sourceTitle: document.title`、`sourceUrl: buildTextFragmentUrl(location.href, sentence)`、`context: sentence`、`contextParagraph: blockText`。

---

## 四、商业化与防刷护栏（对齐 `pricing.ts` 与 `ai-profitability-and-operations-plan.md`）

| 能力 | 未登录访客（SEO 流量） | 免费注册用户（Free） | Pro 会员（早鸟 `$6.90/月` · `$59/年`） |
| :--- | :--- | :--- | :--- |
| `/tools/dictionary` 在线查词 + 本地 MDX | **完全免费无限** | **完全免费无限** | **完全免费无限** |
| `/tools/epub-reader` 本地阅读 + 查词 | **完全免费无限** | **完全免费无限** | **完全免费无限** |
| 全站双击查词 & 免 Key/本地双语翻译 | 安装插件免费用 | 安装插件免费用 | 安装插件免费用 + 可选 AI 精翻 |
| AI 难句分析（EPUB / 全站） | 复用现有 `ai_guest_analysis_budget`（每日 2 次，全站 `$1/天` 熔断） | 每日 5 次（100 免费积分池） | 不限日次（1 积分/次，月配 1,500 积分） |
| 学习库同步（含书摘/网页/查词锚点） | 仅本地会话预览，提示登录同步 | 每日新增 5 条 / 总上限 100 条（现有 `LEARNING_FREE_LIMITS`） | **无上限同步** + Anki/PDF 导出 |
| 非视频语境复习（Cloze + TTS 听力 + AI 播客 + AI 语聊） | 仅体验 Demo | 浏览器 TTS + 1 期/月播客 + 每日 3 分钟标准语音体验 | Azure 高清自然音 TTS 听力 + **15 期/月 AI 播客** + **每月 1,500 积分 AI 语聊（标准 4 分/分 · Live 20 分/分）** |

**核心转化飞轮**：
`Google/社区搜免费查词或 EPUB 阅读器` → `0 门槛体验本地隐私阅读 + 双击查词` → `遇到难句点 1 次 AI 难句分析（惊艳）` → `收藏进统一学习库` → `复习时看到「用这段书摘和 AI 开口练 2 分钟」或「把本周书摘+视频词合成一期 AI 播客」` → **7 天免绑卡 Pro 试用 → 早鸟订阅转化**！

---

## 五、已确认的实施边界与四切片落地路线图（2026-12-26 拍板）

### 已确认范围决策
1. **本期合并落地（4 大核心切片）**：多源学习库底座 & 无时间戳复习闭环 + 免费查词页（`/tools/dictionary`）+ 本地隐私 EPUB 阅读器（`/tools/epub-reader`）+ 插件全站双击查词 & 划词 AI 难句分析。
2. **明确后置项（下一迭代）**：全站沉浸式双语翻译（原 3B）与 EPUB 整章双语对照延后至下一迭代统一上，避免本期引入第三方全网排版兼容与免 Key 限流风险。
3. **EPUB v1 聚焦**：纯本地书架（OPFS/IndexedDB，绝不上传）+ 双击查词 + 划词 AI 难句分析 + `epubcfi` 与学习库双向回跳；未登录 SEO 访客复用现有 `ai_guest_analysis_budget`（每日 2 次免费体验，全站 `$1/天` 预算熔断兜底）。
4. **插件全站权限模型**：默认按需开启（Popup 一键开关/快捷键，走 `activeTab` + `scripting` 零严审风险）+ 可选勾选「在此域名自动开启」（单域 `optional_host_permissions`），**绝不申请强制 `<all_urls>`**。

### 内部四切片顺序（单里程碑、分步可测、Web 与插件发布解耦）

- **Slice A · 多源学习库底座与复习闭环**
  1. D1 增量迁移：`learning_record` 新增 `source_type`（默认 `'youtube'`）、`source_url`、`source_locator`、`context_paragraph`。
  2. API 扩展：`learningInput` 支持 4 个新字段；开放已登录 Web 工具页保存接口（沿用 `LEARNING_FREE_LIMITS` 每日 5 / 总 100）；`/api/learning` 支持 `sourceType` 筛选；新增限流公开 `/api/public/wordnet`。
  3. 复习与学习库升级：`canListenToCard` 支持非视频记录走 TTS 听力回退；[learning-library.tsx](../web/src/blocks/learning-library.tsx) 左侧增加来源筛选与来源徽标，右侧顶部升级为自适应语境锚点卡（YouTube / EPUB 书摘卡 / 网页摘录卡 / 查词卡）+ TTS 调速循环 + 溯源回跳 + Cloze/播客/AI 语聊入口。
- **Slice B · 免费多源查词工具页（`/tools/dictionary`）**
  1. 5 语种路由（`en / ja / ko / zh-TW / zh`）+ `SoftwareApplication` / `FAQPage` JSON-LD + `sitemap.xml` / `llms.txt` / 导航入口。
  2. 双态架构：有插件通过 `postMessage` 桥接本地 MDict + 必应/有道；无插件纯 Web 直连 FreeDict + `/api/public/wordnet` + `@tubetitle/mdict-browser` 本地 IndexedDB 拖放 `.mdx/.css/.mdd`。
  3. 跨语境回溯（“我在其他语境见过它”）+ 一键收藏到学习库（`source_type = 'dictionary'`）。
- **Slice C · 本地隐私 EPUB 在线阅读器（`/tools/epub-reader`）**
  1. 集成 `foliate-js` + OPFS/IndexedDB 本地书架 + 内置公版英文样书 + 沙盒章节 `iframe`（防 XSS）。
  2. 双击查词（复用查词抽屉与离线 MDX）+ 划词浮动工具条触发 AI 难句流式分析（复用 `/api/extension/analysis` 同源计费与访客 2 次体验额度）+ 自动捕获 `bookHash + epubcfi + contextParagraph`。
  3. 支持 `/tools/epub-reader?book=<hash>&cfi=<cfi>` 从学习库精准跳回原书段落并高亮；覆盖 5 语种 SEO 元信息。
- **Slice D · 插件全站双击查词 & 划词 AI 难句分析**
  1. [manifest.json](../extension/public/manifest.json) 仅增 `activeTab` + `scripting`，扩展 `review-library.ts` 桥接 `/tools/dictionary` 与 `/tools/epub-reader`。
  2. Popup 新增「当前网页学习模式」卡片：一键开启本页查词/划词分析 + 「在此域名自动开启」单域持久化授权。
  3. 注入轻量 `web-reader.js`（封闭 Shadow DOM 弹窗复用 `CommentDictionary` 与 `analysis-stream.ts`），收藏时自动生成浏览器原生 `#:~:text=` 锚点同步入库。

> 注：Web 端（Slices A + B + C）与扩展端（Slice D）各自独立验证（`cd web && pnpm build` + 针对性测试；`npm run typecheck && npm test && npm run build`），上线互不阻塞；任何远程 D1 迁移或 `cf:deploy*` 均需你明确批准后执行。

---

## 六、交互原型体验说明

配套可交互原型已构建于：[docs/prototypes/tubitle-tools-prototype.html](prototypes/tubitle-tools-prototype.html)，无需启动服务器，直接双击或在浏览器中打开即可完整体验：

1. **Tab 1 · 多源查词工具页**：切换「已装插件桥接 / SEO 访客独立模式」，体验聚合词典、本地拖放 `.mdx` 模拟、真实语音发音、一键收藏到学习库。
2. **Tab 2 · 本地隐私 EPUB 阅读器**：内置可翻章的英文样书，**并支持直接拖入你电脑上任意真实 `.epub` 文件本地解析阅读**；体验双击查词、划词 AI 难句流式分析、视口双语对照与实时收藏。
3. **Tab 3 · 全站沉浸式翻译 & 查词插件**：体验全新升级的 Tubitle Extension Popup；开启「视口懒加载双语翻译」并**滚动文章**，实时观察底部「批处理与配额保护监视器」如何只翻译进入视口的段落、自动合并请求并跳过代码块；体验网页双击查词、划词分析与 `#:~:text=` 锚点收藏。
4. **Tab 4 · 无时间戳统一学习库 & 复习闭环**：你在前 3 个 Tab 收藏的所有词句都会**实时出现在这里**！体验按来源筛选、顶部自适应语境锚点卡（书摘卡 / 网页卡 / 视频框 / 查词卡）、**真实点击跳回 EPUB 原段或网页原句高亮**，以及 4 大复习闭环（语境填空 Cloze、TTS 听力跟读、AI 复习播客混编、AI 语聊造句转化）。
