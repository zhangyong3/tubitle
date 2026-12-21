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

it('applies exponential backoff with jitter and stops after max consecutive failures', async () => {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(1);
  const notice = vi.fn();
  const request = vi.fn<(r: unknown) => Promise<AiSubtitleReply>>()
    .mockRejectedValue(new Error('503 Service Unavailable'));
  const session = new AiSubtitleSession(vi.fn(), notice, request);

  // Non-recovering restore/lookup stops silently to idle after 6 consecutive failures.
  await session.restore(input);
  expect(request).toHaveBeenCalledTimes(1);
  for (const delay of [5000, 10000, 20000, 40000, 80000]) {
    await vi.advanceTimersByTimeAsync(delay - 1);
    const before = request.mock.calls.length;
    await vi.advanceTimersByTimeAsync(1);
    expect(request.mock.calls.length).toBe(before + 1);
  }
  expect(request).toHaveBeenCalledTimes(6);
  expect(session.state.status).toBe('idle');
  expect(notice).not.toHaveBeenCalled();
  // No further retries after hitting max failures.
  await vi.advanceTimersByTimeAsync(600_000);
  expect(request).toHaveBeenCalledTimes(6);

  // Recovering toggle/submit rejects with the error message after 6 consecutive failures.
  request.mockClear();
  await session.toggle(input);
  expect(session.state.status).toBe('recovering');
  for (const delay of [5000, 10000, 20000, 40000, 80000]) {
    await vi.advanceTimersByTimeAsync(delay);
  }
  expect(request).toHaveBeenCalledTimes(6);
  expect(session.state.status).toBe('failed');
  expect(notice).toHaveBeenLastCalledWith('503 Service Unavailable', true);
  await vi.advanceTimersByTimeAsync(600_000);
  expect(request).toHaveBeenCalledTimes(6);
  vi.restoreAllMocks();
});

it('grows status polling intervals gently, resets failures on success, and enforces the 2h 15m deadline', async () => {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(1);
  const notice = vi.fn();
  const request = vi.fn<(r: unknown) => Promise<AiSubtitleReply>>()
    .mockResolvedValue({ ...done, status: 'running', progress: 0, translations: undefined });
  const session = new AiSubtitleSession(vi.fn(), notice, request);

  await session.toggle(input);
  expect(request).toHaveBeenCalledTimes(1);

  // Gentle growth: 5s -> 10s -> 15s -> 30s -> 30s
  for (const interval of [5000, 10000, 15000, 30000, 30000]) {
    const before = request.mock.calls.length;
    await vi.advanceTimersByTimeAsync(interval - 1);
    expect(request.mock.calls.length).toBe(before);
    await vi.advanceTimersByTimeAsync(1);
    expect(request.mock.calls.length).toBe(before + 1);
  }

  // Transient poll errors reset on a subsequent successful poll.
  request.mockRejectedValueOnce(new Error('Network blip'))
    .mockRejectedValueOnce(new Error('Network blip'))
    .mockResolvedValue({ ...done, status: 'running', progress: 0, translations: undefined });
  await vi.advanceTimersByTimeAsync(30000); // triggers 1st error
  await vi.advanceTimersByTimeAsync(5000);  // triggers 2nd error
  await vi.advanceTimersByTimeAsync(10000); // succeeds and resets failure count
  expect(session.state.status).toBe('running');

  // Advancing past the 2h 15m poll deadline stops polling cleanly.
  await vi.advanceTimersByTimeAsync(2 * 60 * 60_000 + 20 * 60_000);
  expect(session.state.status).toBe('failed');
  expect(notice).toHaveBeenLastCalledWith('AI 字幕翻译超时，请稍后重试', true);
  const callsAtDeadline = request.mock.calls.length;
  await vi.advanceTimersByTimeAsync(120_000);
  expect(request.mock.calls.length).toBe(callsAtDeadline);
  vi.restoreAllMocks();
});

it('pauses timers while document is hidden and resumes on visibilitychange without leaking listeners', async () => {
  vi.useFakeTimers();
  let hidden = true;
  const listeners = new Set<() => void>();
  vi.stubGlobal('document', {
    get hidden() { return hidden; },
    addEventListener: vi.fn((type: string, fn: () => void) => { if (type === 'visibilitychange') listeners.add(fn); }),
    removeEventListener: vi.fn((type: string, fn: () => void) => { if (type === 'visibilitychange') listeners.delete(fn); }),
  });
  try {
    const request = vi.fn<(r: unknown) => Promise<AiSubtitleReply>>()
      .mockResolvedValueOnce({ ...done, status: 'queued', progress: 0, translations: undefined })
      .mockResolvedValueOnce({ ...done, translations: ['你好'] });
    const session = new AiSubtitleSession(vi.fn(), vi.fn(), request);

    await session.toggle(input);
    expect(request).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(1);

    // No polling while hidden, even after 60s.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(request).toHaveBeenCalledTimes(1);

    // Becoming visible resumes immediately because dueAt has passed.
    hidden = false;
    for (const fn of [...listeners]) fn();
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledTimes(2);
    expect(session.state.status).toBe('completed');
    expect(listeners.size).toBe(0);

    // reset()/destroy() also cleans up any registered visibility listener.
    hidden = true;
    const session2 = new AiSubtitleSession(vi.fn(), vi.fn(), vi.fn(async (): Promise<AiSubtitleReply> => ({ ...done, status: 'queued', progress: 0, translations: undefined })));
    await session2.toggle(input);
    expect(listeners.size).toBe(1);
    session2.destroy();
    expect(listeners.size).toBe(0);
  } finally {
    vi.unstubAllGlobals();
  }
});
