import type { Locale } from '@/paraglide/runtime.js';

export interface ReviewPodcastLandingCopy {
  metaTitle: string;
  metaDescription: string;
  eyebrow: string;
  h1: string;
  subtitle: string;
  secondaryCta: string;
  trustItems: string[];
  sampleLabel: string;
  sourcesLabel: string;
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
  metaTitle:
    'AI Personal Review Podcast — Turn Saved YouTube Vocabulary into Audio',
  metaDescription:
    'Turn the words and sentences you looked up on YouTube into a personal narrated review podcast. Review hands-free on your commute, walk, or workout with natural context and examples.',
  eyebrow: 'Personal AI Review Podcast · Pro & 7-Day Trial',
  h1: 'Turn This Week’s YouTube Lookups into Your Personal Review Podcast.',
  subtitle:
    'Most saved words sit forgotten in a notebook. Tubitle weaves the exact words and sentences you looked up on YouTube into a short, narrated review podcast you can listen to while walking or commuting.',
  secondaryCta: 'Explore YouTube to Anki',
  trustItems: [
    'Generated from your own YouTube lookups',
    'Hands-free review on commute or walks',
    'Included in Pro ($6.90/mo Early Bird) & 7-day trial',
  ],
  sampleLabel: 'Sample episode',
  sourcesLabel: 'Source videos',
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
    'Start watching YouTube with Tubitle today and let your own saved words become your favorite short podcast.',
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
    '大多数收藏的单词和好句，关掉网页后就再也没打开过。Tubitle 把你在 YouTube 双击查过的词与原句编排成几分钟的复习播客，通勤、散步、做家务时就能轻松磨耳朵巩固。',
  secondaryCta: '了解 YouTube 导出 Anki',
  trustItems: [
    '100% 基于你自己查过的 YouTube 生词生成',
    '通勤/散步免看屏轻松复习',
    '包含在 Pro（早鸟 $6.90/月）与 7 天免绑卡试用中',
  ],
  sampleLabel: '示例播客',
  sourcesLabel: '来源视频',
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
      description: '走路时盲听复习，想细看拼写时打开同步文稿点哪句听哪句。',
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
  finalSubtitle:
    '现在开始用 Tubitle 看 YouTube，让你查过的每一个词都能在耳边真正留下。',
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
    '大多數收藏的單字和好句，關掉網頁後就再也沒打開過。Tubitle 把你在 YouTube 雙擊查過的字與原句編排成幾分鐘的複習播客，通勤、散步時就能輕鬆磨耳朵鞏固。',
  secondaryCta: '了解 YouTube 匯出 Anki',
  sampleLabel: '範例播客',
  sourcesLabel: '來源影片',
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
  metaTitle:
    'AI パーソナル復習ポッドキャスト — YouTube で調べた単語を自分専用音声に',
  metaDescription:
    'YouTube でダブルクリックして調べた単語とフレーズを、数分間のパーソナル復習ポッドキャストに自動生成。通勤や散歩中にハンズフリーで定着させましょう。',
  eyebrow: 'AI パーソナル復習ポッドキャスト · Pro & 7 日間体験',
  h1: '今週 YouTube で調べた単語が、あなた専用の復習ポッドキャストに。',
  subtitle:
    '保存した単語帳を開き直す必要はありません。Tubitle が調べた単語と原文を自然なナレーション番組にまとめ、通勤や散歩中に耳から復習できます。',
  secondaryCta: 'YouTube → Anki 出力を見る',
  sampleLabel: 'サンプルエピソード',
  sourcesLabel: '元の動画',
  trustItems: [
    'YouTube で調べた表現を復習',
    '通勤中も画面を見ずに聴ける',
    'Pro と 7 日間の無料体験に含まれます',
  ],
  compareEyebrow: '耳で復習するメリット',
  compareTitle: '画面を閉じたあとも、動画で出会った表現を復習',
  compareOldTitle: 'いつもの単語帳',
  compareOldItems: [
    '保存した単語が増えるほど、見返すのが大変',
    '移動中や家事の途中は、単語カードをめくりにくい',
    '一般的な英語番組では、覚えたい表現がなかなか出てこない',
    '単語だけを見ると、動画のどの場面で使われたのか思い出せない',
  ],
  compareNewTitle: 'Tubitle の復習ポッドキャスト',
  compareNewItems: [
    'YouTube で自分が調べた単語や保存した文が教材に',
    '通勤や散歩、運動中もイヤホンで復習',
    '元のセリフに続いて、意味やニュアンス、新しい例文を音声で確認',
    '学習ライブラリ、Anki への書き出し、AI 英会話と併用可能',
  ],
  stepsEyebrow: '使い方',
  stepsTitle: '動画を見てから復習するまでの 3 ステップ',
  steps: [
    {
      label: '01 · 調べる',
      title: '知らない単語をダブルクリック',
      description:
        'YouTube を見ながら調べた単語や、AI で分析した文が学習ライブラリに保存されます。',
    },
    {
      label: '02 · 作成する',
      title: '最近調べた表現を音声に',
      description:
        'Tubitle が動画のセリフに解説と日常で使える例文を加え、短い番組にまとめます。',
    },
    {
      label: '03 · 聴く',
      title: 'パソコンやスマホで再生',
      description:
        '通勤中や散歩中に、気になった表現を文の中でもう一度聴いてみましょう。',
    },
  ],
  featuresEyebrow: '記憶に残る復習',
  featuresTitle: '自分専用の番組でできること',
  features: [
    {
      title: '興味のある話題で学ぶ',
      description:
        '自分で選んだ動画や保存したフレーズが毎回のテーマになります。',
    },
    {
      title: '別の場面での使い方を知る',
      description: '元のセリフと新しい例文を聴き比べられます。',
    },
    {
      title: '文字起こしから繰り返し聴く',
      description:
        '再生中の箇所がハイライトされます。行をタップするとその位置から再生できます。',
    },
    {
      title: 'Pro に含まれる機能',
      description:
        'AI 英会話や AI 翻訳と一緒に、7 日間無料でお試しいただけます。',
    },
  ],
  faqEyebrow: 'よくある質問',
  faqTitle: '復習ポッドキャストについて',
  faqs: [
    {
      q: '番組の内容はどう決まりますか？',
      a: 'YouTube で調べた単語や、保存・分析した文を学習ライブラリから取り上げます。',
    },
    {
      q: '1 回の長さはどれくらいですか？',
      a: '通常は数分です。短い休憩時間にも聴き直せます。',
    },
    {
      q: 'スマホでも聴けますか？',
      a: 'はい。作成した番組はアカウントに同期され、スマホでも再生できます。',
    },
    {
      q: 'Pro の無料体験でも使えますか？',
      a: 'はい。新規ユーザーはカード登録なしで 7 日間お試しいただけます。',
    },
  ],
  finalTitle: '通勤時間に英語を復習しよう',
  finalSubtitle:
    '今日の動画で気になった言葉を、明日の通勤中に聴いてみませんか。',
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
  metaTitle: 'AI 개인 복습 팟캐스트 — 유튜브에서 찾은 단어를 나만의 오디오로',
  metaDescription:
    '유튜브를 보며 더블클릭으로 찾은 단어와 문장을 몇 분 분량의 개인 복습 팟캐스트로 자동 생성합니다. 출퇴근길과 산책 중에 화면 없이 귀로 복습하세요.',
  eyebrow: 'AI 개인 복습 팟캐스트 · Pro 및 7일 체험',
  h1: '이번 주 유튜브에서 찾은 단어를 나만의 복습 팟캐스트로.',
  subtitle:
    '저장만 해두고 안 보는 단어장은 그만. Tubitle이 내가 직접 찾은 단어와 예문을 자연스러운 오디오 에피소드로 엮어 출퇴근길에 편하게 복습할 수 있게 해줍니다.',
  secondaryCta: '유튜브 Anki 내보내기 보기',
  sampleLabel: '샘플 에피소드',
  sourcesLabel: '원본 동영상',
  trustItems: [
    '유튜브에서 직접 찾은 표현으로 구성',
    '화면을 보지 않고 이동 중에 복습',
    'Pro 및 7일 무료 체험에 포함',
  ],
  compareEyebrow: '듣기 복습의 장점',
  compareTitle: '화면을 끄고도 영상 속 표현을 복습하세요',
  compareOldTitle: '기존 단어장',
  compareOldItems: [
    '저장한 단어가 쌓일수록 다시 펼쳐 보기 부담스러워요.',
    '걷거나 집안일을 할 때는 휴대폰으로 단어 카드를 넘기기 어려워요.',
    '일반 영어 팟캐스트에서는 내가 궁금했던 표현을 찾기 힘들어요.',
    '단어만 보면 영상 속에서 어떻게 쓰였는지 떠올리기 어려워요.',
  ],
  compareNewTitle: 'Tubitle 개인 복습 팟캐스트',
  compareNewItems: [
    '유튜브에서 직접 찾아본 단어와 저장한 문장으로 만들어요.',
    '출퇴근길이나 운동 중에도 이어폰으로 들으며 복습해요.',
    '원문과 함께 뜻과 뉘앙스, 새로운 예문까지 들어요.',
    '학습 라이브러리, Anki 내보내기, AI 회화 연습과 함께 활용해요.',
  ],
  stepsEyebrow: '사용 방법',
  stepsTitle: '영상 시청부터 듣기 복습까지 세 단계',
  steps: [
    {
      label: '01 · 검색',
      title: '모르는 단어를 더블클릭하세요',
      description:
        '유튜브를 보면서 찾아본 단어와 AI로 분석한 문장이 학습 라이브러리에 자동으로 저장됩니다.',
    },
    {
      label: '02 · 생성',
      title: '최근에 찾은 표현을 오디오로 만드세요',
      description:
        'Tubitle이 영상 속 문장에 해설과 실생활 예문을 더해 짧은 에피소드로 구성합니다.',
    },
    {
      label: '03 · 재생',
      title: '컴퓨터나 휴대폰으로 들어 보세요',
      description:
        '출퇴근길이나 산책 중에 궁금했던 표현을 문장 속에서 다시 들어 보세요.',
    },
  ],
  featuresEyebrow: '오래 기억하는 복습법',
  featuresTitle: '나만의 팟캐스트로 할 수 있는 일',
  features: [
    {
      title: '관심 있는 주제로 공부하기',
      description: '직접 고른 영상과 저장한 표현이 에피소드의 주제가 됩니다.',
    },
    {
      title: '새로운 상황에서 쓰임 익히기',
      description:
        '원래 영상의 대사와 일상에서 쓸 수 있는 새 예문을 비교해 보세요.',
    },
    {
      title: '스크립트에서 바로 다시 듣기',
      description:
        '재생 중인 문장이 강조됩니다. 원하는 줄을 누르면 해당 부분부터 들을 수 있습니다.',
    },
    {
      title: 'Pro에 포함된 기능',
      description: 'AI 회화와 AI 번역도 함께 7일간 무료로 체험할 수 있습니다.',
    },
  ],
  faqEyebrow: '자주 묻는 질문',
  faqTitle: '개인 복습 팟캐스트 안내',
  faqs: [
    {
      q: '에피소드는 무엇으로 만드나요?',
      a: '유튜브에서 찾아본 단어와 저장하거나 분석한 문장을 학습 라이브러리에서 가져옵니다.',
    },
    {
      q: '한 편의 길이는 얼마나 되나요?',
      a: '보통 몇 분 정도라 짧은 휴식 시간에도 다시 들을 수 있습니다.',
    },
    {
      q: '휴대폰으로도 들을 수 있나요?',
      a: '네. 생성한 에피소드는 계정에 동기화되어 휴대폰에서도 재생할 수 있습니다.',
    },
    {
      q: 'Pro 무료 체험에도 포함되나요?',
      a: '네. 신규 사용자는 카드 등록 없이 7일 동안 이용할 수 있습니다.',
    },
  ],
  finalTitle: '출퇴근길에 영어를 복습하세요',
  finalSubtitle:
    '오늘 영상에서 찾아본 표현을 내일 출근길에 팟캐스트로 들어 보세요.',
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
