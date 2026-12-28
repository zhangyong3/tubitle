import type { Locale } from '@/paraglide/runtime.js';

export interface BilingualLandingCopy {
  metaTitle: string;
  metaDescription: string;
  eyebrow: string;
  h1: string;
  subtitle: string;
  primaryCta: string;
  secondaryCta: string;
  trustNote: string;
  previewEyebrow: string;
  previewTitle: string;
  previewSubtitle: string;
  previewModes: {
    id: 'bilingual' | 'source' | 'off';
    label: string;
    hint: string;
  }[];
  previewOffTitle: string;
  previewOffHint: string;
  lookupBadge: string;
  previewCues: {
    time: string;
    en: string;
    translation: string;
    highlightWord: string;
    definition: string;
  }[];
  compareEyebrow: string;
  compareTitle: string;
  compareOldTitle: string;
  compareOldItems: string[];
  compareNewTitle: string;
  compareNewItems: string[];
  stepsEyebrow: string;
  stepsTitle: string;
  steps: {
    label: string;
    title: string;
    description: string;
  }[];
  featuresEyebrow: string;
  featuresTitle: string;
  features: {
    title: string;
    description: string;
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
    speaking: string;
    learn: string;
    dictionary: string;
    pricing: string;
  };
}

const en: BilingualLandingCopy = {
  metaTitle:
    'YouTube Dual Subtitles Chrome Extension — Bilingual Subtitles & Dictionary',
  metaDescription:
    'Watch YouTube videos with clean dual subtitles (bilingual captions), double-click dictionary lookup (including free offline MDict / MDX), AI sentence analysis, and 1-click Anki export. Free Chrome extension.',
  eyebrow: 'YouTube Dual Subtitles · Chrome Extension',
  h1: 'Watch YouTube with Dual Subtitles — Without Breaking Your Flow.',
  subtitle:
    'Add clean dual subtitles to YouTube videos, double-click any word for instant definitions (even offline MDict / MDX dictionaries), and turn lines you love into AI breakdowns, speaking drills, and Anki cards.',
  primaryCta: 'Add to Chrome — Free',
  secondaryCta: 'Explore AI Speaking Tutor',
  trustNote:
    'Free dual & bilingual subtitles · Offline MDict / MDX dictionary · 100+ YouTube languages · No credit card required',
  previewEyebrow: 'Built for real comprehension',
  previewTitle: 'Switch subtitle modes as your listening improves',
  previewSubtitle:
    'Start with dual subtitles, switch to original-only when you want pure reading immersion, or turn subtitles completely off for blind listening practice.',
  previewModes: [
    {
      id: 'bilingual',
      label: 'Dual Subtitles',
      hint: 'Original English + natural translation side by side in the video overlay and transcript sidebar.',
    },
    {
      id: 'source',
      label: 'Original Only',
      hint: 'Show only the original caption track with double-click dictionary lookup and 1-click AI analysis.',
    },
    {
      id: 'off',
      label: 'Subtitles Off',
      hint: 'Hide video subtitles completely for pure blind listening — switch back anytime in one click.',
    },
  ],
  previewOffTitle: 'Video subtitles hidden for blind listening',
  previewOffHint:
    'Train your ears first with zero caption distractions. Switch back to Original Only or Dual Subtitles whenever you want to check a line.',
  lookupBadge: 'Example · Instant Lookup',
  previewCues: [
    {
      time: '02:14',
      en: 'Most learners hit a plateau because they only recognize words passively.',
      translation:
        'La mayoría de los estudiantes se estancan porque solo reconocen palabras de forma pasiva.',
      highlightWord: 'plateau',
      definition:
        'n. a period of little or no progress after a time of improvement',
    },
    {
      time: '02:21',
      en: 'When you hear a phrase in real context, it sticks ten times faster.',
      translation:
        'Cuando escuchas una frase en contexto real, se queda diez veces más rápido.',
      highlightWord: 'sticks',
      definition: 'v. (informal) stays in your memory easily',
    },
    {
      time: '02:28',
      en: 'Tap any line to break down the grammar or practice speaking it out loud.',
      translation:
        'Toca cualquier línea para analizar la gramática o practicar hablándola en voz alta.',
      highlightWord: 'break down',
      definition: 'phrasal v. analyze something into smaller, clearer parts',
    },
  ],
  compareEyebrow: 'Why learners switch to Tubitle',
  compareTitle: 'More than stacked captions on YouTube',
  compareOldTitle: 'Basic dual-subtitle extensions',
  compareOldItems: [
    'Robotic word-for-word machine translation that breaks idioms and nuance',
    'Cluttered overlays blocking half the YouTube player',
    'Lookup requires pausing and switching tabs — or paying extra for basic dictionaries',
    'Passive watching only: no speaking practice, no spaced review loop',
  ],
  compareNewTitle: 'Tubitle Dual Subtitles',
  compareNewItems: [
    'Clean dual subtitles in both the video overlay and synchronized transcript sidebar',
    'Instant double-click lookup with built-in definitions + local offline MDict / MDX dictionary support',
    '1-click AI sentence breakdown for idioms, grammar, and natural usage',
    'Close the loop: practice speaking with an AI voice tutor, export Anki (.tsv), or generate review podcasts',
  ],
  stepsEyebrow: 'How it works',
  stepsTitle: 'From YouTube captions to real fluency in 3 steps',
  steps: [
    {
      label: '01 · Install',
      title: 'Open a YouTube video you actually enjoy',
      description:
        'Install the free Chrome extension and open podcasts, TED talks, vlogs, or tech reviews. Dual subtitles appear automatically alongside a synchronized transcript panel.',
    },
    {
      label: '02 · Understand',
      title: 'Double-click words and decode tricky sentences',
      description:
        'Double-click any word for instant dictionary lookup (online or offline MDict / MDX). Need deeper context? Click once for an AI breakdown of idioms, phrasing, and tone.',
    },
    {
      label: '03 · Retain & Speak',
      title: 'Turn saved lines into Anki cards or voice practice',
      description:
        'Save useful expressions in one click, export to Anki (.tsv), generate a personal review podcast, or start a real-time AI speaking session about the video.',
    },
  ],
  featuresEyebrow: 'Everything built around subtitles',
  featuresTitle: 'Designed for daily YouTube learners',
  features: [
    {
      title: 'Overlay + Synchronized Transcript Sidebar',
      description:
        'Read dual subtitles directly on the video or browse the full timestamped transcript beside it. Click any line to jump straight to that moment.',
    },
    {
      title: 'Free Offline MDict / MDX Dictionary Support',
      description:
        'Import your own Oxford, Longman, Collins, or Japanese/Korean MDict / MDX dictionaries locally for zero-latency, zero-subscription word lookups.',
    },
    {
      title: 'Smart AI Translation & Sentence Analysis',
      description:
        'Basic translation is free. Early Bird Pro costs US$6.90/month or US$59/year and includes credits for context-aware AI subtitle translation, detailed sentence analysis, and other AI features.',
    },
    {
      title: 'Built-in Anki Export, Voice Tutor & Podcasts',
      description:
        'Never lose what you watched. Export vocabulary with video timestamps to Anki (.tsv), practice speaking with AI, or review on the go with auto-generated podcasts.',
    },
  ],
  faqEyebrow: 'FAQ',
  faqTitle: 'Questions about YouTube dual subtitles',
  faqs: [
    {
      q: 'Is Tubitle free for YouTube dual subtitles?',
      a: 'Yes. Basic dual (bilingual) subtitle display, synchronized transcript browsing, double-click dictionary lookup, offline MDict / MDX dictionary support, and Anki (.tsv) export are available on the free plan. You can also try Pro features with a 7-day no-card free trial.',
    },
    {
      q: 'How is Tubitle different from Language Reactor or Trancy?',
      a: 'Tubitle keeps the YouTube interface clean and fast, supports local offline MDict / MDX dictionaries for free, and adds a complete output-and-review loop: context-aware AI voice speaking practice right beside the video plus personal review podcasts.',
    },
    {
      q: 'Which languages are supported for dual subtitles?',
      a: 'Tubitle works with YouTube captions across English, Japanese, Korean, Chinese (Simplified & Traditional), Spanish, French, German, and 100+ caption languages supported by YouTube.',
    },
    {
      q: 'Can I switch to original-only or turn subtitles off for listening practice?',
      a: 'Yes. You can switch in one click between Dual Subtitles, Original Only, and Subtitles Off so you can train pure blind listening and turn captions back on whenever you need to check a line.',
    },
  ],
  finalTitle: 'Turn YouTube videos into a bilingual classroom',
  finalSubtitle:
    'Start free in 10 seconds. Keep your favorite channels, add clean dual subtitles, and actually remember what you watch.',
  relatedLabel: 'Explore more Tubitle tools & guides',
  relatedLinks: {
    speaking: 'YouTube AI Speaking Tutor',
    learn: 'Learn English with YouTube Guide',
    dictionary: 'Offline MDict / MDX Dictionary Guide',
    pricing: 'Plans & Pricing',
  },
};

const zh: BilingualLandingCopy = {
  metaTitle: 'YouTube 双语字幕 Chrome 插件 — 实时双语字幕、双击查词与 Anki 导出',
  metaDescription:
    '为 YouTube 视频加上清爽的双语字幕、双击秒查词（免费支持本地离线 MDict / MDX 词典）、AI 逐句精解与一键 Anki 导出，还能直接围绕视频练 AI 口语。免费安装 Chrome 插件。',
  eyebrow: 'YouTube 双语字幕 · Chrome 插件',
  h1: '为 YouTube 视频加上双语字幕，沉浸看懂、不再频繁暂停',
  subtitle:
    '视频内叠加与侧边栏同步双语字幕自由切换，双击单词即刻查词（支持导入离线 MDict / MDX 词典），还能一键 AI 拆解难句、导出 Anki 卡片或直接开启 AI 语音陪练。',
  primaryCta: '免费安装 Chrome 插件',
  secondaryCta: '了解 AI 语音陪练',
  trustNote:
    '基础双语字幕与离线词典免费 · 支持 100+ 语种字幕 · 7 天 Pro 免绑卡试用',
  previewEyebrow: '专为真实听力进阶设计',
  previewTitle: '按你的听力阶段，随时切换三种字幕模式',
  previewSubtitle:
    '前期开双语快速看懂，进阶时切「仅原文」摆脱中文依赖，或一键「关闭字幕」专注盲听，随时切回核对。',
  previewModes: [
    {
      id: 'bilingual',
      label: '双语字幕',
      hint: '视频下方与右侧时间轴同步展示原文 + 自然中文译文，一眼看懂整句逻辑。',
    },
    {
      id: 'source',
      label: '仅原文',
      hint: '只保留外语原文，随时双击查词或点击魔棒做 AI 逐句语法/俚语拆解。',
    },
    {
      id: 'off',
      label: '关闭字幕',
      hint: '完全隐藏视频字幕，专注盲听练习；遇到没听清的句子随时一键切回查看。',
    },
  ],
  previewOffTitle: '已关闭视频字幕，进入盲听模式',
  previewOffHint:
    '无字幕干扰，先靠耳朵捕捉语流与重音；需要核对时一键切回「仅原文」或「双语字幕」。',
  lookupBadge: '示例 · 双击秒查词',
  previewCues: [
    {
      time: '02:14',
      en: 'Most learners hit a plateau because they only recognize words passively.',
      translation:
        '大多数学习者遇到瓶颈，是因为他们只是被动地认识单词。',
      highlightWord: 'plateau',
      definition: 'n. 停滞期、平台期（在一段进步后几乎没有提升的阶段）',
    },
    {
      time: '02:21',
      en: 'When you hear a phrase in real context, it sticks ten times faster.',
      translation:
        '当你在真实语境中听到一个短语时，记住它的速度会快十倍。',
      highlightWord: 'sticks',
      definition: 'v.（口语）牢牢记住、挥之不去',
    },
    {
      time: '02:28',
      en: 'Tap any line to break down the grammar or practice speaking it out loud.',
      translation:
        '点击任意一句字幕，就能拆解语法结构或直接开口练口语。',
      highlightWord: 'break down',
      definition: '短语动词：拆解、分解（把复杂内容拆成更清晰的部分）',
    },
  ],
  compareEyebrow: '为什么学习者从传统字幕插件换到 Tubitle',
  compareTitle: '不只是把两行字幕叠在视频上',
  compareOldTitle: '普通双语字幕插件',
  compareOldItems: [
    '生硬直译机翻，遇到俚语、口语缩写和长难句经常翻错',
    '界面杂乱、遮挡半个视频画面，看片体验割裂',
    '查词要切标签页或额外付费，无法使用自己的权威离线词典',
    '只有“输入”没有“输出”：看完就忘，既没口语练习也没复习闭环',
  ],
  compareNewTitle: 'Tubitle 双语字幕学习工作台',
  compareNewItems: [
    '视频悬浮字幕 + 侧边同步字幕列表双视图，点哪句跳哪句',
    '双击即查词，免费支持本地导入牛津/朗文/柯林斯等离线 MDict / MDX 词典',
    '一键 AI 拆解难句、地道搭配与语境潜台词，真正吃透每一句',
    '完整学习闭环：一键导出 Anki (.tsv)、生成个人复习播客、直接和 AI 语聊练口语',
  ],
  stepsEyebrow: '3 步上手',
  stepsTitle: '把刷 YouTube 变成高效语言课',
  steps: [
    {
      label: '01 · 安装打开',
      title: '继续看你真正喜欢的 YouTube 频道',
      description:
        '免费安装 Chrome 插件，打开播客、Vlog、TED 或科技评测，双语字幕与右侧同步文稿自动就绪。',
    },
    {
      label: '02 · 双击吃透',
      title: '双击秒查生词，一键 AI 精解长难句',
      description:
        '无需切出视频，双击任意单词即可查看释义与例句；遇到地道俚语点一下即可获得 AI 语境拆解。',
    },
    {
      label: '03 · 留存开口',
      title: '导出 Anki 复习，或直接开口和 AI 聊视频',
      description:
        '收藏的好句可一键导出带时间戳的 Anki (.tsv)、合成通勤复习播客，或点击语聊把刚学的表达立刻说出来。',
    },
  ],
  featuresEyebrow: '围绕字幕打磨的核心能力',
  featuresTitle: '为每天刷 YouTube 学语言的人打造',
  features: [
    {
      title: '视频内悬浮 + 侧边栏同步时间轴',
      description:
        '支持拖拽调整视频内字幕位置与字号，侧边栏同步高亮当前句，点击任意一句即可精准回放跟读。',
    },
    {
      title: '免费支持本地离线 MDict / MDX 词典',
      description:
        '直接挂载你自己的 MDict / MDX 词典库（牛津、朗文、韦氏、日语/韩语词典等），零延迟查词，不额外收订阅费。',
    },
    {
      title: '免费基础翻译 + AI 语境精翻',
      description:
        '免费版即可使用基础双语字幕与离线查词。Pro 早鸟价 US$6.90/月或 US$59/年，可使用积分体验 AI 语境精翻、句子解析等功能。',
    },
    {
      title: 'Anki 导出、AI 语聊与复习播客一站打通',
      description:
        '不再装三四个冲突的插件：双语字幕、查词、AI 精解、口语陪练与间隔复习全部整合在一个清爽侧边栏里。',
    },
  ],
  faqEyebrow: '常见问题',
  faqTitle: '关于 YouTube 双语字幕的常见疑问',
  faqs: [
    {
      q: 'Tubitle 的 YouTube 双语字幕功能免费吗？',
      a: '是的。基础双语字幕、侧边栏时间轴、双击查词、本地离线 MDict / MDX 词典以及 Anki (.tsv) 导出均可在免费版使用。注册即可免绑卡领取 7 天 Pro 试用体验 AI 精翻、语聊与播客。',
    },
    {
      q: '和 Language Reactor 或 Trancy 相比有什么区别？',
      a: 'Tubitle 界面更轻量不卡顿，免费支持本地离线 MDict / MDX 词典，并且独创“输入 → 输出 → 留存”闭环：看视频时能直接开启基于视频上下文的实时 AI 语音陪练，并把收藏句生成复习播客。',
    },
    {
      q: '支持哪些语种的 YouTube 双语字幕？',
      a: '支持英语、日语、韩语、简体/繁体中文、西班牙语、法语、德语等 YouTube 支持的 100+ 语种字幕。',
    },
    {
      q: '可以切换成纯原文或关闭字幕练盲听吗？',
      a: '可以。插件支持一键在「双语字幕 / 仅原文 / 关闭字幕」三种模式间切换，先盲听训练听力，听不清再随时切回查看。',
    },
  ],
  finalTitle: '把 YouTube 视频变成你的专属双语课堂',
  finalSubtitle:
    '10 秒免费装好，保留你的兴趣片单，真正看懂并记住每一句地道表达。',
  relatedLabel: '探索更多 Tubitle 功能与指南',
  relatedLinks: {
    speaking: 'YouTube AI 语音口语陪练',
    learn: '用 YouTube 学英语完整指南',
    dictionary: '离线 MDict / MDX 词典导入教程',
    pricing: '会员方案与早鸟价',
  },
};

const zhTW: BilingualLandingCopy = {
  metaTitle: 'YouTube 雙語字幕 Chrome 外掛 — YouTube 學英文、雙擊查字與 Anki 匯出',
  metaDescription: '用 YouTube 學英文必備！為 YouTube 影片加上清爽的雙語字幕、雙擊秒查字（免費支援離線 MDict / MDX 詞典）、AI 逐句精解與一鍵 Anki 匯出，還能直接圍繞影片練 AI 口說。免費安裝 Chrome 外掛。',
  eyebrow: 'YouTube 雙語字幕 · Chrome 外掛',
  h1: '為 YouTube 影片加上雙語字幕，沉浸看懂、不再頻繁暫停',
  subtitle: '影片內疊加與側邊欄同步雙語字幕自由切換，雙擊單字即刻查釋義（支援匯入離線 MDict / MDX 詞典），還能一鍵 AI 拆解難句、匯出 Anki 卡片或直接開啟 AI 語音陪練。',
  primaryCta: '免費安裝 Chrome 外掛',
  secondaryCta: '了解 AI 語音陪練',
  trustNote: '基礎雙語字幕與離線詞典免費 · 支援 100+ 語種字幕 · 7 天 Pro 免綁卡試用',
  previewEyebrow: '專為真實聽力進階設計',
  previewTitle: '依你的聽力階段，隨時切換三種字幕模式',
  previewSubtitle: '前期開雙語快速看懂，進階時切「僅原文」擺脫中文依賴，或一鍵「關閉字幕」專注盲聽，隨時切回核對。',
  previewModes: [
    {
      id: 'bilingual',
      label: '雙語字幕',
      hint: '影片下方與右側時間軸同步顯示原文 + 自然繁體中文譯文，一眼看懂整句邏輯。',
    },
    {
      id: 'source',
      label: '僅原文',
      hint: '只保留外語原文，隨時雙擊查字或點擊魔棒做 AI 逐句文法/俚語拆解。',
    },
    {
      id: 'off',
      label: '關閉字幕',
      hint: '完全隱藏影片字幕，專注盲聽練習；遇到沒聽清的句子隨時一鍵切回查看。',
    },
  ],
  previewOffTitle: '已關閉影片字幕，進入盲聽模式',
  previewOffHint: '無字幕干擾，先靠耳朵捕捉語流與重音；需要核對時一鍵切回「僅原文」或「雙語字幕」。',
  lookupBadge: '範例 · 雙擊秒查字',
  previewCues: [
    {
      time: '02:14',
      en: 'Most learners hit a plateau because they only recognize words passively.',
      translation: '大多數學習者遇到瓶頸，是因為他們只是被動地認識單字。',
      highlightWord: 'plateau',
      definition: 'n. 停滯期、瓶頸期（在一段進步後幾乎沒有提升的階段）',
    },
    {
      time: '02:21',
      en: 'When you hear a phrase in real context, it sticks ten times faster.',
      translation: '當你在真實語境中聽到一個片語時，記住它的速度會快十倍。',
      highlightWord: 'sticks',
      definition: 'v.（口語）牢牢記住、揮之不去',
    },
    {
      time: '02:28',
      en: 'Tap any line to break down the grammar or practice speaking it out loud.',
      translation: '點擊任意一句字幕，就能拆解文法結構或直接開口練口說。',
      highlightWord: 'break down',
      definition: '片語動詞：拆解、分解（把複雜內容拆成更清晰的部分）',
    },
  ],
  compareEyebrow: '為什麼學習者選擇使用 Tubitle',
  compareTitle: '不只是把兩行字幕疊在 YouTube 影片上',
  compareOldTitle: '一般雙語字幕外掛',
  compareOldItems: [
    '生硬的機器直譯，難以呈現俚語、慣用語和長難句的含義',
    '介面雜亂，字幕遮住大半影片畫面',
    '查字時必須切換分頁，或額外付費才能使用詞典',
    '只有被動觀看，缺少口說練習與間隔複習循環',
  ],
  compareNewTitle: 'Tubitle 雙語字幕學習工作台',
  compareNewItems: [
    '影片內疊加字幕與側邊欄同步逐字稿，雙視圖自由切換',
    '雙擊單字即可查字，免費支援匯入本機離線 MDict / MDX 詞典',
    '一鍵 AI 解析難句、道地搭配、文法與語境含義',
    '完整學習循環：AI 語音陪練、Anki (.tsv) 匯出與個人複習 Podcast',
  ],
  stepsEyebrow: '三步驟輕鬆上手',
  stepsTitle: '把觀看 YouTube 變成有效的語言課程',
  steps: [
    {
      label: '01 · 安裝並開啟影片',
      title: '繼續觀看你真正喜愛的 YouTube 頻道',
      description: '免費安裝 Chrome 擴充功能，開啟 Podcast、Vlog、TED 或科技評測影片，雙語字幕與側邊欄同步逐字稿即可使用。',
    },
    {
      label: '02 · 雙擊深入理解',
      title: '雙擊查閱生字，一鍵 AI 解析難句',
      description: '無須離開影片，雙擊任意單字即可查看詞典釋義；遇到慣用語、片語或複雜文法時，可一鍵使用 AI 語境解析。',
    },
    {
      label: '03 · 記憶與開口',
      title: '匯出 Anki 複習，或直接和 AI 討論影片',
      description: '將收藏的實用句子一鍵匯出為附時間戳記的 Anki (.tsv) 卡片，生成通勤複習 Podcast，或開啟 AI 語音陪練，立即練習新表達。',
    },
  ],
  featuresEyebrow: '為字幕學習打造的核心功能',
  featuresTitle: '專為每天用 YouTube 學語言的人設計',
  features: [
    {
      title: '影片內疊加字幕與側邊欄同步逐字稿',
      description: '可在影片內閱讀雙語字幕，並於側邊欄查看完整的時間軸。點擊任意句子即可跳轉至對應時間，反覆跟讀。',
    },
    {
      title: '免費支援本機離線 MDict / MDX 詞典',
      description: '可匯入自己擁有的牛津、朗文、柯林斯或日文、韓文 MDict / MDX 詞典，快速查字，無須額外支付詞典訂閱費。',
    },
    {
      title: '免費基礎翻譯與 AI 語境精譯',
      description: '免費版即可使用基礎雙語字幕與離線查字。Pro 早鳥價為每月 US$6.90 或每年 US$59，可使用點數體驗 AI 語境翻譯、句子解析等功能。',
    },
    {
      title: 'Anki 匯出、AI 語音陪練與複習 Podcast',
      description: '將字幕、查字、AI 解析、口說陪練與間隔複習整合於同一側邊欄，不必安裝多個可能互相衝突的外掛。',
    },
  ],
  faqEyebrow: '常見問題',
  faqTitle: '關於 YouTube 雙語字幕的常見問題',
  faqs: [
    {
      q: 'Tubitle 的 YouTube 雙語字幕功能免費嗎？',
      a: '是的。基礎雙語字幕、側邊欄時間軸、雙擊查字、本機離線 MDict / MDX 詞典，以及 Anki (.tsv) 匯出均可在免費版使用。註冊後即可免綁卡領取 7 天 Pro 免費試用。',
    },
    {
      q: '與 Language Reactor 或 Trancy 相比，有什麼不同？',
      a: 'Tubitle 提供清爽的 YouTube 介面及免費的本機離線 MDict / MDX 詞典，還能結合影片語境進行 AI 語音陪練，並將收藏的句子生成個人複習 Podcast，完整連結輸入、輸出與複習。',
    },
    {
      q: '支援哪些 YouTube 雙語字幕語言？',
      a: '支援 YouTube 提供的 100 多種字幕語言，包括英文、日文、韓文、簡體與繁體中文、西班牙文、法文及德文。',
    },
    {
      q: '可以切換成僅原文或關閉字幕練習盲聽嗎？',
      a: '可以。外掛支援一鍵切換「雙語字幕／僅原文／關閉字幕」三種模式，先專注於聽力練習，必要時隨時切回字幕核對。',
    },
  ],
  finalTitle: '把 YouTube 影片變成你的專屬雙語課堂',
  finalSubtitle: '免費快速安裝，保留你喜愛的頻道，在流暢觀看中真正理解並記住實用表達。',
  relatedLabel: '探索更多 Tubitle 功能與指南',
  relatedLinks: {
    speaking: 'YouTube AI 語音口說陪練',
    learn: '用 YouTube 學英文完整指南',
    dictionary: '離線 MDict / MDX 詞典匯入教學',
    pricing: '方案與早鳥價',
  },
};

const ja: BilingualLandingCopy = {
  metaTitle: 'YouTube 動画翻訳・二重字幕 Chrome 拡張機能 — 英語学習＆無料から始めるAI英会話',
  metaDescription: 'YouTube の動画翻訳・二重字幕を無料で表示。単語ダブルクリック辞書（オフライン MDict / MDX 無料対応）、AI 文解説、Anki (.tsv) 出力、YouTube 英語学習からそのまま話せる AI 英会話までこれ一つで完結。',
  eyebrow: 'YouTube 字幕翻訳・二重字幕 · Chrome 拡張機能',
  h1: 'YouTube に自然な二重字幕・字幕翻訳を。視聴しながら英語学習＆AI英会話。',
  subtitle: '動画内オーバーレイと同期トランスクリプトで二重字幕を表示。単語のダブルクリック辞書（ローカル MDict / MDX 対応）や AI 文解説、AI スピーキング練習までシームレスにつながります。',
  primaryCta: 'Chrome に無料で追加',
  secondaryCta: 'AI 英会話チューターを見る',
  trustNote: '基本バイリンガル字幕＆オフライン辞書は無料 · 100以上の言語に対応 · クレカ不要で7日間 Pro 体験',
  previewEyebrow: 'リスニング段階に合わせて切替',
  previewTitle: '3 つの字幕モードをワンクリックで切り替え',
  previewSubtitle: '最初は「二重字幕」で理解し、慣れたら「原文のみ」、仕上げに「字幕オフ」でリスニング力を鍛えられます。',
  previewModes: [
    {
      id: 'bilingual',
      label: '二重字幕',
      hint: '英語の原文と自然な日本語訳を並べて表示。意味を逃さず視聴できます。',
    },
    {
      id: 'source',
      label: '原文のみ',
      hint: '英語字幕のみを表示。わからない単語だけダブルクリック辞書や AI 解説で確認できます。',
    },
    {
      id: 'off',
      label: '字幕オフ',
      hint: '動画上の字幕を完全にオフにして純粋なリスニング練習に集中できます。',
    },
  ],
  previewOffTitle: '字幕オフ（リスニング集中モード）',
  previewOffHint: '文字に頼らず耳だけで音声をキャッチ。確認したいときはワンクリックで原文・二重字幕に戻せます。',
  lookupBadge: 'サンプル · 即時辞書ルックアップ',
  previewCues: [
    {
      time: '02:14',
      en: 'Most learners hit a plateau because they only recognize words passively.',
      translation: '多くの学習者が伸び悩むのは、単語を受動的に知っているだけだからです。',
      highlightWord: 'plateau',
      definition: 'n. 停滞期、伸び悩み（一定の上達後に進歩が止まる期間）',
    },
    {
      time: '02:21',
      en: 'When you hear a phrase in real context, it sticks ten times faster.',
      translation: '実際の文脈でフレーズを聞くと、10倍速く記憶に定着します。',
      highlightWord: 'sticks',
      definition: 'v.（口語）記憶に残る、定着する',
    },
    {
      time: '02:28',
      en: 'Tap any line to break down the grammar or practice speaking it out loud.',
      translation: '気になるセリフをクリックすれば、文法解説や声出し練習がすぐ始められます。',
      highlightWord: 'break down',
      definition: '句動詞：分解する、わかりやすく分析する',
    },
  ],
  compareEyebrow: 'Tubitle が選ばれる理由',
  compareTitle: 'YouTube に字幕を二段表示するだけではない',
  compareOldTitle: '一般的な二重字幕拡張機能',
  compareOldItems: [
    '直訳調の機械翻訳で、イディオムやニュアンスが伝わりにくい',
    'ごちゃごちゃした字幕が動画を大きく覆ってしまう',
    '辞書検索のたびにタブを切り替えたり、別料金を払ったりする必要がある',
    '視聴だけで終わり、会話練習や間隔反復による復習がない',
  ],
  compareNewTitle: 'Tubitle バイリンガル字幕',
  compareNewItems: [
    '動画内オーバーレイと同期トランスクリプトの両方で見やすい二重字幕',
    'ダブルクリックで即座に辞書検索、ローカルのオフライン MDict / MDX 辞書にも対応',
    'ワンクリックの AI 文解説でイディオム、文法、自然な用法を理解',
    'AI 英会話、Anki (.tsv) 出力、復習ポッドキャストで学習を定着',
  ],
  stepsEyebrow: '使い方',
  stepsTitle: 'YouTube 字幕を使った英語学習を 3 ステップで',
  steps: [
    {
      label: '01 · インストール',
      title: '好きな YouTube 動画を開く',
      description: '無料の Chrome 拡張機能をインストールし、ポッドキャスト、TED、Vlog、製品レビューなどを開くだけ。二重字幕と同期トランスクリプトが表示されます。',
    },
    {
      label: '02 · 理解する',
      title: '単語をダブルクリックして難しい文も読み解く',
      description: 'オンライン辞書やオフライン MDict / MDX 辞書をダブルクリックですぐに検索できます。イディオム、表現、口調を詳しく理解したいときは AI 文解説を使いましょう。',
    },
    {
      label: '03 · 定着・会話',
      title: '保存した文で Anki カードや会話練習を',
      description: '役立つ表現を保存したら、Anki (.tsv) に出力したり、復習ポッドキャストを作ったり、動画について AI と話したりできます。',
    },
  ],
  featuresEyebrow: '字幕を中心にした学習機能',
  featuresTitle: '毎日 YouTube で言語を学ぶ人のために',
  features: [
    {
      title: '動画上の字幕と同期トランスクリプト',
      description: '動画上で二重字幕を読むことも、横に表示された再生時刻付きの字幕一覧から文を選んでその箇所へジャンプすることもできます。',
    },
    {
      title: '無料のオフライン MDict / MDX 辞書対応',
      description: 'Oxford、Longman、Collins、日本語・韓国語など、お持ちの MDict / MDX 辞書をローカルに取り込めます。辞書検索に追加のサブスクリプションは不要です。',
    },
    {
      title: '基本翻訳は無料、AI で文脈まで理解',
      description: '基本翻訳と字幕は無料です。Pro の早期割引価格は月額 US$6.90 または年額 US$59。クレジットで AI 字幕翻訳や詳しい文解説などを利用できます。',
    },
    {
      title: 'Anki 出力・AI 英会話・復習ポッドキャスト',
      description: '見た内容を忘れないように、再生時刻付きで Anki (.tsv) に出力し、AI と話す練習や移動中のポッドキャスト復習に活用できます。',
    },
  ],
  faqEyebrow: 'よくある質問',
  faqTitle: 'YouTube 二重字幕・字幕翻訳についてのよくある質問',
  faqs: [
    {
      q: 'Tubitle の YouTube 二重字幕・字幕翻訳は無料ですか？',
      a: 'はい。基本二重字幕、同期トランスクリプト、ダブルクリック辞書、オフライン MDict / MDX 辞書、Anki (.tsv) 出力は無料です。登録後、カード不要で 7 日間の Pro 無料体験を利用できます。',
    },
    {
      q: 'Language Reactor や Trancy とは何が違いますか？',
      a: 'Tubitle は見やすく軽快な YouTube 画面と無料のローカル MDict / MDX 辞書に加え、動画内容を踏まえた AI 英会話や個人用復習ポッドキャストまで、アウトプットと復習を一つにつなげます。',
    },
    {
      q: 'どの言語の二重字幕に対応していますか？',
      a: '英語、日本語、韓国語、中国語（簡体字・繁体字）、スペイン語、フランス語、ドイツ語など、YouTube が提供する 100 以上の字幕言語に対応しています。',
    },
    {
      q: 'リスニング練習のために原文のみ、または字幕オフにできますか？',
      a: 'はい。二重字幕、原文のみ、字幕オフの 3 モードをワンクリックで切り替えられます。字幕なしで聞き取りを練習し、必要なときにすぐ表示を戻せます。',
    },
  ],
  finalTitle: 'YouTube 動画を自分だけのバイリンガル教室に',
  finalSubtitle: '無料で簡単にインストール。好きなチャンネルの動画を二重字幕で楽しみ、学んだ表現を定着させましょう。',
  relatedLabel: '関連ツール・ガイド',
  relatedLinks: {
    speaking: 'YouTube AI 英会話チューター',
    learn: 'YouTube 英語学習ガイド',
    dictionary: 'オフライン MDict / MDX 辞書ガイド',
    pricing: '料金プラン',
  },
};

const ko: BilingualLandingCopy = {
  metaTitle: '유튜브 이중 자막 크롬 확장 프로그램 — 유튜브 영어 공부·사전·Anki 내보내기',
  metaDescription: '유튜브 영어 공부를 위한 깔끔한 유튜브 이중 자막, 단어 더블클릭 즉시 사전(오프라인 MDict / MDX 무료 지원), AI 문장 분석, Anki 내보내기, AI 영어 회화까지 한 번에 연결하세요.',
  eyebrow: 'YouTube 이중 자막 · Chrome 확장 프로그램',
  h1: '유튜브 이중 자막으로 흐름 끊김 없이 유튜브 영어 공부 시작하기',
  subtitle: '영상 위 이중 자막과 우측 동기화 스크립트를 동시에 제공하며, 단어 더블클릭 사전(오프라인 MDict / MDX 지원), AI 문장 해설, 실시간 AI 스피킹 연습까지 이어집니다.',
  primaryCta: 'Chrome에 무료로 추가',
  secondaryCta: 'AI 스피킹 튜터 보기',
  trustNote: '기본 이중 자막 & 오프라인 사전 무료 · 100+ 자막 언어 지원 · 카드 없이 7일 Pro 체험',
  previewEyebrow: '리스닝 수준에 맞춘 자막 전환',
  previewTitle: '실력에 맞춰 3가지 자막 모드를 자유롭게 전환하세요',
  previewSubtitle: '처음엔 이중 자막으로 흐름을 잡고, 익숙해지면 원문 전용으로, 마지막엔 자막 끄기로 순수 리스닝에 집중할 수 있습니다.',
  previewModes: [
    {
      id: 'bilingual',
      label: '이중 자막',
      hint: '영어 원문과 자연스러운 한국어 번역을 함께 보며 맥락을 빠르게 이해합니다.',
    },
    {
      id: 'source',
      label: '원문만 보기',
      hint: '영어 원문 자막만 표시하고, 모르는 단어만 더블클릭 사전과 AI 분석으로 확인합니다.',
    },
    {
      id: 'off',
      label: '자막 끄기',
      hint: '영상 자막을 완전히 숨겨 순수 리스닝에 집중하고, 필요할 때 한 번에 다시 켭니다.',
    },
  ],
  previewOffTitle: '자막 꺼짐 · 순수 리스닝 모드',
  previewOffHint: '자막 없이 소리와 억양에 먼저 집중해 보세요. 확인하고 싶은 문장이 나오면 언제든 원문 또는 이중 자막으로 돌아갈 수 있습니다.',
  lookupBadge: '예시 · 즉시 사전 검색',
  previewCues: [
    {
      time: '02:14',
      en: 'Most learners hit a plateau because they only recognize words passively.',
      translation: '대부분의 학습자가 정체기를 겪는 이유는 단어를 수동적으로만 알고 있기 때문입니다.',
      highlightWord: 'plateau',
      definition: 'n. 정체기 (일정 수준 향상 후 진전이 멈춘 시기)',
    },
    {
      time: '02:21',
      en: 'When you hear a phrase in real context, it sticks ten times faster.',
      translation: '실제 맥락 속에서 표현을 들으면 열 배는 더 빠르게 기억에 남습니다.',
      highlightWord: 'sticks',
      definition: 'v. (구어) 기억에 오래 남다, 머리에 쏙 박히다',
    },
    {
      time: '02:28',
      en: 'Tap any line to break down the grammar or practice speaking it out loud.',
      translation: '원하는 문장을 클릭해 문법을 분석하거나 바로 소리 내어 말해 보세요.',
      highlightWord: 'break down',
      definition: '구동사: (복잡한 내용을) 알기 쉽게 분해·분석하다',
    },
  ],
  compareEyebrow: '학습자들이 Tubitle을 선택하는 이유',
  compareTitle: '유튜브 자막 두 줄 표시 그 이상',
  compareOldTitle: '일반 이중 자막 확장 프로그램',
  compareOldItems: [
    '부자연스러운 직역으로 관용구와 뉘앙스가 사라짐',
    '복잡한 자막이 영상 화면을 크게 가림',
    '사전 검색을 할 때 탭을 바꾸거나 기본 사전에 추가 요금을 지불해야 함',
    '수동적인 시청만 가능하고 말하기 연습과 간격 반복 복습이 없음',
  ],
  compareNewTitle: 'Tubitle 이중 자막',
  compareNewItems: [
    '영상 위와 동기화된 스크립트 사이드바에 깔끔한 이중 자막 표시',
    '더블클릭으로 즉시 사전 검색, 로컬 오프라인 MDict / MDX 사전 지원',
    '원클릭 AI 문장 분석으로 관용구, 문법, 자연스러운 용법 이해',
    'AI 스피킹, Anki(.tsv) 내보내기, 복습 팟캐스트까지 학습 루프 완성',
  ],
  stepsEyebrow: '이용 방법',
  stepsTitle: '유튜브 자막으로 영어를 배우는 3단계',
  steps: [
    {
      label: '01 · 설치',
      title: '정말 좋아하는 유튜브 영상 열기',
      description: '무료 Chrome 확장 프로그램을 설치하고 팟캐스트, TED 강연, 브이로그, 제품 리뷰를 열면 이중 자막과 동기화된 스크립트 패널이 나타납니다.',
    },
    {
      label: '02 · 이해',
      title: '단어를 더블클릭하고 어려운 문장 분석하기',
      description: '온라인 또는 오프라인 MDict / MDX 사전으로 단어를 바로 검색하세요. 관용구, 표현, 말투 등 더 깊은 맥락이 필요할 때는 AI 문장 분석을 이용할 수 있습니다.',
    },
    {
      label: '03 · 기억 및 말하기',
      title: '저장한 문장으로 Anki 카드와 말하기 연습',
      description: '유용한 표현을 저장하고 Anki(.tsv)로 내보내거나 복습 팟캐스트를 생성하거나 영상에 대해 AI와 직접 대화하세요.',
    },
  ],
  featuresEyebrow: '자막 중심으로 설계된 기능',
  featuresTitle: '매일 유튜브로 언어를 배우는 사람들을 위해',
  features: [
    {
      title: '영상 자막과 동기화된 스크립트 사이드바',
      description: '영상에서 이중 자막을 읽거나 옆의 시간 표시가 있는 전체 스크립트를 탐색하세요. 원하는 문장을 클릭하면 해당 재생 시점으로 이동합니다.',
    },
    {
      title: '무료 오프라인 MDict / MDX 사전 지원',
      description: '보유한 Oxford, Longman, Collins 또는 일본어·한국어 MDict / MDX 사전을 로컬로 가져와 추가 구독료 없이 빠르게 단어를 검색하세요.',
    },
    {
      title: '무료 기본 번역과 문맥을 이해하는 AI',
      description: '기본 번역은 무료입니다. Pro 얼리버드 요금은 월 US$6.90 또는 연 US$59이며, 크레딧으로 문맥 기반 AI 자막 번역과 상세 문장 분석 등을 이용할 수 있습니다.',
    },
    {
      title: 'Anki 내보내기·AI 스피킹·복습 팟캐스트',
      description: '영상 재생 시각이 포함된 단어와 문장을 Anki(.tsv)로 내보내고, AI와 말하기를 연습하거나 이동 중 복습 팟캐스트를 들을 수 있습니다.',
    },
  ],
  faqEyebrow: '자주 묻는 질문',
  faqTitle: '유튜브 이중 자막에 대한 자주 묻는 질문',
  faqs: [
    {
      q: 'Tubitle의 유튜브 이중 자막 기능은 무료인가요?',
      a: '네. 기본 이중 자막, 동기화된 스크립트, 더블클릭 사전 검색, 오프라인 MDict / MDX 사전 지원, Anki(.tsv) 내보내기는 무료입니다. 가입 후 카드 등록 없이 7일 Pro 무료 체험을 신청할 수 있습니다.',
    },
    {
      q: 'Language Reactor나 Trancy와 어떤 차이가 있나요?',
      a: 'Tubitle은 깔끔하고 빠른 유튜브 화면, 무료 로컬 MDict / MDX 사전뿐 아니라 영상 맥락에 맞춘 AI 스피킹과 개인 복습 팟캐스트로 출력과 복습까지 연결합니다.',
    },
    {
      q: '어떤 자막 언어로 이중 자막을 사용할 수 있나요?',
      a: '영어, 일본어, 한국어, 중국어(간체·번체), 스페인어, 프랑스어, 독일어 등 유튜브가 지원하는 100개 이상의 자막 언어와 호환됩니다.',
    },
    {
      q: '듣기 연습을 위해 원문만 보거나 자막을 끌 수 있나요?',
      a: '네. 이중 자막, 원문만 보기, 자막 끄기 세 가지 모드를 한 번에 전환할 수 있습니다. 자막 없이 듣고 필요할 때 다시 켜서 문장을 확인하세요.',
    },
  ],
  finalTitle: '유튜브 영상을 나만의 이중 언어 교실로',
  finalSubtitle: '무료로 간편하게 설치하세요. 좋아하는 채널의 영상에 깔끔한 이중 자막을 추가하고 학습한 표현을 기억해 보세요.',
  relatedLabel: '더 많은 Tubitle 기능 & 가이드',
  relatedLinks: {
    speaking: 'YouTube AI 스피킹 튜터',
    learn: '유튜브 영어 공부 가이드',
    dictionary: '오프라인 MDict / MDX 사전 가이드',
    pricing: '요금제 안내',
  },
};

const COPY_BY_LOCALE: Record<Locale, BilingualLandingCopy> = {
  en,
  zh,
  'zh-TW': zhTW,
  ja,
  ko,
};

export function getBilingualLandingCopy(locale: Locale): BilingualLandingCopy {
  return COPY_BY_LOCALE[locale] ?? en;
}
