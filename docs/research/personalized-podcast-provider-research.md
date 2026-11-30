# 个性化学习播客：供应商与异步任务调研

核查日期：2026-11-27。仅采用官方来源；未调用付费生成接口，语音听感、双语读音与账户配额仍需实现时验收。

## 结论

采用“结构化脚本先生成并校验，再按段生成音频”的流水线。主选 Google Cloud Text-to-Speech 的 `gemini-2.5-flash-tts` REST/MP3；中文仍为 Preview 是需要接受的限制。不要新接即将停服的 `gpt-4o-mini-tts`；OpenAI 现行 Realtime API 可作备选。[Gemini TTS](https://docs.cloud.google.com/text-to-speech/docs/gemini-tts)、[OpenAI 语音指南](https://developers.openai.com/api/docs/guides/text-to-speech)

## 推荐：Google Cloud Gemini 2.5 Flash TTS

- Cloud Text-to-Speech API 支持 REST 和 MP3。`gemini-2.5-flash-tts` 型号无 Preview 后缀，`en-US` 为 GA，普通话 `cmn-CN`/`cmn-tw` 仍标 Preview；中英混读必须试听验收。[官方指南](https://docs.cloud.google.com/text-to-speech/docs/gemini-tts)
- `text` 与 `prompt` 各最多 4,000 **bytes**，总计最多 8,000 bytes；输出约 655 秒，超限会截断。按 30–90 秒自然段生成；播放器连续播放各段并对应 transcript，不承诺字级时间戳。[限制](https://docs.cloud.google.com/text-to-speech/docs/gemini-tts#use-cloud-text-to-speech-api)
- Cloud TTS 支持 `global`、`us`、`eu`、`northamerica-northeast1`。默认全球 endpoint `texttospeech.googleapis.com`；区域 endpoint 为 `<REGION>-texttospeech.googleapis.com`。[区域](https://docs.cloud.google.com/text-to-speech/docs/gemini-tts#available-regions)
- 必须开启 Cloud TTS API、项目计费并配置 Google Cloud 认证；需要 `aiplatform.endpoints.predict` 权限，可由 `roles/aiplatform.user` 授予。项目既有 Gemini Developer API key 不应假定能直接复用。[前置条件](https://docs.cloud.google.com/text-to-speech/docs/gemini-tts#before-you-begin)
- 当前 **$0.50/百万文本输入 token + $10/百万音频输出 token**，音频为每秒 25 token。推算输出 **$0.015/分钟**；6–8 分钟为 $0.09–$0.12，每月 10 期为 $0.90–$1.20/人。另计脚本生成、输入、存储、重试与税费，无 Gemini TTS 免费量。[官方价格](https://cloud.google.com/text-to-speech/pricing)

## 脚本

OpenAI Structured Outputs 可使用 JSON Schema，JavaScript SDK 支持 Zod。适合固定输出 episode 标题、来源学习条目 ID、解释、场景、例句和朗读文本。Schema 只约束结构；业务仍需验证来源 ID、覆盖率、长度，处理拒绝、截断与 API 错误。[官方结构化输出文档](https://developers.openai.com/api/docs/guides/structured-outputs)

脚本模型建议优先复用项目已有且通过质量验收的文本模型，不为播客额外锁死一款模型。文本成本按所选供应商实际 usage 单独计算。

## OpenAI 语音现状与成本

- 旧 `gpt-4o-mini-tts` 最大输入 2,000 token；但已弃用，计划 **2027-01-06 下线**。旧 Speech API 支持 MP3（默认）、Opus、AAC、FLAC、WAV、PCM；这些格式不能直接当成新 Realtime API 的保证。[旧模型页](https://developers.openai.com/api/docs/models/gpt-4o-mini-tts)、[语音指南](https://developers.openai.com/api/docs/guides/text-to-speech)
- 官方替代是 `gpt-realtime-2.1-mini`，通过 Realtime API 使用；它不支持旧 `/v1/audio/speech` 工作流。模型上下文 128,000 token，最大输出 32,000 token。使用服务器 WebSocket 接收音频事件，适配器负责落盘编码；前端不直接持有供应商密钥。[模型页](https://developers.openai.com/api/docs/models/gpt-realtime-2.1-mini)
- 当前新模型文本输入/输出分别为 **$0.60/$2.40 每百万 token**，音频输入/输出分别为 **$10/$20 每百万 token**。[官方价格](https://developers.openai.com/api/docs/pricing)
- 官方 Realtime 输出音频计费换算为每 50ms 一个 token，即约 1,200 token/分钟。推算纯输出音频约 **$0.024/分钟**：6 分钟 $0.144，8 分钟 $0.192；每用户每月 10 期约 $1.44–$1.92。该估算不含文本脚本、输入、存储、失败重试和税费，不能沿用旧 TTS 的 $0.015/分钟。[计费机制](https://developers.openai.com/api/docs/guides/voice-latency-cost)
- Realtime 每次响应会重传对话上下文并计费；分段任务使用独立上下文，避免先前生成音频被反复计入输入。朗读可能偏离原稿，需要记录返回 transcript 做词句覆盖检查。[计费机制](https://developers.openai.com/api/docs/guides/voice-latency-cost)
- OpenAI 要求向用户清楚披露声音由 AI 生成。播放器附近显示“AI 生成语音”。[语音指南](https://developers.openai.com/api/docs/guides/text-to-speech)

## 替代供应商

Google Cloud Text-to-Speech 可由 REST 从文字或 SSML 生成音频文件；Chirp 3 HD 当前按 **$30/百万字符**（超免费量后）计费。可作为希望继续采用普通 HTTP TTS 工作流时的候选，需试听中英混读，并逐型号确认 SSML 支持，不能把传统 voice 的全部功能外推到 Chirp。[音频文件生成](https://docs.cloud.google.com/text-to-speech/docs/create-audio)、[官方价格](https://cloud.google.com/text-to-speech/pricing)

## Cloudflare 调度与队列

- Cron Triggers 以 UTC 执行，适合周期扫描到期用户；新增或变更配置传播最多约 15 分钟。因此“每 3 天”应由数据库 `next_due_at` 表示，用小时级扫描，而不是日历表达式 `*/3`。[Cron 文档](https://developers.cloudflare.com/workers/configuration/cron-triggers/)
- Queues consumer 单次 wall time 为 15 分钟，默认 CPU 30 秒、可调至 5 分钟；消息大小最多 128KB。只传 job ID，学习材料与脚本放数据库/对象存储，按用户/段处理；不要在一个 cron 调用中生成所有用户内容。[Queues limits](https://developers.cloudflare.com/queues/platform/limits/)
- 队列重试不等同业务幂等。episode 的用户+周期唯一约束、阶段状态和已生成分段记录仍由业务数据库管理，防止重复扣费。长任务超过单次 consumer 时限时须拆段，不能靠提高 CPU 配额延长 wall time。[Queues limits](https://developers.cloudflare.com/queues/platform/limits/)

## 实施前提

需要可计费文本/语音 API 账户、服务器网络可达、私有对象存储，以及部署平台可用的定时触发与后台执行入口。现有账户权限、实际 API 限流与生成速度本次未验证。单一队列消费者先限制并发；上线后按实际每期成本与耗时调节，避免免费体验同时触发形成费用尖峰。
