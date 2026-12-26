import { reserveTextBudget } from '@/lib/ai-budget';
import { analysisPrompt, type ProficiencyLevel } from '@/lib/analysis-prompt';

export class AnalysisProviderError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status?: number
  ) {
    super(message);
  }
}

export async function generateAnalysis(
  sentence: string,
  targetLanguage: string,
  config: Record<string, string>,
  signal?: AbortSignal,
  onDelta?: (text: string) => void,
  proficiencyLevel?: ProficiencyLevel
): Promise<{ text: string; streamFailure?: string }> {
  const base = new URL(config.openai_base_url || 'https://api.openai.com/v1');
  if (
    base.protocol !== 'https:' &&
    !(
      base.protocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(base.hostname)
    )
  )
    throw new Error('Invalid AI endpoint');
  if (!config.openai_api_key || !config.openai_model)
    throw new AnalysisProviderError(
      'NOT_CONFIGURED',
      'Set the AI API key and model before testing.'
    );
  const upstreamSignal = AbortSignal.any([
    AbortSignal.timeout(55000),
    ...(signal ? [signal] : []),
  ]);
  const transportError = (
    phase: 'REQUEST_FAILED' | 'STREAM_READ_FAILED' | 'RESPONSE_READ_FAILED'
  ) =>
    upstreamSignal.reason?.name === 'TimeoutError'
      ? new AnalysisProviderError(
          'TIMEOUT',
          'The AI provider did not finish within 55 seconds.'
        )
      : new AnalysisProviderError(
          phase,
          {
            REQUEST_FAILED: 'Could not connect to the AI provider.',
            STREAM_READ_FAILED:
              'The connection ended while reading the AI stream.',
            RESPONSE_READ_FAILED: 'Could not read the AI provider response.',
          }[phase]
        );
  const messages = [
    { role: 'system', content: analysisPrompt(targetLanguage, proficiencyLevel) },
    { role: 'user', content: sentence },
  ];
  const maxTokens = 2048;
  const request = async (stream: boolean, onText?: typeof onDelta) => {
    const settle = await reserveTextBudget(
      base.href,
      config.openai_model,
      messages,
      maxTokens
    );
    let usage: unknown;
    try {
      let response: Response;
      try {
        response = await fetch(
          `${base.href.replace(/\/$/, '')}/chat/completions`,
          {
            // The Worker compatibility date predates redirect:error. Treat a 3xx
            // as an HTTP error below without forwarding credentials.
            method: 'POST',
            redirect: 'manual',
            signal: upstreamSignal,
            headers: {
              Authorization: `Bearer ${config.openai_api_key}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              model: config.openai_model,
              stream,
              temperature: 0.2,
              max_tokens: maxTokens,
              ...(settle && stream
                ? { stream_options: { include_usage: true } }
                : {}),
              ...(base.hostname === 'api.deepseek.com'
                ? { thinking: { type: 'disabled' } }
                : {}),
              messages,
            }),
          }
        );
      } catch {
        signal?.throwIfAborted();
        throw transportError('REQUEST_FAILED');
      }
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        throw new AnalysisProviderError(
          'HTTP_ERROR',
          `AI provider returned HTTP ${response.status}.`,
          response.status
        );
      }
      return await readAnalysis(
        response,
        upstreamSignal,
        transportError,
        onText,
        (value) => {
          usage = value;
        }
      );
    } finally {
      await settle?.(usage);
    }
  };
  let started = false;
  const publish = (delta: string) => {
    started ||= !!delta.trim();
    onDelta?.(delta);
  };
  try {
    const text = await request(true, publish);
    return { text };
  } catch (error) {
    signal?.throwIfAborted();
    if (
      upstreamSignal.aborted ||
      started ||
      !(error instanceof AnalysisProviderError) ||
      !['REQUEST_FAILED', 'STREAM_READ_FAILED'].includes(error.code)
    )
      throw error;
    // Keep the original deadline and quota reservation, and only retry before any text was shown.
    try {
      const text = await request(false);
      onDelta?.(text);
      return { text, streamFailure: error.code };
    } catch (fallbackError) {
      if (!(fallbackError instanceof AnalysisProviderError))
        throw fallbackError;
      throw new AnalysisProviderError(
        fallbackError.code,
        `Streaming failed (${error.code}). Non-streaming retry: ${fallbackError.message}`,
        fallbackError.status
      );
    }
  }
}

async function readAnalysis(
  response: Response,
  upstreamSignal: AbortSignal,
  transportError: (
    phase: 'STREAM_READ_FAILED' | 'RESPONSE_READ_FAILED'
  ) => AnalysisProviderError,
  onDelta?: (text: string) => void,
  report?: (usage: unknown) => void
): Promise<string> {
  if (!response.body)
    throw new AnalysisProviderError(
      'EMPTY',
      'AI provider returned an empty response.'
    );
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const streaming = response.headers
    .get('content-type')
    ?.includes('text/event-stream');
  let buffer = '',
    result = '',
    finish: string | undefined,
    size = 0,
    ended = false;
  const append = (text: unknown) => {
    if (text === undefined || text === null) return;
    if (typeof text !== 'string')
      throw new AnalysisProviderError(
        'INVALID_RESPONSE',
        'AI provider returned invalid content.'
      );
    if (result.length + text.length > 50000)
      throw new AnalysisProviderError(
        'RESPONSE_TOO_LARGE',
        'AI provider response exceeded the size limit.'
      );
    result += text;
    if (text) onDelta?.(text);
  };
  const event = (frame: string) => {
    const data = frame
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n');
    if (!data || ended) return;
    if (data.trim() === '[DONE]') {
      ended = true;
      return;
    }
    const payload = JSON.parse(data);
    if (payload.usage) report?.(payload.usage);
    if (payload.error)
      throw new AnalysisProviderError(
        'STREAM_ERROR',
        'AI provider returned an error inside the stream.'
      );
    const choice = payload.choices?.[0];
    append(choice?.delta?.content);
    if (choice?.finish_reason) finish = choice.finish_reason;
  };
  const abort = () => {
    void reader.cancel().catch(() => undefined);
  };
  upstreamSignal.addEventListener('abort', abort, { once: true });
  try {
    upstreamSignal.throwIfAborted();
    while (true) {
      const { value, done } = await reader.read().catch(() => {
        throw transportError(
          streaming ? 'STREAM_READ_FAILED' : 'RESPONSE_READ_FAILED'
        );
      });
      upstreamSignal.throwIfAborted();
      size += value?.byteLength ?? 0;
      if (size > 1048576)
        throw new AnalysisProviderError(
          'RESPONSE_TOO_LARGE',
          'AI provider response exceeded the size limit.'
        );
      buffer += decoder.decode(value, { stream: !done });
      if (streaming) {
        let boundary: RegExpExecArray | null;
        while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
          event(buffer.slice(0, boundary.index));
          buffer = buffer.slice(boundary.index + boundary[0].length);
        }
        if (ended) break;
      }
      if (done) {
        if (streaming && buffer.trim()) event(buffer);
        break;
      }
    }
    // Some compatible providers ignore stream:true and return a complete JSON response.
    if (!streaming) {
      const payload = JSON.parse(buffer);
      if (payload.usage) report?.(payload.usage);
      const choice = payload.choices?.[0];
      finish = choice?.finish_reason;
      append(choice?.message?.content);
    }
    if (finish === 'length')
      throw new AnalysisProviderError(
        'TRUNCATED',
        'AI provider reached its token limit before completing the analysis.'
      );
    if (finish !== 'stop' || !result.trim())
      throw new AnalysisProviderError(
        'INCOMPLETE',
        'AI provider did not return a completed, non-empty analysis.'
      );
    return result;
  } catch (error) {
    if (error instanceof AnalysisProviderError) throw error;
    if (error instanceof SyntaxError)
      throw new AnalysisProviderError(
        'INVALID_RESPONSE',
        'AI provider returned invalid JSON.'
      );
    if (upstreamSignal.aborted)
      throw transportError(
        streaming ? 'STREAM_READ_FAILED' : 'RESPONSE_READ_FAILED'
      );
    throw error;
  } finally {
    upstreamSignal.removeEventListener('abort', abort);
    await reader.cancel().catch(() => undefined);
  }
}
