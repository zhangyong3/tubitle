# Tubitle 的 AI 搜索可见性

核查日期为 2026-12-22。已通过公开浏览器检查中文首页、定价、口语专题、`robots.txt` 和 Chrome Web Store。生产爬虫日志、站长平台收录状态和真实来源流量待核对。

## 现有基础

- 生产 `robots.txt` 的通配规则允许公开页面，排除管理、设置、学习库、API 和含查询参数的 URL。仓库的 `sitemap.xml` 已包含首页、口语专题、定价、离线词典和博客，并生成多语种 alternate 链接。首页和口语专题已配置 canonical 与软件结构化数据。 [生产 robots.txt](https://tubitle.com/robots.txt) · [站点地图路由](../../web/src/routes/sitemap%5B.%5Dxml.ts) · [首页](../../web/src/routes/index.tsx) · [口语专题](../../web/src/routes/youtube-ai-speaking.tsx)
- 仓库已有 Language Reactor、Trancy、Speak 多语言对比，英文版已介绍语音模式、免绑卡试用和早鸟价。现有 `llms.txt` 和 `llms-full.txt` 也包含产品与定价信息。先验证这些页面能被生产环境抓取，再决定扩充多少新内容。 [英文对比文](../../web/src/content/posts/language-reactor-alternative.en.mdx) · [llms-full.txt 路由](../../web/src/routes/llms-full%5B.%5Dtxt.ts)
- 实时 Chrome Web Store 页面显示版本 1.0.9、6 位用户、暂无评分，已经介绍语音练习和 Pro 试用。实际商店访问量、安装量及其趋势以开发者面板为准。 [Chrome Web Store](https://chromewebstore.google.com/detail/tubitle-youtube-bilingual/njgmilmnklbdmmjnioaealhcolbmhfcn)

## 平台要求和观察方法

| 平台 | 验证项 | 指标 |
| --- | --- | --- |
| ChatGPT Search | 检查生产 `robots.txt` 允许 `OAI-SearchBot`，并用 Cloudflare 日志确认来自官方 IP 的请求能读取公开页面。`GPTBot` 控制训练素材抓取，和搜索权限独立。 | 每周以固定非品牌问题检查品牌是否出现、出现时是否附来源、来源是否准确。网站分析可按可见的 ChatGPT 引荐域或来源参数统计访问与激活。 [OpenAI 爬虫说明](https://developers.openai.com/api/docs/bots) · [ChatGPT 网页搜索说明](https://help.openai.com/en/articles/9237897-searching-the-web-with-chatgpt) |
| Google AI Overviews / AI Mode | 先通过 Search Console 提交站点地图、检查核心 URL 的索引资格和摘要显示条件。Google AI 搜索沿用网页搜索的索引与质量体系，`llms.txt` 对 Google 搜索可见性和排名没有影响。 | 看核心页面索引状态与自然搜索曝光。Search Console 的生成式 AI 报告可用时，加看 AI 曝光、点击和 CTR。 [Google 官方优化指南](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) · [Search Console 报告更新](https://developers.google.com/search/blog/2026/12/search-generative-ai-insights) |
| Bing / Microsoft Copilot | 在 Bing Webmaster Tools 验证站点、提交站点地图、查看核心页索引；可用 IndexNow 通知 Bing 重要 URL 的发布和更新。 | AI Performance 看被引用的 URL、次数和查询主题。 [Bing Webmaster AI Performance](https://blogs.bing.com/webmaster/2026/2/Introducing-AI-Performance-in-Bing-Webmaster-Tools-Public-Preview/) · [Bing IndexNow](https://www.bing.com/indexnow) |
| Perplexity | 检查 `PerplexityBot` 的 robots 规则及官方 IP 的访问结果；如有 Cloudflare 拦截日志，按平台官方 WAF 说明检查。 | 定期记录固定问题的引用页面，以及可观测的 Perplexity 引荐访问。 [Perplexity 爬虫说明](https://docs.perplexity.ai/docs/resources/perplexity-crawlers) |

获得抓取和索引资格后，是否获得引用仍取决于具体问题、信息质量和平台的来源选择。平台支持的索引与引用指标可用来定位问题，但单次提问只能作为样本。 [OpenAI 爬虫说明](https://developers.openai.com/api/docs/bots) · [Google AI 搜索如何选择来源](https://developers.google.com/search/docs/fundamentals/gen-ai-attribution-factuality)

## Tubitle 先做什么

1. **确认生产索引。** 从首页、`/youtube-ai-speaking`、`/pricing` 和一篇竞品对比页抽检，确认去掉跟踪参数的 URL 返回 200、有公开正文、canonical 指向预期地址、没有意外的 noindex。检查 Cloudflare 的真实爬虫响应和站长后台索引结果。 [Google 搜索技术要求](https://developers.google.com/search/docs/essentials/technical)
2. **完善一条可以验证的使用路径。** 把现有口语演示配上可读步骤和时间点，用同一段有字幕的 YouTube 视频，从双语字幕或查词开始，展示如何围绕一句原话练口语和收到一条发音反馈。写清桌面 Chrome、有字幕、游客可用功能、语音登录条件、试用资格、试用到期自动回到 Free 和当前价格。新用户注册后即可在会员中心申请试用，系统在领取时检查当天名额和预算。保持官网、商店、对比文和 `llms.txt` 描述一致。 [试用资格实现](../../web/src/lib/ai-trial.ts) · [Google 对原创体验和多媒体的建议](https://developers.google.com/search/blog/2026/12/the-ai-search-conversation)
3. **用真实使用者扩大曝光。** 选一个目前能直接触达的市场，邀请首批学习者或教师使用同一示例，并征求他们按真实体验写公开教程或评测。用带来源标记的官网入口，把这些发布的实际安装、首次使用和注册放进同一周报。 [Google AI 搜索内容建议](https://developers.google.com/search/blog/2026/12/the-ai-search-conversation) · [Chrome Web Store 评价政策](https://developer.chrome.com/docs/webstore/program-policies/spam-faq)
4. **固定问题，每周测两类结果。** 第一类测需求匹配，例如「有没有 Chrome 插件可以边看 YouTube 边跟 AI 练英语口语？」和 `Best Chrome extension for practicing English speaking while watching YouTube?`。第二类测具体功能，例如 `Language Reactor alternative with AI voice practice and an offline MDX dictionary`。在新会话开启搜索，保存推荐、引用 URL 和事实错误，另看可归因访问和首次体验。 [ChatGPT 网页搜索说明](https://help.openai.com/en/articles/9237897-searching-the-web-with-chatgpt)
