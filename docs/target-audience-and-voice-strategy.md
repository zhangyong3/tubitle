# Tubitle 目标用户群体与语音双模式产品技术策略

> 状态：已确认（开发阶段基准文档）  
> 核心场景：通过看 YouTube 开口学英文（桌面浏览器插件起步，后续统一后端扩展至 Android / iOS）

---

## 一、目标用户群体分层策略

结合全球数字英语学习市场收入结构、YouTube 渗透率、口语痛点与订阅付费意愿（ARPU），Tubitle 采用**三梯队聚焦策略**，优先获取高客单价、强口语焦虑的桌面 YouTube 用户，避免早期陷入“大流量低付费”的算力成本陷阱。

### 第一梯队：核心利润盘（主攻市场）
**目标地区：日本（JP）、韩国（KR）、台湾（TW）**

* **核心画像**：职场白领、大学生、备考/晋升人群。具备一定英语阅读基础，但在真实口语交流中存在明显的“哑巴英语”与“面对真人外教社恐”痛点。
* **场景契合度**：YouTube 在三地均为国民级内容平台，“看 YouTube 学英文”已有成熟心智；Tubitle 将“被动看字幕”升级为“就着刚看的视频直接开口练”。
* **商业价值**：
  * 订阅付费习惯极佳（韩国教育类 App 付费转化率居全球前列，日本稳居 Duolingo 全球收入前五，台湾信用卡订阅普及）。
  * 对 **$9.9/月 或 $69~$89/年** 的 AI 口语订阅接受度高（显著低于当地 $30~$60/小时的真人外教课）。

### 第二梯队：冷启动种子盘 & 高客单增量盘
**目标人群：海外华人 / 留学生 + 国内翻墙高意愿学习者 + 美国 ESL（非母语移民/留学生）**

* **中文翻墙人群 & 海外华人**：
  * 团队在小红书、B 站、即刻、X/Twitter、V2EX 等中文社区的冷启动获客成本最低。
  * 能稳定访问 YouTube 寻找学习工具的用户天然经过“网络门槛”筛选，多为一线程序员、外企白领、留学党，付费能力显著高于普通泛英语用户。
* **美国 ESL 人群**：
  * 美国是全球语言类 App 第一大收入市场，单用户 LTV 为全球均值的 3~4 倍。
  * 通过英文界面与 SEO / Chrome Web Store 自然流量，承接在美亚裔、西语裔移民及国际留学生的地道口语练习需求。

### 第三梯队：后期扩张盘（现金流跑通后考虑）
**目标地区：巴西、墨西哥、越南、欧洲非英语区（西/法/德/意）**

* 巴西、越南下载潜力大，但需要深度本地化定价（$3~$5/月）与短视频重投放，待标准语音模式成本模型验证且核心市场跑通后再推进。
* 欧洲市场依靠多语言自然流量获取长尾收入。

### 明确不优先投入的市场
* **印度**：英语作为半官方及高等教育语言，用户为“看 YouTube 练日常英语”付费的意愿极低。

---

## 二、语音双模式产品与定价定位

为了同时满足**高毛利日常高频练习**与**高阶发音纠错**两类需求，Tubitle 在同一套 WebSocket 协议下提供**语音双模式（Dual Voice Mode）**：

| 维度 | 标准模式（`standard`，默认） | 实时拟真模式（`live`） |
| :--- | :--- | :--- |
| **技术链路** | 流式 ASR（Deepgram Nova-2 `multi`）→ DeepSeek-V3（SSE 流式）→ 标点断句 → 廉价流式 TTS（Azure Neural Multilingual 24kHz PCM） | Gemini Live 原生端到端多模态语音（`models/gemini-live-1`） |
| **积分费率** | **4 credits / 分钟**（每 15 秒扣 1 积分） | **20 credits / 分钟**（每 3 秒扣 1 积分） |
| **教学侧重点** | 拆解字幕地道表达、引导造句、语法与表达地道度改写（Paraphrasing）、情景对话 | 原生音频理解：发音、重音、连读、语调纠错与极速打断 |
| **适用人群与定位** | 免费体验 & 会员日常主力口语陪练，消除计费焦虑 | Pro 会员高阶精练与发音打磨 |
| **成本特征** | 极低（约为 Live 模式的 1/10 ~ 1/15），支撑 85%+ 订阅毛利 | 较高，按高积分档位消耗 |

---

## 三、桌面浏览器落地技术方案

### 1. 架构复用与协议兼容
* **前后端协议统一**：沿用 `/api/extension/voice/socket` 与现有 `LiveMessage` 消息结构（`setupComplete` / `active` / `serverContent` / `ended`），仅在 `setup` 握手包新增 `mode: 'standard' | 'live'`，并在运行期新增 `{ interrupt: true }` 显式打断指令。
* **零解码音频管线**：
  * 上行：复用 [voice-capture.js](file:///Users/zhangyong/Work/opc_projects/code/tubetitle/extension/public/voice-capture.js) 输出的 `16kHz / Int16 / 40ms` PCM 帧，直通 Deepgram 流式 ASR。
  * 下行：Azure TTS 直接输出 `raw-24khz-16bit-mono-pcm` 流式分片，免去 Cloudflare Workers CPU 解码开销，直接复用客户端 24kHz `AudioBufferSourceNode` 无缝播放队列。

### 2. 面向目标市场的双语/混说选型
由于核心用户（日/韩/台/中）在练习英语时高频出现**母语讲解 + 英文造句（Code-switching）**：
* **ASR**：采用 Deepgram Nova-2 `language=multi`，原生支持英/日/韩/中/西/法/德等多语种自动识别与混说。
* **LLM**：采用 DeepSeek-V3（关闭 thinking 模式，`stream: true`），Prompt 强制纯口语输出（禁止 Markdown、列表、代码块、表情符号），保留 `end_voice_session` 工具调用以支持自然口语挂断。
* **TTS**：采用 Azure Neural Multilingual Voices（如 `en-US-AvaMultilingualNeural`、`en-US-AndrewMultilingualNeural` 等），同一音色即可实现地道美音例句 + 自然日/韩/中文讲解无缝切换。

### 3. 针对英语初学者的交互优化
* **宽容思考停顿**：标准模式下静默判定窗口从 920ms 放宽至 **1400ms**，减少初学者组织语言时被 AI 抢话。
* **按住空格说话（Push-to-Talk，可选）**：在语聊设置中提供按住空格说话选项，避免外放回声误触发，也让初学者可以安心思考、松手即发。
* **显式打断省算力**：用户在 AI 播报期间打断或切换聚焦字幕时，客户端立刻下发 `{ interrupt: true }`，服务端立即 `AbortController.abort()` 中止在途 DeepSeek SSE 与 TTS 请求。
