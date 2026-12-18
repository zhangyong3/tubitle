import { VOICE_NAMES, type VoiceName, type VoiceReplyLanguage } from "../../../web/src/lib/voice-protocol";
import { LANGUAGES } from "./languages";

export const VOICE_PREFERENCE_KEYS = {
  microphone: "voiceMicrophoneDeviceId",
  voice: "voiceReplyName",
  language: "voiceReplyLanguage",
  record: "voiceRecordByDefault"
} as const;

export interface VoicePreferences {
  microphone: string;
  voice?: VoiceName;
  language: VoiceReplyLanguage;
  record: boolean;
}

export const DEFAULT_VOICE_PREFERENCES: VoicePreferences = { microphone: "", language: "auto", record: true };

export function normalizeVoiceReplyLanguage(value: unknown): VoiceReplyLanguage {
  return LANGUAGES.find(([code]) => code === value)?.[0] ?? DEFAULT_VOICE_PREFERENCES.language;
}

export async function getVoicePreferences(): Promise<VoicePreferences> {
  const keys = VOICE_PREFERENCE_KEYS;
  const saved = await chrome.storage.local.get(Object.values(keys)).catch(() => undefined);
  if (!saved) return { ...DEFAULT_VOICE_PREFERENCES, record: false };
  const voice = saved[keys.voice];
  return {
    microphone: typeof saved[keys.microphone] === "string" ? saved[keys.microphone] : "",
    voice: VOICE_NAMES.find((name) => name === voice),
    language: normalizeVoiceReplyLanguage(saved[keys.language]),
    record: saved[keys.record] !== false
  };
}
