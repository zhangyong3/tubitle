import type { TranslationProvider } from './types';
// Tubitle no longer provides a self-hosted real-time translation service; clients use
// Microsoft, Google, and other third-party translation interfaces directly.
export const TUBITLE_SUBTITLE_SERVICE_ENABLED = false;
export type ServiceMode = 'tubitle' | 'custom';
export function serviceMode(value: unknown): ServiceMode { return value === 'custom' ? 'custom' : 'tubitle'; }
export const DEFAULT_TRANSLATION_PROVIDER = "edge-free";
export const KEYLESS_PROVIDERS = [
  [DEFAULT_TRANSLATION_PROVIDER, "Microsoft Edge"], ["chrome-local", "Chrome Translator"], ["google-free", "Google"],
  ["volcengine-free", "Volcengine"], ["tencent-free", "Tencent Transmart"],
] as const;
export function isKeylessProvider(provider: string): boolean {
  return KEYLESS_PROVIDERS.some(([id]) => id === provider);
}
export function translationProvider(mode: unknown, provider: TranslationProvider): TranslationProvider {
  return serviceMode(mode) === 'tubitle' ? 'hy-mt-local' : provider === 'microsoft' || provider === 'google' || isKeylessProvider(provider) ? provider : DEFAULT_TRANSLATION_PROVIDER;
}
