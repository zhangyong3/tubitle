import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from './shared/settings';
const account = vi.hoisted(() => vi.fn(async () => Response.json({ choices: [{message: {content: 'platform'}}] })));
vi.mock('./learning-sync', () => ({ requestAccountAnalysis: account }));
import { requestSentenceAnalysis } from './analysis-provider';
afterEach(() => { vi.unstubAllGlobals(); account.mockClear(); });
it('uses the account gateway by default without calling personal endpoints', async () => {
  const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
  const signal = new AbortController().signal;
  await requestSentenceAnalysis('Hello.', 'req', { ...DEFAULT_SETTINGS, llmApiKey: 'private', targetLanguage: 'ja' }, signal);
  expect(account).toHaveBeenCalledWith('Hello.', 'req', signal, 'ja', undefined, undefined);
  expect(fetchMock).not.toHaveBeenCalled();
});
it('uses a personal API directly without an account or platform quota request', async () => {
  const fetchMock = vi.fn<typeof fetch>(async () => new Response('data: [DONE]\n\n', { headers: {'content-type': 'text/event-stream'} }));
  vi.stubGlobal('fetch', fetchMock);
  await requestSentenceAnalysis('Hello.', 'req', { ...DEFAULT_SETTINGS, analysisServiceMode: 'custom', serviceMode: 'tubitle', llmBaseUrl: 'https://personal.example/v1', llmApiKey: 'my-key', llmModel: 'my-model', targetLanguage: 'ja' }, new AbortController().signal);
  expect(account).not.toHaveBeenCalled();
  expect(fetchMock).toHaveBeenCalledWith('https://personal.example/v1/chat/completions', expect.objectContaining({ credentials: 'omit', redirect: 'error', headers: expect.objectContaining({ Authorization: 'Bearer my-key' }) }));
  const body = JSON.parse(fetchMock.mock.calls[0]![1]!.body as string);
  expect(body.model).toBe('my-model');
  expect(body.messages[0].content).toContain('Japanese (ja)');
  expect(body.messages[1]).toEqual({ role: 'user', content: 'Hello.' });
});

it('can keep Tubitle analysis while subtitles use a keyless provider', async () => {
  const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
  await requestSentenceAnalysis('Hello.', 'req', { ...DEFAULT_SETTINGS, serviceMode: 'custom', provider: 'edge-free' }, new AbortController().signal);
  expect(account).toHaveBeenCalledOnce();
  expect(fetchMock).not.toHaveBeenCalled();
});
it('forwards the history owner and YouTube title for platform analysis', async () => {
  const signal = new AbortController().signal;
  const video = { videoId: 'abcdefghijk', videoTitle: 'The video being analyzed' };
  await requestSentenceAnalysis('Hello.', 'title-request', DEFAULT_SETTINGS, signal, video, 'alice');
  expect(account).toHaveBeenCalledWith('Hello.', 'title-request', signal, DEFAULT_SETTINGS.targetLanguage, video, 'alice');
});
