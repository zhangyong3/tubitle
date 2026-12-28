import type { Locale } from '@/paraglide/runtime.js';

export interface YouTubeAnkiLandingCopy {
  metaTitle: string;
  metaDescription: string;
  eyebrow: string;
  h1: string;
  subtitle: string;
  secondaryCta: string;
  trustItems: string[];
  heroCaption: string;
  previewEyebrow: string;
  previewTitle: string;
  previewSubtitle: string;
  cardTabs: {
    id: string;
    label: string;
    frontWord: string;
    frontSentence: string;
    backMeaning: string;
    backNote: string;
    timestamp: string;
    sourceLabel: string;
  }[];
  frontLabel: string;
  backLabel: string;
  tsvHint: string;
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
    subtitles: string;
    speaking: string;
    podcast: string;
    dictionary: string;
    pricing: string;
  };
}

const en: YouTubeAnkiLandingCopy = {
  metaTitle: 'YouTube to Anki Chrome Extension — Export Subtitles & Vocabulary (.TSV)',
  metaDescription:
    'Turn YouTube vocabulary and sentences into context-rich Anki flashcards in one click. Review free in Tubitle or export Anki-ready .tsv decks with embedded YouTube clip playback.',
  eyebrow: 'YouTube to Anki · Chrome Extension',
  h1: 'Turn YouTube Vocabulary into Context-Rich Anki Cards in One Click.',
  subtitle:
    'Stop copying sentences by hand into spreadsheets. Double-click words while watching YouTube, save full sentences with AI notes and exact timestamps, and export an Anki-ready .tsv deck whenever you are ready.',
  secondaryCta: 'Explore Bilingual Subtitles',
  trustItems: [
    'Free built-in flashcard review · Anki (.tsv) export at 1 credit / 5 items',
    'Click-to-play YouTube clips & timestamps inside Anki cards',
    'Works with local offline MDX dictionaries',
  ],
  heroCaption:
    'Review saved words in your Tubitle learning library, then export to Anki (.tsv) in one click.',
  previewEyebrow: 'What your Anki cards look like',
  previewTitle: 'Every card carries the real sentence, meaning, and timestamp',
  previewSubtitle:
    'Isolated word lists fade fast. Tubitle keeps the exact YouTube sentence, dictionary definition, AI usage note, and clickable timestamp link so you remember the context.',
  cardTabs: [
    {
      id: 'phrase',
      label: 'Phrasal Verb',
      frontWord: 'level up',
      frontSentence: 'Now it is time to level up the way you practice speaking.',
      backMeaning: 'v. to improve, upgrade, or reach a noticeably higher standard',
      backNote: 'Natural everyday idiom — much more conversational than "improve significantly".',
      timestamp: '04:12',
      sourceLabel: 'YouTube · 04:12',
    },
    {
      id: 'idiom',
      label: 'Podcast Idiom',
      frontWord: 'hit a plateau',
      frontSentence: 'Most learners hit a plateau because they only recognize words passively.',
      backMeaning: 'idiom. to stop making visible progress after a period of improvement',
      backNote: 'Commonly paired with "break through a plateau" when talking about skill building.',
      timestamp: '02:14',
      sourceLabel: 'YouTube · 02:14',
    },
    {
      id: 'nuance',
      label: 'Spoken Nuance',
      frontWord: 'off the top of my head',
      frontSentence: 'Off the top of my head, I can think of three great channels to shadow.',
      backMeaning: 'phrase. from immediate memory, without checking notes or researching',
      backNote: 'Very frequent in interviews and podcasts to soften a quick estimate.',
      timestamp: '07:45',
      sourceLabel: 'YouTube · 07:45',
    },
  ],
  frontLabel: 'Anki Front · Word + Context Sentence',
  backLabel: 'Anki Back · Definition, Note & Source Link',
  tsvHint: 'Exported as clean UTF-8 tab-separated .tsv — imports straight into Anki Desktop & AnkiWeb.',
  compareEyebrow: 'Why Anki learners use Tubitle',
  compareTitle: 'Skip the manual copy-paste minefield',
  compareOldTitle: 'Manual YouTube → Anki workflow',
  compareOldItems: [
    'Pause video, switch tabs, copy sentence, look up meaning, paste into Anki one field at a time',
    'Lose the original video timestamp so you can never re-hear the native pronunciation',
    'Hard to maintain a daily habit when card creation takes longer than watching',
    'No built-in speaking practice or audio review between Anki sessions',
  ],
  compareNewTitle: 'Tubitle YouTube → Anki workflow',
  compareNewItems: [
    'Double-click any word in YouTube subtitles to look it up and save it automatically',
    'Every saved entry keeps the full sentence, definition, AI breakdown, and clickable timestamp',
    'Export your filtered vocabulary library to Anki (.tsv) in one click (1 credit per 5 items)',
    'Review free right inside Tubitle with flashcards, listening/cloze drills, or AI review podcasts',
  ],
  stepsEyebrow: 'How it works',
  stepsTitle: 'From YouTube subtitle to Anki deck in 3 steps',
  steps: [
    {
      label: '01 · Collect naturally',
      title: 'Double-click words while watching YouTube',
      description:
        'Stay immersed in your favorite podcasts, vlogs, or lectures. Double-click any unfamiliar word to check built-in or offline MDX dictionaries — Tubitle saves it with the full sentence.',
    },
    {
      label: '02 · Enrich with AI',
      title: 'Add 1-click AI sentence notes when needed',
      description:
        'Spot an idiom or subtle phrasing? Click once for an AI breakdown of grammar, collocations, and tone, saved right beside the original clip.',
    },
    {
      label: '03 · Export to Anki',
      title: 'Download Anki (.tsv) and import in seconds',
      description:
        'Open your Tubitle learning library, click Export Anki (.tsv), and import directly into Anki Desktop via File → Import with clean tab-separated fields.',
    },
  ],
  featuresEyebrow: 'Built for serious spaced repetition',
  featuresTitle: 'Everything Anki users actually care about',
  features: [
    {
      title: 'Clean UTF-8 .TSV Format',
      description:
        'No broken HTML or messy scripts. Export clean tab-separated columns that map effortlessly to your existing Anki note types.',
    },
    {
      title: 'Exact YouTube Timestamp Links',
      description:
        'Every exported card retains its original YouTube video link and timestamp so you can jump back and re-hear the speaker anytime.',
    },
    {
      title: 'Offline MDX Dictionary Integration',
      description:
        'Use your own Oxford, Longman, Collins, or Japanese/Korean MDX dictionaries while mining sentences on YouTube — completely free.',
    },
    {
      title: 'Built-in Practice + AI Review Podcasts',
      description:
        'Short on time for manual Anki reviews? Practice inside Tubitle with flashcards, listening, and cloze drills, or turn saved lookups into an audio podcast.',
    },
  ],
  faqEyebrow: 'FAQ',
  faqTitle: 'Questions about exporting YouTube subtitles to Anki',
  faqs: [
    {
      q: 'How do credits work for Anki (.tsv) export?',
      a: 'Built-in flashcard review, dictation, cloze drills, double-click lookup, and offline MDX dictionaries in Tubitle are completely free. Exporting to Anki (.tsv) uses 1 credit per 5 exported items — included in both the Free plan (100 monthly credits) and Pro plan (1,500 monthly credits).',
    },
    {
      q: 'How do I import the .tsv file into Anki?',
      a: 'Open Anki Desktop, click File → Import, select the .tsv file downloaded from your Tubitle learning library, confirm Tab as the separator, and map each column to your Front and Back fields.',
    },
    {
      q: 'Does each exported card include the original YouTube sentence and timestamp?',
      a: 'Yes. Tubitle stores the surrounding subtitle sentence and exact video timestamp when you look up a word, so your Anki cards always preserve real native context.',
    },
    {
      q: 'Do I need AnkiConnect or complex plugins to use this?',
      a: 'No. Tubitle exports standard .tsv files directly with zero third-party bridge setup required, working smoothly on macOS, Windows, and Linux.',
    },
  ],
  finalTitle: 'Mine real English from YouTube — without slowing down',
  finalSubtitle:
    'Install free in 10 seconds, double-click words as you watch, and export clean context-rich Anki decks anytime.',
  relatedLabel: 'Explore more Tubitle pages',
  relatedLinks: {
    subtitles: 'YouTube Bilingual Subtitles',
    speaking: 'YouTube AI Speaking Tutor',
    podcast: 'AI Review Podcasts',
    dictionary: 'Offline MDX Dictionary Guide',
    pricing: 'Plans & Pricing',
  },
};

const zh: YouTubeAnkiLandingCopy = {
  metaTitle: 'YouTube 导出 Anki 插件 — 双击查词自动制卡、带原句与时间戳 (.TSV)',
  metaDescription:
    '把刷 YouTube 时双击查过的生词和好句一键导出为 Anki (.tsv) 闪卡，完整保留原句语境、释义、AI 笔记与视频跳转时间戳。免费安装 Chrome 插件。',
  eyebrow: 'YouTube → Anki · Chrome 插件',
  h1: '刷 YouTube 时顺手制卡，一键导出带原句语境的 Anki 卡组',
  subtitle:
    '不用再一边暂停视频、一边手动复制粘贴进表格。看 YouTube 时双击生词即自动记录原句与时间戳，随时一键导出标准 Anki (.tsv) 文件直接导入复习。',
  secondaryCta: '了解 YouTube 双语字幕',
  trustItems: [
    '站内闪卡免费复习 · Anki (.tsv) 按每 5 条 1 积分导出',
    '卡片背面支持点击播放 YouTube 原声片段与跳转时间戳',
    '免费支持本地离线 MDX 词典',
  ],
  heroCaption:
    '在 Tubitle 学习库中集中管理查词与收藏句，随时一键导出为 Anki (.tsv) 卡组。',
  previewEyebrow: '导出的 Anki 卡片长什么样',
  previewTitle: '每一张卡都自带真实原句、释义与原视频时间戳',
  previewSubtitle:
    '孤立背单词表很容易忘；Tubitle 会把你当时看到的 YouTube 原句、词典释义、AI 用法提示和精确时间点一起打包进卡片。',
  cardTabs: [
    {
      id: 'phrase',
      label: '高频短语',
      frontWord: 'level up',
      frontSentence: 'Now it is time to level up the way you practice speaking.',
      backMeaning: 'v. 升级、跃升到更高水平',
      backNote: '非常自然的口语表达，比正式的 "improve significantly" 更地道。',
      timestamp: '04:12',
      sourceLabel: 'YouTube · 04:12',
    },
    {
      id: 'idiom',
      label: '播客地道表达',
      frontWord: 'hit a plateau',
      frontSentence: 'Most learners hit a plateau because they only recognize words passively.',
      backMeaning: '短语：遇到瓶颈、进入停滞期',
      backNote: '常与 "break through a plateau"（突破瓶颈）成对出现在学习类视频中。',
      timestamp: '02:14',
      sourceLabel: 'YouTube · 02:14',
    },
    {
      id: 'nuance',
      label: '口语常用语',
      frontWord: 'off the top of my head',
      frontSentence: 'Off the top of my head, I can think of three great channels to shadow.',
      backMeaning: '短语：凭直觉、不假思索、随口一想',
      backNote: '访谈和播客里极高频，用于引出临时想到的例子或估算。',
      timestamp: '07:45',
      sourceLabel: 'YouTube · 07:45',
    },
  ],
  frontLabel: 'Anki 正面 · 生词 + 视频原句',
  backLabel: 'Anki 背面 · 释义、笔记与时间戳链接',
  tsvHint: '导出为标准 UTF-8 制表符分隔 .tsv 文件，可直接导入 Anki 桌面端与 AnkiWeb。',
  compareEyebrow: '为什么 Anki 用户偏爱 Tubitle',
  compareTitle: '告别繁琐的手动截句、抄词、贴链接',
  compareOldTitle: '传统手动 YouTube → Anki 流程',
  compareOldItems: [
    '频繁暂停视频、切换标签页查词、再逐个字段复制粘贴到 Anki，十分钟制不了几张卡',
    '丢掉了原视频时间戳，复习时想不起当时母语者是怎么读的',
    '制卡成本太高，坚持不到一周就放弃挖句',
    '除了刷卡外，缺乏把生词真正开口说出来的练习场景',
  ],
  compareNewTitle: 'Tubitle 自动收集 → 一键导出 Anki',
  compareNewItems: [
    '看 YouTube 字幕时双击生词查释义，自动沉淀到个人学习库',
    '每条记录完整保留原句、释义、AI 精解与可点击跳转的视频时间点',
    '随时按类型与来源筛选并一键导出标准 Anki (.tsv)（每 5 条 1 积分），无需配置复杂插件',
    '还可直接在 Tubitle 站内免费用闪卡/听写/填空复习，或一键生成通勤 AI 复习播客',
  ],
  stepsEyebrow: '3 步完成挖句制卡',
  stepsTitle: '从刷 YouTube 到导入 Anki，全程不打断观影节奏',
  steps: [
    {
      label: '01 · 顺手收集',
      title: '看 YouTube 时双击生词查词即自动记录',
      description:
        '正常看你喜欢的播客、Vlog 或科普视频，遇到生词双击即查（支持本地离线 MDX 词典），Tubitle 自动连带当前整句一并收藏。',
    },
    {
      label: '02 · AI 补充笔记',
      title: '遇到地道俚语一键生成 AI 拆解',
      description:
        '碰到长难句或地道搭配时点一下魔棒，AI 自动拆解语法、搭配与语气，笔记与原句自动关联保存。',
    },
    {
      label: '03 · 一键导出',
      title: '下载 Anki (.tsv) 秒导入卡组',
      description:
        '打开 Tubitle 学习库点击「导出 Anki (.tsv)」，在 Anki 桌面端选择 文件 → 导入 即可批量生成带原句和时间戳的闪卡。',
    },
  ],
  featuresEyebrow: '为间隔复习党打磨的细节',
  featuresTitle: 'Anki 用户真正关心的 4 件事',
  features: [
    {
      title: '纯净 UTF-8 .TSV 格式，零折腾导入',
      description:
        '不夹杂乱码 HTML，字段清晰规范，直接映射你现有的 Anki 卡片模板，无需折腾 AnkiConnect。',
    },
    {
      title: '保留原视频精确时间戳链接',
      description:
        '每张导出卡片都附带原 YouTube 视频链接与时间点，复习时随时一点跳回原片段重听发音。',
    },
    {
      title: '免费兼容本地离线 MDX 词典',
      description:
        '挖句时可以直接调用你自己的牛津、朗文、柯林斯或日语/韩语 MDX 词典，零延迟、不另收订阅费。',
    },
    {
      title: '内置多模式练习 + AI 复习播客',
      description:
        '除了导出 Anki，还能在 Tubitle 内直接做闪卡、听写、完形填空，或把本周收藏自动合成通勤复习播客。',
    },
  ],
  faqEyebrow: '常见问题',
  faqTitle: '关于 YouTube 导出 Anki 的常见疑问',
  faqs: [
    {
      q: 'Tubitle 的 Anki (.tsv) 导出如何消耗积分？',
      a: '在 Tubitle 站内直接复习闪卡、听写、完形填空，以及看 YouTube 双击查词与本地离线 MDX 词典均完全免费。导出 Anki (.tsv) 按每 5 条记录消耗 1 积分（不足 5 条按 1 积分计），免费版每月自带 100 积分、Pro 会员每月自带 1500 积分均可直接使用。',
    },
    {
      q: '导出的 .tsv 文件怎么导入到 Anki？',
      a: '打开 Anki 桌面端，点击顶部菜单「文件 → 导入」，选中从 Tubitle 学习库下载的 .tsv 文件，分隔符选择 Tab，按需映射正面与背面字段即可完成导入。',
    },
    {
      q: '导出的卡片里包含原句和视频时间戳吗？',
      a: '包含。每次你在 YouTube 字幕中双击查词时，Tubitle 都会自动记录所在原句、释义以及精确的视频时间点，导出时一并带上。',
    },
    {
      q: '需要额外安装 AnkiConnect 或配置本地端口吗？',
      a: '不需要。Tubitle 直接导出标准 .tsv 文件，Windows、macOS 和 Linux 均可开箱即用。',
    },
  ],
  finalTitle: '把每天刷的 YouTube，变成高质量 Anki 语料库',
  finalSubtitle: '10 秒免费装好插件，看片时双击查词自动记录，随时一键导出 Anki 复习。',
  relatedLabel: '探索更多 Tubitle 页面',
  relatedLinks: {
    subtitles: 'YouTube 双语字幕插件',
    speaking: 'YouTube AI 语音口语陪练',
    podcast: 'AI 个人复习播客',
    dictionary: '离线 MDX 词典教程',
    pricing: '会员方案与早鸟价',
  },
};

const zhTW: YouTubeAnkiLandingCopy = {
  ...zh,
  metaTitle: 'YouTube 匯出 Anki 外掛 — 雙擊查字自動製卡、附原句與時間戳 (.TSV)',
  metaDescription:
    '把看 YouTube 時雙擊查過的單字與好句一鍵匯出為 Anki (.tsv) 閃卡，完整保留原句語境、釋義、AI 筆記與影片跳轉時間戳。免費安裝 Chrome 外掛。',
  eyebrow: 'YouTube → Anki · Chrome 外掛',
  h1: '看 YouTube 時順手製卡，一鍵匯出附原句語境的 Anki 牌組',
  subtitle:
    '不用再一邊暫停影片、一邊手動複製貼上進試算表。看 YouTube 時雙擊單字即自動記錄原句與時間戳，隨時一鍵匯出標準 Anki (.tsv) 檔案直接匯入複習。',
  secondaryCta: '了解 YouTube 雙語字幕',
  trustItems: [
    '站內閃卡免費複習 · Anki (.tsv) 每 5 條消耗 1 積分匯出',
    '卡片背面支援點擊播放 YouTube 原聲片段與跳轉時間戳',
    '免費支援本地離線 MDX 詞典',
  ],
  relatedLabel: '探索更多 Tubitle 頁面',
  relatedLinks: {
    subtitles: 'YouTube 雙語字幕外掛',
    speaking: 'YouTube AI 語音口說陪練',
    podcast: 'AI 個人複習播客',
    dictionary: '離線 MDX 詞典教學',
    pricing: '方案與早鳥價',
  },
};

const ja: YouTubeAnkiLandingCopy = {
  ...en,
  metaTitle: 'YouTube から Anki へ一括出力 Chrome 拡張機能 — 文脈・タイムスタンプ付き (.TSV)',
  metaDescription:
    'YouTube 視聴中にダブルクリックで調べた単語と英文を、そのまま Anki 用 .tsv ファイルにワンクリック出力。原文・意味・動画タイムスタンプを自動で保存します。',
  eyebrow: 'YouTube → Anki · Chrome 拡張機能',
  h1: 'YouTube の生きた英文を、ワンクリックで Anki カードに。',
  subtitle:
    '手作業のコピペは不要。YouTube 字幕の単語をダブルクリックして辞書を引くだけで、原文とタイムスタンプを自動保存し、いつでも Anki (.tsv) へ出力できます。',
  secondaryCta: 'YouTube バイリンガル字幕を見る',
  trustItems: [
    'Tubitle 内のフラッシュカード復習は無料 · Anki (.tsv) は 5 件ごとに 1 クレジット',
    '原文と動画クリップ再生・タイムスタンプを自動保持',
    'オフライン MDX 辞書に無料対応',
  ],
  frontLabel: 'Anki 表面 · 単語 + 動画の原文',
  backLabel: 'Anki 裏面 · 意味・解説・タイムスタンプ',
  cardTabs: [
    {
      id: 'phrase',
      label: '頻出句動詞',
      frontWord: 'level up',
      frontSentence: 'Now it is time to level up the way you practice speaking.',
      backMeaning: 'v. レベルアップする、一段階引き上げる',
      backNote: '日常会話でよく使われる自然な表現。',
      timestamp: '04:12',
      sourceLabel: 'YouTube · 04:12',
    },
    {
      id: 'idiom',
      label: 'ポッドキャスト表現',
      frontWord: 'hit a plateau',
      frontSentence: 'Most learners hit a plateau because they only recognize words passively.',
      backMeaning: 'イディオム：伸び悩む、停滞期に入る',
      backNote: '語学やトレーニングの文脈で頻出のフレーズ。',
      timestamp: '02:14',
      sourceLabel: 'YouTube · 02:14',
    },
    {
      id: 'nuance',
      label: '会話の決まり文句',
      frontWord: 'off the top of my head',
      frontSentence: 'Off the top of my head, I can think of three great channels to shadow.',
      backMeaning: '表現：パッと思いつく限りでは、即座に言うと',
      backNote: 'インタビューやポッドキャストで非常によく使われます。',
      timestamp: '07:45',
      sourceLabel: 'YouTube · 07:45',
    },
  ],
  relatedLabel: '関連ページ',
  relatedLinks: {
    subtitles: 'YouTube バイリンガル字幕',
    speaking: 'YouTube AI 英会話チューター',
    podcast: 'AI 復習ポッドキャスト',
    dictionary: 'オフライン MDX 辞書ガイド',
    pricing: '料金プラン',
  },
};

const ko: YouTubeAnkiLandingCopy = {
  ...en,
  metaTitle: '유튜브 Anki 내보내기 크롬 확장 프로그램 — 예문·타임스탬프 포함 (.TSV)',
  metaDescription:
    '유튜브를 보며 더블클릭으로 찾은 단어와 문장을 클릭 한 번에 Anki(.tsv) 플래시카드로 내보내세요. 원문 예문, 뜻, AI 해설, 영상 타임스탬프가 모두 유지됩니다.',
  eyebrow: 'YouTube → Anki · Chrome 확장 프로그램',
  h1: '유튜브에서 찾은 영어 표현을 클릭 한 번에 Anki 카드로.',
  subtitle:
    '일일이 복사해 붙여 넣지 마세요. 유튜브 자막에서 단어를 더블클릭하면 원문과 타임스탬프가 자동 저장되어 언제든 Anki(.tsv) 덱으로 내보낼 수 있습니다.',
  secondaryCta: '유튜브 이중 자막 보기',
  trustItems: [
    'Tubitle 내 플래시카드 복습 무료 · Anki (.tsv)는 5개당 1크레딧',
    '원문 예문 & 유튜브 구간 재생·타임스탬프 자동 포함',
    '오프라인 MDX 사전 무료 지원',
  ],
  frontLabel: 'Anki 앞면 · 단어 + 영상 원문',
  backLabel: 'Anki 뒷면 · 뜻, 메모 및 타임스탬프 링크',
  cardTabs: [
    {
      id: 'phrase',
      label: '자주 쓰는 구동사',
      frontWord: 'level up',
      frontSentence: 'Now it is time to level up the way you practice speaking.',
      backMeaning: 'v. 한 단계 끌어올리다, 실력을 업그레이드하다',
      backNote: '일상 회화에서 매우 자연스럽게 쓰이는 표현입니다.',
      timestamp: '04:12',
      sourceLabel: 'YouTube · 04:12',
    },
    {
      id: 'idiom',
      label: '팟캐스트 관용구',
      frontWord: 'hit a plateau',
      frontSentence: 'Most learners hit a plateau because they only recognize words passively.',
      backMeaning: '관용구: 정체기에 부딪히다, 실력이 제자리걸음하다',
      backNote: '학습·운동 관련 영상에서 자주 나오는 핵심 표현입니다.',
      timestamp: '02:14',
      sourceLabel: 'YouTube · 02:14',
    },
    {
      id: 'nuance',
      label: '회화 표현',
      frontWord: 'off the top of my head',
      frontSentence: 'Off the top of my head, I can think of three great channels to shadow.',
      backMeaning: '표현: 당장 머릿속에 떠오르는 대로, 즉석에서 말하자면',
      backNote: '인터뷰나 팟캐스트에서 가볍게 예시를 들 때 자주 씁니다.',
      timestamp: '07:45',
      sourceLabel: 'YouTube · 07:45',
    },
  ],
  relatedLabel: '더 많은 Tubitle 페이지',
  relatedLinks: {
    subtitles: '유튜브 이중 자막',
    speaking: 'YouTube AI 스피킹 튜터',
    podcast: 'AI 복습 팟캐스트',
    dictionary: '오프라인 MDX 사전 가이드',
    pricing: '요금제 안내',
  },
};

const COPY_BY_LOCALE: Record<Locale, YouTubeAnkiLandingCopy> = {
  en,
  zh,
  'zh-TW': zhTW,
  ja,
  ko,
};

export interface AnkiShowcaseItem {
  id: 'word' | 'sentence';
  badge: string;
  platform: string;
  title: string;
  subtitle: string;
  image: string;
  imageAlt: string;
  video?: string;
  videoPoster?: string;
  videoBadge?: string;
  width: number;
  height: number;
  highlights: string[];
}

export interface AnkiHeroTab {
  id: 'capture' | 'library';
  label: string;
  url: string;
  badge: string;
  image: string;
  imageAlt: string;
  width: number;
  height: number;
  caption: string;
}

export interface AnkiShowcaseCopy {
  zoomHint: string;
  closePreview: string;
  heroTabs: [AnkiHeroTab, AnkiHeroTab];
  cards: [AnkiShowcaseItem, AnkiShowcaseItem];
}

const SHOWCASE_BY_LOCALE: Record<Locale, AnkiShowcaseCopy> = {
  en: {
    zoomHint: 'Click to zoom',
    closePreview: 'Close preview',
    heroTabs: [
      {
        id: 'capture',
        label: '1. Double-click on YouTube',
        url: 'youtube.com/watch',
        badge: 'Double-click "legitimate" · 3:42',
        image: '/images/product/anki-youtube-lookup.webp',
        imageAlt:
          'Double-click legitimate in YouTube bilingual subtitles to open instant dictionary lookup and save context',
        width: 1345,
        height: 551,
        caption:
          'Step 1: Double-click any word in YouTube bilingual subtitles — Tubitle captures the word, sentence, and 3:42 timestamp automatically.',
      },
      {
        id: 'library',
        label: '2. Review & Export to Anki',
        url: 'tubitle.com/learning-library',
        badge: 'Anki .TSV Export',
        image: '/images/product/anki-library-review.webp',
        imageAlt:
          'Tubitle learning library showing saved YouTube words and sentences with video clip replay and one-click Anki export',
        width: 1305,
        height: 925,
        caption:
          'Step 2: Everything syncs to your Tubitle learning library — review with clip replay or export to Anki (.tsv) in one click.',
      },
    ],
    cards: [
      {
        id: 'word',
        badge: 'Word Card',
        platform: 'AnkiWeb · AnkiMobile · Desktop',
        title: 'Embedded YouTube clip + bilingual dictionary',
        subtitle:
          'Review every word inside the exact video moment with context sentence, IPA audio, and structured definitions.',
        image: '/images/product/anki-card-word.webp',
        imageAlt:
          'Tubitle exported Anki word card for legitimate with embedded YouTube video clip, context sentence, and dictionary definitions',
        width: 578,
        height: 1118,
        highlights: [
          'Embedded YouTube clip pinned to the exact timestamp (3:41)',
          'Original context sentence with highlighted target word & translation',
          'Full IPA phonetics, audio button, and bilingual dictionary entries',
        ],
      },
      {
        id: 'sentence',
        badge: 'Sentence Breakdown Card',
        platform: 'AnkiWeb · AnkiMobile · Desktop',
        title: '4-second clip replay + AI grammar & CEFR notes',
        subtitle:
          'Save tricky native expressions with a dedicated clip player, sentence structure notes, and B1/B2 vocabulary breakdown.',
        image: '/images/product/anki-card-sentence.webp',
        imageAlt:
          'Tubitle exported Anki sentence breakdown card with 4-second playable YouTube clip, grammar structure, and CEFR vocabulary notes',
        video: '/images/product/anki-replay.mp4',
        videoPoster: '/images/product/anki-replay-poster.webp',
        videoBadge: '5s Live Video',
        width: 579,
        height: 1117,
        highlights: [
          'One-tap clip replay (2:50 – 2:54 · 4s) right inside Anki',
          'Clear translation and sentence structure explanation',
          'CEFR-leveled vocabulary & idiomatic phrases with examples',
        ],
      },
    ],
  },
  zh: {
    zoomHint: '点击查看大图',
    closePreview: '关闭预览',
    heroTabs: [
      {
        id: 'capture',
        label: '1. YouTube 双击查词',
        url: 'youtube.com/watch',
        badge: '双击字幕 "legitimate" · 3:42',
        image: '/images/product/anki-youtube-lookup.webp',
        imageAlt:
          '在 YouTube 双语字幕中双击 legitimate 弹出即时词典查词并自动记录原句语境与时间戳',
        width: 1345,
        height: 551,
        caption:
          '第 1 步：看 YouTube 时直接双击字幕里的生词，Tubitle 自动记录词义、整句语境与 3:42 时间戳。',
      },
      {
        id: 'library',
        label: '2. 学习库复盘与导出 Anki',
        url: 'tubitle.com/learning-library',
        badge: '一键导出 Anki .TSV',
        image: '/images/product/anki-library-review.webp',
        imageAlt:
          'Tubitle 我的学习库展示已保存的 YouTube 词汇与难句，支持原片重播与一键导出 Anki',
        width: 1305,
        height: 925,
        caption:
          '第 2 步：查过的词与难句自动汇总进学习库，可随时回播原片，或一键导出为 Anki 牌组（.tsv）。',
      },
    ],
    cards: [
      {
        id: 'word',
        badge: '单词复习卡',
        platform: 'AnkiWeb · 手机端 · 桌面端',
        title: '内嵌原片片段 + 语境原句 + 双语词典',
        subtitle:
          '在 Anki 里直接重播视频原声，同步对照高亮例句、音标发音与结构化双语释义。',
        image: '/images/product/anki-card-word.webp',
        imageAlt:
          'Tubitle 导出的 Anki 单词卡片示例：包含内嵌 YouTube 视频片段、语境原句和双语词典释义',
        width: 578,
        height: 1118,
        highlights: [
          '内嵌 YouTube 原片播放器，精准定位到查词时间戳（3:41）',
          '高亮展示原句语境与中文对照，拒绝孤立死记硬背',
          '完整保留音标、朗读按钮与 FreeDictionary 双语释义',
        ],
      },
      {
        id: 'sentence',
        badge: 'AI 难句精析卡',
        platform: 'AnkiWeb · 手机端 · 桌面端',
        title: '4 秒片段一键重播 + AI 语法与 CEFR 拆解',
        subtitle:
          '收藏地道表达与长难句，自带片段播放器、句型结构拆解及 B1/B2 核心词汇短语。',
        image: '/images/product/anki-card-sentence.webp',
        imageAlt:
          'Tubitle 导出的 Anki 难句精析卡片示例：包含 4 秒片段重播、句型结构分析和 CEFR 词汇短语',
        video: '/images/product/anki-replay.mp4',
        videoPoster: '/images/product/anki-replay-poster.webp',
        videoBadge: '5秒实机演示',
        width: 579,
        height: 1117,
        highlights: [
          '卡片内一键重播原片片段（2:50 – 2:54 · 4s），练听力更自然',
          '附带地道翻译与语法结构解析，复习时一眼看懂',
          '自动提炼 CEFR B1/B2 级别词汇与高频短语搭配',
        ],
      },
    ],
  },
  'zh-TW': {
    zoomHint: '點擊檢視大圖',
    closePreview: '關閉預覽',
    heroTabs: [
      {
        id: 'capture',
        label: '1. YouTube 雙擊查詞',
        url: 'youtube.com/watch',
        badge: '雙擊字幕 "legitimate" · 3:42',
        image: '/images/product/anki-youtube-lookup.webp',
        imageAlt:
          '在 YouTube 雙語字幕中雙擊 legitimate 立即查詞並自動記錄原句語境與時間戳',
        width: 1345,
        height: 551,
        caption:
          '第 1 步：看 YouTube 時直接雙擊字幕中的生字，Tubitle 自動記錄詞義、整句語境與 3:42 時間戳。',
      },
      {
        id: 'library',
        label: '2. 學習庫複習與匯出 Anki',
        url: 'tubitle.com/learning-library',
        badge: '一鍵匯出 Anki .TSV',
        image: '/images/product/anki-library-review.webp',
        imageAlt:
          'Tubitle 我的學習庫顯示已收藏的 YouTube 單字與難句，支援原片重播與一鍵匯出 Anki',
        width: 1305,
        height: 925,
        caption:
          '第 2 步：查過的字詞與難句自動同步到學習庫，可隨時重播原片，或一鍵匯出 Anki 牌組（.tsv）。',
      },
    ],
    cards: [
      {
        id: 'word',
        badge: '單字複習卡',
        platform: 'AnkiWeb · 手機版 · 桌面版',
        title: '內嵌原片片段 + 語境原句 + 雙語詞典',
        subtitle:
          '在 Anki 內直接重播影片原聲，同步對照高亮例句、音標發音與結構化雙語釋義。',
        image: '/images/product/anki-card-word.webp',
        imageAlt:
          'Tubitle 匯出的 Anki 單字卡片範例：包含內嵌 YouTube 影片片段、語境原句與雙語詞典釋義',
        width: 578,
        height: 1118,
        highlights: [
          '內嵌 YouTube 原片播放器，精準定位查詞時間戳（3:41）',
          '高亮呈現原句語境與中文翻譯，告別孤立背單字',
          '完整保留音標、發音按鈕與雙語詞典條目',
        ],
      },
      {
        id: 'sentence',
        badge: 'AI 難句精析卡',
        platform: 'AnkiWeb · 手機版 · 桌面版',
        title: '4 秒片段一鍵重播 + AI 語法與 CEFR 拆解',
        subtitle:
          '收藏道地表達與長難句，自帶片段播放器、句型結構解析與 B1/B2 核心詞彙片語。',
        image: '/images/product/anki-card-sentence.webp',
        imageAlt:
          'Tubitle 匯出的 Anki 難句精析卡片範例：包含 4 秒片段重播、句型結構分析與 CEFR 詞彙片語',
        video: '/images/product/anki-replay.mp4',
        videoPoster: '/images/product/anki-replay-poster.webp',
        videoBadge: '5秒實機演示',
        width: 579,
        height: 1117,
        highlights: [
          '卡片內一鍵重播原片片段（2:50 – 2:54 · 4s）',
          '附帶自然譯文與語法結構拆解，複習一目了然',
          '自動整理 CEFR B1/B2 級別單字與道地片語例句',
        ],
      },
    ],
  },
  ja: {
    zoomHint: 'クリックで拡大',
    closePreview: 'プレビューを閉じる',
    heroTabs: [
      {
        id: 'capture',
        label: '1. YouTube でダブルクリック検索',
        url: 'youtube.com/watch',
        badge: '字幕 "legitimate" を検索 · 3:42',
        image: '/images/product/anki-youtube-lookup.webp',
        imageAlt:
          'YouTube のバイリンガル字幕で legitimate をダブルクリックし、辞書解説と文脈を自動保存',
        width: 1345,
        height: 551,
        caption:
          'ステップ 1：YouTube の字幕から知らない単語をダブルクリックするだけで、意味・例文・3:42 のタイムスタンプを自動保存。',
      },
      {
        id: 'library',
        label: '2. 学習ライブラリから Anki 出力',
        url: 'tubitle.com/learning-library',
        badge: 'Anki .TSV エクスポート',
        image: '/images/product/anki-library-review.webp',
        imageAlt:
          'Tubitle 学習ライブラリで保存済みの単語・フレーズを動画付きで復習し、ワンクリックで Anki へ出力',
        width: 1305,
        height: 925,
        caption:
          'ステップ 2：保存した単語と文は学習ライブラリに自動同期。動画クリップで復習し、ワンクリックで Anki（.tsv）へ出力。',
      },
    ],
    cards: [
      {
        id: 'word',
        badge: '単語カード',
        platform: 'AnkiWeb · モバイル · デスクトップ',
        title: 'YouTube クリップ埋め込み + バイリンガル辞書',
        subtitle:
          '動画の該当シーンを Anki 内で再生しながら、例文・発音記号・辞書解説をまとめて復習できます。',
        image: '/images/product/anki-card-word.webp',
        imageAlt:
          'Tubitle からエクスポートした Anki 単語カード：YouTube クリップ、文脈例文、辞書解説を表示',
        width: 578,
        height: 1118,
        highlights: [
          '調べた瞬間のタイムスタンプ（3:41）付き YouTube プレイヤーを内蔵',
          '対象単語をハイライトした文脈例文と対訳をそのまま保存',
          '発音記号・音声再生・複数品詞の辞書定義を構造化表示',
        ],
      },
      {
        id: 'sentence',
        badge: 'AI 文解析カード',
        platform: 'AnkiWeb · モバイル · デスクトップ',
        title: '4 秒クリップ再生 + AI 構文・CEFR 解説',
        subtitle:
          'ネイティブの自然な表現を、専用クリップ再生・構文解説・B1/B2 重要語彙付きで復習できます。',
        image: '/images/product/anki-card-sentence.webp',
        imageAlt:
          'Tubitle からエクスポートした Anki 文解析カード：4 秒クリップ再生、構文解説、CEFR 語彙を表示',
        video: '/images/product/anki-replay.mp4',
        videoPoster: '/images/product/anki-replay-poster.webp',
        videoBadge: '5秒実機デモ',
        width: 579,
        height: 1117,
        highlights: [
          'Anki 内で 2:50 – 2:54（4秒）のクリップをワンタップ再生',
          '自然な訳文と文構造・ニュアンスのわかりやすい解説付き',
          'CEFR B1/B2 レベルの語彙とイディオムを例文付きで整理',
        ],
      },
    ],
  },
  ko: {
    zoomHint: '클릭하여 확대',
    closePreview: '미리보기 닫기',
    heroTabs: [
      {
        id: 'capture',
        label: '1. 유튜브 자막 더블클릭 검색',
        url: 'youtube.com/watch',
        badge: '자막 "legitimate" 검색 · 3:42',
        image: '/images/product/anki-youtube-lookup.webp',
        imageAlt:
          '유튜브 이중 자막에서 legitimate 단어를 더블클릭해 즉시 사전을 조회하고 문맥과 타임스탬프를 저장',
        width: 1345,
        height: 551,
        caption:
          '1단계: 유튜브 이중 자막에서 모르는 단어를 더블클릭하면 뜻, 원문 문장, 3:42 타임스탬프가 자동 저장됩니다.',
      },
      {
        id: 'library',
        label: '2. 학습 라이브러리 · Anki 내보내기',
        url: 'tubitle.com/learning-library',
        badge: 'Anki .TSV 내보내기',
        image: '/images/product/anki-library-review.webp',
        imageAlt:
          'Tubitle 학습 라이브러리에서 저장한 유튜브 단어와 문장을 영상과 함께 복습하고 원클릭으로 Anki 내보내기',
        width: 1305,
        height: 925,
        caption:
          '2단계: 저장된 단어와 문장이 학습 라이브러리에 자동 동기화되어, 원클릭으로 Anki(.tsv) 덱으로 내보낼 수 있습니다.',
      },
    ],
    cards: [
      {
        id: 'word',
        badge: '단어 복습 카드',
        platform: 'AnkiWeb · 모바일 · 데스크톱',
        title: '유튜브 클립 내장 + 문맥 예문 + 이중 언어 사전',
        subtitle:
          'Anki 카드 안에서 원래 영상 장면을 바로 재생하며 문맥 예문, 발음기호, 사전 뜻풀이를 함께 복습하세요.',
        image: '/images/product/anki-card-word.webp',
        imageAlt:
          'Tubitle에서 내보낸 Anki 단어 카드 예시: 유튜브 클립, 문맥 예문, 사전 정의 포함',
        width: 578,
        height: 1118,
        highlights: [
          '단어를 찾은 정확한 타임스탬프(3:41)로 내장 유튜브 클립 재생',
          '대상 단어가 강조된 원문 문맥과 번역을 함께 수록',
          '발음기호, 음성 재생, 품사별 사전 정의를 깔끔하게 정리',
        ],
      },
      {
        id: 'sentence',
        badge: 'AI 문장 분석 카드',
        platform: 'AnkiWeb · 모바일 · 데스크톱',
        title: '4초 클립 반복 재생 + AI 구문·CEFR 해설',
        subtitle:
          '원어민 표현과 까다로운 문장을 전용 클립 플레이어, 구문 분석, B1/B2 핵심 어휘와 함께 복습합니다.',
        image: '/images/product/anki-card-sentence.webp',
        imageAlt:
          'Tubitle에서 내보낸 Anki 문장 분석 카드 예시: 4초 클립 재생, 구문 해설, CEFR 어휘 포함',
        video: '/images/product/anki-replay.mp4',
        videoPoster: '/images/product/anki-replay-poster.webp',
        videoBadge: '5초 실기 데모',
        width: 579,
        height: 1117,
        highlights: [
          'Anki 안에서 2:50 – 2:54(4초) 영상 클립을 원탭으로 반복 재생',
          '자연스러운 번역과 문장 구조·뉘앙스 분석 제공',
          'CEFR B1/B2 등급 핵심 어휘와 관용 표현 예문 자동 정리',
        ],
      },
    ],
  },
};

export function getAnkiShowcaseCopy(locale: Locale): AnkiShowcaseCopy {
  return SHOWCASE_BY_LOCALE[locale] ?? SHOWCASE_BY_LOCALE.en;
}

export function getYouTubeAnkiCopy(locale: Locale): YouTubeAnkiLandingCopy {
  return COPY_BY_LOCALE[locale] ?? en;
}
