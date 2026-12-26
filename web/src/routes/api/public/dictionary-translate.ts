import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { getAllConfigs } from '@/modules/config/service';
import { translationConfig, translationEndpoint } from '@/core/translation/config';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import { respData, respErr } from '@/lib/resp';

const MAX_ITEMS = 24;
const MAX_ITEM_LENGTH = 500;
const MAX_TOTAL_CHARS = 4500;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 2000;

const inputSchema = z
  .object({
    texts: z
      .array(z.string().trim().min(1).max(MAX_ITEM_LENGTH))
      .min(1)
      .max(MAX_ITEMS),
    from: z
      .string()
      .regex(/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})?$/)
      .default('en'),
    to: z.string().regex(/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})?$/),
  })
  .strict()
  .refine(
    (v) => v.texts.reduce((sum, item) => sum + item.length, 0) <= MAX_TOTAL_CHARS,
    { message: 'Total text length exceeded' }
  );

type CacheEntry = { value: string; expiresAt: number };
declare global {
  var __dictTranslateCache: Map<string, CacheEntry> | undefined;
}

function getCache(): Map<string, CacheEntry> {
  if (!globalThis.__dictTranslateCache) {
    globalThis.__dictTranslateCache = new Map();
  }
  return globalThis.__dictTranslateCache;
}

export function toMicrosoftLanguage(code: string): string {
  const lower = code.trim().toLowerCase();
  const base = lower.split('-')[0] || 'en';
  if (base !== 'zh') return base;
  return /(?:tw|hant|hk)/.test(lower) ? 'zh-Hant' : 'zh-Hans';
}

function cacheKey(from: string, to: string, text: string): string {
  return `${from}\0${to}\0${text}`;
}

function getCached(from: string, to: string, text: string, now: number): string | undefined {
  const cache = getCache();
  const key = cacheKey(from, to, text);
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (hit.expiresAt <= now) {
    cache.delete(key);
    return undefined;
  }
  return hit.value;
}

function setCached(from: string, to: string, text: string, value: string, now: number) {
  const cache = getCache();
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(cacheKey(from, to, text), {
    value,
    expiresAt: now + CACHE_TTL_MS,
  });
}

async function translateBatchWithMicrosoft(
  texts: string[],
  from: string,
  to: string,
  signal: AbortSignal
): Promise<string[]> {
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(12000)]);
  let apiKey = '';
  let endpoint = 'https://api.cognitive.microsofttranslator.com';
  let region = '';

  try {
    const rawConfigs = await getAllConfigs();
    const cfg = translationConfig(rawConfigs);
    apiKey = cfg.translation_microsoft_api_key?.trim() || '';
    if (cfg.translation_microsoft_endpoint?.trim()) {
      endpoint = translationEndpoint(cfg.translation_microsoft_endpoint).href.replace(/\/$/, '');
    }
    region = cfg.translation_microsoft_region?.trim() || '';
  } catch {
    // Fallback to Edge keyless Microsoft endpoint if DB config is unavailable.
  }

  if (apiKey) {
    const url = new URL(`${endpoint}/translate`);
    url.searchParams.set('api-version', '3.0');
    url.searchParams.set('from', from);
    url.searchParams.set('to', to);
    const res = await fetch(url.href, {
      method: 'POST',
      signal: requestSignal,
      headers: {
        'Content-Type': 'application/json',
        'Ocp-Apim-Subscription-Key': apiKey,
        ...(region ? { 'Ocp-Apim-Subscription-Region': region } : {}),
      },
      body: JSON.stringify(texts.map((Text) => ({ Text }))),
    });
    if (res.ok) {
      const data = (await res.json()) as Array<{
        translations?: Array<{ text?: string }>;
      }>;
      if (Array.isArray(data) && data.length === texts.length) {
        return data.map(
          (item, i) => item?.translations?.[0]?.text?.trim() || texts[i]!
        );
      }
    }
  }

  // Fallback to Microsoft Edge keyless translator endpoint (same Microsoft engine).
  const edgeUrl = `https://edge.microsoft.com/translate/translatetext?${new URLSearchParams({
    from,
    to,
    isEnterpriseClient: 'false',
  })}`;
  const edgeRes = await fetch(edgeUrl, {
    method: 'POST',
    signal: requestSignal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(texts),
  });
  if (!edgeRes.ok) {
    throw new Error(`Microsoft translate HTTP ${edgeRes.status}`);
  }
  const edgeData = (await edgeRes.json()) as Array<{
    translations?: Array<{ text?: string }>;
  }>;
  if (!Array.isArray(edgeData) || edgeData.length !== texts.length) {
    throw new Error('Unexpected Microsoft translate response');
  }
  return edgeData.map(
    (item, i) => item?.translations?.[0]?.text?.trim() || texts[i]!
  );
}

export async function handlePublicDictionaryTranslate(request: Request) {
  const headers = { 'cache-control': 'private, no-store' };
  if (request.method !== 'POST') {
    return respErr('Method not allowed', { status: 405, headers });
  }
  const limited = enforceMinIntervalRateLimit(request, {
    intervalMs: 250,
    burst: 12,
    keyPrefix: 'public-dict-translate-ip',
  });
  if (limited) return limited;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return respErr('Invalid JSON body', { status: 400, headers });
  }

  const parsed = inputSchema.safeParse(body);
  if (!parsed.success) {
    return respErr('Invalid translation request', { status: 400, headers });
  }

  const from = toMicrosoftLanguage(parsed.data.from);
  const to = toMicrosoftLanguage(parsed.data.to);
  if (from === to) {
    return respData({ translations: parsed.data.texts }, { headers });
  }

  const now = Date.now();
  const results = new Array<string>(parsed.data.texts.length);
  const missingIndexes: number[] = [];
  const missingTexts: string[] = [];

  for (let i = 0; i < parsed.data.texts.length; i++) {
    const text = parsed.data.texts[i]!;
    const hit = getCached(from, to, text, now);
    if (hit !== undefined) {
      results[i] = hit;
    } else {
      missingIndexes.push(i);
      missingTexts.push(text);
    }
  }

  if (missingTexts.length > 0) {
    try {
      const translated = await translateBatchWithMicrosoft(
        missingTexts,
        from,
        to,
        request.signal
      );
      for (let j = 0; j < missingIndexes.length; j++) {
        const idx = missingIndexes[j]!;
        const val = translated[j] || missingTexts[j]!;
        results[idx] = val;
        setCached(from, to, missingTexts[j]!, val, now);
      }
    } catch {
      return respErr('Translation service temporarily unavailable', {
        status: 502,
        headers,
      });
    }
  }

  return respData({ translations: results }, { headers });
}

export const Route = createFileRoute('/api/public/dictionary-translate')({
  server: {
    handlers: {
      POST: ({ request }) => handlePublicDictionaryTranslate(request),
    },
  },
});
