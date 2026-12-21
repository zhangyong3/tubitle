import { requestAccountAnalysis } from './learning-sync';
import type { LearningOwner } from './shared/learning-sync';
import type { ExtensionSettings } from './shared/types';
export function requestSentenceAnalysis(sentence: string, requestId: string, settings: ExtensionSettings, signal: AbortSignal, video?: import("../../web/src/lib/credit-video").CreditVideo, owner?: LearningOwner): Promise<Response> {
  return requestAccountAnalysis(sentence, requestId, signal, settings.targetLanguage, video, owner, settings.proficiencyLevel);
}
