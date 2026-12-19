import type { AnalysisLanguage } from './analysis-prompt';

export const VOICE_CREDITS_PER_MINUTE = 10;
export const FREE_VOICE_LIMIT_MS = 3 * 60_000;
export const VOICE_LIMIT_MS = 15 * 60_000;
export const VOICE_CREDIT_MS = 60_000 / VOICE_CREDITS_PER_MINUTE;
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
  | 'VOICE_DAILY_LIMIT'
  | 'VOICE_BUDGET_EXHAUSTED'
  | 'VOICE_UNAVAILABLE'
  | 'VOICE_FAILED';
export type VoiceEnd = VoiceFailure | 'TIME_LIMIT' | 'USER_REQUESTED_END';

export interface VoiceTicket {
  ticket: string;
}
