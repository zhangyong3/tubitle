import { keylessRequest } from "../keyless-providers";
import { DEFAULT_TRANSLATION_PROVIDER, isKeylessProvider } from "./service-mode";
import type { ExtensionSettings, TranslationProvider } from "./types";

export function optionalTranslationOrigin(provider: TranslationProvider, settings: Pick<ExtensionSettings, "microsoftTranslatorEndpoint">) {
  if (provider === DEFAULT_TRANSLATION_PROVIDER || provider === "chrome-local" || provider === "hy-mt-local") return;
  const endpoint = provider === "microsoft" ? settings.microsoftTranslatorEndpoint
    : provider === "google" ? "https://translation.googleapis.com"
    : isKeylessProvider(provider) ? keylessRequest(provider, "Test", "en", "zh").url : "";
  if (endpoint.trim()) return `${new URL(endpoint).origin}/*`;
}
