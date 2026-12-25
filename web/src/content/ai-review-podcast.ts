import type { Locale } from '@/paraglide/runtime.js';

export interface ReviewPodcastLandingCopy {
  metaTitle: string;
  metaDescription: string;
  eyebrow: string;
  h1: string;
  subtitle: string;
  secondaryCta: string;
  trustItems: string[];
  playerEyebrow: string;
  playerTitle: string;
  playerSubtitle: string;
  episodeTitle: string;
  episodeMeta: string;
  sampleNote: string;
  episodeLines: {
    tag: string;
    time: string;
    pct: string;
    text: string;
    isEnglish?: boolean;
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
    subtitles: string;
    anki: string;
    learn: string;
    pricing: string;
  };
}

const en: ReviewPodcastLandingCopy = {
  metaTitle: 'AI Personal Review Podcast — Turn Saved YouTube Vocabulary into Audio',
  metaDescription:
    'Turn the words and sentences you looked up on YouTube into a personal narrated review podcast. Review hands-free on your commute, walk, or workout with natural context and examples.',
  eyebrow: 'Personal AI Review Podcast · Pro & 7-Day Trial',
  h1: 'Turn This Week’s YouTube Lookups into Your Personal Review Podcast.',
  subtitle:
    'Most saved words sit forgotten in a notebook. Tubitle weaves the exact words and sentences you looked up on YouTube into a calm, narrated 5-minute review podcast you can listen to while walking or commuting.',
  secondaryCta: 'Explore YouTube to Anki',
  trustItems: [
    'Generated from your own YouTube lookups',
    'Hands-free review on commute or walks',
    'Included in Pro ($6.90/mo Early Bird) & 7-day trial',
  ],
  playerEyebrow: 'Interactive episode preview',
  playerTitle: 'Hear how a 5-minute personal review episode flows',
  playerSubtitle:
    'Click any segment below to preview how Tubitle turns your saved YouTube expressions into spoken explanations, original video context, and fresh everyday examples.',
  episodeTitle: 'Weekly Personal Review · Ep. 12',
  episodeMeta: '5 min · 8 expressions from 3 YouTube videos',
  sampleNote: 'Sample episode structure — your real episodes are built from the exact words you saved.',
  episodeLines: [
    {
      tag: 'Recap',
      time: '00:18',
      pct: '18%',
      text: 'Welcome back! Today we are reviewing 8 expressions you saved this week from podcasts and documentaries.',
    },
    {
      tag: 'Original Line',
      time: '01:42',
      pct: '52%',
      text: '“Most learners hit a plateau because they only recognize words passively.” — Notice how “hit a plateau” describes a pause in progress.',
      isEnglish: true,
    },
    {
      tag: 'Active Prompt',
      time: '03:55',
      pct: '84%',
      text: 'Try saying it out loud: “Whenever I hit a plateau, I switch to shadowing shorter clips.”',
      isEnglish: true,
    },
  ],
  compareEyebrow: 'Why audio review sticks',
  compareTitle: 'Reviewing should not require another hour of screen time',
  compareOldTitle: 'Traditional vocabulary lists',
  compareOldItems: [
    'Saved words pile up in a silent list you rarely open after a long workday',
    'Staring at flashcards on a phone screen is hard during commutes, walks, or chores',
    'Generic English podcasts teach random words you did not choose or care about',
    'Zero connection back to the YouTube videos where you originally heard the phrase',
  ],
  compareNewTitle: 'Tubitle Personal Review Podcasts',
  compareNewItems: [
    'Built exclusively from the exact YouTube words and sentences you personally looked up',
    'Hands-free, screen-free listening during commutes, gym sessions, or evening walks',
    'Explains meaning, nuance, and fresh examples in natural spoken rhythm',
    'Pairs seamlessly with your Tubitle learning library, Anki (.tsv), and AI speaking tutor',
  ],
  stepsEyebrow: 'How it works',
  stepsTitle: 'From casual YouTube watching to commute-ready audio in 3 steps',
  steps: [
    {
      label: '01 · Watch & Look Up',
      title: 'Double-click unfamiliar words while watching YouTube',
      description:
        'Keep watching the channels you love. Every word you double-click and every sentence you analyze is saved automatically to your Tubitle learning library.',
    },
    {
      label: '02 · Generate Episode',
      title: 'Turn recent lookups into a narrated review episode',
      description:
        'Tubitle groups your saved vocabulary and sentences into a structured, natural-sounding audio episode with clear explanations and real-world usage.',
    },
    {
      label: '03 · Listen Anywhere',
      title: 'Play hands-free on web, iOS, or Android',
      description:
        'Hit play on your commute or walk. Re-hearing your own saved expressions in spoken context makes them stick effortlessly.',
    },
  ],
  featuresEyebrow: 'Designed for real-life retention',
  featuresTitle: 'Why learners love personal review podcasts',
  features: [
    {
      title: '100% Personalized to Your Library',
      description:
        'No generic textbook word lists. Every episode reflects the exact videos, topics, and phrases you chose to explore.',
    },
    {
      title: 'Context + Fresh Examples Together',
      description:
        'Revisit the original YouTube line where you met the word, then hear it reused in a natural everyday sentence.',
    },
    {
      title: 'Synchronized Transcript & Playback',
      description:
        'Listen eyes-free when moving, or glance at the synced transcript and tap any line to replay when you want a closer look.',
    },
    {
      title: 'Part of Your All-in-One Pro Plan',
      description:
        'Included with Pro ($6.90/mo Early Bird or $59/yr, with a 7-day no-card trial) alongside AI voice speaking, AI translation, and unlimited library storage.',
    },
  ],
  faqEyebrow: 'FAQ',
  faqTitle: 'Questions about AI personal review podcasts',
  faqs: [
    {
      q: 'What goes into my personal review podcast?',
      a: 'Your episodes are generated directly from the words you double-clicked and the sentences you saved or analyzed in your Tubitle learning library while watching YouTube.',
    },
    {
      q: 'How long is each review episode?',
      a: 'Episodes are designed to be concise and easy to finish — typically a few minutes long so you can replay them on a short walk, commute, or coffee break.',
    },
    {
      q: 'Can I listen to my review podcasts on my phone?',
      a: 'Yes. Your generated episodes sync to your Tubitle account so you can listen on the web or in the Tubitle mobile experience.',
    },
    {
      q: 'Is the review podcast included in the 7-day Pro trial?',
      a: 'Yes. New users can claim a 7-day no-card Pro trial to experience personal review podcasts, AI voice speaking modes, and AI sentence analysis.',
    },
  ],
  finalTitle: 'Turn dead commute time into effortless English retention',
  finalSubtitle:
    'Start watching YouTube with Tubitle today and let your own saved words become your favorite 5-minute podcast.',
  relatedLabel: 'Explore more Tubitle pages',
  relatedLinks: {
    speaking: 'YouTube AI Speaking Tutor',
    subtitles: 'YouTube Bilingual Subtitles',
    anki: 'YouTube to Anki Export',
    learn: 'Learn English with YouTube Guide',
    pricing: 'Plans & Pricing',
  },
};

const zh: ReviewPodcastLandingCopy = {
  metaTitle: 'AI 个人复习播客 — 把你刷 YouTube 查过的生词自动变成通勤播客',
  metaDescription:
    '不再让收藏的生词躺在生词本里吃灰。Tubitle 自动把你本周在 YouTube 双击查过的单词与好句合成专属 AI 复习播客，通勤、散步、健身闭眼就能复习。',
  eyebrow: '个人 AI 复习播客 · Pro 与 7 天试用专享',
  h1: '把你本周在 YouTube 查过的生词，自动变成专属复习播客',
  subtitle:
    '大多数收藏的单词和好句，关掉网页后就再也没打开过。Tubitle 把你在 YouTube 双击查过的词与原句编排成一期 5 分钟自然人声播客，通勤、散步、做家务时就能轻松磨耳朵巩固。',
  secondaryCta: '了解 YouTube 导出 Anki',
  trustItems: [
    '100% 基于你自己查过的 YouTube 生词生成',
    '通勤/散步免看屏轻松复习',
    '包含在 Pro（早鸟 $6.90/月）与 7 天免绑卡试用中',
  ],
  playerEyebrow: '互动节目结构预览',
  playerTitle: '听听一期 5 分钟个人复习播客是如何编排的',
  playerSubtitle:
    '点击下方任意段落，看看 Tubitle 如何把你收藏的 YouTube 表达串联成讲解、原句回放与新场景例句。',
  episodeTitle: '本周个人复习 · Ep. 12',
  episodeMeta: '约 5 分钟 · 来自你本周看过的 3 条 YouTube 视频（8 个表达）',
  sampleNote: '示例节目结构 —— 你的真实播客完全根据个人学习库中收藏的生词与原句生成。',
  episodeLines: [
    {
      tag: '开场回顾',
      time: '00:18',
      pct: '18%',
      text: '欢迎回来！今天我们用 5 分钟，一起复习你这周在播客和纪录片里收藏的 8 个高频表达。',
    },
    {
      tag: '原句语境',
      time: '01:42',
      pct: '52%',
      text: '“Most learners hit a plateau because they only recognize words passively.” —— 这里的 hit a plateau 专门形容“进步一段后遇到瓶颈”。',
      isEnglish: true,
    },
    {
      tag: '跟读造句',
      time: '03:55',
      pct: '84%',
      text: '试着跟我大声念一遍新例句：“Whenever I hit a plateau, I switch to shadowing shorter clips.”',
      isEnglish: true,
    },
  ],
  compareEyebrow: '为什么「听播客复习」更容易坚持',
  compareTitle: '复习英语，不该再占用你额外一小时盯屏幕的时间',
  compareOldTitle: '传统生词本 / 刷闪卡',
  compareOldItems: [
    '辛苦收藏了几百个词，下班累了根本不想打开枯燥的单词表',
    '坐地铁、散步、做饭时没法一直低头盯着手机屏幕刷卡',
    '市面上的通用英语播客讲的词你并不关心，和自己看的内容毫无关联',
    '脱离了当初看 YouTube 时的真实语境，背了很快又忘',
  ],
  compareNewTitle: 'Tubitle 个人 AI 复习播客',
  compareNewItems: [
    '完全围绕你本周自己在 YouTube 查过的词与收藏句量身定制',
    '通勤、散步、健身戴上耳机就能复习，零额外屏幕负担',
    '把原句语境、中文/目标语讲解与新例句自然串联，听着听着就记住',
    '与学习库、Anki (.tsv) 导出和 AI 语音陪练无缝打通',
  ],
  stepsEyebrow: '3 步开启听觉复习',
  stepsTitle: '从日常刷 YouTube 到通勤专属播客，全自动流转',
  steps: [
    {
      label: '01 · 正常看片查词',
      title: '看 YouTube 时双击查词自动沉淀到学习库',
      description:
        '照常刷你喜欢的频道，每次双击查词和 AI 逐句精解都会自动记录进你的个人学习库，无需手动整理。',
    },
    {
      label: '02 · 一键合成播客',
      title: '把近期生词与原句编排成自然人声节目',
      description:
        'Tubitle 自动串联你的高频生词、原视频句子与实用拓展例句，生成节奏舒缓、吐字清晰的专属复习音频。',
    },
    {
      label: '03 · 碎片时间巩固',
      title: '网页端或手机端随时播放，反复磨耳朵',
      description:
        '通勤路上、散步或睡前点开就能听，在真实声音语境里把“认得”变成“脱口而出”。',
    },
  ],
  featuresEyebrow: '为真实生活节奏设计',
  featuresTitle: '为什么学习者把复习播客当成最爱的功能',
  features: [
    {
      title: '100% 专属你的个人语料',
      description:
        '不塞无关词库，每一期内容都精准对应你最近看过的频道、兴趣话题与卡壳的句子。',
    },
    {
      title: '原句回放 + 地道拓展例句',
      description:
        '先唤起你在原视频里的记忆画面，再通过新的日常例句帮你完成举一反三。',
    },
    {
      title: '音频播放 + 同步文稿高亮',
      description:
        '走路时盲听复习，想细看拼写时打开同步文稿点哪句听哪句。',
    },
    {
      title: '已包含在 Pro 会员与 7 天试用中',
      description:
        '无需额外单买播客软件，Pro 会员（早鸟 $6.90/月 或 $59/年，新用户 7 天免绑卡试用）一站包含双语精翻、AI 语聊与复习播客。',
    },
  ],
  faqEyebrow: '常见问题',
  faqTitle: '关于 AI 个人复习播客的常见疑问',
  faqs: [
    {
      q: '个人复习播客的内容是从哪里来的？',
      a: '完全来自你在 YouTube 看视频时通过 Tubitle 双击查过的单词、收藏的字幕原句以及做过 AI 精解的句子，自动同步自你的个人学习库。',
    },
    {
      q: '每期复习播客大概多长？',
      a: '单期通常控制在几分钟左右，节奏轻快无压力，非常适合在通勤、散步或午休时完整听完一遍。',
    },
    {
      q: '可以在手机上听生成的复习播客吗？',
      a: '可以。生成后的播客会自动同步到你的 Tubitle 账号，在电脑网页和移动端都可以随时收听。',
    },
    {
      q: '7 天免费 Pro 试用里能体验复习播客吗？',
      a: '可以。注册即可免绑卡领取 7 天 Pro 试用，直接体验个人 AI 复习播客、AI 语音陪练与 AI 字幕精翻。',
    },
  ],
  finalTitle: '把每天的通勤碎片时间，变成最轻松的英语复利',
  finalSubtitle: '现在开始用 Tubitle 看 YouTube，让你查过的每一个词都能在耳边真正留下。',
  relatedLabel: '探索更多 Tubitle 页面',
  relatedLinks: {
    speaking: 'YouTube AI 语音口语陪练',
    subtitles: 'YouTube 双语字幕插件',
    anki: 'YouTube 导出 Anki 卡组',
    learn: '用 YouTube 学英语指南',
    pricing: '会员方案与早鸟价',
  },
};

const zhTW: ReviewPodcastLandingCopy = {
  ...zh,
  metaTitle: 'AI 個人複習播客 — 把你看 YouTube 查過的單字自動變成通勤播客',
  metaDescription:
    '別讓收藏的單字躺在單字本裡吃灰。Tubitle 自動把你本週在 YouTube 雙擊查過的單字與好句合成專屬 AI 複習播客，通勤、散步免看螢幕就能複習。',
  eyebrow: '個人 AI 複習播客 · Pro 與 7 天試用專享',
  h1: '把你本週在 YouTube 查過的單字，自動變成專屬複習播客',
  subtitle:
    '大多數收藏的單字和好句，關掉網頁後就再也沒打開過。Tubitle 把你在 YouTube 雙擊查過的字與原句編排成一期 5 分鐘自然人聲播客，通勤、散步時就能輕鬆磨耳朵鞏固。',
  secondaryCta: '了解 YouTube 匯出 Anki',
  episodeTitle: '本週個人複習 · Ep. 12',
  episodeMeta: '約 5 分鐘 · 來自你本週看過的 3 支 YouTube 影片（8 個表達）',
  relatedLabel: '探索更多 Tubitle 頁面',
  relatedLinks: {
    speaking: 'YouTube AI 語音口說陪練',
    subtitles: 'YouTube 雙語字幕外掛',
    anki: 'YouTube 匯出 Anki 牌組',
    learn: '用 YouTube 學英文指南',
    pricing: '方案與早鳥價',
  },
};

const ja: ReviewPodcastLandingCopy = {
  ...en,
  metaTitle: 'AI パーソナル復習ポッドキャスト — YouTube で調べた単語を自分専用音声に',
  metaDescription:
    'YouTube でダブルクリックして調べた単語とフレーズを、5 分間のパーソナル復習ポッドキャストに自動生成。通勤や散歩中にハンズフリーで定着させましょう。',
  eyebrow: 'AI パーソナル復習ポッドキャスト · Pro & 7 日間体験',
  h1: '今週 YouTube で調べた単語が、あなた専用の復習ポッドキャストに。',
  subtitle:
    '保存した単語帳を開き直す必要はありません。Tubitle が調べた単語と原文を自然なナレーション番組にまとめ、通勤や散歩中に耳から復習できます。',
  secondaryCta: 'YouTube → Anki 出力を見る',
  episodeTitle: '今週のパーソナル復習 · Ep. 12',
  episodeMeta: '約 5 分 · 今週見た 3 本の YouTube 動画から 8 表現を収録',
  relatedLabel: '関連ページ',
  relatedLinks: {
    speaking: 'YouTube AI 英会話チューター',
    subtitles: 'YouTube バイリンガル字幕',
    anki: 'YouTube → Anki 出力',
    learn: 'YouTube 英語学習ガイド',
    pricing: '料金プラン',
  },
};

const ko: ReviewPodcastLandingCopy = {
  ...en,
  metaTitle: 'AI 개인 복습 팟캐스트 — 유튜브에서 찾은 단어를 나만의 오디오로',
  metaDescription:
    '유튜브를 보며 더블클릭으로 찾은 단어와 문장을 5분짜리 개인 복습 팟캐스트로 자동 생성합니다. 출퇴근길과 산책 중에 화면 없이 귀로 복습하세요.',
  eyebrow: 'AI 개인 복습 팟캐스트 · Pro 및 7일 체험',
  h1: '이번 주 유튜브에서 찾은 단어를 나만의 복습 팟캐스트로.',
  subtitle:
    '저장만 해두고 안 보는 단어장은 그만. Tubitle이 내가 직접 찾은 단어와 예문을 자연스러운 오디오 에피소드로 엮어 출퇴근길에 편하게 복습할 수 있게 해줍니다.',
  secondaryCta: '유튜브 Anki 내보내기 보기',
  episodeTitle: '이번 주 개인 복습 · Ep. 12',
  episodeMeta: '약 5분 · 이번 주 시청한 유튜브 영상 3편에서 8개 표현 수록',
  relatedLabel: '더 많은 Tubitle 페이지',
  relatedLinks: {
    speaking: 'YouTube AI 스피킹 튜터',
    subtitles: '유튜브 이중 자막',
    anki: '유튜브 Anki 내보내기',
    learn: '유튜브 영어 공부 가이드',
    pricing: '요금제 안내',
  },
};

const COPY_BY_LOCALE: Record<Locale, ReviewPodcastLandingCopy> = {
  en,
  zh,
  'zh-TW': zhTW,
  ja,
  ko,
};

export function getReviewPodcastCopy(locale: Locale): ReviewPodcastLandingCopy {
  return COPY_BY_LOCALE[locale] ?? en;
}
