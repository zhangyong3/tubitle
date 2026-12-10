import { afterEach, expect, it, vi } from 'vitest';
import { AiSubtitleSession, type AiSubtitleReply } from './ai-subtitles';
const input = { videoId: 'abcdefghijk', source: 'en', target: 'zh', cues: [{ text: 'Hello', startMs: 100, endMs: 1000 }] };
const done = { id: 'job', status: 'completed', progress: 1, total: 1, credits: 2, translations: ['你好'] } as const;
afterEach(() => { vi.useRealTimers(); });
it('restores paid translations and toggles to machine translation without a new charge', async () => {
  const request = vi.fn(async () => ({ task: { ...done, translations: ['你好'] }, credits: 2 }));
  const notice = vi.fn();
  const session = new AiSubtitleSession(vi.fn(), notice, request);
  await session.restore(input);
  expect(session.state.enabled).toBe(true);
  expect(session.translations).toEqual(['你好']);
  await session.toggle(input);
  expect(session.state.enabled).toBe(false);
  await session.toggle(input);
  expect(session.state.enabled).toBe(true);
  expect(request).toHaveBeenCalledTimes(1);
});
it('keeps machine translation during generation and applies only a complete result', async () => {
  vi.useFakeTimers();
  const request = vi.fn<(r: unknown) => Promise<AiSubtitleReply>>()
    .mockResolvedValueOnce({ ...done, status: 'queued', progress: 0, translations: undefined })
    .mockResolvedValueOnce({ ...done, translations: ['你好'] });
  const notice = vi.fn();
  const session = new AiSubtitleSession(vi.fn(), notice, request);
  await session.toggle(input);
  expect(session.state.enabled).toBe(false);
  await vi.advanceTimersByTimeAsync(5000);
  expect(session.state.enabled).toBe(true);
  expect(notice).toHaveBeenLastCalledWith('已应用 AI 智能翻译');
  session.reset();
});
it('ignores a late response after video, language or account changes', async () => {
  let resolve!: (value: AiSubtitleReply) => void;
  const request = vi.fn(() => new Promise<AiSubtitleReply>(r => { resolve = r; }));
  const changed = vi.fn();
  const session = new AiSubtitleSession(changed, vi.fn(), request);
  const pending = session.toggle(input);
  session.reset();
  resolve({ ...done, translations: ['你好'] });
  await pending;
  expect(session.state.status).toBe('idle');
  expect(session.translations).toEqual([]);
  expect(changed).toHaveBeenCalledTimes(1);
});
it('rejects missing translations and surfaces terminal failure without applying partial results', async () => {
  const request = vi.fn(async () => ({ ...done, translations: [] }));
  const notice = vi.fn();
  const session = new AiSubtitleSession(vi.fn(), notice, request);
  await session.toggle(input);
  expect(session.state.enabled).toBe(false);
  expect(notice).toHaveBeenLastCalledWith('AI 字幕校验失败，请重新加载页面', true);
});

it('locks synchronously before submitting and ignores rapid repeated clicks', async () => {
  let finish!: (result: AiSubtitleReply) => void;
  const request = vi.fn(() => new Promise<AiSubtitleReply>(resolve => { finish = resolve; }));
  const session = new AiSubtitleSession(vi.fn(), vi.fn(), request);
  const first = session.toggle(input);
  expect(session.state.status).toBe('starting');
  await Promise.all(Array.from({ length: 10 }, () => session.toggle(input)));
  expect(request).toHaveBeenCalledTimes(1);
  finish({ ...done, translations: ['你好'] });
  await first;
  expect(session.state.status).toBe('completed');
});
it('keeps the button locked after a lost submission response, discovering the existing task without submitting twice', async () => {
  vi.useFakeTimers();
  const request = vi.fn<(r: unknown) => Promise<AiSubtitleReply>>()
    .mockRejectedValueOnce(new Error('Network timeout'))
    .mockResolvedValueOnce({ task: { ...done, status: 'running', translations: undefined }, credits: 2 })
    .mockResolvedValueOnce({ ...done, translations: ['你好'] });
  const session = new AiSubtitleSession(vi.fn(), vi.fn(), request);
  await session.toggle(input);
  expect(session.state.status).toBe('recovering');
  await session.toggle(input);
  expect(request).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(5000);
  expect(session.state.status).toBe('running');
  expect(request.mock.calls[1]?.[0]).toEqual({ action: 'lookup', input });
  await vi.advanceTimersByTimeAsync(5000);
  expect(session.state.status).toBe('completed');
  expect(request.mock.calls.filter(([r]) => (r as { action: string }).action === 'start')).toHaveLength(1);
  session.reset();
});
it('blocks clicks until refresh recovery knows the task state, then unlocks only on terminal failure', async () => {
  vi.useFakeTimers();
  let finish!: (result: AiSubtitleReply) => void;
  const request = vi.fn<(r: unknown) => Promise<AiSubtitleReply>>()
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce({ ...done, status: 'failed', translations: undefined });
  const session = new AiSubtitleSession(vi.fn(), vi.fn(), request);
  const restoring = session.restore(input);
  expect(session.state.status).toBe('checking');
  await session.toggle(input);
  expect(request).toHaveBeenCalledTimes(1);
  finish({ task: { ...done, status: 'queued', translations: undefined }, credits: 2 });
  await restoring;
  expect(session.state.status).toBe('queued');
  await session.toggle(input);
  expect(request).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(5000);
  expect(session.state.status).toBe('failed');
  session.reset();
});
it('releases a definitively rejected submission and honors rate-limit backoff without unlocking', async () => {
  vi.useFakeTimers();
  const request = vi.fn<(r: unknown) => Promise<AiSubtitleReply>>()
    .mockRejectedValueOnce(Object.assign(new Error('Not enough credits'), { definitive: true, status: 403 }))
    .mockRejectedValueOnce(Object.assign(new Error('Rate limited'), { definitive: true, status: 429, retryAfterMs: 20000 }))
    .mockResolvedValueOnce({ task: { ...done, translations: ['你好'] }, credits: 2 });
  const session = new AiSubtitleSession(vi.fn(), vi.fn(), request);
  await session.toggle(input);
  expect(session.state.status).toBe('failed');
  await session.toggle(input);
  expect(session.state.status).toBe('recovering');
  await vi.advanceTimersByTimeAsync(19000);
  expect(request).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1000);
  expect(session.state.status).toBe('completed');
  session.reset();
});

it('starts a new Japanese translation instead of reusing the previously completed Chinese translation', async () => {
  const request = vi.fn<(r: unknown) => Promise<AiSubtitleReply>>()
    .mockResolvedValueOnce({ ...done, translations: ['你好'] })
    .mockResolvedValueOnce({ ...done, translations: ['こんにちは'] });
  const session = new AiSubtitleSession(vi.fn(), vi.fn(), request);
  await session.toggle(input);
  await session.toggle({ ...input, target: 'ja' });
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1]?.[0]).toEqual({ action: 'start', input: { ...input, target: 'ja' } });
  expect(session.translations).toEqual(['こんにちは']);
});

it('never applies a result bound to a different target language', async () => {
  const request = vi.fn(async (): Promise<AiSubtitleReply> => ({ ...done, target: 'zh', translations: ['你好'] }));
  const session = new AiSubtitleSession(vi.fn(), vi.fn(), request);
  await session.toggle({ ...input, target: 'ja' });
  expect(session.state.status).toBe('failed');
  expect(session.state.enabled).toBe(false);
  expect(session.translations).toEqual([]);
});
