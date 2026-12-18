import { VOICE_NAMES, type VoiceName } from "../../../web/src/lib/voice-protocol";

export const VOICE_PREFERENCE_KEYS = {
  microphone: "voiceMicrophoneDeviceId",
  voice: "voiceReplyName",
  record: "voiceRecordByDefault"
} as const;

export interface VoicePreferences {
  microphone: string;
  voice?: VoiceName;
  record: boolean;
}

export const DEFAULT_VOICE_PREFERENCES: VoicePreferences = { microphone: "", record: true };

export async function getVoicePreferences(): Promise<VoicePreferences> {
  const keys = VOICE_PREFERENCE_KEYS;
  const saved = await chrome.storage.local.get(Object.values(keys)).catch(() => undefined);
  if (!saved) return { ...DEFAULT_VOICE_PREFERENCES, record: false };
  const voice = saved[keys.voice];
  return {
    microphone: typeof saved[keys.microphone] === "string" ? saved[keys.microphone] : "",
    voice: VOICE_NAMES.find((name) => name === voice),
    record: saved[keys.record] !== false
  };
}
