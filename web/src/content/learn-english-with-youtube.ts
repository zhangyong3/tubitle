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
  secondaryCta: 'Explore Bilingual Subtitles',
  trustNote:
    'Free dual subtitles, offline MDX dictionary & Anki export · Works right on YouTube · 7-day Pro trial',
  loopEyebrow: 'The Input → Output → Retention Method',
  loopTitle: 'Why watching alone fails — and how to close the loop',
  loopSubtitle:
    'Comprehensible input is only step one. Real fluency happens when you understand naturally, speak immediately in context, and review what mattered.',
  loopStages: [
    {
      badge: 'Stage 01 · Input',
      title: 'Understand real native speed without pausing every 5 seconds',
      description:
        'Use clean bilingual subtitles, switch to original-only or turn captions off for blind listening, and double-click any word for instant definitions (including local offline MDX dictionaries).',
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
        'Standard voice mode (4 credits/min) for daily phrasing drills',
        'Pro Live mode (20 credits/min) for real-time pronunciation & stress feedback',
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
      goal: 'Polish pronunciation, nuance & natural delivery',
      steps: [
        'Watch interviews, documentaries, or comedy clips in English-only mode.',
        'Shadow key segments and use Pro Live voice mode for stress, linking, and intonation coaching.',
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
      a: 'Core features — basic bilingual subtitles, offline MDX dictionary lookup, and Anki export — are free. Pro starts at $6.90/month (Early Bird) or $59/year (with a 7-day no-card free trial) and includes AI sentence analysis, AI voice speaking modes, and review podcasts.',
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
    subtitles: 'YouTube Bilingual Subtitles',
    speaking: 'YouTube AI Speaking Tutor',
    dictionary: 'Offline MDX Dictionary Guide',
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
  trustNote: '直接在 YouTube 页面使用 · 基础双语字幕/离线词典/Anki 导出免费 · 7 天 Pro 免绑卡试用',
  loopEyebrow: '输入 → 输出 → 留存三步法',
  loopTitle: '为什么“只看不说”进步慢？用闭环彻底解决',
  loopSubtitle:
    '可理解输入只是第一步；看懂之后立刻在真实语境里开口说、再通过间隔复习沉淀，才是英语真正起飞的关键。',
  loopStages: [
    {
      badge: '第一步 · 高效输入',
      title: '不打断观看节奏，真正听懂母语者原速表达',
      description:
        '使用清爽双语字幕、一键切换「仅原文」或「关闭字幕」练盲听，并配合双击秒查词（免费支持本地 MDX 离线词典），告别频繁暂停和切标签页。',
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
        '标准语聊（4 积分/分）：日常高频练造句，支持中英混说过渡',
        'Live 纠音（20 积分/分 · Pro）：原生音频实时纠正发音、重音与连读',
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
      goal: '打磨母语级发音、连读、重音与表达质感',
      steps: [
        '用「纯原文模式」看访谈、纪录片或脱口秀片段。',
        '针对核心片段做 Shadowing 跟读，开启 Pro Live 模式获取实时发音与重音纠错。',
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
      a: '基础双语字幕、本地离线 MDX 词典、同步文稿与 Anki 导出均可免费使用；Pro 会员早鸟价 $6.90/月（年付 $59/年），包含 AI 精翻、AI 精解、AI 语音陪练与复习播客，新用户支持 7 天免绑卡试用。',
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
    dictionary: '离线 MDX 词典指南',
    compareLr: 'Tubitle vs Language Reactor 对比',
  },
};

const zhTW: LearnYouTubeLandingCopy = {
  ...zh,
  metaTitle: '如何用 YouTube 影片高效學英文 — 雙語字幕、AI 口說與 Anki 複習閉環',
  metaDescription:
    '告別「看了幾百小時 YouTube 還是開不了口」。用 Tubitle 的輸入 → 輸出 → 留存三步閉環：雙語字幕看懂、AI 語聊立刻開口、Anki 與複習播客長期記住。',
  eyebrow: 'YouTube 英文學習系統 · Chrome 外掛',
  h1: '用你真正愛看的 YouTube 影片，把英文從「聽得懂」練到「說得出」',
  primaryCta: '免費安裝 Chrome 外掛',
  secondaryCta: '了解 YouTube 雙語字幕',
  relatedLabel: '繼續探索 Tubitle',
  relatedLinks: {
    subtitles: 'YouTube 雙語字幕外掛',
    speaking: 'YouTube AI 語音口說陪練',
    dictionary: '離線 MDX 詞典指南',
    compareLr: 'Tubitle vs Language Reactor 比較',
  },
};

const ja: LearnYouTubeLandingCopy = {
  ...en,
  metaTitle: 'YouTube 動画で英語を効率よく学ぶ方法 — 字幕・AI 英会話・Anki 復習ループ',
  metaDescription:
    '「見るだけ」で終わらせない YouTube 英語学習。バイリンガル字幕・AI 英会話チューター・オフライン辞書・Anki 出力で、インプットからアウトプットまで完結。',
  eyebrow: 'YouTube 英語学習システム · Chrome 拡張機能',
  h1: '好きな YouTube 動画で、「わかる英語」を「話せる英語」へ。',
  primaryCta: 'Chrome に無料で追加',
  secondaryCta: 'YouTube バイリンガル字幕を見る',
  relatedLabel: '関連ガイド・ツール',
  relatedLinks: {
    subtitles: 'YouTube バイリンガル字幕',
    speaking: 'YouTube AI 英会話チューター',
    dictionary: 'オフライン MDX 辞書ガイド',
    compareLr: 'Tubitle vs Language Reactor 比較',
  },
};

const ko: LearnYouTubeLandingCopy = {
  ...en,
  metaTitle: '유튜브 영상으로 영어 공부하는 법 — 이중 자막·AI 회화·Anki 복습 루프',
  metaDescription:
    '유튜브를 수백 시간 봐도 말이 안 트인다면? 이중 자막, 오프라인 사전, AI 스피킹 튜터, Anki 내보내기로 입력·출력·복습 루프를 완성하세요.',
  eyebrow: 'YouTube 영어 학습 시스템 · Chrome 확장 프로그램',
  h1: '좋아하는 유튜브 영상으로 듣기부터 말하기까지 한 번에.',
  primaryCta: 'Chrome에 무료로 추가',
  secondaryCta: '유튜브 이중 자막 보기',
  relatedLabel: '관련 기능 & 가이드',
  relatedLinks: {
    subtitles: '유튜브 이중 자막',
    speaking: 'YouTube AI 스피킹 튜터',
    dictionary: '오프라인 MDX 사전 가이드',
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

export function getLearnYouTubeCopy(locale: Locale): LearnYouTubeLandingCopy {
  return COPY_BY_LOCALE[locale] ?? en;
}
