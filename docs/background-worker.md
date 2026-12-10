# 统一后台 Worker

字幕 AI 翻译与个性化播客共用一个 Cloudflare Worker，保留两条独立业务队列及各自死信队列。为原地升级现有部署，继续使用 Worker 名称 `tubitle-podcasts`、配置文件 `web/wrangler.podcasts.jsonc`；入口已改为 `web/src/workers/background.ts`。不会再部署一个单独的 `tubitle-subtitles` Worker。

| 任务 | 队列 | 恢复/维护频率 | 最大消费者并发 | 失败退避 |
| --- | --- | --- | ---: | --- |
| 字幕 AI 翻译 | tubitle-subtitles | 每分钟恢复任务及补退款 | 2 | 30 秒 |
| 播客生成/删除 | tubitle-podcasts | 每小时自动生成、恢复及清理 | 2 | 60 秒 |

两个 Cron 分别触发，不会每分钟执行播客维护；队列按 `batch.queue` 分流，不能按消息内容猜测任务类型。耗时调用、异常和重试保持独立。部署同一个 Worker 会同时更新两项功能，需要一起验证和回滚。

## 本地开发

在 `web` 目录执行：

```sh
pnpm dev
```

默认同时启动网页 `http://127.0.0.1:3100` 和一个共享后台进程。Ctrl+C 停止两者。网页已运行时，只启动后台：

```sh
pnpm background:worker
```

仅运行网页：`pnpm dev:web`。原来的 `dev:podcasts`、`podcast:worker`、`subtitle:worker` 保留为兼容入口；后两者现在都启动同一个共享后台，不要同时运行它们。`podcast:tick` 和 `podcast:cleanup` 仍是仅针对播客的单次维护工具。

本地后台使用同一进程中的四个独立异步循环：字幕维护、字幕处理、播客维护、播客处理。播客清理/自动排期在启动时执行一次，此后每小时执行；字幕维护每分钟执行。两个任务处理循环各自轮询，等待模型或语音服务不会阻塞另一种任务。进程不会重复启动同一种循环；任务本身仍有数据库租约防止多个进程重复写入。

单次运行可用于检查本地环境：

```sh
pnpm background:worker --once
```

现有本地 SQLite 数据库已应用 `migrations/sqlite/20261210_subtitle_ai.sql`，只新增字幕任务和访问记录表。新的开发环境需要先按项目原有流程初始化数据库。

## Cloudflare 部署

首次部署字幕功能前，仍须审核并应用字幕数据库迁移，创建 `tubitle-subtitles`、`tubitle-subtitles-dead` 队列。网站绑定 `SUBTITLE_QUEUE`，共享后台绑定两条业务队列、D1 和播客 R2 桶。以 `wrangler.podcasts.example.jsonc` 为模板，填入网站相同的 D1 数据库 ID 和现有 R2 桶。

共享后台使用与网站相同的 `CONFIG_ENCRYPTION_KEY`。现有播客 Worker 已配置正确密钥时无需新配一份字幕 Worker 密钥。

统一部署网站和后台：

```sh
pnpm cf:deploy
```

此命令先更新共享后台，再构建并部署网站。数据库迁移和队列创建不自动执行。只发布其中一部分可使用：

```sh
pnpm cf:deploy:background
pnpm cf:deploy:web
```

旧的 `subtitle:deploy` 命令现在也指向共享后台。改动字幕或播客后台后，只需更新同一个 Worker。

如果此前已经自行部署过独立字幕 Worker，需要先解除它对 `tubitle-subtitles` 队列的消费者绑定，再部署合并 Worker。队列和消息保留，数据库中的任务/检查点继续复用。确认新 Worker 接管后再停用旧的字幕 Worker。本次没有修改 Cloudflare 线上资源。

## 验证

```sh
pnpm test:background
pnpm test:subtitle-ai
pnpm test:podcasts
pnpm build
pnpm exec wrangler deploy --config wrangler.podcasts.jsonc --dry-run
```

集成测试实际运行 `scripts/background-worker.ts --once` 子进程，再调用共享队列处理入口，验证分组进度恢复、编号/小数毫秒时间保留、积分和跨账号缓存。使用独立临时数据库，仅模拟模型传输，不修改真实学习记录或模型配置。
