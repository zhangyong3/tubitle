export const VOICE_CREDITS_PER_MINUTE = 10;
export const VOICE_LIMIT_MS = 15 * 60_000;
export const VOICE_CREDIT_MS = 60_000 / VOICE_CREDITS_PER_MINUTE;
export const VOICE_LANGUAGES = ['auto', 'zh', 'en', 'source'] as const;
export type VoiceLanguage = (typeof VOICE_LANGUAGES)[number];

export interface VoiceReference {
  videoId: string;
  title: string;
  subtitleLanguage?: string;
  focusSentence?: string;
  subtitles: { timeSeconds: number; text: string }[];
  partialTranscript: boolean;
}

export type VoiceFailure =
  | 'LOGIN_REQUIRED'
  | 'PRO_REQUIRED'
  | 'INSUFFICIENT_CREDITS'
  | 'VOICE_UNAVAILABLE'
  | 'VOICE_FAILED';
export type VoiceEnd = VoiceFailure | 'TIME_LIMIT';

export interface VoiceTicket {
  ticket: string;
}
