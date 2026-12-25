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
    'YouTube Bilingual Subtitles Chrome Extension — Dual Subtitles & Dictionary',
  metaDescription:
    'Watch YouTube videos with clean bilingual dual subtitles, double-click dictionary lookup (including offline MDX), AI sentence analysis, and 1-click Anki export. Free Chrome extension.',
  eyebrow: 'YouTube Bilingual Subtitles · Chrome Extension',
  h1: 'Watch YouTube with Bilingual Subtitles — Without Breaking Your Flow.',
  subtitle:
    'Add clean dual subtitles to YouTube videos, double-click any word for instant definitions (even offline MDX dictionaries), and turn lines you love into AI breakdowns, speaking drills, and Anki cards.',
  primaryCta: 'Add to Chrome — Free',
  secondaryCta: 'Explore AI Speaking Tutor',
  trustNote:
    'Free bilingual subtitles & offline dictionary · 100+ YouTube languages · No credit card required',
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
  compareNewTitle: 'Tubitle Bilingual Subtitles',
  compareNewItems: [
    'Clean dual subtitles in both the video overlay and synchronized transcript sidebar',
    'Instant double-click lookup with built-in definitions + local offline MDX dictionary support',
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
        'Double-click any word for instant dictionary lookup (online or offline MDX). Need deeper context? Click once for an AI breakdown of idioms, phrasing, and tone.',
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
      title: 'Free Offline MDX Dictionary Support',
      description:
        'Import your own Oxford, Longman, Collins, or Japanese/Korean MDX dictionaries locally for zero-latency, zero-subscription word lookups.',
    },
    {
      title: 'Smart AI Translation & Sentence Analysis',
      description:
        'Use free basic translation anytime, or unlock context-aware AI subtitle translation and deep sentence breakdowns with Pro (Early Bird $6.90/mo or $59/yr).',
    },
    {
      title: 'Built-in Anki Export, Voice Tutor & Podcasts',
      description:
        'Never lose what you watched. Export vocabulary with video timestamps to Anki (.tsv), practice speaking with AI, or review on the go with auto-generated podcasts.',
    },
  ],
  faqEyebrow: 'FAQ',
  faqTitle: 'Questions about YouTube bilingual subtitles',
  faqs: [
    {
      q: 'Is Tubitle free for YouTube bilingual subtitles?',
      a: 'Yes. Basic bilingual subtitle display, synchronized transcript browsing, double-click dictionary lookup, offline MDX dictionary support, and Anki (.tsv) export are available on the free plan. You can also try Pro features with a 7-day no-card free trial.',
    },
    {
      q: 'How is Tubitle different from Language Reactor or Trancy?',
      a: 'Tubitle keeps the YouTube interface clean and fast, supports local offline MDX dictionaries for free, and adds a complete output-and-review loop: context-aware AI voice speaking practice right beside the video plus personal review podcasts.',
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
    dictionary: 'Offline MDX Dictionary Guide',
    pricing: 'Plans & Pricing',
  },
};

const zh: BilingualLandingCopy = {
  metaTitle: 'YouTube 双语字幕 Chrome 插件 — 实时双语字幕、双击查词与 Anki 导出',
  metaDescription:
    '为 YouTube 视频加上清爽的双语字幕、双击秒查词（免费支持本地离线 MDX 词典）、AI 逐句精解与一键 Anki 导出，还能直接围绕视频练 AI 口语。免费安装 Chrome 插件。',
  eyebrow: 'YouTube 双语字幕 · Chrome 插件',
  h1: '为 YouTube 视频加上双语字幕，沉浸看懂、不再频繁暂停',
  subtitle:
    '视频内叠加与侧边栏同步双语字幕自由切换，双击单词即刻查词（支持导入离线 MDX 词典），还能一键 AI 拆解难句、导出 Anki 卡片或直接开启 AI 语音陪练。',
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
    '双击即查词，免费支持本地导入牛津/朗文/柯林斯等离线 MDX 词典',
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
      title: '免费支持本地离线 MDX 词典',
      description:
        '直接挂载你自己的 MDX 词典库（牛津、朗文、韦氏、日语/韩语词典等），零延迟查词，不额外收订阅费。',
    },
    {
      title: '免费基础翻译 + AI 语境精翻',
      description:
        '免费版即可使用基础双语字幕与离线查词；升级 Pro（早鸟价 $6.90/月 或 $59/年）解锁 AI 语境精翻、AI 语聊与复习播客。',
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
      a: '是的。基础双语字幕、侧边栏时间轴、双击查词、本地离线 MDX 词典以及 Anki (.tsv) 导出均可在免费版使用。注册即可免绑卡领取 7 天 Pro 试用体验 AI 精翻、语聊与播客。',
    },
    {
      q: '和 Language Reactor 或 Trancy 相比有什么区别？',
      a: 'Tubitle 界面更轻量不卡顿，免费支持本地离线 MDX 词典，并且独创“输入 → 输出 → 留存”闭环：看视频时能直接开启基于视频上下文的实时 AI 语音陪练，并把收藏句生成复习播客。',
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
    dictionary: '离线 MDX 词典导入教程',
    pricing: '会员方案与早鸟价',
  },
};

const zhTW: BilingualLandingCopy = {
  ...zh,
  metaTitle: 'YouTube 雙語字幕 Chrome 外掛 — 即時雙語字幕、雙擊查字與 Anki 匯出',
  metaDescription:
    '為 YouTube 影片加上清爽的雙語字幕、雙擊秒查字（免費支援離線 MDX 詞典）、AI 逐句精解與一鍵 Anki 匯出，還能直接圍繞影片練 AI 口說。免費安裝 Chrome 外掛。',
  eyebrow: 'YouTube 雙語字幕 · Chrome 外掛',
  h1: '為 YouTube 影片加上雙語字幕，沉浸看懂、不再頻繁暫停',
  subtitle:
    '影片內疊加與側邊欄同步雙語字幕自由切換，雙擊單字即刻查釋義（支援匯入離線 MDX 詞典），還能一鍵 AI 拆解難句、匯出 Anki 卡片或直接開啟 AI 語音陪練。',
  primaryCta: '免費安裝 Chrome 外掛',
  secondaryCta: '了解 AI 語音陪練',
  trustNote:
    '基礎雙語字幕與離線詞典免費 · 支援 100+ 語種字幕 · 7 天 Pro 免綁卡試用',
  previewEyebrow: '專為真實聽力進階設計',
  previewTitle: '依你的聽力階段，隨時切換三種字幕模式',
  previewSubtitle:
    '前期開雙語快速看懂，進階時切「僅原文」擺脫中文依賴，或一鍵「關閉字幕」專注盲聽，隨時切回核對。',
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
  previewOffHint:
    '無字幕干擾，先靠耳朵捕捉語流與重音；需要核對時一鍵切回「僅原文」或「雙語字幕」。',
  lookupBadge: '範例 · 雙擊秒查字',
  previewCues: [
    {
      time: '02:14',
      en: 'Most learners hit a plateau because they only recognize words passively.',
      translation:
        '大多數學習者遇到瓶頸，是因為他們只是被動地認識單字。',
      highlightWord: 'plateau',
      definition: 'n. 停滯期、瓶頸期（在一段進步後幾乎沒有提升的階段）',
    },
    {
      time: '02:21',
      en: 'When you hear a phrase in real context, it sticks ten times faster.',
      translation:
        '當你在真實語境中聽到一個片語時，記住它的速度會快十倍。',
      highlightWord: 'sticks',
      definition: 'v.（口語）牢牢記住、揮之不去',
    },
    {
      time: '02:28',
      en: 'Tap any line to break down the grammar or practice speaking it out loud.',
      translation:
        '點擊任意一句字幕，就能拆解文法結構或直接開口練口說。',
      highlightWord: 'break down',
      definition: '片語動詞：拆解、分解（把複雜內容拆成更清晰的部分）',
    },
  ],
  relatedLabel: '探索更多 Tubitle 功能與指南',
  relatedLinks: {
    speaking: 'YouTube AI 語音口說陪練',
    learn: '用 YouTube 學英文完整指南',
    dictionary: '離線 MDX 詞典匯入教學',
    pricing: '方案與早鳥價',
  },
};

const ja: BilingualLandingCopy = {
  ...en,
  metaTitle: 'YouTube バイリンガル字幕 Chrome 拡張機能 — 二重字幕・辞書・Anki 出力',
  metaDescription:
    'YouTube 動画に自然なバイリンガル二重字幕を追加。単語ダブルクリック辞書（オフライン MDX 無料対応）、AI 文解説、Anki (.tsv) 出力、AI 英会話までこれ一つで完結。',
  eyebrow: 'YouTube バイリンガル字幕 · Chrome 拡張機能',
  h1: 'YouTube に自然なバイリンガル字幕を。視聴を止めずに英語を習得。',
  subtitle:
    '動画内オーバーレイと同期トランスクリプトで二重字幕を表示。単語のダブルクリック辞書（ローカル MDX 対応）や AI 文解説、AI スピーキング練習までシームレスにつながります。',
  primaryCta: 'Chrome に無料で追加',
  secondaryCta: 'AI 英会話チューターを見る',
  trustNote:
    '基本バイリンガル字幕＆オフライン辞書は無料 · 100以上の言語に対応 · クレカ不要で7日間 Pro 体験',
  previewEyebrow: 'リスニング段階に合わせて切替',
  previewTitle: '3 つの字幕モードをワンクリックで切り替え',
  previewSubtitle:
    '最初は「二重字幕」で理解し、慣れたら「原文のみ」、仕上げに「字幕オフ」でリスニング力を鍛えられます。',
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
  previewOffHint:
    '文字に頼らず耳だけで音声をキャッチ。確認したいときはワンクリックで原文・二重字幕に戻せます。',
  lookupBadge: 'サンプル · 即時辞書ルックアップ',
  previewCues: [
    {
      time: '02:14',
      en: 'Most learners hit a plateau because they only recognize words passively.',
      translation:
        '多くの学習者が伸び悩むのは、単語を受動的に知っているだけだからです。',
      highlightWord: 'plateau',
      definition: 'n. 停滞期、伸び悩み（一定の上達後に進歩が止まる期間）',
    },
    {
      time: '02:21',
      en: 'When you hear a phrase in real context, it sticks ten times faster.',
      translation:
        '実際の文脈でフレーズを聞くと、10倍速く記憶に定着します。',
      highlightWord: 'sticks',
      definition: 'v.（口語）記憶に残る、定着する',
    },
    {
      time: '02:28',
      en: 'Tap any line to break down the grammar or practice speaking it out loud.',
      translation:
        '気になるセリフをクリックすれば、文法解説や声出し練習がすぐ始められます。',
      highlightWord: 'break down',
      definition: '句動詞：分解する、わかりやすく分析する',
    },
  ],
  relatedLabel: '関連ツール・ガイド',
  relatedLinks: {
    speaking: 'YouTube AI 英会話チューター',
    learn: 'YouTube 英語学習ガイド',
    dictionary: 'オフライン MDX 辞書ガイド',
    pricing: '料金プラン',
  },
};

const ko: BilingualLandingCopy = {
  ...en,
  metaTitle: '유튜브 이중 자막 크롬 확장 프로그램 — 한영 자막·사전·Anki 내보내기',
  metaDescription:
    '유튜브 영상에 깔끔한 이중 자막, 단어 더블클릭 즉시 사전(오프라인 MDX 무료 지원), AI 문장 분석, Anki 내보내기, AI 영어 회화까지 한 번에 연결하세요.',
  eyebrow: 'YouTube 이중 자막 · Chrome 확장 프로그램',
  h1: '흐름을 끊지 않는 유튜브 이중 자막으로 영어를 자연스럽게',
  subtitle:
    '영상 위 이중 자막과 우측 동기화 스크립트를 동시에 제공하며, 단어 더블클릭 사전(오프라인 MDX 지원), AI 문장 해설, 실시간 AI 스피킹 연습까지 이어집니다.',
  primaryCta: 'Chrome에 무료로 추가',
  secondaryCta: 'AI 스피킹 튜터 보기',
  trustNote:
    '기본 이중 자막 & 오프라인 사전 무료 · 100+ 자막 언어 지원 · 카드 없이 7일 Pro 체험',
  previewEyebrow: '리스닝 수준에 맞춘 자막 전환',
  previewTitle: '실력에 맞춰 3가지 자막 모드를 자유롭게 전환하세요',
  previewSubtitle:
    '처음엔 이중 자막으로 흐름을 잡고, 익숙해지면 원문 전용으로, 마지막엔 자막 끄기로 순수 리스닝에 집중할 수 있습니다.',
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
  previewOffHint:
    '자막 없이 소리와 억양에 먼저 집중해 보세요. 확인하고 싶은 문장이 나오면 언제든 원문 또는 이중 자막으로 돌아갈 수 있습니다.',
  lookupBadge: '예시 · 즉시 사전 검색',
  previewCues: [
    {
      time: '02:14',
      en: 'Most learners hit a plateau because they only recognize words passively.',
      translation:
        '대부분의 학습자가 정체기를 겪는 이유는 단어를 수동적으로만 알고 있기 때문입니다.',
      highlightWord: 'plateau',
      definition: 'n. 정체기 (일정 수준 향상 후 진전이 멈춘 시기)',
    },
    {
      time: '02:21',
      en: 'When you hear a phrase in real context, it sticks ten times faster.',
      translation:
        '실제 맥락 속에서 표현을 들으면 열 배는 더 빠르게 기억에 남습니다.',
      highlightWord: 'sticks',
      definition: 'v. (구어) 기억에 오래 남다, 머리에 쏙 박히다',
    },
    {
      time: '02:28',
      en: 'Tap any line to break down the grammar or practice speaking it out loud.',
      translation:
        '원하는 문장을 클릭해 문법을 분석하거나 바로 소리 내어 말해 보세요.',
      highlightWord: 'break down',
      definition: '구동사: (복잡한 내용을) 알기 쉽게 분해·분석하다',
    },
  ],
  relatedLabel: '더 많은 Tubitle 기능 & 가이드',
  relatedLinks: {
    speaking: 'YouTube AI 스피킹 튜터',
    learn: '유튜브 영어 공부 가이드',
    dictionary: '오프라인 MDX 사전 가이드',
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
