import { requestAccountAnalysis } from './learning-sync';
import { requestAnalysis } from './local-providers';
import type { ExtensionSettings } from './shared/types';
export function requestSentenceAnalysis(sentence: string, requestId: string, settings: ExtensionSettings, signal: AbortSignal, video?: import("../../web/src/lib/credit-video").CreditVideo): Promise<Response> {
  return settings.analysisServiceMode === 'custom'
    ? requestAnalysis(sentence, settings, signal)
    : video ? requestAccountAnalysis(sentence, requestId, signal, settings.targetLanguage, video) : requestAccountAnalysis(sentence, requestId, signal, settings.targetLanguage);
}
