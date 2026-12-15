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

// Lock synchronously before any network call, including recovery after ambiguous failures.
export class AiSubtitleSession {
  state: AiSubtitleState = { status: 'idle', enabled: false, progress: 0, total: 0 };
  translations: string[] = [];
  private generation = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private task?: AiSubtitleResult;
  private target?: string;
  get targetLanguage() { return this.target; }
  constructor(private changed: () => void, private notice: (text: string, error?: boolean) => void,
    private request = requestAiSubtitles) {}
  reset() {
    this.generation++;
    clearTimeout(this.timer);
    this.task = undefined;
    this.target = undefined;
    this.translations = [];
    this.state = { status: 'idle', enabled: false, progress: 0, total: 0 };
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
  private later(work: () => Promise<void>, error?: RequestError) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void work(), Math.max(5000, Math.min(60000, error?.retryAfterMs || 0)));
  }
  private reject(error: unknown) {
    this.state = { ...this.state, status: 'failed', enabled: false };
    this.changed();
    this.notice(error instanceof Error ? error.message : 'AI 字幕翻译暂不可用，请稍后重试', true);
  }
  private async lookup(input: AiSubtitleInput, generation: number, recovering: boolean) {
    try {
      const reply = await this.request({ action: 'lookup', input });
      if (generation !== this.generation) return;
      if (!reply || !('task' in reply)) throw new Error('Invalid AI subtitle lookup response');
      if (reply.task) this.accept(reply.task, generation);
      else if (recovering) await this.submit(input, generation);
      else { this.state = { ...this.state, status: 'idle' }; this.changed(); }
    } catch (error) {
      if (generation !== this.generation) return;
      const failure = error as RequestError;
      if (failure.definitive && failure.status !== 429) {
        if (recovering) this.reject(error);
        else { this.state = { ...this.state, status: 'idle' }; this.changed(); }
      } else this.later(() => this.lookup(input, generation, recovering), failure);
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
    clearTimeout(this.timer);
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
      this.accept(reply, generation);
    } catch (error) {
      if (generation !== this.generation) return;
      const failure = error as RequestError;
      if (failure.definitive && failure.status !== 429) this.reject(error);
      else {
        // A lost response does not mean rejection: discover the accepted task before resubmitting.
        this.state = { ...this.state, status: 'recovering' };
        this.changed();
        this.later(() => this.lookup(input, generation, true), failure);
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
    this.task = task;
    this.translations = task.translations ?? [];
    this.state = { status: task.status, enabled: task.status === 'completed', progress: task.progress, total: task.total };
    this.changed();
    if (task.status === 'completed') this.notice('已应用 AI 智能翻译');
    else if (task.status === 'failed' && previous !== 'checking') this.notice('AI 翻译失败，积分已退回', true);
    if (task.status === 'queued' || task.status === 'running') this.poll(generation);
  }
  private poll(generation: number, failure?: RequestError) {
    this.later(async () => {
      if (generation !== this.generation || !this.task) return;
      try {
        const reply = await this.request({ action: 'status', id: this.task.id });
        if (!reply || 'task' in reply) throw new Error('Invalid AI subtitle status response');
        this.accept(reply, generation);
      } catch (error) {
        if (generation !== this.generation) return;
        const failure = error as RequestError;
        if (failure.definitive && failure.status !== 429) this.reject(error);
        else this.poll(generation, failure);
      }
    }, failure);
  }
}
