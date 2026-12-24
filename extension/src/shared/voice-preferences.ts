import {
  DEFAULT_VOICE_MODE,
  DEFAULT_VOICE_STYLE,
  VOICE_MODES,
  VOICE_NAMES,
  VOICE_STYLES,
  type VoiceMode,
  type VoiceName,
  type VoiceReplyLanguage,
  type VoiceStyle
} from "../../../web/src/lib/voice-protocol";
import { LANGUAGES } from "./languages";

export const VOICE_PREFERENCE_KEYS = {
  mode: "voiceMode",
  microphone: "voiceMicrophoneDeviceId",
  voice: "voiceReplyName",
  style: "voiceStyle",
  language: "voiceReplyLanguage",
  record: "voiceRecordByDefault",
  pushToTalk: "voicePushToTalk",
  confirmLiveMode: "voiceConfirmLiveMode"
} as const;

export interface VoicePreferences {
  mode: VoiceMode;
  microphone: string;
  voice?: VoiceName;
  style: VoiceStyle;
  language: VoiceReplyLanguage;
  record: boolean;
  pushToTalk: boolean;
  confirmLiveMode: boolean;
}

export const DEFAULT_VOICE_PREFERENCES: VoicePreferences = {
  mode: DEFAULT_VOICE_MODE,
  microphone: "",
  style: DEFAULT_VOICE_STYLE,
  language: "auto",
  record: true,
  pushToTalk: false,
  confirmLiveMode: true
};

export function normalizeVoiceMode(value: unknown): VoiceMode {
  return VOICE_MODES.find((mode) => mode === value) ?? DEFAULT_VOICE_MODE;
}

export function normalizeVoiceStyle(value: unknown): VoiceStyle {
  return VOICE_STYLES.find((style) => style === value) ?? DEFAULT_VOICE_STYLE;
}

export function normalizeVoiceReplyLanguage(value: unknown): VoiceReplyLanguage {
  return LANGUAGES.find(([code]) => code === value)?.[0] ?? DEFAULT_VOICE_PREFERENCES.language;
}

export async function getVoicePreferences(): Promise<VoicePreferences> {
  const keys = VOICE_PREFERENCE_KEYS;
  const saved = await chrome.storage.local.get(Object.values(keys)).catch(() => undefined);
  if (!saved) return { ...DEFAULT_VOICE_PREFERENCES, record: false };
  const voice = saved[keys.voice];
  return {
    mode: normalizeVoiceMode(saved[keys.mode]),
    microphone: typeof saved[keys.microphone] === "string" ? saved[keys.microphone] : "",
    voice: VOICE_NAMES.find((name) => name === voice),
    style: normalizeVoiceStyle(saved[keys.style]),
    language: normalizeVoiceReplyLanguage(saved[keys.language]),
    record: saved[keys.record] !== false,
    pushToTalk: saved[keys.pushToTalk] === true,
    confirmLiveMode: saved[keys.confirmLiveMode] !== false
  };
}
