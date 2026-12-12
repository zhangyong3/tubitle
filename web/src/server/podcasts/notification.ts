import { ResendProvider } from '@/core/email/resend';
import { PodcastReadyEmail } from '@/core/email/templates/podcast-ready';
import { envConfigs } from '@/config';
import { accountMessageLocale, applicationLocales } from '@/config/locale';
import { podcastClock } from '@/lib/podcast-timeline';
import { m } from '@/paraglide/messages.js';
import { baseLocale, localizeHref } from '@/paraglide/runtime.js';

const emailCopy: Partial<
  Record<
    string,
    { subject: string; body: string; duration: string; listen: string }
  >
> = {
  'zh-tw': {
    subject: '你的學習播客《{title}》已產生',
    duration: '時長 {duration}',
    listen: '立即收聽',
    body: '你的新一期學習播客已產生。開啟學習播客頁面即可收聽或閱讀逐字稿。',
  },
  ko: {
    subject: '학습 팟캐스트 〈{title}〉가 준비되었습니다',
    duration: '재생 시간 {duration}',
    listen: '지금 듣기',
    body: '새 학습 팟캐스트가 준비되었습니다. 학습 팟캐스트 페이지에서 듣거나 대본을 읽을 수 있습니다.',
  },
  fr: {
    subject: 'Votre épisode « {title} » est prêt',
    duration: 'Durée : {duration}',
    listen: 'Écouter maintenant',
    body: 'Votre nouvel épisode est prêt. Ouvrez la page des podcasts pour l’écouter ou lire la transcription.',
  },
  de: {
    subject: 'Deine Lernpodcast-Folge „{title}“ ist fertig',
    duration: 'Dauer: {duration}',
    listen: 'Jetzt anhören',
    body: 'Deine neue Folge ist fertig. Öffne die Lernpodcast-Seite, um sie anzuhören oder das Transkript zu lesen.',
  },
  es: {
    subject: 'Tu episodio «{title}» está listo',
    duration: 'Duración: {duration}',
    listen: 'Escuchar ahora',
    body: 'Tu nuevo episodio está listo. Abre la página de pódcasts para escucharlo o leer la transcripción.',
  },
  pt: {
    subject: 'Seu episódio “{title}” está pronto',
    duration: 'Duração: {duration}',
    listen: 'Ouvir agora',
    body: 'Seu novo episódio está pronto. Abra a página de podcasts para ouvi-lo ou ler a transcrição.',
  },
  ru: {
    subject: 'Ваш выпуск «{title}» готов',
    duration: 'Длительность: {duration}',
    listen: 'Слушать сейчас',
    body: 'Новый выпуск готов. Откройте страницу учебных подкастов, чтобы послушать его или прочитать расшифровку.',
  },
  it: {
    subject: 'Il tuo episodio «{title}» è pronto',
    duration: 'Durata: {duration}',
    listen: 'Ascolta ora',
    body: 'Il nuovo episodio è pronto. Apri la pagina dei podcast per ascoltarlo o leggere la trascrizione.',
  },
  ar: {
    subject: 'حلقة «{title}» من البودكاست التعليمي جاهزة',
    duration: 'المدة: {duration}',
    listen: 'استمع الآن',
    body: 'حلقتك الجديدة جاهزة. افتح صفحة البودكاست التعليمي للاستماع إليها أو قراءة النص.',
  },
  th: {
    subject: 'พอดแคสต์ตอน “{title}” พร้อมแล้ว',
    duration: 'ความยาว {duration}',
    listen: 'ฟังเลย',
    body: 'ตอนใหม่ของคุณพร้อมแล้ว เปิดหน้าพอดแคสต์เพื่อฟังหรืออ่านบทถอดเสียง',
  },
  vi: {
    subject: 'Tập podcast “{title}” đã sẵn sàng',
    duration: 'Thời lượng: {duration}',
    listen: 'Nghe ngay',
    body: 'Tập mới đã sẵn sàng. Mở trang podcast học tập để nghe hoặc đọc bản chép lời.',
  },
};

function publicPodcastOrigin(appUrl: string) {
  try {
    const url = new URL(appUrl);
    if (
      url.protocol === 'https:' &&
      url.hostname.includes('.') &&
      !/^(?:\d+\.){3}\d+$/.test(url.hostname) &&
      !/\.(?:localhost|local)\.?$/i.test(url.hostname)
    )
      return url.origin;
  } catch {}
  return 'https://tubitle.com';
}

export async function sendPodcastReadyEmail(
  config: Record<string, string>,
  recipient: { email: string; locale: string | null },
  episode: { id: string; title: string; durationMs: number }
) {
  if (!config.resend_api_key || !config.resend_sender_email) return;

  const tag = recipient.locale?.trim().toLowerCase() ?? '';
  const language = tag.split('-')[0];
  const copy = /^zh-(?:tw|hk|mo|hant)(?:-|$)/.test(tag)
    ? emailCopy['zh-tw']
    : (emailCopy[tag] ?? emailCopy[language]);
  const locale = accountMessageLocale(recipient.locale);
  const linkLocale = applicationLocales.some(
    (candidate) => candidate === locale
  )
    ? locale
    : baseLocale;
  const url = new URL(
    localizeHref('/settings/podcasts', { locale: linkLocale }),
    publicPodcastOrigin(config.app_url || envConfigs.app_url)
  );
  url.searchParams.set('episode', episode.id);
  const title =
    episode.title.replace(/[\r\n]+/g, ' ').trim() ||
    m['podcast.title']({}, { locale });
  const duration = podcastClock(episode.durationMs);
  const subject =
    copy?.subject?.replace('{title}', () => title) ??
    m['podcast.email.subject']({ title }, { locale });
  const durationLabel =
    copy?.duration?.replace('{duration}', duration) ??
    m['podcast.email.duration']({ duration }, { locale });
  const action = copy?.listen ?? m['podcast.email.listen']({}, { locale });
  const provider = new ResendProvider({
    apiKey: config.resend_api_key,
    defaultFrom: config.resend_sender_email,
  });

  return provider.sendEmail({
    to: recipient.email,
    subject,
    text: [
      title,
      durationLabel,
      copy?.body ?? m['podcast.email.body']({}, { locale }),
    ].join('\n\n'),
    react: PodcastReadyEmail({
      appName: config.app_name || envConfigs.app_name,
      locale: copy ? tag : locale,
      preview: durationLabel,
      title,
      duration: durationLabel,
      action,
      url: url.href,
    }),
    tags: ['podcast-ready'],
  });
}
