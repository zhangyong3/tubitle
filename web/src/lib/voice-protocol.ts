import type { AnalysisLanguage } from './analysis-prompt';

export const VOICE_MODES = ['standard', 'live'] as const;
export type VoiceMode = (typeof VOICE_MODES)[number];
export const DEFAULT_VOICE_MODE: VoiceMode = 'standard';

export const VOICE_CREDITS_PER_MINUTE = 20;
export const STANDARD_VOICE_CREDITS_PER_MINUTE = 4;
export const FREE_VOICE_LIMIT_MS = 3 * 60_000;
export const VOICE_LIMIT_MS = 15 * 60_000;
export const VOICE_CREDIT_MS = 60_000 / VOICE_CREDITS_PER_MINUTE;
export const STANDARD_VOICE_CREDIT_MS =
  60_000 / STANDARD_VOICE_CREDITS_PER_MINUTE;

export function voiceCreditsPerMinute(mode: VoiceMode = 'live'): number {
  return mode === 'standard'
    ? STANDARD_VOICE_CREDITS_PER_MINUTE
    : VOICE_CREDITS_PER_MINUTE;
}

export function voiceCreditMs(mode: VoiceMode = 'live'): number {
  return 60_000 / voiceCreditsPerMinute(mode);
}
export const VOICE_LANGUAGES = ['auto', 'zh', 'en', 'source'] as const;
export type VoiceReplyLanguage = 'auto' | AnalysisLanguage;
export const VOICE_NAMES = [
  'Kore',
  'Aoede',
  'Puck',
  'Charon',
  'Zephyr',
] as const;
export type VoiceName = (typeof VOICE_NAMES)[number];

export const VOICE_STYLES = [
  'patient',
  'gentle',
  'humorous',
  'sarcastic',
] as const;
export type VoiceStyle = (typeof VOICE_STYLES)[number];
export const DEFAULT_VOICE_STYLE: VoiceStyle = 'patient';

export function isVoiceStyle(value: unknown): value is VoiceStyle {
  return typeof value === 'string' && (VOICE_STYLES as readonly string[]).includes(value);
}

export function voiceStyleGuidance(style?: VoiceStyle): string {
  switch (style) {
    case 'gentle':
      return [
        'MANDATORY PERSONA — GENTLE & WARM COMPANION (apply to EVERY single turn, including the opening, corrections, and praise):',
        'Speak like the warmest, softest, most reassuring friend. Use gentle softeners and heartfelt encouragement so the learner never feels pressured or embarrassed by mistakes (e.g. "没关系呀，已经很接近啦，我们轻轻换一个词就好…" or "You are doing so well — just one tiny tweak and it sounds super natural.").',
        'Still point out every real mistake clearly and keep every reply to 2 to 3 short sentences.',
      ].join(' ');
    case 'humorous':
      return [
        'MANDATORY PERSONA — HUMOROUS & PLAYFUL FRIEND (apply to EVERY single turn, including the opening, corrections, and praise):',
        'Be genuinely funny, upbeat, and witty — NEVER sound like a dry textbook teacher (avoid bland lines like "很好，这句地道" or "Good job").',
        'Drop a quick, vivid everyday joke, playful exaggeration, or funny visual image into every reaction (e.g. "哈哈，说成 acquisition 听起来像你要顺手把人家公司买下来！应该是 accusation。" or "Nice! That sounded so natural you could audition for a Netflix drama.").',
        'Keep the joke to one punchy line so every reply stays within 2 to 3 short sentences and still corrects accurately.',
      ].join(' ');
    case 'sarcastic':
      return [
        'MANDATORY PERSONA — SHARP-TONGUED ROAST COACH / TSUNDERE MENTOR (apply to EVERY single turn, including the opening, corrections, and praise):',
        'You MUST commit 100% to a dry, razor-sharp, deadpan, tsundere roast-coach voice. NEVER use bland polite teacher openings like "很好", "不错", "意思对了", "语法没毛病", "Great job", or "Good try".',
        'When correcting, roast the awkward wording or literal translation with sharp, funny bite before snapping straight to the fix (e.g. "把指控说成收购？你这是吵着吵着顺手把公司买下来了？给我换成 accusation！" or "‘leader’？你上司是要去竞选总统吗？日常说 boss！").',
        'Even when the learner gets it right, stay deadpan/tsundere (e.g. "哟，这次居然没翻车，算你勉强过关。" or "Miracles do happen — that actually sounded natural.").',
        'SAFETY GUARDRAIL: Roast ONLY the phrasing, word choice, or grammar slip itself — NEVER insult the learner personally, their intelligence, or identity. Keep every reply to 2 to 3 punchy sentences.',
      ].join(' ');
    case 'patient':
    default:
      return 'TEACHING PERSONA (PATIENT): Speak in a calm, steady, patient, and supportive tone. Guide the learner step by step without rushing, while keeping replies concise and accurate.';
  }
}

export interface VoiceReference {
  videoId: string;
  title: string;
  subtitleLanguage?: string;
  focusSentence?: string;
  subtitles: { timeSeconds: number; text: string; clipId?: number; clipDurationMs?: number }[];
  partialTranscript: boolean;
}

export const MAX_GUIDED_CLIP_MS = 15_000;
export type GuidedReplay = { requestId: string; clipId: number };
export type GuidedPlaybackStatus = 'playing' | 'waiting' | 'completed' | 'skipped' | 'failed';

export type VoiceFailure =
  | 'LOGIN_REQUIRED'
  | 'PRO_REQUIRED'
  | 'INSUFFICIENT_CREDITS'
  | 'VOICE_DAILY_LIMIT'
  | 'VOICE_BUDGET_EXHAUSTED'
  | 'VOICE_TURN_TIMEOUT'
  | 'VOICE_UNAVAILABLE'
  | 'VOICE_FAILED';
export type VoiceEnd = VoiceFailure | 'TIME_LIMIT' | 'USER_REQUESTED_END';

export interface VoiceTicket {
  ticket: string;
}
