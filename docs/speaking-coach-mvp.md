# Tubitle · 30 秒复述 MVP

## 产品约定

用户在 YouTube 内嵌侧边栏的语聊页主动进入。以当前时间之前最近约 90 秒的完整字幕为上下文，遇到长间隔截断。字幕用于提问，用户用自己的话讲一个重点。默认英语提问和示范，中文动作提示。继承 Live 的 Pro 准入、试用预算和按时计费，结束页回听不计时。以 60～90 秒为体验目标。

1. 暂停视频，授权麦克风，老师围绕片段问一个短问题。问题播完自动收音，给关键词和轻量倒计时，录音时隐藏实时转写。30 秒内只有主动交卷或到时才能触发接话。
2. 老师先用一句话回应内容。Azure 并行选出一处可回放的短语。先播本人录音，再给一个动作和一次同词示范。证据不足时只示范语块或重音。若整轮无有效语音，允许重新开始。
3. 等实际播放排空后自动打开最多 10 秒的跟读。支持提前提交、重播、慢速、结束。重读只比较同一句的同一处停顿，允许一次追加尝试。无法对齐或评测超时时给回听机会。
4. 结束计费并显示流利度、目标、验收结果、转写与录音对比。学习库沿用句子同步通道，定位到来源视频片段。原始音频在内存中用于回放。长期音频收藏、跨轮掌握判定和 Podcast 属后续版本。

## 系统边界

Chrome AudioWorklet 每 40 ms 产生 640 个单声道 16 kHz PCM16 样本。复述保留静音和原始时间轴，收音和播放互斥。一个 Live WebSocket 对应一轮练习。服务端按阶段验证操作与音频长度，接管 Live 自动断句、试用预算断句和普通告别检测。视频恢复、关闭面板、切换视频或连接失败即释放。普通语聊沿用原协议。

Node 评测服务与 Web 后端通过签名 WebSocket 通信。Azure SDK 使用 en-US、连续识别、韵律和 2000 ms 分句。首次无稿，跟读有稿。Gemini Live 使用手动 activityStart / activityEnd，接话结束和证据就绪后发起第二轮示范。原声从本地 PCM 裁剪，示范生成与回放重叠。语音输出包含 turnComplete 且播放队列清空后才开启下一次录音。

## 评测与验证

详见 [Phase 0 实测](speaking-coach-phase0.md)。首次优先选择有异常信号且有可测间隔的短语内部位置，屏蔽分句边界。按识别时长加权显示 Tubitle 汇总流利度，仅用于本次复述。短语回放前后留约 150 / 200 ms。间隔是词级对齐估计，只对明显变化给出方向性判断。平调在语句级描述，弱读和重音用于示范。按设备复核 30 秒长停顿、弱网断流、用户中止、重复交卷、额度不足、Azure 故障、目标词漏读。验收目标为零提前打断、首次接话可听 P50 ≤ 1.5 秒、P95 ≤ 3 秒，真人数据需单独验证。

## Phase 0 到 Phase 4 实施清单

| 阶段 | 已接入的主路径 | 关键文件 |
|---|---|---|
| Phase 0 可行性 | 49 个短音频请求、9 轮实时推流，完整测量表见 Phase 0 报告 | docs/speaking-coach-phase0.md |
| Phase 1 自由复述 | 字幕页和语聊页启动、视频暂停握手、英语提问、连续 PCM、手动交卷、30 秒到时自动交卷 | extension/src/sidepanel.tsx、voice-panel.tsx、gemini-live-session.ts、coach-audio.ts |
| Phase 2 教学反馈 | Live 手动边界、Azure 同源音频、异常停顿选点、无证据时模仿、先听原声再播示范 | web/src/server/voice/socket.ts、coach.ts、coach-stream.ts、coach-assessment.ts、web/scripts/coach-speech.ts |
| Phase 3 重读 | 10 秒上限、静音辅助结束、重播、慢速、中文解释、有稿评测、按相同词边界比较，仍有明显停顿时追加一次 | web/src/lib/coach-protocol.ts、extension/src/speaking-coach.tsx |
| Phase 4 本地试用 | 汇总分、前后回听、转写、学习库入队、权限与积分、音频释放、评测失败降级、延迟日志与构建回归 | extension/src/voice-panel.tsx、web/src/server/voice/coach.ts、web/tests/coach.test.ts |

### 操作与数据流

- 进入 YouTube 内嵌字幕面板，播放带字幕视频一段时间，点击「复述刚才这段」或「语聊 → 开始复述」。当前支持英语复述，使用现有已登录的本地 Pro 或试用账户。页面展示每分钟 20 积分，沿用每 3 秒扣 1 积分。首次授权后再开启计费。关闭面板和恢复视频都会结束当前会话。
- setup 使用 mode=live、scene=retell。沿用现有 ticket、start 和 audio。每次 WebSocket 只允许一轮。coach.phase 随服务端状态变化，客户端通过 coachAction 发 listen / submit / repeat / slow / explain / again。复述的 activityStart 走预算预留，后续 PCM 直接沿用已预留的轮次，不经过普通聊天的静音和 20 秒截止。积分时钟仍在服务端运行。
- question → retell → response → demo → retry → checking → feedback → done。先播提问，等本地播放队列排空再发 listen。复述期间前端 SpeechGate 只提供音量。两路提交后，Azure 最长收尾 2.4 秒。第一轮 turnComplete 到达后才请求教学。先把目标原声加入播放队列，再接收示范。跟读时 Azure 使用目标短语作为参考，Gemini 根据验收结论口头点评。再次示范或慢速时重置本次重读缓存。
- 选点要求同段相邻词、置信值高于 0.75、估计间隔 220～1600 ms，同时命中保守的词组筛选规则。优先取间隔最大的一处。无可靠异常时示范弱读、重音或语块。跟读核对所有目标词及顺序。间隔缩短至少 150 ms、余量不超过原来的 55%、异常信号消失才确认改善。异常仍明显时再示范一次。阈值属于 MVP 启发式规则。
- Azure 结果缺失时允许用 Live 转写作模仿，隐藏没有依据的分数。无有效发声时提示检查麦克风。WebSocket 故障时停止本轮并展示原有错误提示，重新开始会创建新会话。跟读阶段支持用英语提出简单请求，以识别结果为准，另提供操作按钮。总结页的老师示范保留完整教学短音频。
- 学习库复用 voiceLearningRecord 和 LEARNING_SYNC_ENQUEUE。复述文本、老师回应、目标、评分和验收说明作为该句学习记录同步。录音只保存在内存，离开小结后释放。日志 [coach] selection 和 [coach] scheduled response 用于检查后端选点和客户端预计播出延迟。

### 本地运行

在仓库根目录执行 `npm run build:extension`。在 web 目录使用两个终端分别运行 `pnpm dev:web` 和 `pnpm coach:speech`。已运行的 3100 服务可直接复用。Chrome 扩展程序页面加载或刷新 extension/dist，刷新已有的 YouTube 页面。语音评测服务单独重启后新会话即生效。

本机 WebSocket 路由为 /api/extension/voice/socket，开发站点 127.0.0.1:3100。评测服务只监听 127.0.0.1:18102。服务端读取项目已有的 Gemini Live 和 Azure Speech 设置，Node 评测进程启动时读取 Azure 配置。密钥变更后重启评测进程。内部连接使用时间戳、一次性随机值和 HMAC，默认同一环境复用语音票据签名密钥并隔离签名域。独立部署需两端配置专用 COACH_SECRET，通过 TLS 代理暴露服务端专用 WSS 地址并在 Web 配置 COACH_SPEECH_URL。Cloudflare 环境未配置时进入模仿模式。

### 本地验证与灰度边界

- 真实 Gemini Live + 本地 Node 评测服务 + Azure 合成样本联测。发现固定取词会截出残句，已修正为优先提取 check it out 等完整短语。控制器联测一次交卷到首包 748 ms、重读交卷到反馈首包 1142 ms。
- 通过真实 VoiceSocket 类、隔离 SQLite Pro 账户和正常票据完成 30 秒复述、重读及结算。一次合成样本得到 92 分、improved，隔离账户扣 16 积分。未动真实账户余额。
- 自动回归覆盖保留静音、播放结束后开麦、750 帧单次提交、原声裁剪、字幕窗口、语义边界、重读漏词和改善判定。命令为 extension 下 `npm test`、`npm run typecheck`，web 下 `node --import tsx --test tests/voice.test.ts tests/coach.test.ts` 和 `npm run build`。
- 本版交付本机 Chrome 试用。真人麦克风、真实 YouTube 场景中的声卡回声、生产 Worker 延迟和多用户灰度仍待验证。优先试 5 秒思考停顿、短语内部停顿、重读、主动提前结束、重新播放、切换视频。对听感和误纠音率的结论需要真实学习者样本。
