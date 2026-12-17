import { translateKeyless } from "./keyless-providers";
import { optionalTranslationOrigin } from "./shared/translation-permissions";
import { isKeylessProvider } from "./shared/service-mode";
import { decodeTextEntities } from "./shared/text-entities";
import { providerLanguage } from "./shared/languages";
import type { ExtensionSettings, TranslationProvider } from "./shared/types";
import { DEFAULT_SETTINGS } from "./shared/settings";
import { tubitleConnection } from "./shared/tubitle-connection";
import { analysisPrompt } from "../../web/src/lib/analysis-prompt";

export { LOCAL_TRANSLATION_ORIGIN } from "./shared/tubitle-connection";

export class MicrosoftRateLimitError extends Error {
  constructor(readonly retryAfterMs: number) {
    super("Microsoft 翻译请求过于频繁，请稍后重试（429）");
  }
}

function retryAfterMs(header: string | null): number {
  const value = header?.trim();
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const date = Date.parse(value);
  return Number.isNaN(date) ? 0 : Math.max(0, date - Date.now());
}

function required(value: string, message: string): string {
  const result = value.trim();
  if (!result) throw new Error(message);
  return decodeTextEntities(result);
}

async function responseJson(response: Response, label: string): Promise<unknown> {
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new Error(`${label}请求失败（${response.status}）${detail ? `：${detail}` : ""}`);
  }
  return response.json();
}

function translationSignal(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(15_000);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

async function microsoft(text: string, settings: ExtensionSettings, source = "", signal?: AbortSignal): Promise<string> {
  const key = required(settings.microsoftTranslatorKey, "请先配置 Microsoft Translator Key");
  const endpoint = required(settings.microsoftTranslatorEndpoint, "请先配置 Microsoft Translator Endpoint").replace(/\/+$/, "");
  const url = new URL(`${endpoint}/translate`);
  url.searchParams.set("api-version", "3.0");
  if (source) url.searchParams.set("from", providerLanguage(source, "microsoft"));
  url.searchParams.set("to", providerLanguage(settings.targetLanguage, "microsoft"));
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Ocp-Apim-Subscription-Key": key,
      "X-ClientTraceId": crypto.randomUUID(),
      ...(settings.microsoftTranslatorRegion.trim()
        ? { "Ocp-Apim-Subscription-Region": settings.microsoftTranslatorRegion.trim() } : {})
    },
    body: JSON.stringify([{ text }]),
    signal: translationSignal(signal)
  });
  if (response.status === 429) {
    void response.body?.cancel().catch(() => undefined);
    throw new MicrosoftRateLimitError(retryAfterMs(response.headers.get("Retry-After")));
  }
  const payload = await responseJson(response, "Microsoft 翻译") as Array<{ translations?: Array<{ text?: string }> }>;
  const result = payload[0]?.translations?.[0]?.text;
  if (!result) throw new Error("Microsoft 翻译返回的数据不完整");
  return decodeTextEntities(result);
}

async function google(text: string, settings: ExtensionSettings, source = "", signal?: AbortSignal): Promise<string> {
  const key = required(settings.googleTranslateApiKey, "请先配置 Google Translation API Key");
  const url = new URL("https://translation.googleapis.com/language/translate/v2");
  url.searchParams.set("key", key);
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ q: [text], ...(source ? { source: providerLanguage(source, "google") } : {}), target: providerLanguage(settings.targetLanguage, "google"), format: "text" }),
    signal: translationSignal(signal)
  });
  const payload = await responseJson(response, "Google 翻译") as { data?: { translations?: Array<{ translatedText?: string }> } };
  const result = payload.data?.translations?.[0]?.translatedText;
  if (!result) throw new Error("Google 翻译返回的数据不完整");
  return decodeTextEntities(result);
}

const pendingTubitleHealth = new Map<string, Promise<string>>();

export function getTubitleModel(settings: ExtensionSettings = DEFAULT_SETTINGS): Promise<string> {
  const { origin, headers } = tubitleConnection(settings);
  const key = JSON.stringify([origin, headers]);
  let pendingHealth = pendingTubitleHealth.get(key);
  if (!pendingHealth) {
    pendingHealth = (async () => {
      let response: Response;
      try {
        response = await fetch(`${origin}/health`, {
          headers, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000)
        });
      } catch {
        throw new Error(`无法连接 Tubitle 翻译服务，请确认地址与服务状态（${origin}）`);
      }
      if (!response.ok) throw new Error("Tubitle 翻译服务尚未就绪，请确认模型已加载");
      const payload = await response.json() as { ready?: boolean; model?: string };
      if (!payload.ready || typeof payload.model !== "string" || !payload.model) throw new Error("Tubitle 翻译服务未返回模型信息");
      return payload.model;
    })().finally(() => { pendingTubitleHealth.delete(key); });
    pendingTubitleHealth.set(key, pendingHealth);
  }
  return pendingHealth;
}

async function tubitle(text: string, settings: ExtensionSettings, source: string, signal?: AbortSignal, expectedModel?: string): Promise<string> {
  const { origin, headers } = tubitleConnection(settings);
  const requestSignal = translationSignal(signal);
  let response: Response;
  try {
    response = await fetch(`${origin}/v1/translate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ text, target: providerLanguage(settings.targetLanguage, "hy-mt-local"),
        ...(source ? { source } : {}), ...(expectedModel ? { expectedModel } : {}) }),
      redirect: "error",
      signal: requestSignal
    });
  } catch (error) {
    signal?.throwIfAborted();
    if (requestSignal.aborted) throw new Error("Tubitle 翻译超时，请稍后重试");
    if (!(error instanceof TypeError)) throw error;
    throw new Error(`无法连接 Tubitle 翻译服务，请确认地址与服务状态（${origin}）`);
  }
  if (response.status === 503) {
    void response.body?.cancel().catch(() => undefined);
    throw new Error("Tubitle 翻译服务尚未就绪，请确认模型已加载");
  }
  const payload = await responseJson(response, "Tubitle 翻译") as { translation?: unknown; finishReason?: string };
  if (payload.finishReason === "length") throw new Error("Tubitle 译文被截断");
  if (typeof payload.translation !== "string" || !payload.translation.trim()) throw new Error("Tubitle 翻译服务未返回译文");
  return payload.translation.trim();
}

export async function translateLocally(provider: TranslationProvider, text: string, settings: ExtensionSettings, source = "", signal?: AbortSignal, expectedModel?: string): Promise<string> {
  const origin = optionalTranslationOrigin(provider, settings);
  if (origin && !await chrome.permissions.contains({ origins: [origin] })) {
    throw new Error("需要先允许访问所配置的 API 域名");
  }
  signal?.throwIfAborted();
  if (isKeylessProvider(provider)) return translateKeyless(provider, text, source, settings.targetLanguage, signal);
  if (provider === "microsoft") return microsoft(text, settings, source, signal);
  if (provider === "google") return google(text, settings, source, signal);
  if (provider === "hy-mt-local") return tubitle(text, settings, source, signal, expectedModel);
  return Promise.reject(new Error("不支持的翻译引擎"));
}

export async function requestAnalysis(sentence: string, settings: ExtensionSettings, signal?: AbortSignal): Promise<Response> {
  const key = required(settings.llmApiKey, "请先配置大模型 API Key");
  const base = required(settings.llmBaseUrl, "请先配置大模型 API 地址").replace(/\/+$/, "");
  const response = await fetch(`${base}/chat/completions`, {
    method: "POST", credentials: "omit", redirect: "error",
    headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json", "Accept": "text/event-stream, application/json" },
    body: JSON.stringify({
      model: settings.llmModel.trim() || "gpt-4.1-mini",
      temperature: 0.2,
      stream: true,
      messages: [{ role: "system", content: analysisPrompt(settings.targetLanguage) }, { role: "user", content: sentence }]
    }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(55_000)]) : AbortSignal.timeout(55_000)
  });
  if (!response.ok) throw new Error(`大模型请求失败（${response.status}）`);
  return response;
}
