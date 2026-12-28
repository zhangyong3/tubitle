import type { Locale } from '@/paraglide/runtime.js';

export interface LearnYouTubeLandingCopy {
  metaTitle: string;
  metaDescription: string;
  eyebrow: string;
  h1: string;
  subtitle: string;
  primaryCta: string;
  secondaryCta: string;
  trustNote: string;
  loopEyebrow: string;
  loopTitle: string;
  loopSubtitle: string;
  loopStages: {
    badge: string;
    title: string;
    description: string;
    bullets: string[];
  }[];
  routineEyebrow: string;
  routineTitle: string;
  routineSubtitle: string;
  routines: {
    level: string;
    duration: string;
    goal: string;
    steps: string[];
  }[];
  channelsEyebrow: string;
  channelsTitle: string;
  channelsSubtitle: string;
  channels: {
    category: string;
    level: string;
    examples: string;
    tip: string;
  }[];
  faqEyebrow: string;
  faqTitle: string;
  faqs: {
    q: string;
    a: string;
  }[];
  finalTitle: string;
  finalSubtitle: string;
  relatedLabel: string;
  relatedLinks: {
    subtitles: string;
    speaking: string;
    dictionary: string;
    compareLr: string;
  };
}

const en: LearnYouTubeLandingCopy = {
  metaTitle: 'How to Learn English with YouTube Videos — Input, Speaking & Anki Loop',
  metaDescription:
    'Turn your daily YouTube watching into real English fluency. Learn the 3-step Input → Output → Retention method with bilingual subtitles, AI voice practice, offline dictionaries, and Anki export.',
  eyebrow: 'YouTube English Learning System · Chrome Extension',
  h1: 'Learn English with YouTube Videos You Already Love.',
  subtitle:
    'Most learners watch hundreds of hours on YouTube and still freeze when speaking. Tubitle connects bilingual subtitles, AI speaking practice, Anki export, and review podcasts into one daily loop.',
  primaryCta: 'Add Tubitle to Chrome — Free',
  secondaryCta: 'Explore Dual Subtitles',
  trustNote:
    'Free dual subtitles, offline MDict / MDX dictionary & flashcard review · Works right on YouTube · 7-day Pro trial',
  loopEyebrow: 'The Input → Output → Retention Method',
  loopTitle: 'Why watching alone fails — and how to close the loop',
  loopSubtitle:
    'Comprehensible input is only step one. Real fluency happens when you understand naturally, speak immediately in context, and review what mattered.',
  loopStages: [
    {
      badge: 'Stage 01 · Input',
      title: 'Understand real native speed without pausing every 5 seconds',
      description:
        'Use clean bilingual subtitles, switch to original-only or turn captions off for blind listening, and double-click any word for instant definitions (including local offline MDict / MDX dictionaries).',
      bullets: [
        'Dual subtitles in both video overlay and synchronized transcript',
        'AI sentence breakdown for slang, phrasal verbs, and nuance',
        'Zero tab switching for dictionary definitions',
      ],
    },
    {
      badge: 'Stage 02 · Output',
      title: 'Shadow lines and talk about the video with an AI tutor',
      description:
        'Right after a clip, open the side panel and discuss the topic out loud. Because the AI watched the same transcript, you never run out of things to say.',
      bullets: [
        'Standard voice mode for daily sentence-building & bilingual drills',
        'Pro Live mode for low-latency native voice conversation & natural phrasing feedback',
        'Focus on a single tricky sentence or discuss the whole video',
      ],
    },
    {
      badge: 'Stage 03 · Retention',
      title: 'Turn saved sentences into Anki decks and review podcasts',
      description:
        'Instead of losing great expressions once you close the tab, turn your saved lines into spaced-repetition flashcards or a personal audio podcast for your commute.',
      bullets: [
        '1-click Anki (.tsv) export with context and timestamps',
        'Auto-generated personal review podcasts from your library',
        'Choice, listening, cloze, and flashcard practice modes',
      ],
    },
  ],
  routineEyebrow: 'Daily 15-minute playbooks',
  routineTitle: 'Pick a YouTube study routine for your CEFR level',
  routineSubtitle:
    'You do not need 2 hours a day. Follow a focused 15-minute loop with videos you genuinely care about.',
  routines: [
    {
      level: 'Beginner (A1–A2)',
      duration: '15 min / day',
      goal: 'Build core vocabulary & listening confidence',
      steps: [
        'Pick a 5-minute vlog or explainer with clear speech and turn on Dual Subtitles.',
        'Double-click 5–8 new words and save the full sentence (never isolated words).',
        'Spend 3 minutes in Standard AI Voice mode retelling the video in simple sentences.',
      ],
    },
    {
      level: 'Intermediate (B1–B2)',
      duration: '20 min / day',
      goal: 'Break the passive-understanding plateau',
      steps: [
        'Watch a 10-minute podcast or tech review in Original Only mode (or turn captions off for a blind-listening pass).',
        'Use AI sentence analysis on 3 natural idioms or phrasal verbs you want to reuse.',
        'Spend 5 minutes debating the video with your AI tutor, then export saved lines to Anki.',
      ],
    },
    {
      level: 'Advanced (C1–C2)',
      duration: '20 min / day',
      goal: 'Polish nuance, fluency & natural delivery',
      steps: [
        'Watch interviews, documentaries, or comedy clips in English-only mode.',
        'Shadow key segments and use Pro Live voice mode for fast-paced conversation and phrasing refinement.',
        'Generate a weekly review podcast from your collected expressions.',
      ],
    },
  ],
  channelsEyebrow: 'What to watch',
  channelsTitle: 'Best YouTube formats for learning real English',
  channelsSubtitle:
    'Skip textbook dialogues. Tubitle works on every channel you already subscribe to.',
  channels: [
    {
      category: 'Conversational Podcasts',
      level: 'B1–C1',
      examples: 'Interviews, storytelling & everyday banter',
      tip: 'Best for learning filler words, natural pacing, and how natives change topics.',
    },
    {
      category: 'Documentaries & Explainers',
      level: 'A2–B2',
      examples: 'BBC Earth, TED-Ed, Kurzgesagt, science & history',
      tip: 'Clear articulation and rich structured vocabulary — ideal for shadowing.',
    },
    {
      category: 'Daily Vlogs & Tech Reviews',
      level: 'A2–C1',
      examples: 'Lifestyle, cooking, coding, design & product reviews',
      tip: 'High-frequency everyday expressions you will actually use in real conversations.',
    },
  ],
  faqEyebrow: 'FAQ',
  faqTitle: 'Questions about learning English with YouTube',
  faqs: [
    {
      q: 'Can I really become fluent by learning English with YouTube?',
      a: 'Yes — if you pair input with output and review. Watching passively builds listening recognition, while adding sentence breakdowns, AI speaking practice, and spaced repetition turns passive vocabulary into active fluency.',
    },
    {
      q: 'How do I export YouTube subtitles and vocabulary to Anki?',
      a: 'With the Tubitle Chrome extension, save any subtitle line while watching and export your deck as Anki-ready .tsv in one click, complete with original context and YouTube timestamps.',
    },
    {
      q: 'How much does Tubitle cost?',
      a: 'Core features — basic bilingual subtitles, offline MDict / MDX dictionary lookup, and built-in flashcard review — are free. Signed-in Free accounts can also use Standard voice mode within its limits. Early Bird Pro costs US$6.90/month or US$59/year and includes credits for AI features and Anki (.tsv) export; Live voice mode is available with Pro or the trial. After signing up, eligible users can claim a 7-day Pro free trial without a credit card.',
    },
    {
      q: 'Does Tubitle work for Japanese, Korean, or other languages too?',
      a: 'Yes. While many learners use Tubitle for English, it supports 100+ YouTube caption languages including Japanese, Korean, Chinese, Spanish, French, and German.',
    },
  ],
  finalTitle: 'Turn your next YouTube video into real English progress',
  finalSubtitle:
    'Install free in seconds — keep your favorite channels and finally bridge the gap from watching to speaking.',
  relatedLabel: 'Keep exploring Tubitle',
  relatedLinks: {
    subtitles: 'YouTube Dual Subtitles',
    speaking: 'YouTube AI Speaking Tutor',
    dictionary: 'Offline MDict / MDX Dictionary Guide',
    compareLr: 'Tubitle vs Language Reactor',
  },
};

const zh: LearnYouTubeLandingCopy = {
  metaTitle: '如何用 YouTube 视频高效学英语 — 双语字幕、AI 口语与 Anki 复习闭环',
  metaDescription:
    '告别“刷了几百小时 YouTube 还是开不了口”。用 Tubitle 的输入 → 输出 → 留存三步闭环：双语字幕看懂、AI 语聊立刻开口、Anki 与复习播客长期记住。',
  eyebrow: 'YouTube 英语学习系统 · Chrome 插件',
  h1: '用你真正爱看的 YouTube 视频，把英语从“听得懂”练到“说得出”',
  subtitle:
    '绝大多数人看 YouTube 学英语只停留在被动输入。Tubitle 把双语字幕、离线词典、AI 逐句精解、实时 AI 语音陪练和 Anki / 播客复习串成一个每天 15 分钟的高效闭环。',
  primaryCta: '免费安装 Chrome 插件',
  secondaryCta: '了解 YouTube 双语字幕',
  trustNote: '直接在 YouTube 页面使用 · 基础双语字幕、离线词典与站内闪卡免费 · 7 天 Pro 免绑卡试用',
  loopEyebrow: '输入 → 输出 → 留存三步法',
  loopTitle: '为什么“只看不说”进步慢？用闭环彻底解决',
  loopSubtitle:
    '可理解输入只是第一步；看懂之后立刻在真实语境里开口说、再通过间隔复习沉淀，才是英语真正起飞的关键。',
  loopStages: [
    {
      badge: '第一步 · 高效输入',
      title: '不打断观看节奏，真正听懂母语者原速表达',
      description:
        '使用清爽双语字幕、一键切换「仅原文」或「关闭字幕」练盲听，并配合双击秒查词（免费支持本地 MDict / MDX 离线词典），告别频繁暂停和切标签页。',
      bullets: [
        '视频内悬浮字幕 + 侧边栏同步时间轴，点哪句跳哪句',
        '一键 AI 拆解俚语、动词短语与语气潜台词',
        '无需切页，双击即看权威词典释义',
      ],
    },
    {
      badge: '第二步 · 语境输出',
      title: '围绕刚看的视频直接和 AI 语音对话，再也不尬聊',
      description:
        '看完或看到一半，直接在侧边栏开启语音陪练。AI 刚和你一起看完同一份字幕，主动围绕视频观点和地道表达向你提问。',
      bullets: [
        '标准语聊模式：日常高频练造句，支持中英混说自然过渡',
        'Live 实时语聊（Pro）：低延迟原生语音对话与地道表达润色',
        '可聚焦单句反复练，也可就整片主题自由展开讨论',
      ],
    },
    {
      badge: '第三步 · 长期留存',
      title: '把收藏好句变成 Anki 卡片与通勤复习播客',
      description:
        '不让好表达随着关掉标签页一起蒸发：一键导出带视频时间戳的 Anki 卡组，或把本周收藏自动合成专属复习播客。',
      bullets: [
        '一键导出 Anki (.tsv)，自带原句语境与视频跳转链接',
        '基于个人学习库自动生成通勤复习播客',
        '内置闪卡、选择、听写、完形填空多种练习模式',
      ],
    },
  ],
  routineEyebrow: '每天 15 分钟可执行方案',
  routineTitle: '按你的 CEFR 水平，选一套 YouTube 每日学习节奏',
  routineSubtitle: '不需要每天硬啃两小时教材，选你真正感兴趣的频道，每天 15–20 分钟就能持续坚持。',
  routines: [
    {
      level: '初级 (A1–A2)',
      duration: '15 分钟 / 天',
      goal: '建立核心高频词汇与基础听力信心',
      steps: [
        '选一条 5 分钟左右语速清晰的生活 Vlog 或科普视频，开启「双语对照」。',
        '双击查 5–8 个高频生词，并整句收藏（不要孤立背单词）。',
        '用标准 AI 语聊花 3 分钟，用简单句复述视频内容，卡壳时可直接中英混说。',
      ],
    },
    {
      level: '中级 (B1–B2)',
      duration: '20 分钟 / 天',
      goal: '突破“听个大概但说不出来”的平台期',
      steps: [
        '选一条 10 分钟播客或科技评测，切换到「仅原文」或先「关闭字幕」练一轮盲听。',
        '挑 3 句最想学会的地道短语做 AI 逐句精解。',
        '用 AI 语聊花 5 分钟围绕视频观点辩论或造句，最后导出收藏到 Anki。',
      ],
    },
    {
      level: '进阶 (C1–C2)',
      duration: '20 分钟 / 天',
      goal: '打磨口语流畅度、语境表达与思辨输出',
      steps: [
        '用「纯原文模式」看访谈、纪录片或脱口秀片段。',
        '针对核心片段做 Shadowing 跟读，开启 Pro Live 模式进行低延迟实战对话与地道表达打磨。',
        '每周将收藏的高阶表达合成一期个人复习播客，通勤反复磨耳朵。',
      ],
    },
  ],
  channelsEyebrow: '看什么最有效',
  channelsTitle: '最适合学地道英语的 3 类 YouTube 视频',
  channelsSubtitle: '扔掉枯燥的课本对话，把你原本就要刷的频道变成英语私教课。',
  channels: [
    {
      category: '访谈与聊天播客',
      level: 'B1–C1',
      examples: '人物深访、故事分享、日常对谈',
      tip: '最适合学习真实口语中的连接词、自然停顿与话题切换。',
    },
    {
      category: '纪录片与知识科普',
      level: 'A2–B2',
      examples: 'BBC Earth、TED-Ed、Kurzgesagt 等',
      tip: '吐字清晰、逻辑严密、表达高级，非常适合跟读（Shadowing）。',
    },
    {
      category: '生活 Vlog 与科技评测',
      level: 'A2–C1',
      examples: '日常记录、做饭、编程、设计与数码评测',
      tip: '高频生活词汇密度极高，学完立刻能在真实聊天中用出来。',
    },
  ],
  faqEyebrow: '常见问题',
  faqTitle: '关于用 YouTube 学英语的常见疑问',
  faqs: [
    {
      q: '只靠刷 YouTube 真的能练好英语吗？',
      a: '关键在于是否打通“输入 → 输出 → 留存”。光看视频只能提升被动听力；加上逐句拆解、围绕视频立刻和 AI 开口对话以及 Anki/播客间隔复习，才能把看懂的表达真正转化为自己的口语能力。',
    },
    {
      q: '怎么把 YouTube 字幕和生词导出到 Anki？',
      a: '安装 Tubitle 插件后，看视频时一键收藏字幕即可导出 Anki 专用的 .tsv 文件，自动附带原句语境与视频时间戳跳转链接。',
    },
    {
      q: 'Tubitle 的收费模式是什么？',
      a: '基础双语字幕、本地离线 MDict / MDX 词典、同步文稿与 Anki 导出均可免费使用。登录免费账号后可在额度内使用标准语音模式。Pro 会员早鸟价 US$6.90/月或 US$59/年，可使用积分体验 AI 功能；Live 模式面向 Pro 与试用会员。注册后符合条件的新用户可领取 7 天免绑卡 Pro 免费试用。',
    },
    {
      q: '除了英语，还支持用 YouTube 学日语、韩语等其他语种吗？',
      a: '完全支持。Tubitle 兼容 YouTube 支持的 100+ 语种字幕，包括英语、日语、韩语、中文、西班牙语、法语、德语等。',
    },
  ],
  finalTitle: '从下一条 YouTube 视频开始，真正把英语说出口',
  finalSubtitle: '10 秒免费安装，保留你喜欢的频道，打通看视频到流利开口的最后一公里。',
  relatedLabel: '继续探索 Tubitle',
  relatedLinks: {
    subtitles: 'YouTube 双语字幕插件',
    speaking: 'YouTube AI 语音口语陪练',
    dictionary: '离线 MDict / MDX 词典指南',
    compareLr: 'Tubitle vs Language Reactor 对比',
  },
};

const zhTW: LearnYouTubeLandingCopy = {
  metaTitle: '如何用 YouTube 影片高效學英文 — 雙語字幕、AI 口說與 Anki 複習閉環',
  metaDescription: '告別「看了幾百小時 YouTube 還是開不了口」。用 Tubitle 的輸入 → 輸出 → 留存三步閉環：雙語字幕看懂、AI 語聊立刻開口、Anki 與複習播客長期記住。',
  eyebrow: 'YouTube 英文學習系統 · Chrome 外掛',
  h1: '用你真正愛看的 YouTube 影片，把英文從「聽得懂」練到「說得出」',
  subtitle: '許多學習者看了數百小時 YouTube，真正開口時卻說不出來。Tubitle 將雙語字幕、離線詞典、AI 逐句解析、AI 語音陪練、Anki 與複習 Podcast 串成每日學習循環。',
  primaryCta: '免費安裝 Chrome 外掛',
  secondaryCta: '了解 YouTube 雙語字幕',
  trustNote: '直接在 YouTube 上使用 · 基礎雙語字幕、離線詞典與站內閃卡免費 · 7 天 Pro 免綁卡試用',
  loopEyebrow: '輸入 → 輸出 → 長期記憶',
  loopTitle: '為什麼只看不說，英文進步有限？',
  loopSubtitle: '可理解的輸入只是第一步。看懂後立即在真實語境中開口練習，再透過間隔複習，才能將被動理解轉化為實際語言能力。',
  loopStages: [
    {
      badge: '第一步 · 有效輸入',
      title: '不頻繁暫停，也能逐漸聽懂母語人士的自然語速',
      description: '使用清爽的雙語字幕，切換「僅原文」或「關閉字幕」練習盲聽，並透過雙擊單字即時查字（免費支援本機離線 MDict / MDX 詞典），不必不斷切換分頁。',
      bullets: [
        '影片內疊加字幕與側邊欄同步逐字稿',
        '一鍵 AI 解析俚語、片語動詞與語氣含義',
        '無須切換分頁，雙擊即可查閱詞典釋義',
      ],
    },
    {
      badge: '第二步 · 語境輸出',
      title: '跟讀影片台詞，直接與 AI 討論影片內容',
      description: '看完片段後，在側邊欄開啟語音陪練，說出自己的想法。AI 可參考同一份字幕，依影片主題引導你開口。',
      bullets: [
        '標準語音模式：日常高頻練造句，支援中英混說自然過渡',
        'Pro Live 即時語聊：低延遲原生語音對話與道地表達潤飾',
        '可以專注於單句，也可以討論整部影片',
      ],
    },
    {
      badge: '第三步 · 長期記憶',
      title: '將收藏的句子變成 Anki 卡片與複習 Podcast',
      description: '不讓好用的表達隨著關閉分頁而消失：將收藏的句子轉為間隔複習卡片，或製作通勤時能收聽的個人複習 Podcast。',
      bullets: [
        '一鍵匯出 Anki (.tsv)，保留原句語境與影片時間戳記',
        '根據個人學習庫生成專屬複習 Podcast',
        '內建選擇題、聽力、填空與單字卡等練習模式',
      ],
    },
  ],
  routineEyebrow: '每天 15 至 20 分鐘的學習計畫',
  routineTitle: '依照你的 CEFR 程度選擇 YouTube 英文學習習慣',
  routineSubtitle: '不必每天讀兩小時的教科書。選擇自己真正喜愛的影片，每天專注練習 15 至 20 分鐘。',
  routines: [
    {
      level: '初級 (A1–A2)',
      duration: '每天 15 分鐘',
      goal: '建立核心字彙與聽力信心',
      steps: [
        '挑選一部約 5 分鐘、發音清楚的生活 Vlog 或知識解說影片，開啟雙語字幕。',
        '雙擊查閱 5 至 8 個新單字，並收藏完整句子，而非單獨背單字。',
        '使用標準 AI 語音模式花 3 分鐘，以簡單句子轉述影片內容。',
      ],
    },
    {
      level: '中級 (B1–B2)',
      duration: '每天 20 分鐘',
      goal: '突破聽得懂卻說不出的瓶頸',
      steps: [
        '觀看約 10 分鐘的 Podcast 或科技評測影片，切換到「僅原文」或關閉字幕先盲聽一次。',
        '挑選 3 個想再次使用的道地慣用語或片語動詞，進行 AI 句子解析。',
        '花 5 分鐘與 AI 討論影片觀點，最後將收藏的句子匯出至 Anki。',
      ],
    },
    {
      level: '進階 (C1–C2)',
      duration: '每天 20 分鐘',
      goal: '精進流暢度、語氣與道地表達',
      steps: [
        '使用僅原文字幕觀看訪談、紀錄片或喜劇片段。',
        '針對重點片段進行 Shadowing 跟讀，使用 Pro Live 模式進行低延遲即時對話與表達潤飾。',
        '每週將收藏的進階表達生成個人複習 Podcast。',
      ],
    },
  ],
  channelsEyebrow: '推薦觀看內容',
  channelsTitle: '適合學習真實英文的三類 YouTube 影片',
  channelsSubtitle: '不必侷限於教科書對話，將你原本就訂閱的頻道變成英文課堂。',
  channels: [
    {
      category: '訪談與聊天 Podcast',
      level: 'B1–C1',
      examples: '人物訪談、故事分享、日常對話',
      tip: '適合學習真實對話中的填充詞、自然節奏與話題轉換。',
    },
    {
      category: '紀錄片與知識解說',
      level: 'A2–B2',
      examples: 'BBC Earth、TED-Ed、Kurzgesagt、科學與歷史',
      tip: '發音清晰、字彙有系統，非常適合跟讀練習。',
    },
    {
      category: '生活 Vlog 與科技評測',
      level: 'A2–C1',
      examples: '日常生活、料理、程式設計、設計與產品評測',
      tip: '學習實際聊天時能立即使用的高頻生活表達。',
    },
  ],
  faqEyebrow: '常見問題',
  faqTitle: '關於用 YouTube 學英文的常見問題',
  faqs: [
    {
      q: '用 YouTube 學英文真的可以說得更流利嗎？',
      a: '可以，關鍵是將輸入、輸出與複習結合。觀看影片有助於提升聽力理解，再透過 AI 逐句解析、口說練習及間隔複習，將被動字彙轉化成能自然使用的表達。',
    },
    {
      q: '如何將 YouTube 字幕與單字匯出到 Anki？',
      a: '使用 Tubitle Chrome 外掛觀看影片時收藏字幕，即可一鍵匯出 Anki 專用的 .tsv 檔案，並保留原句語境與 YouTube 影片時間戳記。',
    },
    {
      q: 'Tubitle 如何收費？',
      a: '基礎雙語字幕、本機離線 MDict / MDX 詞典與 Anki 匯出均免費。登入免費帳號即可在額度內使用標準 AI 語音模式。Pro 早鳥價為每月 US$6.90 或每年 US$59，可使用點數體驗 AI 功能；Live 模式提供給 Pro 與試用會員。註冊後可領取 7 天 Pro 免綁卡免費試用。',
    },
    {
      q: '除了英文，也支援日文、韓文等其他語言嗎？',
      a: '是的。除了英文，Tubitle 也支援 YouTube 提供的 100 多種字幕語言，包括日文、韓文、中文、西班牙文、法文及德文。',
    },
  ],
  finalTitle: '從下一部 YouTube 影片開始，真正用英文開口表達',
  finalSubtitle: '免費快速安裝，保留你喜愛的頻道，讓聽懂英文與說出英文連成完整的學習循環。',
  relatedLabel: '繼續探索 Tubitle',
  relatedLinks: {
    subtitles: 'YouTube 雙語字幕外掛',
    speaking: 'YouTube AI 語音口說陪練',
    dictionary: '離線 MDict / MDX 詞典指南',
    compareLr: 'Tubitle vs Language Reactor 比較',
  },
};

const ja: LearnYouTubeLandingCopy = {
  metaTitle: 'YouTube 動画で英語を効率よく学ぶ方法 — 字幕・AI 英会話・Anki 復習ループ',
  metaDescription: '「見るだけ」で終わらせない YouTube 英語学習。バイリンガル字幕・AI 英会話チューター・オフライン辞書・Anki 出力で、インプットからアウトプットまで完結。',
  eyebrow: 'YouTube 英語学習システム · Chrome 拡張機能',
  h1: '好きな YouTube 動画で、「わかる英語」を「話せる英語」へ。',
  subtitle: 'YouTube を何百時間見ても、いざ話すと言葉が出てこない。Tubitle はバイリンガル字幕、AI 英会話、Anki 出力、復習ポッドキャストを毎日の学習サイクルにつなげます。',
  primaryCta: 'Chrome に無料で追加',
  secondaryCta: 'YouTube バイリンガル字幕を見る',
  trustNote: '基本バイリンガル字幕・オフライン MDict / MDX 辞書・フラッシュカード復習は無料 · YouTube 上で使える · 7 日間の Pro 体験',
  loopEyebrow: 'インプット → アウトプット → 定着',
  loopTitle: '見るだけでは伸びにくい理由と、学習を定着させる方法',
  loopSubtitle: '理解できるインプットは最初の一歩です。自然に理解し、その場で話し、重要な表現を復習することで、使える英語が身につきます。',
  loopStages: [
    {
      badge: 'ステップ 01 · インプット',
      title: '何度も一時停止せず、ネイティブの自然なスピードに慣れる',
      description: '見やすいバイリンガル字幕を使い、原文のみや字幕オフに切り替えてリスニング練習。単語をダブルクリックすると、ローカルのオフライン MDict / MDX 辞書も含め、すぐに意味を調べられます。',
      bullets: [
        '動画内と同期トランスクリプトの両方で二重字幕を表示',
        'スラング・句動詞・ニュアンスを AI が文ごとに解説',
        '別のタブを開かずに辞書検索',
      ],
    },
    {
      badge: 'ステップ 02 · アウトプット',
      title: 'セリフをシャドーイングし、動画について AI と話す',
      description: '動画を見た直後にサイドパネルを開き、内容について声に出して話しましょう。AI は同じ字幕を参照しているため、話題に困りません。',
      bullets: [
        '標準音声モードで日常表現やフレーズ作りを気軽に練習',
        'Pro・体験版の Live モードで低遅延のリアルタイム音声対話＆自然な言い換え提案',
        '難しい一文に集中することも、動画全体について話すことも可能',
      ],
    },
    {
      badge: 'ステップ 03 · 定着',
      title: '保存した文を Anki カードや復習ポッドキャストに',
      description: 'タブを閉じても覚えたい表現を忘れないように、保存した文を間隔反復用のカードにしたり、通勤中に聴ける自分専用のポッドキャストにしたりできます。',
      bullets: [
        '文脈と再生時刻付きで Anki (.tsv) にワンクリック出力',
        '学習ライブラリから自分専用の復習ポッドキャストを生成',
        '選択問題・リスニング・穴埋め・フラッシュカードで練習',
      ],
    },
  ],
  routineEyebrow: '毎日 15〜20 分の学習プラン',
  routineTitle: 'CEFR レベル別の YouTube 英語学習ルーティン',
  routineSubtitle: '毎日 2 時間も必要ありません。自分の好きな動画で 15〜20 分の学習を習慣にしましょう。',
  routines: [
    {
      level: '初級 (A1–A2)',
      duration: '1 日 15 分',
      goal: '基本語彙を増やし、リスニングに自信をつける',
      steps: [
        '発音が明瞭な 5 分程度の Vlog や解説動画を選び、二重字幕をオンにする。',
        '新しい単語を 5〜8 個ダブルクリックし、単語だけでなく文ごと保存する。',
        '標準 AI 音声モードで 3 分間、動画の内容を簡単な英文で説明する。',
      ],
    },
    {
      level: '中級 (B1–B2)',
      duration: '1 日 20 分',
      goal: '聞いてわかるのに話せない状態を抜け出す',
      steps: [
        '10 分程度のポッドキャストや製品レビューを原文のみ、または字幕オフで視聴する。',
        '使ってみたい自然なイディオムや句動詞を 3 つ、AI 文解説で確認する。',
        'AI と 5 分間動画について話し、保存した文を Anki に出力する。',
      ],
    },
    {
      level: '上級 (C1–C2)',
      duration: '1 日 20 分',
      goal: 'ニュアンス、流暢さ、自然な表現力を磨く',
      steps: [
        'インタビュー、ドキュメンタリー、お笑い動画を英語字幕のみで見る。',
        '重要な箇所をシャドーイングし、Pro Live モードで強勢・連結・イントネーションを練習する。',
        '保存した表現から週ごとの復習ポッドキャストを作る。',
      ],
    },
  ],
  channelsEyebrow: 'おすすめの動画',
  channelsTitle: '自然な英語を学ぶのにおすすめの YouTube 動画',
  channelsSubtitle: '教科書の会話より、普段から登録している好きなチャンネルで学びましょう。',
  channels: [
    {
      category: '会話形式のポッドキャスト',
      level: 'B1–C1',
      examples: 'インタビュー、エピソード、日常会話',
      tip: 'つなぎ言葉や自然な間、話題の移り変わりを学ぶのに最適。',
    },
    {
      category: 'ドキュメンタリー・解説動画',
      level: 'A2–B2',
      examples: 'BBC Earth、TED-Ed、Kurzgesagt、科学・歴史',
      tip: '明瞭な発音と体系的な語彙が豊富で、シャドーイングにぴったり。',
    },
    {
      category: '日常 Vlog・製品レビュー',
      level: 'A2–C1',
      examples: '暮らし、料理、プログラミング、デザイン、製品レビュー',
      tip: '実際の会話ですぐに使える頻出表現を学べます。',
    },
  ],
  faqEyebrow: 'よくある質問',
  faqTitle: 'YouTube で英語を学ぶ際のよくある質問',
  faqs: [
    {
      q: 'YouTube で学ぶだけで英語を話せるようになりますか？',
      a: 'インプットにアウトプットと復習を組み合わせることが大切です。動画視聴で聞き取れる表現を増やし、AI の文解説・英会話練習・間隔反復で実際に使える語彙へと変えていきましょう。',
    },
    {
      q: 'YouTube の字幕や単語を Anki に出力するには？',
      a: 'Tubitle の Chrome 拡張機能で視聴中に字幕を保存し、原文の文脈と YouTube の再生時刻を含む Anki 用 .tsv ファイルをワンクリックで出力できます。',
    },
    {
      q: 'Tubitle の料金はいくらですか？',
      a: '基本バイリンガル字幕、オフライン MDict / MDX 辞書、Anki 出力は無料です。ログインした無料アカウントでも標準音声モードを制限付きで利用できます。Pro の早期割引価格は月額 US$6.90 または年額 US$59。クレジットで AI 機能を利用でき、Live モードは Pro または体験版で利用できます。登録後、カード不要で 7 日間の Pro 無料体験を申し込めます。',
    },
    {
      q: '日本語や韓国語など、英語以外の学習にも使えますか？',
      a: 'はい。英語に限らず、日本語、韓国語、中国語、スペイン語、フランス語、ドイツ語など、YouTube の 100 以上の字幕言語に対応しています。',
    },
  ],
  finalTitle: '次の YouTube 動画から、本当に使える英語を身につけよう',
  finalSubtitle: '無料で簡単にインストール。好きな動画をそのまま使い、聞くだけの学習から話せる英語へ。',
  relatedLabel: '関連ガイド・ツール',
  relatedLinks: {
    subtitles: 'YouTube バイリンガル字幕',
    speaking: 'YouTube AI 英会話チューター',
    dictionary: 'オフライン MDict / MDX 辞書ガイド',
    compareLr: 'Tubitle vs Language Reactor 比較',
  },
};

const ko: LearnYouTubeLandingCopy = {
  metaTitle: '유튜브 영상으로 영어 공부하는 법 — 이중 자막·AI 회화·Anki 복습 루프',
  metaDescription: '유튜브를 수백 시간 봐도 말이 안 트인다면? 이중 자막, 오프라인 사전, AI 스피킹 튜터, Anki 내보내기로 입력·출력·복습 루프를 완성하세요.',
  eyebrow: 'YouTube 영어 학습 시스템 · Chrome 확장 프로그램',
  h1: '좋아하는 유튜브 영상으로 듣기부터 말하기까지 한 번에.',
  subtitle: '유튜브를 수백 시간 시청해도 막상 영어로 말하려면 막히는 경우가 많습니다. Tubitle은 이중 자막, AI 스피킹, Anki 내보내기, 복습 팟캐스트를 매일의 학습 루프로 연결합니다.',
  primaryCta: 'Chrome에 무료로 추가',
  secondaryCta: '유튜브 이중 자막 보기',
  trustNote: '기본 이중 자막·오프라인 MDict / MDX 사전·플래시카드 복습 무료 · 유튜브에서 바로 사용 · 7일 Pro 체험',
  loopEyebrow: '입력 → 출력 → 기억',
  loopTitle: '보기만 해서는 늘기 어려운 이유와 학습 루프 완성법',
  loopSubtitle: '이해할 수 있는 입력은 첫 단계입니다. 자연스러운 표현을 이해하고 맥락 속에서 직접 말한 뒤 복습해야 실제로 쓸 수 있는 영어가 됩니다.',
  loopStages: [
    {
      badge: '1단계 · 입력',
      title: '자꾸 멈추지 않고 원어민의 자연스러운 속도에 익숙해지기',
      description: '깔끔한 이중 자막을 사용하거나 원문만 보기·자막 끄기로 듣기를 연습하세요. 단어를 더블클릭하면 로컬 오프라인 MDict / MDX 사전까지 바로 조회할 수 있습니다.',
      bullets: [
        '영상과 동기화된 스크립트 모두에 이중 자막 표시',
        '속어·구동사·뉘앙스를 AI 문장 분석으로 이해',
        '탭을 바꾸지 않고 사전 검색',
      ],
    },
    {
      badge: '2단계 · 출력',
      title: '문장을 섀도잉하고 영상에 대해 AI 튜터와 말하기',
      description: '영상을 본 직후 사이드 패널을 열어 내용을 소리 내어 이야기해 보세요. AI도 같은 자막을 참고하므로 대화 주제를 찾을 필요가 없습니다.',
      bullets: [
        '표준 음성 모드로 일상 표현과 문장 말하기를 가볍게 연습',
        'Pro 및 체험판 Live 모드로 저지연 실시간 음성 대화 및 원어민 표현 다듬기',
        '어려운 한 문장에 집중하거나 영상 전체 주제에 대해 대화',
      ],
    },
    {
      badge: '3단계 · 기억',
      title: '저장한 문장으로 Anki 카드와 복습 팟캐스트 만들기',
      description: '탭을 닫아도 좋은 표현을 잊지 않도록 저장한 문장을 간격 반복 학습용 카드나 출퇴근길에 들을 개인 팟캐스트로 만드세요.',
      bullets: [
        '맥락과 재생 시각이 포함된 Anki(.tsv) 원클릭 내보내기',
        '학습 라이브러리에서 나만의 복습 팟캐스트 생성',
        '객관식·듣기·빈칸 채우기·플래시카드 연습',
      ],
    },
  ],
  routineEyebrow: '하루 15~20분 학습 계획',
  routineTitle: 'CEFR 수준에 맞는 유튜브 영어 학습 루틴',
  routineSubtitle: '하루 두 시간씩 공부할 필요는 없습니다. 좋아하는 영상을 골라 매일 15~20분씩 집중해 보세요.',
  routines: [
    {
      level: '초급 (A1–A2)',
      duration: '하루 15분',
      goal: '기초 어휘와 듣기 자신감 쌓기',
      steps: [
        '발음이 명확한 5분 내외의 브이로그나 설명 영상을 골라 이중 자막을 켭니다.',
        '새 단어 5~8개를 더블클릭하고, 단어만이 아닌 문장 전체를 저장합니다.',
        '표준 AI 음성 모드로 3분 동안 영상 내용을 간단한 문장으로 다시 말해 봅니다.',
      ],
    },
    {
      level: '중급 (B1–B2)',
      duration: '하루 20분',
      goal: '듣고 이해하지만 말하기 어려운 정체기 극복',
      steps: [
        '10분 정도의 팟캐스트나 제품 리뷰를 원문 자막만 보거나 자막 없이 듣습니다.',
        '다시 쓰고 싶은 자연스러운 관용구나 구동사 3개를 AI 문장 분석으로 확인합니다.',
        'AI 튜터와 5분 동안 영상에 대해 이야기한 뒤 저장한 문장을 Anki로 내보냅니다.',
      ],
    },
    {
      level: '고급 (C1–C2)',
      duration: '하루 20분',
      goal: '유창성·뉘앙스·자연스러운 말하기 다듬기',
      steps: [
        '인터뷰, 다큐멘터리, 코미디 영상을 영어 자막만으로 시청합니다.',
        '핵심 구간을 섀도잉하고 Pro Live 모드로 자연스러운 실시간 대화와 표현 다듬기를 연습합니다.',
        '모은 표현으로 매주 개인 복습 팟캐스트를 생성합니다.',
      ],
    },
  ],
  channelsEyebrow: '추천 시청 콘텐츠',
  channelsTitle: '실제 영어를 배우기 좋은 유튜브 영상 유형',
  channelsSubtitle: '교과서 속 대화 대신 이미 구독하는 좋아하는 채널을 학습에 활용하세요.',
  channels: [
    {
      category: '대화형 팟캐스트',
      level: 'B1–C1',
      examples: '인터뷰, 이야기, 일상 대화',
      tip: '연결 표현과 자연스러운 말의 속도, 화제 전환을 배우기 좋습니다.',
    },
    {
      category: '다큐멘터리 및 설명 영상',
      level: 'A2–B2',
      examples: 'BBC Earth, TED-Ed, Kurzgesagt, 과학·역사',
      tip: '발음이 명확하고 체계적인 어휘가 많아 섀도잉에 적합합니다.',
    },
    {
      category: '일상 브이로그 및 제품 리뷰',
      level: 'A2–C1',
      examples: '일상, 요리, 코딩, 디자인, 제품 리뷰',
      tip: '실제 대화에서 바로 활용할 수 있는 자주 쓰는 표현을 배울 수 있습니다.',
    },
  ],
  faqEyebrow: '자주 묻는 질문',
  faqTitle: '유튜브로 영어 공부할 때 자주 묻는 질문',
  faqs: [
    {
      q: '유튜브로 공부해서 정말 영어를 유창하게 할 수 있나요?',
      a: '입력과 출력, 복습을 연결하면 가능합니다. 영상 시청으로 듣기 이해력을 쌓고, AI 문장 분석과 말하기 연습, 간격 반복으로 이해한 표현을 실제로 쓰는 어휘로 바꿔 보세요.',
    },
    {
      q: '유튜브 자막과 단어를 Anki로 내보내려면 어떻게 하나요?',
      a: 'Tubitle Chrome 확장 프로그램에서 시청 중 자막을 저장하고 원문 맥락과 유튜브 재생 시각이 포함된 Anki용 .tsv 파일을 한 번에 내보낼 수 있습니다.',
    },
    {
      q: 'Tubitle의 요금은 얼마인가요?',
      a: '기본 이중 자막, 오프라인 MDict / MDX 사전, Anki 내보내기는 무료입니다. 로그인한 무료 계정도 표준 음성 모드를 제한적으로 이용할 수 있습니다. Pro 얼리버드 요금은 월 US$6.90 또는 연 US$59이며, 크레딧으로 AI 기능을 이용할 수 있습니다. Live 모드는 Pro 또는 체험판에서 이용 가능합니다. 가입 후 카드 등록 없이 7일 Pro 무료 체험을 신청할 수 있습니다.',
    },
    {
      q: '영어 외에 일본어, 한국어 등도 학습할 수 있나요?',
      a: '네. 영어뿐 아니라 일본어, 한국어, 중국어, 스페인어, 프랑스어, 독일어 등 유튜브가 지원하는 100개 이상의 자막 언어와 호환됩니다.',
    },
  ],
  finalTitle: '다음 유튜브 영상부터 실제로 쓸 수 있는 영어를 만들어 보세요',
  finalSubtitle: '무료로 간편하게 설치하고 좋아하는 채널을 그대로 즐기며, 듣기에서 말하기로 나아가세요.',
  relatedLabel: '관련 기능 & 가이드',
  relatedLinks: {
    subtitles: '유튜브 이중 자막',
    speaking: 'YouTube AI 스피킹 튜터',
    dictionary: '오프라인 MDict / MDX 사전 가이드',
    compareLr: 'Tubitle vs Language Reactor 비교',
  },
};

const COPY_BY_LOCALE: Record<Locale, LearnYouTubeLandingCopy> = {
  en,
  zh,
  'zh-TW': zhTW,
  ja,
  ko,
};

export interface LearnYouTubeHeroTab {
  id: 'input' | 'speak' | 'retain';
  label: string;
  url: string;
  badge: string;
  image: string;
  imageAlt: string;
  video?: string;
  width: number;
  height: number;
  caption: string;
}

export interface LearnYouTubeShowcaseCopy {
  zoomHint: string;
  closePreview: string;
  heroTabs: [LearnYouTubeHeroTab, LearnYouTubeHeroTab, LearnYouTubeHeroTab];
}

const SHOWCASE_BY_LOCALE: Record<Locale, LearnYouTubeShowcaseCopy> = {
  en: {
    zoomHint: 'Click to zoom',
    closePreview: 'Close preview',
    heroTabs: [
      {
        id: 'input',
        label: '1. Watch & Look Up',
        url: 'youtube.com/watch',
        badge: 'Dual Subtitles + Instant Lookup',
        image: '/images/product/anki-youtube-lookup.webp',
        imageAlt:
          'YouTube bilingual subtitles with instant double-click lookup for legitimate in Tubitle side panel',
        width: 1345,
        height: 551,
        caption:
          'Step 1 (Input): Double-click any word in YouTube bilingual subtitles for instant definitions, IPA audio, and saved context.',
      },
      {
        id: 'speak',
        label: '2. Speak with AI',
        url: 'youtube.com/watch',
        badge: 'AI Voice Coaching · Real Demo',
        image: '/images/product/voice-pronunciation-demo.jpg',
        imageAlt:
          'Tubitle AI speaking tutor practicing real-time conversation and phrasing right beside a YouTube video',
        video: '/images/product/voice-pronunciation-demo.mp4',
        width: 1280,
        height: 720,
        caption:
          'Step 2 (Output): Open AI voice chat right beside the video to practice real-time conversation, phrasing, and natural expression.',
      },
      {
        id: 'retain',
        label: '3. Retain & Export',
        url: 'tubitle.com/learning-library',
        badge: 'Learning Library · Anki & Podcast',
        image: '/images/product/anki-library-review.webp',
        imageAlt:
          'Tubitle dark learning library showing saved YouTube words and sentences with video clip replay and Anki export',
        width: 1305,
        height: 925,
        caption:
          'Step 3 (Retention): Saved words and sentences sync to your learning library for free flashcard drills, review podcasts, and Anki export.',
      },
    ],
  },
  zh: {
    zoomHint: '点击查看大图',
    closePreview: '关闭预览',
    heroTabs: [
      {
        id: 'input',
        label: '1. 看懂 · 双语查词',
        url: 'youtube.com/watch',
        badge: '双语字幕 + 双击秒查词',
        image: '/images/product/anki-youtube-lookup.webp',
        imageAlt:
          'YouTube 双语字幕中双击 legitimate 即时查词并保留原句语境与时间戳',
        width: 1345,
        height: 551,
        caption:
          '第一步（高效输入）：看 YouTube 时双击字幕里的生词，右侧即刻弹出词典释义并自动记录原句语境与时间戳。',
      },
      {
        id: 'speak',
        label: '2. 开口 · AI 语聊纠音',
        url: 'youtube.com/watch',
        badge: 'AI 语音陪练 · 实机演示',
        image: '/images/product/voice-pronunciation-demo.jpg',
        imageAlt:
          '在 YouTube 视频旁直接开启 Tubitle AI 语音陪练，围绕原片内容练习口语对话与表达润色',
        video: '/images/product/voice-pronunciation-demo.mp4',
        width: 1280,
        height: 720,
        caption:
          '第二步（语境输出）：直接在视频侧边栏开启 AI 语音陪练，围绕刚看的句子练造句、实时对话与表达润色。',
      },
      {
        id: 'retain',
        label: '3. 记住 · 学习库与 Anki',
        url: 'tubitle.com/learning-library',
        badge: '我的学习库 · 闪卡 / 播客 / Anki',
        image: '/images/product/anki-library-review.webp',
        imageAlt:
          'Tubitle 暗黑模式我的学习库，展示已收藏的 YouTube 词句、原片回播与 Anki 导出入口',
        width: 1305,
        height: 925,
        caption:
          '第三步（长期留存）：收藏的好词好句自动汇总进学习库，随时回播原片、刷站内闪卡、生成通勤播客或导出 Anki。',
      },
    ],
  },
  'zh-TW': {
    zoomHint: '點擊檢視大圖',
    closePreview: '關閉預覽',
    heroTabs: [
      {
        id: 'input',
        label: '1. 看懂 · 雙語查詞',
        url: 'youtube.com/watch',
        badge: '雙語字幕 + 雙擊秒查詞',
        image: '/images/product/anki-youtube-lookup.webp',
        imageAlt:
          'YouTube 雙語字幕中雙擊 legitimate 立即查詞並保留原句語境與時間戳記',
        width: 1345,
        height: 551,
        caption:
          '第一步（高效輸入）：看 YouTube 時雙擊字幕生字，右側立即顯示詞典釋義並自動保存原句語境。',
      },
      {
        id: 'speak',
        label: '2. 開口 · AI 語音陪練',
        url: 'youtube.com/watch',
        badge: 'AI 語音陪練 · 實機演示',
        image: '/images/product/voice-pronunciation-demo.jpg',
        imageAlt:
          '在 YouTube 影片旁開啟 Tubitle AI 語音陪練進行語境對話與口說練習',
        video: '/images/product/voice-pronunciation-demo.mp4',
        width: 1280,
        height: 720,
        caption:
          '第二步（語境輸出）：直接在側邊欄開啟 AI 語音陪練，圍繞剛看的片段練造句與即時對話潤飾。',
      },
      {
        id: 'retain',
        label: '3. 記住 · 學習庫與 Anki',
        url: 'tubitle.com/learning-library',
        badge: '我的學習庫 · 閃卡 / Podcast / Anki',
        image: '/images/product/anki-library-review.webp',
        imageAlt:
          'Tubitle 學習庫顯示已收藏的 YouTube 字詞與難句，支援原片重播與 Anki 匯出',
        width: 1305,
        height: 925,
        caption:
          '第三步（長期記憶）：收藏的字詞與句子自動同步進學習庫，支援原片重播、閃卡練習、複習 Podcast 與 Anki 匯出。',
      },
    ],
  },
  ja: {
    zoomHint: 'クリックで拡大',
    closePreview: 'プレビューを閉じる',
    heroTabs: [
      {
        id: 'input',
        label: '1. 理解 · 字幕と辞書',
        url: 'youtube.com/watch',
        badge: 'バイリンガル字幕 + ワンクリック辞書',
        image: '/images/product/anki-youtube-lookup.webp',
        imageAlt:
          'YouTube のバイリンガル字幕から legitimate をダブルクリックして即座に辞書を引く画面',
        width: 1345,
        height: 551,
        caption:
          'ステップ 1（インプット）：字幕の単語をダブルクリックするだけで意味・例文・タイムスタンプを自動保存。',
      },
      {
        id: 'speak',
        label: '2. 話す · AI スピーキング',
        url: 'youtube.com/watch',
        badge: 'AI 音声コーチ · 実機デモ',
        image: '/images/product/voice-pronunciation-demo.jpg',
        imageAlt:
          'YouTube 動画の横で Tubitle AI 音声チューターとリアルタイム英会話・表現練習をするデモ',
        video: '/images/product/voice-pronunciation-demo.mp4',
        width: 1280,
        height: 720,
        caption:
          'ステップ 2（アウトプット）：動画のすぐ横で AI と音声会話。見たばかりの表現をそのまま会話で使って定着。',
      },
      {
        id: 'retain',
        label: '3. 定着 · 学習ライブラリ',
        url: 'tubitle.com/learning-library',
        badge: '学習ライブラリ · 復習 & Anki',
        image: '/images/product/anki-library-review.webp',
        imageAlt:
          '保存した YouTube 単語と文を動画クリップ付きで復習し Anki へ出力できる Tubitle 学習ライブラリ',
        width: 1305,
        height: 925,
        caption:
          'ステップ 3（定着）：保存した表現は学習ライブラリに自動同期。フラッシュカード、復習ポッドキャスト、Anki 出力に対応。',
      },
    ],
  },
  ko: {
    zoomHint: '클릭하여 확대',
    closePreview: '미리보기 닫기',
    heroTabs: [
      {
        id: 'input',
        label: '1. 이해 · 자막 & 사전',
        url: 'youtube.com/watch',
        badge: '이중 자막 + 즉시 사전 검색',
        image: '/images/product/anki-youtube-lookup.webp',
        imageAlt:
          '유튜브 이중 자막에서 legitimate를 더블클릭해 즉시 사전을 조회하고 문맥을 저장하는 화면',
        width: 1345,
        height: 551,
        caption:
          '1단계(입력): 유튜브 이중 자막에서 모르는 단어를 더블클릭하면 뜻, 문맥, 타임스탬프가 바로 저장됩니다.',
      },
      {
        id: 'speak',
        label: '2. 말하기 · AI 스피킹',
        url: 'youtube.com/watch',
        badge: 'AI 음성 코칭 · 실기 데모',
        image: '/images/product/voice-pronunciation-demo.jpg',
        imageAlt:
          '유튜브 영상 옆에서 Tubitle AI 음성 튜터와 실시간 회화와 표현을 연습하는 데모',
        video: '/images/product/voice-pronunciation-demo.mp4',
        width: 1280,
        height: 720,
        caption:
          '2단계(출력): 영상 옆 사이드바에서 바로 AI와 음성 대화를 시작해 방금 본 표현을 자연스럽게 말해 봅니다.',
      },
      {
        id: 'retain',
        label: '3. 기억 · 학습 라이브러리',
        url: 'tubitle.com/learning-library',
        badge: '학습 라이브러리 · 복습 & Anki',
        image: '/images/product/anki-library-review.webp',
        imageAlt:
          '저장된 유튜브 단어와 문장을 영상 클립과 함께 복습하고 Anki로 내보내는 Tubitle 학습 라이브러리',
        width: 1305,
        height: 925,
        caption:
          '3단계(기억): 저장한 표현은 학습 라이브러리에 자동 정리되어 플래시카드, 복습 팟캐스트, Anki 내보내기로 이어집니다.',
      },
    ],
  },
};

export function getLearnYouTubeShowcaseCopy(
  locale: Locale
): LearnYouTubeShowcaseCopy {
  return SHOWCASE_BY_LOCALE[locale] ?? SHOWCASE_BY_LOCALE.en;
}

export function getLearnYouTubeCopy(locale: Locale): LearnYouTubeLandingCopy {
  return COPY_BY_LOCALE[locale] ?? en;
}
