import { requestAccountAnalysis } from './learning-sync';
import { requestAnalysis } from './local-providers';
import type { LearningOwner } from './shared/learning-sync';
import type { ExtensionSettings } from './shared/types';
export function requestSentenceAnalysis(sentence: string, requestId: string, settings: ExtensionSettings, signal: AbortSignal, video?: import("../../web/src/lib/credit-video").CreditVideo, owner?: LearningOwner): Promise<Response> {
  return settings.analysisServiceMode === 'custom'
    ? requestAnalysis(sentence, settings, signal)
    : requestAccountAnalysis(sentence, requestId, signal, settings.targetLanguage, video, owner);
}
