import { sendMessage } from './messaging';
import { subtitleTargetMismatch } from '../../../web/src/lib/subtitle-ai';
import type { AiSubtitleInput, AiSubtitleResult } from '../../../web/src/lib/subtitle-ai';
export { subtitleCredits, subtitleCharacters, MAX_SUBTITLE_CHARACTERS } from '../../../web/src/lib/subtitle-ai';
export interface AiSubtitleState {
  status: 'idle' | 'checking' | 'starting' | 'recovering' | 'queued' | 'running' | 'completed' | 'failed';
  enabled: boolean; progress: number; total: number;
}
export function isAiSubtitleBusy(status: AiSubtitleState['status']) {
  return ['checking', 'starting', 'recovering', 'queued', 'running'].includes(status);
}
export type AiSubtitleRequest = { action: 'lookup' | 'start'; input: AiSubtitleInput } | { action: 'status'; id: string };
export type AiSubtitleReply = AiSubtitleResult | { task: AiSubtitleResult | null; credits: number };
export const requestAiSubtitles = (request: AiSubtitleRequest) => sendMessage<AiSubtitleReply>({ type: 'AI_SUBTITLES', request });
type RequestError = Error & { definitive?: boolean; status?: number; retryAfterMs?: number };

export const AI_SUBTITLE_FAILURE_BASE_DELAY_MS = 5_000;
export const AI_SUBTITLE_FAILURE_MAX_DELAY_MS = 5 * 60_000;
export const AI_SUBTITLE_MAX_CONSECUTIVE_FAILURES = 6;
export const AI_SUBTITLE_POLL_INTERVALS_MS = [5_000, 10_000, 15_000, 30_000] as const;
export const AI_SUBTITLE_POLL_DEADLINE_MS = (2 * 60 + 15) * 60_000;

// Lock synchronously before any network call, including recovery after ambiguous failures.
export class AiSubtitleSession {
  state: AiSubtitleState = { status: 'idle', enabled: false, progress: 0, total: 0 };
  translations: string[] = [];
  private generation = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private pendingWork?: { generation: number; work: () => Promise<void>; dueAt: number };
  private visibilityListener?: () => void;
  private consecutiveFailures = 0;
  private pollAttempt = 0;
  private pollStartedAt?: number;
  private task?: AiSubtitleResult;
  private target?: string;
  get targetLanguage() { return this.target; }
  constructor(private changed: () => void, private notice: (text: string, error?: boolean) => void,
    private request = requestAiSubtitles) {}
  private isDocumentHidden(): boolean {
    return typeof document !== 'undefined' && Boolean(document.hidden);
  }
  private clearScheduled() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.pendingWork = undefined;
    if (this.visibilityListener && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityListener);
      this.visibilityListener = undefined;
    }
  }
  private pauseUntilVisible(generation: number, work: () => Promise<void>, dueAt: number) {
    this.clearScheduled();
    if (generation !== this.generation) return;
    this.pendingWork = { generation, work, dueAt };
    if (typeof document === 'undefined') return;
    this.visibilityListener = () => {
      if (this.isDocumentHidden()) return;
      const pending = this.pendingWork;
      this.clearScheduled();
      if (!pending || pending.generation !== this.generation) return;
      const remaining = Math.max(0, pending.dueAt - Date.now());
      if (remaining === 0) void pending.work();
      else this.schedule(pending.generation, pending.work, remaining);
    };
    document.addEventListener('visibilitychange', this.visibilityListener);
  }
  private schedule(generation: number, work: () => Promise<void>, delayMs: number) {
    this.clearScheduled();
    if (generation !== this.generation) return;
    const dueAt = Date.now() + delayMs;
    if (this.isDocumentHidden()) {
      this.pauseUntilVisible(generation, work, dueAt);
      return;
    }
    this.pendingWork = { generation, work, dueAt };
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (generation !== this.generation) return;
      if (this.isDocumentHidden()) {
        this.pauseUntilVisible(generation, work, dueAt);
        return;
      }
      this.pendingWork = undefined;
      void work();
    }, delayMs);
  }
  private failureDelay(error?: RequestError): number {
    const base = Math.min(
      AI_SUBTITLE_FAILURE_MAX_DELAY_MS,
      AI_SUBTITLE_FAILURE_BASE_DELAY_MS * 2 ** Math.max(0, this.consecutiveFailures - 1),
    );
    const jittered = Math.round(base * (0.8 + Math.random() * 0.2));
    const retryAfter = typeof error?.retryAfterMs === 'number' && Number.isFinite(error.retryAfterMs)
      ? Math.max(0, error.retryAfterMs)
      : 0;
    return Math.max(jittered, retryAfter);
  }
  reset() {
    this.generation++;
    this.clearScheduled();
    this.consecutiveFailures = 0;
    this.pollAttempt = 0;
    this.pollStartedAt = undefined;
    this.task = undefined;
    this.target = undefined;
    this.translations = [];
    this.state = { status: 'idle', enabled: false, progress: 0, total: 0 };
  }
  destroy() {
    this.reset();
  }
  async restore(input: AiSubtitleInput) {
    this.reset();
    this.target = input.target;
    this.state = { ...this.state, status: 'checking', total: input.cues.length };
    this.changed();
    await this.lookup(input, this.generation, false);
  }
  restoreCompleted(target: string, task: AiSubtitleResult) {
    this.reset();
    this.target = target;
    this.accept(task, this.generation);
  }
  private later(generation: number, work: () => Promise<void>, error?: RequestError) {
    this.schedule(generation, work, this.failureDelay(error));
  }
  private reject(error: unknown) {
    this.clearScheduled();
    this.pollStartedAt = undefined;
    this.pollAttempt = 0;
    this.state = { ...this.state, status: 'failed', enabled: false };
    this.changed();
    this.notice(error instanceof Error ? error.message : 'AI 字幕翻译暂不可用，请稍后重试', true);
  }
  private async lookup(input: AiSubtitleInput, generation: number, recovering: boolean) {
    try {
      const reply = await this.request({ action: 'lookup', input });
      if (generation !== this.generation) return;
      if (!reply || !('task' in reply)) throw new Error('Invalid AI subtitle lookup response');
      if (reply.task) {
        this.consecutiveFailures = 0;
        this.accept(reply.task, generation);
      } else if (recovering) {
        await this.submit(input, generation);
      } else {
        this.consecutiveFailures = 0;
        this.clearScheduled();
        this.state = { ...this.state, status: 'idle' };
        this.changed();
      }
    } catch (error) {
      if (generation !== this.generation) return;
      const failure = error as RequestError;
      if ((failure.definitive && failure.status !== 429) || ++this.consecutiveFailures >= AI_SUBTITLE_MAX_CONSECUTIVE_FAILURES) {
        if (recovering) this.reject(error);
        else { this.clearScheduled(); this.state = { ...this.state, status: 'idle' }; this.changed(); }
      } else this.later(generation, () => this.lookup(input, generation, recovering), failure);
    }
  }
  async toggle(input: AiSubtitleInput) {
    if (this.target && this.target !== input.target) this.reset();
    if (isAiSubtitleBusy(this.state.status)) return;
    if (this.state.status === 'completed') {
      this.state = { ...this.state, enabled: !this.state.enabled };
      this.changed();
      this.notice(this.state.enabled ? '已应用 AI 智能翻译' : '已切换为机器翻译');
      return;
    }
    const generation = ++this.generation;
    this.target = input.target;
    this.clearScheduled();
    this.consecutiveFailures = 0;
    this.pollAttempt = 0;
    this.pollStartedAt = undefined;
    this.state = { ...this.state, status: 'starting', total: input.cues.length };
    this.changed();
    this.notice('AI 翻译已开始，可能需要几分钟。你可以继续观看。');
    await this.submit(input, generation);
  }
  private async submit(input: AiSubtitleInput, generation: number) {
    try {
      const reply = await this.request({ action: 'start', input });
      if (generation !== this.generation) return;
      if (!reply || 'task' in reply) throw new Error('Invalid AI subtitle submission response');
      this.consecutiveFailures = 0;
      this.accept(reply, generation);
    } catch (error) {
      if (generation !== this.generation) return;
      const failure = error as RequestError;
      if ((failure.definitive && failure.status !== 429) || ++this.consecutiveFailures >= AI_SUBTITLE_MAX_CONSECUTIVE_FAILURES) {
        this.reject(error);
      } else {
        // A lost response does not mean rejection: discover the accepted task before resubmitting.
        this.state = { ...this.state, status: 'recovering' };
        this.changed();
        this.later(generation, () => this.lookup(input, generation, true), failure);
      }
    }
  }
  private accept(task: AiSubtitleResult, generation: number) {
    if (generation !== this.generation) return;
    if ((task.target && task.target !== this.target) ||
      (task.status === 'completed' && task.translations && subtitleTargetMismatch(task.translations, this.target || ''))) {
      this.reject(new Error('AI 字幕校验失败，请重新加载页面'));
      return;
    }
    if (task.status === 'completed' && (!task.translations || task.translations.length !== task.total || task.translations.some(t => typeof t !== 'string' || !t.trim()))) {
      this.reject(new Error('AI 字幕校验失败，请重新加载页面'));
      return;
    }
    const previous = this.state.status;
    const isNewTask = this.task?.id !== task.id;
    this.task = task;
    this.translations = task.translations ?? [];
    this.state = { status: task.status, enabled: task.status === 'completed', progress: task.progress, total: task.total };
    this.changed();
    if (task.status === 'completed') {
      this.clearScheduled();
      this.pollStartedAt = undefined;
      this.pollAttempt = 0;
      this.notice('已应用 AI 智能翻译');
    } else if (task.status === 'failed') {
      this.clearScheduled();
      this.pollStartedAt = undefined;
      this.pollAttempt = 0;
      if (previous !== 'checking') this.notice('AI 翻译失败，积分已退回', true);
    } else if (task.status === 'queued' || task.status === 'running') {
      if (isNewTask || this.pollStartedAt === undefined) {
        this.pollStartedAt = Date.now();
        this.pollAttempt = 0;
      }
      this.poll(generation);
    }
  }
  private poll(generation: number, failure?: RequestError) {
    if (this.pollStartedAt === undefined) this.pollStartedAt = Date.now();
    if (Date.now() - this.pollStartedAt >= AI_SUBTITLE_POLL_DEADLINE_MS) {
      this.reject(new Error('AI 字幕翻译超时，请稍后重试'));
      return;
    }
    const delay = failure
      ? this.failureDelay(failure)
      : AI_SUBTITLE_POLL_INTERVALS_MS[Math.min(this.pollAttempt++, AI_SUBTITLE_POLL_INTERVALS_MS.length - 1)]!;
    this.schedule(generation, async () => {
      if (generation !== this.generation || !this.task) return;
      if (this.pollStartedAt !== undefined && Date.now() - this.pollStartedAt >= AI_SUBTITLE_POLL_DEADLINE_MS) {
        this.reject(new Error('AI 字幕翻译超时，请稍后重试'));
        return;
      }
      try {
        const reply = await this.request({ action: 'status', id: this.task.id });
        if (generation !== this.generation) return;
        if (!reply || 'task' in reply) throw new Error('Invalid AI subtitle status response');
        this.consecutiveFailures = 0;
        this.accept(reply, generation);
      } catch (error) {
        if (generation !== this.generation) return;
        const err = error as RequestError;
        if ((err.definitive && err.status !== 429) || ++this.consecutiveFailures >= AI_SUBTITLE_MAX_CONSECUTIVE_FAILURES) {
          this.reject(error);
        } else {
          this.poll(generation, err);
        }
      }
    }, delay);
  }
}
