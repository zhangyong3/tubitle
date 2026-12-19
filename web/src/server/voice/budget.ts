import type { AiBudgetKey } from '@/config/ai-allowances';
import { AiBudgetError, reserveAiBudget } from '@/lib/ai-budget';

const audioTurnMs = 12_000;
const maxOutputTokens = 512;
export const budgetVoiceSetup = {
  realtimeInputConfig: { automaticActivityDetection: { disabled: true } },
  contextWindowCompression: {
    triggerTokens: 12_000,
    slidingWindow: { targetTokens: 8_000 },
  },
};

type Turn = {
  settle: (cost?: number) => Promise<void>;
  usage?: {
    promptTokenCount?: number;
    responseTokenCount?: number;
    totalTokenCount?: number;
  };
};

export class BudgetedVoice {
  private turn?: Turn;
  private openingReserved = false;
  private reserving = false;
  private recording = false;
  private started = 0;
  private lastSpeech = 0;
  private closed = false;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly key: AiBudgetKey,
    private readonly send: (data: object) => void,
    private readonly stop: (error: unknown) => void,
    private readonly run: <T>(task: () => Promise<T>) => Promise<T>
  ) {}

  get outputLimit() {
    return maxOutputTokens;
  }

  private async start() {
    if (this.closed || this.turn || this.reserving) return false;
    this.reserving = true;
    try {
      // Use the model's full context ceiling, including new input and history,
      // plus the capped output and a transcription allowance.
      const settle = await this.run(() => reserveAiBudget(this.key, 400_000));
      if (this.closed) {
        await this.run(() => settle(0));
        return false;
      }
      this.turn = { settle };
      this.timer = setTimeout(
        () => this.stop(new AiBudgetError()),
        audioTurnMs + 20_000
      );
      return true;
    } finally {
      this.reserving = false;
    }
  }

  async prepareOpening() {
    this.openingReserved = await this.start();
  }

  async text(message: object) {
    if (this.openingReserved) {
      this.openingReserved = false;
      this.send(message);
    } else if (await this.start()) this.send(message);
  }

  async tool(message: object) {
    this.finish(true);
    await this.text(message);
  }

  async audio(encoded: string) {
    const pcm = Buffer.from(encoded, 'base64');
    if (!pcm.length || pcm.length % 2) return;
    let audible = false;
    for (let i = 0; i < pcm.length; i += 8) {
      if (Math.abs(pcm.readInt16LE(i)) >= 420) {
        audible = true;
        break;
      }
    }
    const now = Date.now();
    if (!this.recording) {
      if (!audible || !(await this.start())) return;
      this.recording = true;
      this.started = this.lastSpeech = now;
      this.send({ realtimeInput: { activityStart: {} } });
    }
    if (audible) this.lastSpeech = now;
    if (now - this.started >= audioTurnMs || now - this.lastSpeech >= 650) {
      this.endAudio();
      return;
    }
    this.send({
      realtimeInput: {
        audio: { data: encoded, mimeType: 'audio/pcm;rate=16000' },
      },
    });
  }

  endAudio() {
    if (!this.recording) return;
    this.recording = false;
    this.send({ realtimeInput: { activityEnd: {} } });
  }

  observe(message: {
    usageMetadata?: Turn['usage'];
    serverContent?: { turnComplete?: boolean };
  }) {
    if (!this.turn) return;
    if (message.usageMetadata) this.turn.usage = message.usageMetadata;
    if (message.serverContent?.turnComplete) this.finish(false);
  }

  private finish(interrupted: boolean) {
    clearTimeout(this.timer);
    const turn = this.turn;
    this.turn = undefined;
    this.recording = false;
    if (!turn) return;
    const usage = turn.usage;
    // Use the higher rate for all tokens in each direction. Retain the estimate
    // when the provider omits usage or when a response is interrupted.
    const actual =
      !interrupted &&
      Number.isSafeInteger(usage?.promptTokenCount) &&
      Number.isSafeInteger(usage?.responseTokenCount) &&
      Number.isSafeInteger(usage?.totalTokenCount)
        ? usage!.promptTokenCount! * 3 +
          Math.max(
            usage!.responseTokenCount!,
            usage!.totalTokenCount! - usage!.promptTokenCount!
          ) *
            12
        : undefined;
    void this.run(() => turn.settle(actual)).catch(this.stop);
  }

  close() {
    this.closed = true;
    if (this.openingReserved && this.turn) {
      const { settle } = this.turn;
      this.turn = undefined;
      void this.run(() => settle(0)).catch(this.stop);
    }
    this.finish(true);
  }
}
