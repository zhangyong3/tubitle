import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from './shared/settings';
const account = vi.hoisted(() => vi.fn(async () => Response.json({ choices: [{message: {content: 'platform'}}] })));
vi.mock('./learning-sync', () => ({ requestAccountAnalysis: account }));
import { requestSentenceAnalysis } from './analysis-provider';
afterEach(() => { vi.unstubAllGlobals(); account.mockClear(); });
it('uses the account gateway without calling personal endpoints', async () => {
  const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
  const signal = new AbortController().signal;
  await requestSentenceAnalysis('Hello.', 'req', { ...DEFAULT_SETTINGS, targetLanguage: 'ja' }, signal);
  expect(account).toHaveBeenCalledWith('Hello.', 'req', signal, 'ja', undefined, undefined, 'B');
  expect(fetchMock).not.toHaveBeenCalled();
});

it('keeps Tubitle analysis while subtitles use a keyless provider', async () => {
  const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
  await requestSentenceAnalysis('Hello.', 'req', { ...DEFAULT_SETTINGS, serviceMode: 'custom', provider: 'edge-free' }, new AbortController().signal);
  expect(account).toHaveBeenCalledOnce();
  expect(fetchMock).not.toHaveBeenCalled();
});
it('forwards the history owner and YouTube title for platform analysis', async () => {
  const signal = new AbortController().signal;
  const video = { videoId: 'abcdefghijk', videoTitle: 'The video being analyzed' };
  await requestSentenceAnalysis('Hello.', 'title-request', DEFAULT_SETTINGS, signal, video, 'alice');
  expect(account).toHaveBeenCalledWith('Hello.', 'title-request', signal, DEFAULT_SETTINGS.targetLanguage, video, 'alice', DEFAULT_SETTINGS.proficiencyLevel);
});
