import type { Locale } from '@/paraglide/runtime.js';

export type SpeakingLandingCopy = {
  metaTitle: string;
  metaDescription: string;
  eyebrow: string;
  h1: string;
  subtitle: string;
  pricingCta: string;
  trustItems: readonly string[];
  videoBadge: string;
  unmuteLabel: string;
  muteLabel: string;
  videoCaption: string;
  compareEyebrow: string;
  compareTitle: string;
  compareLead: string;
  genericLabel: string;
  genericPoints: readonly string[];
  tubitleLabel: string;
  tubitlePoints: readonly string[];
  stepsEyebrow: string;
  stepsTitle: string;
  steps: readonly { step: string; title: string; text: string }[];
  modesEyebrow: string;
  modesTitle: string;
  modesLead: string;
  modes: readonly {
    name: string;
    rate: string;
    badge: string;
    summary: string;
    bullets: readonly string[];
  }[];
  scenariosTitle: string;
  youLabel: string;
  tutorLabel: string;
  scenarios: readonly {
    tab: string;
    videoContext: string;
    userLine: string;
    aiReply: string;
  }[];
  featuresEyebrow: string;
  featuresTitle: string;
  features: readonly { title: string; text: string }[];
  faqTitle: string;
  faqs: readonly { q: string; a: string }[];
  finalEyebrow: string;
  finalTitle: string;
  finalSubtitle: string;
  relatedTitle: string;
  relatedLinks: readonly { label: string; href: string }[];
};

const en: SpeakingLandingCopy = {
  metaTitle:
    'YouTube AI Speaking Tutor — Practice Speaking English Right Beside Any Video',
  metaDescription:
    'Turn any captioned YouTube video into a real-time AI English speaking tutor. Discuss what you just watched, refine natural phrasing in Live voice mode, and try Pro free for 7 days with no card.',
  eyebrow: 'YouTube AI Speaking Tutor',
  h1: "Don't Just Watch YouTube. Talk About It.",
  subtitle:
    'Pause any captioned YouTube video and speak directly with a context-aware AI tutor right beside the player. Never run out of topics—turn the interviews, vlogs, and TED talks you already watch into active speaking practice.',
  pricingCta: 'See plans & 7-day no-card trial',
  trustItems: [
    'Start free on desktop Chrome',
    '7-day Pro trial · No credit card',
    'Multilingual code-switching (EN / JA / KO / ZH / ES+)',
  ],
  videoBadge: 'Real Product Demo · Live Audio',
  unmuteLabel: 'Unmute demo audio',
  muteLabel: 'Mute demo audio',
  videoCaption:
    'Real Tubitle session: YouTube video on the left, live AI voice tutor coaching conversation and natural expressions on the right.',
  compareEyebrow: 'Why learners quit speaking apps',
  compareTitle: 'No more blank-page small talk',
  compareLead:
    'Standalone AI speaking apps and generic voice chat give you a blank screen. After three days of "What did you eat today?", most people stop opening them.',
  genericLabel: 'Generic AI Voice Chat & Speaking Apps',
  genericPoints: [
    'Blank-page awkwardness—you have to invent topics every session',
    'Repetitive scripted textbook drills disconnected from real media',
    'No link between what you watch, look up, and practice saying',
    'Often $15–$25/month with card-backed auto-renewing trials',
  ],
  tubitleLabel: 'Tubitle AI Voice Tutor on YouTube',
  tubitlePoints: [
    'The AI just watched the same YouTube video and subtitles with you',
    'Asks about the exact phrase, opinion, or scene you paused on',
    'Code-switch freely in Standard Mode or converse in real time in Live Mode',
    'Free daily practice + Early Bird Pro at $6.90/mo or $59/yr',
  ],
  stepsEyebrow: 'How it works',
  stepsTitle: 'Close the loop from watching to speaking',
  steps: [
    {
      step: '01 · Watch',
      title: 'Pick any YouTube video you actually enjoy',
      text: 'Open a podcast, tech interview, vlog, or documentary with captions. Use bilingual subtitles, line replay (S), and Auto-Pause (AP) to catch every detail.',
    },
    {
      step: '02 · Speak',
      title: 'Pause and talk with the AI tutor beside the video',
      text: 'Open the voice panel on any line. Build your own sentences, debate the speaker’s point, or switch to Live mode for low-latency real-time conversation and phrasing feedback.',
    },
    {
      step: '03 · Retain',
      title: 'Turn every session into lasting fluency',
      text: 'Look up words with your own offline MDict / MDX dictionary, jump back to the exact YouTube timestamp later, export to Anki (.tsv), or generate a personal review podcast.',
    },
  ],
  modesEyebrow: 'Dual Voice Mode',
  modesTitle: 'Two AI voice modes for daily fluency and accent coaching',
  modesLead:
    'Switch anytime between low-cost daily sentence-building (with native-language mixing) and low-latency native voice conversation inside the same sidebar.',
  modes: [
    {
      name: 'Standard Voice Mode',
      rate: 'Low-cost daily practice',
      badge: 'All signed-in users',
      summary:
        'Built for relaxed, high-frequency daily speaking reps, sentence building, and expression paraphrasing.',
      bullets: [
        'Multilingual ASR & code-switching: ask in your native language while expressing yourself in the language you are learning',
        'Sentence building, natural paraphrasing, and video-grounded role-play',
        'Generous 1.4s pause tolerance + optional Push-to-Talk (hold Space)',
      ],
    },
    {
      name: 'Live Voice Mode',
      rate: 'Low-latency native voice',
      badge: 'Pro & 7-day trial',
      summary:
        'Native end-to-end audio understanding that listens directly to how you sound.',
      bullets: [
        'Low-latency native audio back-and-forth with instant interruption and phrasing feedback',
        'Multilingual code-switching and natural mid-sentence interruption with instant conversational flow',
        'Ideal for polishing tough lines right after hearing the native speaker',
      ],
    },
  ],
  scenariosTitle: 'What a YouTube-grounded AI conversation looks like',
  youLabel: 'You',
  tutorLabel: 'Tubitle AI Tutor',
  scenarios: [
    {
      tab: 'Tech Interview',
      videoContext:
        'Paused at 04:18 — "We had to pivot before we ran out of runway."',
      userLine:
        'I heard "run out of runway". Can I use it for a personal project deadline, or is it only for startups?',
      aiReply:
        'Great catch! "Runway" usually refers to a startup’s cash before it runs out, so for a personal deadline "running out of time" sounds more natural. Try making a sentence about a work project where your team had to pivot.',
    },
    {
      tab: 'Daily Vlog',
      videoContext:
        'Paused at 02:05 — "I was totally gonna bail, but I’m glad I showed up."',
      userLine: 'I almost bail on my friend’s dinner last night because of rain.',
      aiReply:
        'Almost there—since it happened last night, use past tense: "I almost bailed on my friend’s dinner." Notice how "bailed on" links smoothly as "bail-don". Want to try saying the full sentence out loud?',
    },
    {
      tab: 'Live Conversation',
      videoContext:
        'Paused at 06:42 — "I would’ve backed out if she hadn’t called."',
      userLine: 'I would have backed out if she had not called.',
      aiReply:
        'Very clear! To sound closer to the speaker in the clip, reduce "would have" to "would’ve" (wud-uv) and link "backed out" as "back-tout". Give it one more try at a relaxed pace.',
    },
  ],
  featuresEyebrow: 'Built for real learners',
  featuresTitle: 'Everything you need beside the YouTube player',
  features: [
    {
      title: 'Context-Aware Tutor',
      text: 'The AI reads the current video and surrounding subtitle lines so every prompt stays anchored to what you are watching.',
    },
    {
      title: 'Live Transcripts & Push-to-Talk',
      text: 'Follow real-time dialogue bubbles, take your time thinking without getting cut off, or hold Space to speak cleanly in noisy rooms.',
    },
    {
      title: 'Multilingual Code-Switching',
      text: 'Practice English with natural native voices while asking clarifying questions in Japanese, Korean, Chinese, Spanish, French, or German.',
    },
    {
      title: 'Part of One Affordable Plan',
      text: 'Early Bird Pro ($6.90/mo or $59/yr) includes 1,500 credits/month for AI voice, sentence analysis, bilingual subtitles, and review podcasts.',
    },
  ],
  faqTitle: 'Frequently asked questions',
  faqs: [
    {
      q: 'How is Tubitle different from ChatGPT Voice Mode or Speak?',
      a: 'ChatGPT Voice Mode and standalone apps like Speak do not see the YouTube video you are watching, so you have to invent topics or follow fixed drills. Tubitle sits right beside the YouTube player, uses the video and subtitle context automatically, and connects your speaking practice with offline MDict / MDX dictionaries, timestamped review, and personalized podcasts.',
    },
    {
      q: 'Can I practice speaking with any YouTube video?',
      a: 'Yes—any captioned YouTube video in desktop Chrome works. Pause whenever you hear an interesting expression, opinion, or story, and start talking about it immediately.',
    },
    {
      q: 'Does it show real-time transcripts while I speak?',
      a: 'Yes. Both your speech and the AI tutor’s responses appear as live transcript bubbles inside the sidebar. You can also turn on Push-to-Talk (hold Space to speak) in voice settings.',
    },
    {
      q: 'What languages and accents are supported?',
      a: 'Tubitle’s extension UI supports 15 languages. Standard Voice Mode uses multilingual speech recognition and neural voices so you can mix your native language (Japanese, Korean, Chinese, Spanish, French, German, etc.) with English practice, while Live Mode focuses on low-latency real-time English conversation and natural phrasing.',
    },
    {
      q: 'How much does the AI speaking feature cost?',
      a: 'You can start free without logging in for subtitles and lookup. Signed-in Free accounts get 100 credits/month and 1 Standard AI voice session per day (up to 3 minutes). After signing up, you can claim a free 7-day Pro trial (300 credits, no credit card, no auto-charge). Early Bird Pro is US$6.90/month or US$59/year with 1,500 credits/month (Standard: 4 credits/min; Live: 20 credits/min).',
    },
  ],
  finalEyebrow: 'Ready to speak?',
  finalTitle: 'Turn your next YouTube video into a 5-minute speaking session',
  finalSubtitle:
    'Install Tubitle free on desktop Chrome, open a video you love, and sign in for your first Standard voice practice.',
  relatedTitle: 'Explore more',
  relatedLinks: [
    { label: 'Pricing & 7-day trial', href: '/pricing' },
    { label: 'Speak vs. Tubitle', href: '/blog/speak-vs-tubitle' },
    {
      label: 'Language Reactor Alternative',
      href: '/blog/language-reactor-alternative',
    },
    { label: 'Trancy Alternative', href: '/blog/trancy-alternative' },
    { label: 'Offline MDict / MDX Dictionary Guide', href: '/offline-dictionary' },
  ],
};

const ja: SpeakingLandingCopy = {
  metaTitle:
    'YouTube AI英会話｜無料から試せる動画連動のリアルタイムAI英会話 - Tubitle',
  metaDescription:
    '字幕付きYouTube動画を無料から始められるリアルタイムAI英会話レッスンに。動画の文脈に沿ってAIと話し、Liveモードで低遅延の自然な対話と表現の言い換えを練習。カード不要の7日間Pro無料体験あり。',
  eyebrow: 'YouTube AI英会話チューター',
  h1: 'YouTubeを「見るだけ」で終わらせない。その場で英語で話そう。',
  subtitle:
    '好きなYouTube動画を一時停止し、すぐ横のパネルでAI講師とリアルタイム英会話。話題探しに困ることなく、普段見ているインタビュー・Vlog・TEDをそのままスピーキング練習に変えられます。',
  pricingCta: '料金・カード不要7日間トライアルを見る',
  trustItems: [
    'PC版Chromeで無料スタート',
    '7日間Pro無料体験・カード登録不要',
    '日本語混じりの質問OK（多言語コードスイッチング）',
  ],
  videoBadge: '実際の製品デモ・音声あり',
  unmuteLabel: 'デモ音声をオンにする',
  muteLabel: 'デモ音声をミュート',
  videoCaption:
    '実際のTubitle画面：左にYouTube動画、右のサイドバーでAI音声講師と動画の話題や自然な表現をリアルタイム練習。',
  compareEyebrow: 'AI英会話アプリが続かない理由',
  compareTitle: '「何を話せばいいかわからない」を解消',
  compareLead:
    '一般的なAI英会話アプリやChatGPT音声は毎回まっさらな状態からスタートするため、「今日は何を食べた？」の繰り返しで数日で飽きがちです。',
  genericLabel: '一般的なAI英会話アプリ・音声チャット',
  genericPoints: [
    '毎回自分で話題を考える必要があり、数日でネタ切れになる',
    '決まった定型教材やロールプレイばかりで退屈になりやすい',
    '普段見ている動画や辞書検索と学習履歴がつながらない',
    '月額2,000〜3,500円前後＆カード登録必須の自動課金が多い',
  ],
  tubitleLabel: 'Tubitle（YouTube連動AI音声講師）',
  tubitlePoints: [
    'AIが今あなたが見ている動画と字幕の文脈をすでに把握している',
    '一時停止した表現・意見・シーンから自然に会話が始まる',
    '標準モードで日本語混じり練習、Liveモードで低遅延リアルタイム対話',
    '毎日無料で体験可能＋早割Proは月額US$6.90／年額US$59',
  ],
  stepsEyebrow: '3ステップの学習ループ',
  stepsTitle: 'インプットからアウトプット・定着まで一気通貫',
  steps: [
    {
      step: '01 · Watch',
      title: '好きなYouTube動画を二言語字幕で視聴',
      text: 'ポッドキャスト、テック解説、海外Vlogなどを自然なAI文脈翻訳で視聴。1文リピート（S）や自動一時停止（AP）で精聴できます。',
    },
    {
      step: '02 · Speak',
      title: '気になった瞬間に一時停止してAIと会話',
      text: '動画の横で音声セッションを開始。標準モードで日本語混じりの英作文やロールプレイ、Liveモードで低遅延のリアルタイム対話と自然な言い換えを練習。',
    },
    {
      step: '03 · Retain',
      title: '調べた表現を自分のものとして定着',
      text: '手持ちのMDict / MDX辞書でオフライン検索し、元動画タイムスタンプ復習・Anki（.tsv）出力・専用復習ポッドキャストで記憶を定着させます。',
    },
  ],
  modesEyebrow: 'デュアル音声モード',
  modesTitle: '毎日の発話量も、臨場感あるリアルタイム対話も1つのパネルで',
  modesLead:
    'コスパ重視の日常練習（標準モード）と、電話のようにテンポよく話せる低遅延対話（Liveモード）を目的に応じてワンクリックで切り替えられます。',
  modes: [
    {
      name: '標準音声モード（Standard）',
      rate: '毎日の高コスパ練習',
      badge: 'ログインユーザー全員',
      summary: '毎日の気軽なスピーキング練習や英作文・言い換えトレーニングに最適な標準モード。',
      bullets: [
        '多言語認識＆コードスイッチング対応：母国語で質問しながら学習言語で発話OK',
        '動画内の表現を使った英作文、自然な言い換え、ロールプレイ',
        '考える沈黙に余裕を持たせた設計＋スペース長押し発話に対応',
      ],
    },
    {
      name: 'リアルタイム音声モード（Live）',
      rate: '低遅延リアルタイム対話',
      badge: 'Pro＆7日間トライアル',
      summary: 'ネイティブ音声対話による低遅延のやり取りと、自然な英語表現への言い換えが学べる実践モード。',
      bullets: [
        '低遅延の自然なキャッチボール、割り込み会話、ネイティブ表現への言い換え提案',
        '多言語コードスイッチングと会話途中の自然な割り込みに対応し、テンポ良く対話可能',
        'ネイティブのセリフを聞いた直後に同じ表現を声で磨くのに最適',
      ],
    },
  ],
  scenariosTitle: 'YouTube連動のAI会話イメージ',
  youLabel: 'あなた',
  tutorLabel: 'Tubitle AI講師',
  scenarios: [
    {
      tab: 'テック対談',
      videoContext:
        '04:18で一時停止 — "We had to pivot before we ran out of runway."',
      userLine:
        '今の "run out of runway" って、個人の締め切りにも使えますか？それともスタートアップ向け？',
      aiReply:
        'いい着眼点ですね！"runway" は主にスタートアップの資金寿命を指すので、個人の締め切りなら "running out of time" が自然です。では仕事で方針転換（pivot）した経験を1文、英語で作ってみましょう！',
    },
    {
      tab: '海外Vlog',
      videoContext:
        '02:05で一時停止 — "I was totally gonna bail, but I’m glad I showed up."',
      userLine: 'I almost bail on my friend’s dinner last night because of rain.',
      aiReply:
        'とても惜しいです！昨夜の話なので過去形にして "I almost bailed on my friend’s dinner." になります。自然な会話表現としてそのままもう一回言ってみましょう！',
    },
    {
      tab: 'Liveリアルタイム対話',
      videoContext:
        '06:42で一時停止 — "I would’ve backed out if she hadn’t called."',
      userLine: 'I would have backed out if she had not called.',
      aiReply:
        'とても明瞭です！動画の話者に近づけるなら "would have" を "would’ve" に弱め、"backed out" を「バックタウト」とつなげてみましょう。リラックスしたスピードでもう一度どうぞ。',
    },
  ],
  featuresEyebrow: '学習者のために設計',
  featuresTitle: 'YouTubeで話すために必要な4つの強み',
  features: [
    {
      title: '動画の文脈がわかるAI講師',
      text: '再生中の動画と前後の字幕を前提に会話するため、毎回テーマを考えるストレスがありません。',
    },
    {
      title: 'リアルタイム文字起こし＆スペース発話',
      text: '会話内容が吹き出しで即座に表示され、沈黙に寛容な設計と「スペース長押しで話す」モードで初級者でも安心です。',
    },
    {
      title: '日本語混じり＆多言語対応',
      text: '分からない言い回しは日本語で質問しつつ英語でアウトプット可能。英語のほか複数言語の学習にも応用できます。',
    },
    {
      title: 'オールインワンの高コスパ',
      text: '早割Pro（月額US$6.90／年額US$59・円参考価格表示あり）で、AI英会話・二言語字幕・AI文解析・復習ポッドキャストをすべて利用できます。',
    },
  ],
  faqTitle: 'よくある質問',
  faqs: [
    {
      q: 'ChatGPTの音声モードやスピーク（Speak）と何が違いますか？',
      a: 'ChatGPT音声やスピークは今見ているYouTube動画を認識しないため、自分で話題を考えたり固定教材をこなしたりする必要があります。TubitleはYouTubeの横で動画の文脈を踏まえて会話でき、オフラインMDict / MDX辞書や元動画タイムスタンプ復習・復習ポッドキャストまで1つにつながります。',
    },
    {
      q: 'どんなYouTube動画でもスピーキング練習できますか？',
      a: 'パソコン版Chromeで字幕のあるYouTube動画であれば利用できます。好きなチャンネルの表現を聞いた直後に一時停止して会話練習を始められます。',
    },
    {
      q: '話している内容のリアルタイム字幕や長押し発話はありますか？',
      a: 'はい。あなたとAI講師の発話はリアルタイムで字幕バブルとして表示されます。また音声設定から「スペースキー長押しで話す（Push-to-Talk）」も選べます。',
    },
    {
      q: 'どの言語に対応していますか？',
      a: '拡張機能UIは15言語対応。標準音声モードは多言語音声認識とコードスイッチングに対応しており、日本語で質問しながら英語を話す練習ができます。Liveモードは低遅延のリアルタイム英語対話と自然な言い換え提案に特化しています。',
    },
    {
      q: 'AI音声英会話の料金はいくらですか？',
      a: '無料アカウントで毎月100クレジット・1日1回の標準AI音声英会話（最大3分）を利用できます。さらにカード不要の7日間Pro無料トライアル（300クレジット・自動課金なし）でLiveリアルタイム対話も体験可能。早割Proは月額US$6.90または年額US$59（月1,500クレジット）です。',
    },
  ],
  finalEyebrow: 'さあ、声に出してみよう',
  finalTitle: '次に見るYouTube動画を、5分間のAI英会話レッスンに',
  finalSubtitle:
    'デスクトップ版Chromeに無料で追加し、好きな動画を開いてログインすると、標準音声チャットで練習できます。',
  relatedTitle: '関連ページ',
  relatedLinks: [
    { label: '料金プラン・7日間無料体験', href: '/pricing' },
    { label: 'スピーク（Speak）との比較', href: '/blog/speak-vs-tubitle' },
    {
      label: 'Language Reactorとの比較',
      href: '/blog/language-reactor-alternative',
    },
    { label: 'Trancyとの比較', href: '/blog/trancy-alternative' },
    { label: 'オフラインMDict / MDX辞書ガイド', href: '/offline-dictionary' },
  ],
};

const ko: SpeakingLandingCopy = {
  metaTitle:
    '유튜브 AI 영어 회화 튜터｜좋아하는 유튜브 영상 옆에서 바로 말하기 연습 - Tubitle',
  metaDescription:
    '자막 있는 유튜브 영상을 실시간 AI 영어 회화 수업으로 바꿔 보세요. 영상 맥락에 맞춰 바로 대화하고 Live 모드로 자연스러운 저지연 실시간 회화까지. 카드 불필요 7일 Pro 무료 체험.',
  eyebrow: '유튜브 AI 영어 회화 튜터',
  h1: '유튜브를 보기만 하지 말고, 영상 내용으로 바로 말해 보세요.',
  subtitle:
    '좋아하는 유튜브 영상을 잠시 멈추고 바로 옆 패널에서 AI 음성 튜터와 대화하세요. 매번 무슨 주제를 말할지 고민할 필요 없이, 평소 보는 인터뷰·브이로그·TED 영상이 그대로 영어 회화 수업이 됩니다.',
  pricingCta: '요금제 및 카드 없는 7일 무료 체험 보기',
  trustItems: [
    '데스크톱 Chrome 무료 시작',
    '카드 불필요 7일 Pro 무료 체험',
    '한국어 질문 + 영어 답변 혼용 발화 지원',
  ],
  videoBadge: '실제 제품 데모 · 음성 지원',
  unmuteLabel: '데모 소리 켜기',
  muteLabel: '데모 음소거',
  videoCaption:
    '실제 Tubitle 화면: 왼쪽 유튜브 영상, 오른쪽 사이드바에서 AI 음성 튜터와 영상 맥락에 맞춰 실시간 대화와 표현을 연습합니다.',
  compareEyebrow: '영어 회화 앱이 작심삼일로 끝나는 이유',
  compareTitle: '백지 앞에서 억지로 주제 짜내지 마세요',
  compareLead:
    '일반 AI 회화 앱이나 ChatGPT 음성은 매번 빈 화면에서 시작해 “오늘 뭐 먹었어?”만 반복하다 며칠 만에 지루해지기 쉽습니다.',
  genericLabel: '일반 AI 회화 앱 · 음성 챗봇',
  genericPoints: [
    '매번 대화 주제를 직접 정해야 해서 며칠이면 할 말이 바닥남',
    '현실 관심사와 동떨어진 고정 교재·정형화된 롤플레이 반복',
    '평소 유튜브 시청·단어 검색·복습 기록과 완전히 분리됨',
    '월 2~3만 원대 연간 구독과 카드 등록 후 자동 결제 부담',
  ],
  tubitleLabel: 'Tubitle 유튜브 연동 AI 음성 튜터',
  tubitlePoints: [
    'AI가 방금 함께 본 유튜브 영상과 앞뒤 자막 맥락을 이미 알고 있음',
    '멈춘 장면의 표현·의견·슬랭으로 자연스럽게 대화를 이어감',
    '표준 모드로 부담 없이 매일 회화, Live 모드로 저지연 실시간 대화',
    '매일 무료 체험 + 얼리버드 Pro 월 US$6.90 / 연 US$59',
  ],
  stepsEyebrow: '3단계 학습 루프',
  stepsTitle: '보기(Watch)에서 말하기(Speak)·기억(Retain)까지 한 번에',
  steps: [
    {
      step: '01 · Watch',
      title: '좋아하는 유튜브 영상을 이중 자막으로 시청',
      text: '팟캐스트, 테크 인터뷰, 브이로그를 문맥 기반 AI 번역으로 시청하고 한 문장 반복(S)·자동 일시정지(AP)로 정밀 듣기합니다.',
    },
    {
      step: '02 · Speak',
      title: '마음에 드는 표현에서 멈추고 AI 튜터와 대화',
      text: '영상 옆 음성 패널을 열어 표준 모드로 부담 없이 문장 만들기와 롤플레이를 하거나, Live 모드로 저지연 실시간 대화와 자연스러운 영어 표현 피드백을 받습니다.',
    },
    {
      step: '03 · Retain',
      title: '배운 표현을 복습 라이브러리와 팟캐스트로 정착',
      text: '로컬 MDict / MDX 사전으로 오프라인 검색하고, 원영상 타임스탬프 복습·Anki(.tsv) 내보내기·개인 맞춤형 복습 팟캐스트로 장기 기억에 남깁니다.',
    },
  ],
  modesEyebrow: '듀얼 음성 모드',
  modesTitle: '매일의 회화량과 몰입감 높은 실시간 대화를 한 곳에서',
  modesLead:
    '부담 없는 일상 회화 모드와 저지연 실시간 대화의 Live 모드를 상황에 맞게 전환하세요.',
  modes: [
    {
      name: '표준 음성 모드 (Standard)',
      rate: '매일 부담 없는 회화',
      badge: '로그인 사용자 전체',
      summary: '매일 꾸준히 문장 만들기와 표현 바꾸기를 연습하기에 최적화된 기본 모드.',
      bullets: [
        '다국어 인식 및 혼용 발화: 모국어로 질문하고 학습 언어로 답해도 자연스럽게 인식',
        '자막 표현 응용 문장 만들기, 원어민식 바꿔 말하기, 상황극',
        '여유 있는 침묵 대기 시간 + 스페이스바 누른 채 말하기 지원',
      ],
    },
    {
      name: '실시간 음성 모드 (Live)',
      rate: '저지연 실시간 대화',
      badge: 'Pro & 7일 체험',
      summary: '네이티브 오디오 기반의 저지연 실시간 대화로 유창성과 자연스러운 표현을 다듬는 실전 모드.',
      bullets: [
        '저지연 실시간 음성 대화, 자연스러운 끼어들기, 원어민 표현 다듬기',
        '다국어 혼용 발화와 대화 도중 자연스러운 끼어들기를 지원해 빠르고 자연스럽게 대화',
        '원어민 대사를 들은 직후 바로 입으로 다듬는 연습에 최적',
      ],
    },
  ],
  scenariosTitle: '유튜브 맥락 기반 AI 대화 예시',
  youLabel: '나',
  tutorLabel: 'Tubitle AI 튜터',
  scenarios: [
    {
      tab: '테크 인터뷰',
      videoContext:
        '04:18 일시정지 — "We had to pivot before we ran out of runway."',
      userLine:
        '방금 나온 "run out of runway"는 개인 마감 기한에도 써도 되나요, 아니면 스타트업 전용인가요?',
      aiReply:
        '좋은 질문이에요! "runway"는 주로 스타트업의 남은 자금 기간을 뜻해서 개인 일정에는 "running out of time"이 훨씬 자연스럽습니다. 그럼 팀에서 방향을 바꿨던(pivot) 경험을 영어로 한 문장 말해 볼까요?',
    },
    {
      tab: '일상 브이로그',
      videoContext:
        '02:05 일시정지 — "I was totally gonna bail, but I’m glad I showed up."',
      userLine: 'I almost bail on my friend’s dinner last night because of rain.',
      aiReply:
        '거의 완벽해요! 어젯밤 일이니까 과거형으로 "I almost bailed on my friend’s dinner."라고 하면 훨씬 자연스러워요. 방금 문장으로 한 번 더 말해 볼까요?',
    },
    {
      tab: 'Live 실시간 대화',
      videoContext:
        '06:42 일시정지 — "I would’ve backed out if she hadn’t called."',
      userLine: 'I would have backed out if she had not called.',
      aiReply:
        '뜻은 아주 또렷해요! 일상 회화에서는 "I wouldn’t have backed out at the last minute"처럼 말하면 영상 화자처럼 훨씬 자연스러워요. 편한 속도로 한 번 더 해 볼까요?',
    },
  ],
  featuresEyebrow: '학습자 중심 설계',
  featuresTitle: '유튜브 옆에서 영어로 말하기 위한 4가지 핵심 기능',
  features: [
    {
      title: '영상 맥락을 아는 AI 튜터',
      text: '지금 보는 영상과 앞뒤 자막을 이해하고 있어 어색한 침묵 없이 바로 실전 대화가 시작됩니다.',
    },
    {
      title: '실시간 자막 버블 & 스페이스바 발화',
      text: '대화 내용이 실시간으로 표시되며, 생각하는 시간을 넉넉히 기다려 주고 스페이스바를 누른 채 말하기도 지원합니다.',
    },
    {
      title: '한국어·영어 혼용 발화 지원',
      text: '막히는 표현은 한국어로 물어보며 영어로 답할 수 있어 초보자도 심리적 부담이 훨씬 적습니다.',
    },
    {
      title: '합리적인 올인원 요금제',
      text: '얼리버드 Pro(월 US$6.90 / 연 US$59, 원화 참고가 제공) 하나로 AI 회화, 이중 자막, AI 문장 분석, 복습 팟캐스트를 모두 이용하세요.',
    },
  ],
  faqTitle: '자주 묻는 질문',
  faqs: [
    {
      q: 'ChatGPT 음성 모드나 스픽(Speak)과 무엇이 다른가요?',
      a: 'ChatGPT 음성이나 스픽은 내가 지금 보고 있는 유튜브 영상을 알지 못해 매번 주제를 정하거나 고정 교재를 따라가야 합니다. Tubitle은 유튜브 플레이어 옆에서 영상 맥락으로 바로 대화하고, 오프라인 MDict / MDX 사전·타임스탬프 복습·개인 팟캐스트까지 하나로 연결합니다.',
    },
    {
      q: '어떤 유튜브 영상으로도 회화 연습을 할 수 있나요?',
      a: '네. 데스크톱 Chrome에서 자막이 있는 모든 유튜브 영상에서 사용할 수 있습니다.',
    },
    {
      q: '말하는 동안 실시간 자막이 표시되나요?',
      a: '네. 나와 AI 튜터의 발화가 사이드바에 실시간 텍스트 버블로 표시되며, 설정에서 스페이스바를 누른 채 말하기(Push-to-Talk)도 켤 수 있습니다.',
    },
    {
      q: '어떤 언어와 억양을 지원하나요?',
      a: '확장 프로그램 UI는 15개 언어를 지원하며, 표준 음성 모드는 한국어·일본어·중국어·스페인어 등 다국어 혼용 발화를 지원합니다. Live 모드는 저지연 실시간 영어 대화와 자연스러운 표현 다듬기에 최적화되어 있습니다.',
    },
    {
      q: 'AI 음성 회화 비용은 얼마인가요?',
      a: '로그인한 무료 계정은 월 100크레딧과 하루 1회 표준 AI 음성 회화(최대 3분)를 무료로 사용할 수 있습니다. 카드 등록 없는 7일 Pro 무료 체험(300크레딧, 자동 결제 없음)으로 Live 실시간 대화도 체험해 보세요. 얼리버드 Pro는 월 US$6.90 또는 연 US$59(월 1,500크레딧)입니다.',
    },
  ],
  finalEyebrow: '지금 바로 말해 보세요',
  finalTitle: '다음에 볼 유튜브 영상을 5분 영어 회화 수업으로',
  finalSubtitle:
    '데스크톱 Chrome에 무료로 설치하고 좋아하는 영상을 열어 로그인하면 표준 음성 회화를 연습할 수 있습니다.',
  relatedTitle: '더 알아보기',
  relatedLinks: [
    { label: '요금제 & 7일 무료 체험', href: '/pricing' },
    { label: '스픽(Speak) vs. Tubitle', href: '/blog/speak-vs-tubitle' },
    {
      label: 'Language Reactor 대안 비교',
      href: '/blog/language-reactor-alternative',
    },
    { label: 'Trancy 대안 비교', href: '/blog/trancy-alternative' },
    { label: '오프라인 MDict / MDX 사전 가이드', href: '/offline-dictionary' },
  ],
};

const zhTW: SpeakingLandingCopy = {
  metaTitle:
    'YouTube AI 英文口說教練｜邊看喜歡的 YouTube 邊練即時語音對話與道地表達 - Tubitle',
  metaDescription:
    '把任何帶字幕的 YouTube 影片變成結合語境的 AI 英文口說私教課。隨時暫停開口對練，Live 模式低延遲即時對話與道地表達潤飾，提供免綁卡 7 天 Pro 免費試用。',
  eyebrow: 'YouTube AI 英文口說教練',
  h1: '別只看 YouTube，直接開口聊英文。',
  subtitle:
    '看到喜歡的 YouTube 片段隨時暫停，在影片旁直接跟懂語境的 AI 語音教練開口練習。不用再絞盡腦汁想話題，把每天看的訪談、Vlog 與 TED 變成真正有用的口說課。',
  pricingCta: '查看方案與免綁卡 7 天試用',
  trustItems: [
    '桌面版 Chrome 免費開始',
    '7 天 Pro 試用・免綁信用卡',
    '支援中英混說提問（多語種辨識）',
  ],
  videoBadge: '真實產品演示・含原聲',
  unmuteLabel: '開啟演示聲音',
  muteLabel: '靜音',
  videoCaption:
    '真實 Tubitle 畫面：左側為 YouTube 影片，右側邊欄由 AI 語音老師結合影片語境即時對話與潤飾道地用法。',
  compareEyebrow: '為什麼口說 App 常常三分鐘熱度？',
  compareTitle: '告別「面對空白螢幕不知道聊什麼」的尷尬',
  compareLead:
    '獨立 AI 口說 App 或一般語音聊天每次都像從零開始，聊來聊去都是「你今天吃了什麼」，三天就膩了。',
  genericLabel: '一般 AI 口說 App・通用語音聊天',
  genericPoints: [
    '每次打開都要自己硬想話題，幾天就沒話聊',
    '重複制式教科書劇本，與日常真正感興趣的內容脫節',
    '看完影片查的單字與口說練習完全割裂',
    '動輒月付 US$15–$25，且試用多需先綁卡自動續訂',
  ],
  tubitleLabel: 'Tubitle YouTube 語境 AI 語音教練',
  tubitlePoints: [
    'AI 剛陪你看完同一支影片，完全理解當前段落與字幕語境',
    '直接圍繞你暫停的片語、觀點或情節引導造句與對話',
    '標準模式中英混說零壓力，Live 模式低延遲即時對話',
    '每天可免費體驗 + 早鳥 Pro 只要 US$6.90/月 或 US$59/年',
  ],
  stepsEyebrow: '三步學習閉環',
  stepsTitle: '從「看懂輸入」到「開口輸出」與長期留存',
  steps: [
    {
      step: '01 · Watch',
      title: '看你真正喜歡的 YouTube 影片',
      text: '打開帶字幕的 Podcast、科技訪談或生活 Vlog，搭配全片語境 AI 雙語字幕、單句重播（S）與自動暫停（AP）精聽。',
    },
    {
      step: '02 · Speak',
      title: '隨時暫停，在影片旁跟 AI 語音對練',
      text: '用標準模式中英混說練造句，或切換 Live 模式進行低延遲原生語音對話與道地表達潤飾。',
    },
    {
      step: '03 · Retain',
      title: '把練過的表達變成長期語感',
      text: '支援匯入本地 MDict / MDX 離線辭典查詞、原影片時間戳重聽、匯出 Anki（.tsv）與生成專屬通勤複習播客。',
    },
  ],
  modesEyebrow: '雙語音模式',
  modesTitle: '日常高頻造句與流暢即時對話，一個側欄全搞定',
  modesLead: '依學習目標隨時切換高性價比日常造句與低延遲原生即時對話。',
  modes: [
    {
      name: '標準語音模式（Standard）',
      rate: '高性價比日常對練',
      badge: '所有登入用戶可用',
      summary: '適合每天高頻開口練造句、改寫表達與結合語境的日常口說對練。',
      bullets: [
        '原生支援多語種辨識與混說：卡住可直接用母語發問、學習語言作答',
        '圍繞影片字幕引導造句、換句話說與情境對話',
        '更寬容的思考停頓時間 + 選配「按住空白鍵說話」',
      ],
    },
    {
      name: '即時語音模式（Live）',
      rate: '低延遲原生即時對話',
      badge: 'Pro 與 7 天試用專享',
      summary: '原生端到端語音直連，像跟真人通話一樣流暢對練、隨時打斷並即時潤飾表達。',
      bullets: [
        '低延遲原生語音即時來回對話、隨時打斷與道地表達潤飾',
        '支援多語種混說與對話中自然打斷，回應流暢真實',
        '最適合聽完母語者原句後立刻開口模仿精練',
      ],
    },
  ],
  scenariosTitle: '結合 YouTube 語境的真實對話範例',
  youLabel: '你',
  tutorLabel: 'Tubitle AI 教練',
  scenarios: [
    {
      tab: '科技訪談',
      videoContext:
        '暫停於 04:18 — "We had to pivot before we ran out of runway."',
      userLine:
        '剛剛聽到的 "run out of runway" 可以用來講個人專案快沒時間嗎？還是只限新創公司？',
      aiReply:
        '抓得很準！"runway" 通常指新創公司的資金跑道，個人時間不夠說 "running out of time" 會更道地。要不要試著用 "pivot" 造一個工作轉向的英文句子？',
    },
    {
      tab: '生活 Vlog',
      videoContext:
        '暫停於 02:05 — "I was totally gonna bail, but I’m glad I showed up."',
      userLine: 'I almost bail on my friend’s dinner last night because of rain.',
      aiReply:
        '很棒！因為是昨晚發生的事，動詞記得用過去式："I almost bailed on my friend’s dinner." 這句在日常口說很道地，要不要再順一次完整句子？',
    },
    {
      tab: 'Live 即時對話',
      videoContext:
        '暫停於 06:42 — "I would’ve backed out if she hadn’t called."',
      userLine: 'I would have backed out if she had not called.',
      aiReply:
        '非常清楚！如果想更貼近影片裡母語者的節奏，可以把 "would have" 弱讀成 "would’ve"，並把 "backed out" 連起來唸。放輕鬆再試一次看看！',
    },
  ],
  featuresEyebrow: '專為真實學習者打造',
  featuresTitle: 'YouTube 影片旁的 4 大核心優勢',
  features: [
    {
      title: '懂影片語境，絕不尬聊',
      text: 'AI 讀過當前影片與前後字幕，直接從你剛聽到的道地表達切入對話。',
    },
    {
      title: '即時字幕氣泡＋按住空白鍵說話',
      text: '雙方對話即時轉寫成氣泡方便核對，放寬思考停頓，吵雜環境也能按住空白鍵安心講。',
    },
    {
      title: '支援中英混說與多語自然音色',
      text: '用中文發問、英文造句自然銜接，幫助有閱讀基礎的學習者跨出開口第一步。',
    },
    {
      title: '一站式高性價比方案',
      text: '早鳥 Pro（US$6.90/月 或 US$59/年，提供台幣參考價）一次包含 AI 語聊、雙語字幕、AI 句析與複習播客。',
    },
  ],
  faqTitle: '常見問題',
  faqs: [
    {
      q: 'Tubitle 跟 ChatGPT 語音模式或 Speak 有什麼不同？',
      a: 'ChatGPT 語音與 Speak 看不到你正在看的 YouTube 影片，每次都要自己想話題或照固定教材念。Tubitle 直接嵌在 YouTube 旁，自動結合影片語境對話，還能串聯離線 MDict / MDX 辭典、原聲時間戳複習與個人播客。',
    },
    {
      q: '任何 YouTube 影片都可以用來練口說嗎？',
      a: '可以，只要在桌面版 Chrome 開啟帶字幕的 YouTube 影片，隨時都能暫停並開啟 AI 語音教練。',
    },
    {
      q: '講話時會顯示即時逐字稿嗎？',
      a: '會的。你說的話與 AI 老師的回覆都會以即時字幕氣泡顯示在側欄，也支援在設定中開啟「按住空白鍵說話」。',
    },
    {
      q: '支援哪些語言與口音？',
      a: '擴充功能介面支援 15 種語言；標準語音模式支援多語種辨識與中英混說，Live 模式則提供低延遲原生英文語音對話與道地表達潤飾。',
    },
    {
      q: 'AI 語音口說功能怎麼計費？',
      a: '登入免費帳號每月贈送 100 積分，每天可使用 1 場標準 AI 語音陪練（最長 3 分鐘）。註冊後可免綁卡領取 7 天 Pro 免費試用（含 300 積分，到期不自動扣款）。早鳥 Pro 為 US$6.90/月 或 US$59/年（每月 1,500 積分，標準模式 4 積分/分、Live 模式 20 積分/分）。',
    },
  ],
  finalEyebrow: '準備好開口了嗎？',
  finalTitle: '把你下一支 YouTube 影片，變成 5 分鐘 AI 英文口說課',
  finalSubtitle:
    '在桌面版 Chrome 免費安裝擴充功能，打開喜歡的影片，登入就能用標準語音模式練口說。',
  relatedTitle: '延伸閱讀',
  relatedLinks: [
    { label: '方案價格與 7 天試用', href: '/pricing' },
    { label: 'Speak vs. Tubitle 比較', href: '/blog/speak-vs-tubitle' },
    {
      label: 'Language Reactor 替代比較',
      href: '/blog/language-reactor-alternative',
    },
    { label: 'Trancy 替代比較', href: '/blog/trancy-alternative' },
    { label: '離線 MDict / MDX 辭典教學', href: '/offline-dictionary' },
  ],
};

const zh: SpeakingLandingCopy = {
  metaTitle:
    'YouTube AI 英语口语陪练｜边看喜欢的 YouTube 边练实时语音对话与地道表达 - Tubitle',
  metaDescription:
    '把任意带字幕的 YouTube 视频变成结合真实语境的 AI 英语口语私教课。随时暂停开口对练，Live 模式低延迟原生语音对话与地道表达润色，提供免绑卡 7 天 Pro 免费试用。',
  eyebrow: 'YouTube AI 英语口语陪练',
  h1: '别只看 YouTube，直接开口聊英语。',
  subtitle:
    '看到喜欢的 YouTube 片段随时暂停，在视频旁直接跟懂语境的 AI 语音教练开口练习。不用再绞尽脑汁想话题，把每天看的访谈、Vlog 和 TED 变成真正有效的口语课。',
  pricingCta: '查看方案与免绑卡 7 天试用',
  trustItems: [
    '桌面版 Chrome 免费开始',
    '7 天 Pro 试用 · 免绑信用卡',
    '支持中英混说提问（多语种识别）',
  ],
  videoBadge: '真实产品演示 · 含原声',
  unmuteLabel: '开启演示声音',
  muteLabel: '静音',
  videoCaption:
    '真实 Tubitle 界面：左侧为 YouTube 视频，右侧边栏由 AI 语音老师结合视频语境实时对话与润色地道表达。',
  compareEyebrow: '为什么口语 App 很难坚持？',
  compareTitle: '告别“面对空白屏幕不知道聊什么”的尴尬',
  compareLead:
    '独立 AI 口语 App 或通用语音聊天每次都像面对一张白纸，聊来聊去都是“你今天吃了什么”，三天就腻了。',
  genericLabel: '普通 AI 口语 App · 通用语音聊天',
  genericPoints: [
    '每次打开都要自己硬想话题，几天就没话聊',
    '重复固定教材和刻板情景剧，和真实兴趣脱节',
    '看视频查词与口语练习完全割裂',
    '动辄月付 $15–$25，且试用大多需要提前绑卡自动续费',
  ],
  tubitleLabel: 'Tubitle YouTube 语境 AI 语音私教',
  tubitlePoints: [
    'AI 刚陪你看完同一支视频，完全理解当前段落和字幕语境',
    '直接围绕你暂停的地道短语、观点或情节引导造句与对话',
    '标准模式中英混说零压力，Live 模式低延迟实时对话',
    '每天可免费体验 + 早鸟 Pro 仅 $6.90/月 或 $59/年',
  ],
  stepsEyebrow: '三步学习闭环',
  stepsTitle: '从“看懂输入”到“开口输出”与长期留存',
  steps: [
    {
      step: '01 · Watch',
      title: '看你真正喜欢的 YouTube 视频',
      text: '打开带字幕的播客、科技访谈或日常 Vlog，搭配全片语境 AI 双语字幕、单句重播（S）与自动暂停（AP）精听。',
    },
    {
      step: '02 · Speak',
      title: '随时暂停，在视频旁和 AI 语音对练',
      text: '用标准模式中英混说练造句，或切换 Live 模式进行低延迟原生语音对话与地道表达润色。',
    },
    {
      step: '03 · Retain',
      title: '把练过的表达沉淀为长期语感',
      text: '支持导入本地 MDict / MDX 离线词典查词、原视频时间戳重听、导出 Anki（.tsv）以及生成专属通勤复习播客。',
    },
  ],
  modesEyebrow: '双语音模式',
  modesTitle: '日常高频造句与流畅实时对话，一个侧栏全搞定',
  modesLead: '按需随时切换高性价比日常造句与低延迟原生实时对话。',
  modes: [
    {
      name: '标准语音模式（Standard）',
      rate: '高性价比日常对练',
      badge: '所有登录用户可用',
      summary: '适合每天高频开口练造句、改写表达与结合语境的日常口语对练。',
      bullets: [
        '原生支持多语种识别与混说：卡壳可以直接用母语发问、学习语言作答',
        '围绕视频字幕引导造句、地道改写与情景对话',
        '更宽容的思考停顿时间 + 可选“按住空格说话”',
      ],
    },
    {
      name: '实时语音模式（Live）',
      rate: '低延迟原生实时对话',
      badge: 'Pro 与 7 天试用专享',
      summary: '原生端到端语音直连，像跟真人通话一样流畅对练、随时打断并即时润色表达。',
      bullets: [
        '低延迟原生语音实时来回对话、随时打断与地道表达润色',
        '支持多语种混说与对话中自然打断，响应流畅真实',
        '最适合听完母语者原句后立刻开口模仿精练',
      ],
    },
  ],
  scenariosTitle: '结合 YouTube 语境的真实对话示例',
  youLabel: '你',
  tutorLabel: 'Tubitle AI 教练',
  scenarios: [
    {
      tab: '科技访谈',
      videoContext:
        '暂停于 04:18 — "We had to pivot before we ran out of runway."',
      userLine:
        '刚才听到的 "run out of runway" 可以用来讲个人项目快没时间吗？还是只限创业公司？',
      aiReply:
        '抓得很准！"runway" 通常指创业公司的资金跑道，个人时间不够说 "running out of time" 会更地道。要不要试着用 "pivot" 造一个工作转向的英文句子？',
    },
    {
      tab: '日常 Vlog',
      videoContext:
        '暂停于 02:05 — "I was totally gonna bail, but I’m glad I showed up."',
      userLine: 'I almost bail on my friend’s dinner last night because of rain.',
      aiReply:
        '很棒！因为是昨晚发生的事，动词记得用过去式："I almost bailed on my friend’s dinner." 这句在日常口语里很地道，再完整说一遍试试？',
    },
    {
      tab: 'Live 实时对话',
      videoContext:
        '暂停于 06:42 — "I would’ve backed out if she hadn’t called."',
      userLine: 'I would have backed out if she had not called.',
      aiReply:
        '非常清晰！如果想更贴近视频里母语者的节奏，可以把 "would have" 弱读成 "would’ve"，并把 "backed out" 连起来读。放松再试一次！',
    },
  ],
  featuresEyebrow: '专为真实学习者打造',
  featuresTitle: 'YouTube 视频旁的 4 大核心优势',
  features: [
    {
      title: '懂视频语境，绝不尬聊',
      text: 'AI 读过当前视频和前后字幕，直接从你刚听到的地道表达切入对话。',
    },
    {
      title: '实时字幕气泡 + 按住空格说话',
      text: '双方对话实时转写为气泡方便核对，放宽思考停顿，嘈杂环境也能按住空格安心讲。',
    },
    {
      title: '支持中英混说与多语自然音色',
      text: '中文提问、英文造句自然衔接，帮助有阅读基础的学习者跨出开口第一步。',
    },
    {
      title: '一站式高性价比方案',
      text: '早鸟 Pro（$6.90/月 或 $59/年，提供人民币参考价）一次包含 AI 语聊、双语字幕、AI 句析与复习播客。',
    },
  ],
  faqTitle: '常见问题',
  faqs: [
    {
      q: 'Tubitle 和 ChatGPT 语音模式或 Speak 有什么不同？',
      a: 'ChatGPT 语音和 Speak 看不到你正在看的 YouTube 视频，每次都要自己想话题或照固定教材念。Tubitle 直接嵌在 YouTube 旁，自动结合视频语境对话，还能串联离线 MDict / MDX 词典、原声时间戳复习与个人播客。',
    },
    {
      q: '任何 YouTube 视频都可以用来练口语吗？',
      a: '可以，只要在桌面版 Chrome 打开带字幕的 YouTube 视频，随时都能暂停并开启 AI 语音教练。',
    },
    {
      q: '说话时会显示实时字幕转写吗？',
      a: '会的。你说的话和 AI 老师的回复都会以实时字幕气泡显示在侧栏，也支持在设置中开启“按住空格说话”。',
    },
    {
      q: '支持哪些语言和口音？',
      a: '扩展界面支持 15 种语言；标准语音模式支持多语种识别与中英混说，Live 模式则提供低延迟原生英语语音对话与地道表达润色。',
    },
    {
      q: 'AI 语音口语功能怎么收费？',
      a: '登录免费账号每月赠送 100 积分，每天可使用 1 场标准 AI 语音陪练（最长 3 分钟）。注册后可免绑卡领取 7 天 Pro 免费试用（含 300 积分，到期不自动扣费）。早鸟 Pro 为 $6.90/月 或 $59/年（每月 1,500 积分，标准模式 4 积分/分、Live 模式 20 积分/分）。',
    },
  ],
  finalEyebrow: '准备好开口了吗？',
  finalTitle: '把你下一支 YouTube 视频，变成 5 分钟 AI 英语口语课',
  finalSubtitle:
    '在桌面版 Chrome 免费安装扩展，打开喜欢的视频，登录后即可用标准语音模式练口语。',
  relatedTitle: '更多探索',
  relatedLinks: [
    { label: '方案价格与 7 天试用', href: '/pricing' },
    { label: 'Speak vs. Tubitle 对比', href: '/blog/speak-vs-tubitle' },
    {
      label: 'Language Reactor 替代对比',
      href: '/blog/language-reactor-alternative',
    },
    { label: 'Trancy 替代对比', href: '/blog/trancy-alternative' },
    { label: '离线 MDict / MDX 词典指南', href: '/offline-dictionary' },
  ],
};

const COPY_BY_LOCALE: Record<Locale, SpeakingLandingCopy> = {
  en,
  ja,
  ko,
  'zh-TW': zhTW,
  zh,
};

export function getSpeakingLandingCopy(locale: Locale): SpeakingLandingCopy {
  return COPY_BY_LOCALE[locale] ?? en;
}
