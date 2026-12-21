import { createServer } from 'node:http';

import { defaultModel, knownTargets, modelIds, models } from '../models/index.mjs';
import { InferenceError } from '../models/upstream.mjs';

const modelId = process.env.TRANSLATION_MODEL ?? models.get(defaultModel).id;
const model = modelIds.get(modelId);
if (!model) throw new Error(`Unknown translation model: ${modelId}`);
const inference = `http://127.0.0.1:${process.env.TRANSLATION_BACKEND_PORT ?? model.backendPort()}`;
const capabilities = { model: model.id, targets: model.targets, ...(model.sources && { sources: model.sources }) };
const port = Number(process.env.PORT ?? 18081);
const bodyLimit = 16 * 1024;
const maxConcurrent = Math.max(1, Number.parseInt(process.env.TRANSLATION_MAX_CONCURRENCY ?? '4', 10) || 4);
let inFlight = 0;

function respond(res, status, body, extraHeaders = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders });
  res.end(JSON.stringify(body));
}

function isAllowedOrigin(origin) {
  if (origin === undefined || origin === '') return true;
  if (origin === 'https://tubitle.com') return true;
  try {
    const url = new URL(origin);
    return (
      url.protocol === 'http:' &&
      (url.hostname === 'localhost' || url.hostname === '127.0.0.1') &&
      url.pathname === '/' &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

function isJsonContentType(header) {
  return /^application\/json(?:\s*;|$)/i.test(String(header ?? '').trim());
}

function readJson(req) {
  const contentLength = Number(req.headers['content-length']);
  if (Number.isFinite(contentLength) && contentLength > bodyLimit) {
    req.pause();
    return Promise.resolve({ error: 'Request body exceeds 16 KiB', status: 413 });
  }
  return new Promise((resolve) => {
    let bytes = 0;
    let settled = false;
    const chunks = [];
    const finish = (result) => {
      if (settled) return;
      settled = true;
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('aborted', onAborted);
      resolve(result);
    };
    const onData = (chunk) => {
      bytes += chunk.length;
      if (bytes > bodyLimit) {
        req.pause();
        finish({ error: 'Request body exceeds 16 KiB', status: 413 });
        return;
      }
      chunks.push(chunk);
    };
    const onEnd = () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        finish(
          body && typeof body === 'object' && !Array.isArray(body)
            ? { body }
            : { error: 'Expected a JSON object', status: 400 },
        );
      } catch {
        finish({ error: 'Invalid JSON', status: 400 });
      }
    };
    const onError = () => finish({ error: 'Cannot read request body', status: 400 });
    const onAborted = () => finish({ error: 'Request aborted', status: 400 });
    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onAborted);
  });
}

createServer(async (req, res) => {
  if (!isAllowedOrigin(req.headers.origin)) {
    return respond(res, 403, { error: 'Origin not allowed' });
  }
  if (req.method === 'GET' && req.url === '/health') {
    try {
      const upstream = await fetch(`${inference}/health`, { signal: AbortSignal.timeout(2000) });
      await upstream.body?.cancel();
      return respond(res, upstream.ok ? 200 : 503, { ready: upstream.ok, ...capabilities });
    } catch {
      return respond(res, 503, { ready: false, ...capabilities });
    }
  }
  if (req.method !== 'POST' || req.url !== '/v1/translate') {
    return respond(res, 404, { error: 'Use POST /v1/translate or GET /health' });
  }
  if (!isJsonContentType(req.headers['content-type'])) {
    return respond(res, 415, { error: 'Content-Type must be application/json' }, { Connection: 'close' });
  }
  if (inFlight >= maxConcurrent) {
    return respond(res, 503, { error: 'Server busy, please retry' }, { 'Retry-After': '1', Connection: 'close' });
  }

  inFlight += 1;
  try {
    const parsed = await readJson(req);
    if (parsed.error) {
      return respond(res, parsed.status, { error: parsed.error }, parsed.status === 413 ? { Connection: 'close' } : {});
    }
    const { text, target = 'zh', source, expectedModel } = parsed.body;
    if (typeof text !== 'string' || !text.trim() || [...text].length > 1200) {
      return respond(res, 400, { error: 'text must contain 1 to 1200 characters' });
    }
    if (!knownTargets.has(target)) return respond(res, 400, { error: 'Unsupported target language' });
    if (expectedModel !== undefined && expectedModel !== model.id) return respond(res, 409, { error: '翻译模型已切换，请重试' });
    const pairError = model.pairError?.({ source, target });
    if (pairError) return respond(res, 400, { error: pairError });
    if (!model.targets.includes(target)) return respond(res, 400, { error: 'Unsupported target language' });

    const started = performance.now();
    const disconnected = new AbortController();
    res.on('close', () => disconnected.abort());
    try {
      const signal = AbortSignal.any([AbortSignal.timeout(90_000), disconnected.signal]);
      const result = await model.translate(inference, { text: text.trim(), target, source }, signal);
      const translation = result.translation?.trim();
      if (!translation) return respond(res, 502, { error: 'Model returned no translation' });
      return respond(res, 200, {
        ...result, translation, target, model: model.id,
        latencyMs: Math.round(performance.now() - started),
      });
    } catch (error) {
      if (disconnected.signal.aborted) return;
      if (error instanceof InferenceError) return respond(res, error.status, { error: error.message });
      return respond(res, error.name === 'TimeoutError' ? 504 : 503, { error: 'Inference unavailable or timed out' });
    }
  } finally {
    inFlight -= 1;
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`Translation API: http://127.0.0.1:${port}`);
});
