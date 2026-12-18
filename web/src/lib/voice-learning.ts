export const VOICE_LEARNING_RECORD_PREFIX = 'voice-chat-';

export function isVoiceLearningRecord(id?: string): boolean {
  return id?.startsWith(VOICE_LEARNING_RECORD_PREFIX) ?? false;
}
