# Tubitle

Tubitle 是一个在浏览器扩展中运行的 YouTube 英语学习工具，不需要账号或 Vercel；翻译可选择云服务或本机运行的混元模型。

## 功能

- 英文、中文双行字幕，自动优先选择英文人工字幕
- 使用 YouTube 播放器的字幕按钮控制双语字幕和学习面板；关闭字幕会停止字幕翻译。
- 视频正常播放时，学习面板在其他标签页停留 10 秒后会自动返回「字幕」。可在设置的「字幕交互」调整秒数，填 0 可关闭。
- 字幕翻译支持 Microsoft 和 Google Cloud 的自备 API，以及 Microsoft Edge、Google、火山引擎、腾讯交互翻译和 Chrome 本机翻译等免密钥选项
- 当前句优先、受控并发、逐句显示与本地持久缓存
- 按标点和停顿整理字幕，支持上一句、下一句、重复当前句与自定义快捷键
- 默认通过 [FreeDictionaryAPI.com](https://freedictionaryapi.com/) 查询 Wiktionary 的释义、音标和例句，无需密钥。在「词典 → 在线词典」中可选择其他词典。配置 MDX/MDD 后，同一页还会显示离线释义与发音。
- 双击字幕或评论里的单词，或点击词头旁的小喇叭，均可用设备语音朗读。
- 通过网站账户的 OpenAI Chat Completions 兼容服务解析句子
- Pro 用户可在字幕面板点击「下载 PDF」，导出完整原文、高亮查过的词，并附已保存的 FreeDictionaryAPI.com 词义、目标语言译文及来源链接。句子旁批优先使用已完成的 AI 解析（含其译文）；没有解析时，显示已有译文，包括尚未播放的句子。也可以点击某一行的「译」手动保存译文。

## 隐私与密钥

自备 API 模式的个人翻译和大模型密钥只保存到 `chrome.storage.local`，不会写入网页、同步到 Chrome 云端或发送给 Tubitle。默认平台模式需登录，字幕原文通过网站翻译网关发送给后台选定的供应商；平台凭据保留在服务端。

浏览器本地存储不是系统钥匙串。能访问本机浏览器配置或扩展调试环境的软件仍可能读取这些密钥，请使用权限受限、可随时轮换的 API 凭证。

## 本地开发

要求 Node.js 20.9 或更高版本。

```bash
npm install
npm run build
```

打开 `chrome://extensions`，启用开发者模式，选择“加载已解压的扩展程序”，加载 `extension/dist`。随后打开扩展设置，填写所需服务商密钥并点击测试连接。

体验自建翻译：按 [本地服务说明](translation-service/README.md) 准备模型，从项目根目录执行 `bash translation-service/service.sh start q4`。启动 Web，在后台「设置 → 字幕翻译」选择自建服务，地址填写 `http://127.0.0.1:18081`，本机服务访问密钥可留空，测试后保存。登录网站后，插件选择 Tubitle 模式观看带 CC 的视频。本机地址适用于 Web 与推理运行在同一电脑的开发环境；Cloudflare 部署须改为可访问的 HTTPS 推理地址。

- 本地调试用 `npm run package`，生成 `extension/tubitle-v<版本号>-local.zip`。网站和独立翻译服务默认分别使用 `http://127.0.0.1:3100` 和 `http://127.0.0.1:18081`。可用 `TUBITLE_SITE_URL` 和 `TUBITLE_TRANSLATION_URL` 指定其他开发服务地址。解压后在 `chrome://extensions` 开启开发者模式，选择「加载已解压的扩展程序」。
日常开发可用 `npm run dev:extension` 监听源码变化，并加载 `extension/dist`。

自定义 Microsoft Endpoint 与大模型 Base URL 会在保存时由浏览器请求对应的可选主机权限。

### 启动和重启本地共享后台

AI 字幕翻译和播客生成共用一个后台进程。以下命令在 `web/` 目录执行。

- **同时启动网页和后台**：运行 `npm run dev`。网页默认监听 `http://127.0.0.1:3100`。重启时在原终端按 `Ctrl+C`，等两者退出后重新执行命令。
- **单独启动和重启后台**：在一个终端运行 `npm run dev:web`，在另一个终端运行 `npm run background:worker`。只需重启后台时，在后台终端按 `Ctrl+C`，等进程退出后重新运行 `npm run background:worker`。
- **停止脱离终端运行的实例**：先用 `ps -ax -o pid,ppid,command` 确认属于本项目的进程。若由 `npm run dev` 启动，对 `scripts/dev-with-background.mjs` 的 PID 执行 `kill -TERM <PID>`，它会停止网页和后台。若是独立 worker，则对 `scripts/background-worker.ts` 的 PID 发送该信号。退出后按原启动方式重新执行。

后台启动后会输出 `Tubitle background worker started (subtitles + podcasts)`。联合启动时已经包含后台，无需再运行独立 worker。更多配置见[共享后台 Worker 说明](docs/background-worker.md)。

## 浏览器扩展打包

在仓库根目录安装依赖后，用 `npm run package:firefox:local`、`npm run package:edge:local` 或 `npm run package:safari:local` 分别构建本地测试包。`npm run package:all:local` 一次生成这三个包。输出位于 `extension/`，文件名以 `-local.zip` 结尾。Chrome 本地包使用 `npm run package`。

本地包默认连接 `http://127.0.0.1:3100` 和 `http://127.0.0.1:18081`，可在构建前指定 `TUBITLE_SITE_URL` 和 `TUBITLE_TRANSLATION_URL`。在 Mac 上用 `npm run safari:project:local` 生成本地测试用 Xcode 工程。

### 商店发布包

首次构建需安装 Node.js 20.9 或更高版本和 `zip` 命令。在仓库根目录安装依赖并生成全部四个发布包：

```bash
npm ci
npm run package:all
```

也可以按浏览器单独打包。每条命令都会自动构建扩展，版本号取自 [manifest.json](extension/public/manifest.json)。

| 浏览器 | 构建命令 | 发布包 |
| --- | --- | --- |
| Chrome | `npm run package:chrome` | `extension/tubitle-v<版本号>.zip` |
| Edge | `npm run package:edge` | `extension/tubitle-edge-v<版本号>.zip` |
| Firefox | `npm run package:firefox` | `extension/tubitle-firefox-v<版本号>.zip` |
| Safari | `npm run package:safari` | `extension/tubitle-safari-v<版本号>.zip` |

四个发布包均连接 `https://tubitle.com`，忽略本地开发服务地址。发布构建使用独立临时目录，保留 `extension/dist` 供本地调试。

**Safari 上架**需要在安装完整版 Xcode 的 Mac 上运行 `npm run safari:project`。该命令会重新打包 Safari 扩展，并在 `extension/dist-safari-<随机后缀>/` 下生成独立的 Xcode 工程。打开终端输出目录中的 `.xcodeproj`，配置签名后归档并上传到 App Store Connect。

各浏览器的本地安装、审核材料和商店提交步骤见[扩展发布指南](docs/extension-store-release.md)。

## 部署网站和后台到 Cloudflare

生产网站 `https://tubitle.com` 运行在 Cloudflare Worker `tubitle` 上。以下命令在项目根目录执行。

1. 进入 `web/` 并安装依赖。首次在这台机器部署时，运行 `pnpm exec wrangler login` 登录有权部署的 Cloudflare 账号，可用 `pnpm exec wrangler whoami` 检查。
2. 确认 `web/.env.production` 和 `web/wrangler.jsonc` 使用生产配置，可参考同目录的 `.env.example` 和 `wrangler.example.jsonc`。将 `VITE_APP_URL` 设为 `https://tubitle.com`，确认自定义域名、现有 D1 数据库和播客存储及两条业务队列的绑定。共享后台使用 `web/wrangler.podcasts.jsonc`，可参考 `wrangler.podcasts.example.jsonc`。密钥使用 Worker Secrets，生产配置文件留在本地。
3. 发布并检查线上响应。

```bash
cd web
pnpm install --frozen-lockfile
pnpm run cf:deploy
curl -fsS -o /dev/null -w '首页 HTTP %{http_code}\n' https://tubitle.com/
curl -fsS -o /dev/null -w '配置接口 HTTP %{http_code}\n' https://tubitle.com/api/config/public
```

`cf:deploy` 会加载 `.env.production`，先更新共享后台 Worker `tubitle-podcasts`（播客和 AI 字幕翻译），再构建并发布 Web Worker `tubitle`（包括博客）。记录两次输出的 `Current Version ID`，并确认两个地址都返回 HTTP 200。只更新后台或网站时，分别运行 `pnpm run cf:deploy:background` 或 `pnpm run cf:deploy:web`。

部署脚本不会自动应用 D1 迁移或创建队列。有数据库变更时，先审查生产配置的 `migrations_dir` 中待应用的 SQL，通过 `pnpm exec wrangler d1 migrations list tubitle-db --remote --config wrangler.jsonc` 确认待应用项，再运行 `pnpm exec wrangler d1 migrations apply tubitle-db --remote --config wrangler.jsonc`，然后部署。首次配置共享后台时，参考[共享后台 Worker 部署说明](docs/background-worker.md)。Chrome 插件使用独立的打包命令。

## 项目结构

```text
extension/src/background.ts       本地任务调度与消息处理
extension/src/local-providers.ts  字幕翻译与大模型请求
extension/src/background-cache.ts IndexedDB 翻译缓存
extension/src/content/            YouTube 字幕与学习面板宿主
extension/src/shared/             设置、词典、历史与共享类型
scripts/build-extension.mjs       扩展构建脚本
```

## 验证

```bash
npm run typecheck
npm test
npm run build
```

## 默认快捷键

| 操作 | 快捷键 |
| --- | --- |
| 上一句 | `Alt+ArrowLeft` |
| 下一句 | `Alt+ArrowRight` |
| 重复当前句 | `Alt+R` |
| 显示/隐藏中文 | `Alt+T` |
| 解析当前句 | `Alt+A` |

## 网页学习库同步

在同一个 Chrome 浏览器中登录 Tubitle，之后在 YouTube 视频中的查词与完整句子分析自动上传，保留视频语境和位置。未登录时仅保存在本地，匿名旧历史不补传。网页学习库不提供手动新增词句。

同步直接使用网站登录会话，没有连接码、手动连接或补传功能。退出登录或会话过期停止上传；切换账户时清除旧账户待上传队列。本地历史不受影响。上传失败保留已登录账户的队列，每分钟重试（最多 1000 条）。日字幕额度的服务端执行仍待接入。

本地网站：`cd web && pnpm dev`，打开 `http://127.0.0.1:3100/zh`。Chrome 商店包通过 `npm run package:chrome` 构建，固定连接 `https://tubitle.com`。扩展和登录网站须使用同一 Chrome 配置文件。完整接口和隐私边界见 `web/docs/learning-api.md`。

### 插件历史记录

历史按本地日期分组，日期下按「查词／句子分析／句子翻译」展开。设置中的「最多保存天数」取代旧的每类条数限制，默认 30 天，范围 1–365 天（含今天）；旧条数设置不会直接解释成天数。过期历史在启动、设置变更及每小时自动清理，历史页面每分钟更新日期边界。不影响已上传的网页记录与待上传队列。

重复查词或同类型句子查询只保留最新记录及视频来源。点击历史条目查看查词或分析内容，右侧跳转图标打开视频，删除图标仅删除本地历史。视频跳转：同一视频直接跳到保存的位置并播放；其他视频在当前 YouTube 页面打开对应时间。独立打开学习面板时会新开原视频。新查词记录保留视频、时间和语境；缺少来源的旧记录显示「无视频位置」，仍可单独查看释义或分析。

### 服务方式

设置默认使用 Tubitle 服务，字幕翻译和 AI 语句分析使用平台接口，均需登录，终端用户无需填写密钥。管理员在「设置 → 字幕翻译」配置硅基流动、阿里云机器翻译通用版、微软或自建服务，并手动选择当前供应商；初始为停用，失败不自动切换。平台 AI 解析按账户套餐分配额度，在注册时记录的当地时区零点重置，未记录有效时区的账户使用北京时间。失败的解析不扣次数。当前额度见[会员权益与定价](docs/membership-waffo.md#已实现)，解析使用后台 OpenAI 兼容地址、API Key 和模型。

AI 语句分析使用 SSE 流式输出，收到正文后立即显示。连接中断或输出截断时保留已显示内容并提示未完成，未完成的分析退回次数，只有完整成功的结果才保存。部署此升级时需同时更新 Web 服务并重新加载新版插件；模型接口需支持 Chat Completions 流式响应，忽略流式参数的兼容接口仍会在完整返回后显示。

字幕翻译首次安排从当前句开始的 15 条；剩余约 5 条且上一轮已完成时，每次补充 5 条。预取并发为 2，当前句优先；跳转后清理旧位置尚未执行的任务。限流和临时错误保留队列，遵守服务返回的 `Retry-After` 并指数退避，每项最多自动重试两次。字幕面板滚动不会扩大自动预取窗口，仍可逐句手动翻译。这里的预取数量是排队策略，上游仍按句调用，并非供应商批量翻译接口。

字幕译文保存在插件后台的 IndexedDB，成功写入并提交后才返回页面；刷新、重播和后台 Service Worker 重启后可继续复用。缓存按原文、源语言、目标语言和供应商区分，平台模式还隔离账户及后台配置版本。同一缓存键的并发请求共用一次翻译，取消一个页面的请求不会影响其他页面。命中缓存不会再次请求供应商翻译；平台模式仍检查登录及当前服务配置，以便管理员切换及时生效。

本地译文无定时过期，最多保留 30,000 条，超出后淘汰最久未使用的条目；内存最多保留 1,000 条。沿用原有缓存数据库，升级保留已有译文。`unlimitedStorage` 权限用于避免浏览器存储配额及自动回收影响插件缓存，应用仍执行上述条数限制。缓存读写失败会明确提示；写入失败后的本次运行内重试复用已取得的译文，不重复调用供应商；失败或空译文不会入库。清除插件数据、卸载插件或条目被淘汰后，需要重新翻译。

选择「使用自己的 API Key」后才显示 Microsoft / Google 翻译配置，以及 OpenAI 兼容大模型的接口地址、密钥和模型。自备 API 请求从插件直接发送到服务商，不要求 Tubitle 登录，不消耗 Tubitle 额度；费用由用户的 API 账户承担。个人密钥只存在本机，切回平台模式仍保留配置但不再使用。两种模式在登录后都会自动上传学习记录。

商店包使用 `https://tubitle.com`，本地调试可通过 `TUBITLE_SITE_URL` 指定网站地址。平台翻译通过该网站的 `/api/extension/translation`，供应商地址和密钥从 Web 后台管理，切换无需重发插件。旧的 `TUBITLE_TRANSLATION_URL` 不再用于平台模式。更多配置和 Cloudflare 部署边界见 [Web 说明](web/README.md#platform-subtitle-translation)。

### Pro 会员与支付

会员中心入口为 `/settings/membership`。当前 Pro 月费和权益见[会员权益与定价](docs/membership-waffo.md#已实现)。Waffo 开通后在后台“设置 → 支付 → Waffo Pancake”填写商户、店铺、商品和签名私钥，先通过只读连接测试与测试支付，再开启收款；未开通时保留免费使用。

发起付款时，服务端会向 Waffo 发送账户内部 ID、邮箱、商品及订单标识以关联订阅；付款信息在 Waffo 托管收银台输入。签名私钥仅供服务端使用，后台脱敏返回，设置 `CONFIG_ENCRYPTION_KEY` 后加密保存。配置步骤、回调事件和未联调边界见 [会员与 Waffo 配置](docs/membership-waffo.md)。


## 个性化学习播客

在独立播客页面使用学习库生成多语言脚本与语音，Pro 每 72 小时一期，免费账户一次成功体验。插件首次安装的目标语言按浏览器语言设置；播客讲解语言按注册网页语言初始化，可在会员中心修改。管理员在用户列表与详情查看最近 30 天的平台翻译句数、插件播放时长及保留期内的播客和收听情况。

播客、脚本和播放数据创建 30 天后到期，统计按日聚合并清理。音频通过鉴权接口读取，不使用公开 R2 URL。开发启动、供应商凭据、清理命令和生产迁移见 [播客运行说明](docs/podcast-development.md)。这份实现未执行真实 TTS 计费调用或生产部署。
