# AI 全片字幕翻译

长视频的每次模型请求同时提供完整上下文和明确列出的本批字幕，防止模型把上下文误当作输出范围。批次失败后按原大小的二分之一、四分之一重试，仍严格检查编号、数量和非空译文，不使用漏译结果。成功批次立即保存；同一任务失败退款后由用户重新提交时，也保留已验证的前缀继续处理。

免费账号每天最多提交一次新翻译，Pro 不限每日次数，两者均按字数扣积分。每日额度按注册时记录的时区在午夜重置；旧账号缺少时区时使用 Asia/Shanghai。同账号重复打开已有翻译不占新次数，首次获取其他用户的共享缓存仍计费并占次数。失败退款后释放额度。服务端在扣费的原子事务中锁定账号并检查当日有效字幕扣费记录，防止并发绕过；不需要新增数据库字段。

字幕面板新增星光按钮。首次使用按源字幕有效字符扣分：`ceil(字符数 / 1000) × 2`，最低 2 积分。忽略 Unicode 空白，按 Unicode 码点计数。计费使用插件已提取、去除滚动字幕重复后的源语言字幕，不按模型输入 token 或重复上下文扣分。免费账号和 Pro 都可以使用现有月度积分。

开始时预扣，最终失败退回原积分批次。相同账号、相同视频字幕、语言及翻译版本重复使用不扣分。不同账号首次使用分别扣分，但共享同一个翻译任务/结果。目标语言、字幕正文或时间轴、后台模型/接口或翻译提示版本变化会产生新的缓存身份。模型密钥不写入任务或缓存。

## 翻译和播放

- 复用语句分析的 `openai_base_url`、`openai_api_key`、`openai_model`，无需用户填写密钥。
- 使用插件设置的目标语言，模型提示写出完整语言名称（如 Japanese / ja），结果携带目标语言标识，插件按当前目标语言应用。切换语言不会复用另一语言的已完成译文。
- 日语任务会保守拦截没有假名且明显包含中文表达的输出，触发原有重试/失败退款流程。已有错误的日语共享缓存及错误部分进度会自动重新翻译，保留已付费访问记录，不重复扣积分。纯汉字日文标题、专名和日文中的中文引文不会仅因包含汉字而被拒绝。
- 每次模型请求携带完整源字幕，只输出指定的一组字幕编号及译文；每组最多 40 条、约 2500 源文本字符。请求串行处理，每组成功后持久化进度。超长视频会重复输入全文，模型调用成本可能高于一次性输入。
- 原文和原始起止时间由插件保留，模型不能重写。服务端校验编号、数量、重复、空白和截断，完成全部分组后才提供结果。结构对齐不代表语义绝对准确，也不能修复原字幕的听写或时间轴错误。
- 等待时继续原来的机器/官方翻译。开始、完成、失败提示显示在播放器正中央约 6.5 秒，随播放器位置、大小及全屏状态更新，不移动字幕或拦截鼠标。按钮可以切回原来的翻译，再次应用已有 AI 译文免费。
- 点击后立即禁用 AI 按钮，排队、翻译及网络恢复期间持续禁用，完成或明确失败后才恢复。刷新时先恢复服务端任务状态；提交响应丢失时先查询任务，避免把网络错误当作提交失败。
- 服务端按账号使用 SQL 共享计数器限流：每分钟最多 120 次接口请求，其中启动请求最多 6 次；超限返回 HTTP 429 和 Retry-After。启动限额用尽后仍可查询状态。最多同时 3 个任务；同账号、同字幕通过原子账本去重，重复提交只取回原任务，不再次扣分或反复投递队列。
- 刷新或关闭网页不取消服务端任务；重新进入相同字幕时自动查找该账号的已付费任务并恢复。未付费的其他用户不能直接查询共享结果。
- 账号、源字幕或目标语言改变后，旧页面请求的返回值不会应用。
- 每条输入上限 6000 字符、最多 5000 条字幕、整片最多 100000 有效字符，每个账号最多 3 个待完成任务。
- 每组调用超时 110 秒，租约 150 秒；失败最多尝试 3 次。两小时仍未完成的任务会失败并退款。队列重投及租约恢复由 fencing token 防止重复写入。

## 本地运行

在 `web` 目录运行 `pnpm dev`，同时启动网页和共享后台。网页已经运行时只需 `pnpm background:worker`。字幕和播客已合并为一个后台进程，详见 `docs/background-worker.md`。

## Cloudflare 上线

本次只编码，没有应用生产数据库变更或部署。数据库迁移仅新增 `subtitle_translation`、`subtitle_translation_access` 两张表及索引，没有修改现有表。SQL 由 drizzle-kit 按各方言生成并提取新表语句，放在：

- `web/migrations/sqlite/20261210_subtitle_ai.sql`（D1 也使用此文件）
- `web/migrations/postgres/20261210_subtitle_ai.sql`
- `web/migrations/mysql/20261210_subtitle_ai.sql`

生产迁移先审阅，再按对应环境执行；不要向生产库运行 `db:push`。D1 在批准迁移后可执行：

```sh
cd web
pnpm exec wrangler d1 execute tubitle-db --remote --file migrations/sqlite/20261210_subtitle_ai.sql
pnpm exec wrangler queues create tubitle-subtitles
pnpm exec wrangler queues create tubitle-subtitles-dead
```

队列已存在则跳过创建。字幕与播客现在共用 `wrangler.podcasts.jsonc` 指向的后台 Worker，使用网站相同的 D1 数据库及 `CONFIG_ENCRYPTION_KEY`。网站仍需绑定 `SUBTITLE_QUEUE`。

统一发布使用 `pnpm cf:deploy`；仅后台使用 `pnpm cf:deploy:background`，仅网站使用 `pnpm cf:deploy:web`。不会再部署独立字幕 Worker。升级和队列接管步骤见 `docs/background-worker.md`。

## 验证

```sh
cd web
pnpm test:subtitle-ai
pnpm test:analysis
pnpm build
```

项目根目录：

```sh
npm run typecheck
npm test --workspace @tubetitle/extension -- --run src/shared/ai-subtitles.test.ts src/content/caption-visibility.test.ts
npm run build:extension
```

后端测试使用独立临时 SQLite 数据库及模拟模型，不会调用真实模型或修改用户数据。真实翻译的质量和等待时间需要在能访问配置模型的环境中进一步验证。
