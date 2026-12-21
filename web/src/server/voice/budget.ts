import type { AiBudgetKey } from '@/config/ai-allowances';
import { AiBudgetError, reserveAiBudget } from '@/lib/ai-budget';

const audioTurnMs = 20_000;
const maxOutputTokens = 2048;
// Realistic per-turn ceiling with contextWindowCompression (24k -> 12k) + 2048 output tokens.
// Keep triggerTokens well above system prompt + 3 turns (~6k) so Gemini Live does not
// trigger aggressive mid-conversation sliding-window stalls on Turn 3.
const LIVE_TURN_RESERVE_MICROS = 75_000;
const LIVE_TURN_FALLBACK_MICROS = 15_000;
export const budgetVoiceSetup = {
  realtimeInputConfig: { automaticActivityDetection: { disabled: true } },
  contextWindowCompression: {
    triggerTokens: '24000',
    slidingWindow: { targetTokens: '12000' },
  },
};

type Turn = {
  settle: (cost?: number) => Promise<void>;
  hasOutput: boolean;
  endAudioAt?: number;
  generationDoneAt?: number;
  usage?: {
    promptTokenCount?: number;
    responseTokenCount?: number;
    candidatesTokenCount?: number;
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
  private pendingAudio: string[] = [];
  private pendingEndAudio = false;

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
      const settle = await this.run(() =>
        reserveAiBudget(this.key, LIVE_TURN_RESERVE_MICROS)
      );
      if (this.closed) {
        await this.run(() => settle(0));
        return false;
      }
      this.turn = { settle, hasOutput: false };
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
    if (this.closed) return;
    if (this.reserving) {
      if (this.pendingAudio.length < 50) this.pendingAudio.push(encoded);
      return;
    }
    const pcm = Buffer.from(encoded, 'base64');
    if (!pcm.length || pcm.length % 2) return;
    // Lower server-side gate (260 ~ 0.008) because client SpeechGate already
    // filters silence/noise, while AirPods HFP mics produce quieter peaks.
    let audible = false;
    for (let i = 0; i < pcm.length; i += 8) {
      if (Math.abs(pcm.readInt16LE(i)) >= 260) {
        audible = true;
        break;
      }
    }
    const now = Date.now();
    if (!this.recording) {
      if (!audible) return;
      // Recover automatically if:
      // 1) Gemini sent generationComplete >= 500ms ago without turnComplete, OR
      // 2) A previous user turn sent activityEnd >= 2.5s ago with no model output.
      if (
        this.turn &&
        ((this.turn.generationDoneAt && now - this.turn.generationDoneAt >= 500) ||
          (!this.turn.hasOutput &&
            this.turn.endAudioAt &&
            now - this.turn.endAudioAt >= 2500))
      ) {
        this.finish(Boolean(!this.turn.generationDoneAt));
      }
      this.pendingAudio = [encoded];
      this.pendingEndAudio = false;
      if (!(await this.start())) {
        console.info('[voice:live] budget.start skipped', {
          closed: this.closed,
          hasTurn: Boolean(this.turn),
          reserving: this.reserving,
          hasOutput: this.turn?.hasOutput,
        });
        this.pendingAudio = [];
        this.pendingEndAudio = false;
        return;
      }
      this.recording = true;
      this.started = this.lastSpeech = Date.now();
      console.info('[voice:live] activityStart');
      this.send({ realtimeInput: { activityStart: {} } });
      const buffered = this.pendingAudio;
      this.pendingAudio = [];
      for (const frame of buffered) {
        this.send({
          realtimeInput: {
            audio: { data: frame, mimeType: 'audio/pcm;rate=16000' },
          },
        });
      }
      if (this.pendingEndAudio) {
        this.pendingEndAudio = false;
        this.endAudio();
      }
      return;
    }
    if (audible) this.lastSpeech = now;
    if (now - this.started >= audioTurnMs || now - this.lastSpeech >= 1200) {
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
    if (this.reserving) {
      this.pendingEndAudio = true;
      return;
    }
    if (!this.recording) return;
    this.recording = false;
    if (this.turn) this.turn.endAudioAt = Date.now();
    console.info('[voice:live] activityEnd');
    this.send({ realtimeInput: { activityEnd: {} } });
  }

  observe(message: {
    usageMetadata?: Turn['usage'];
    serverContent?: {
      turnComplete?: boolean;
      generationComplete?: boolean;
      interrupted?: boolean;
      modelTurn?: unknown;
      outputTranscription?: unknown;
    };
  }) {
    if (!this.turn) return;
    if (message.usageMetadata) this.turn.usage = message.usageMetadata;
    if (
      message.serverContent?.modelTurn ||
      message.serverContent?.outputTranscription
    ) {
      this.turn.hasOutput = true;
    }
    if (message.serverContent?.generationComplete) {
      this.turn.generationDoneAt = Date.now();
    }
    if (
      message.serverContent?.turnComplete ||
      message.serverContent?.interrupted
    ) {
      this.finish(Boolean(message.serverContent?.interrupted));
    }
  }

  private finish(interrupted: boolean) {
    clearTimeout(this.timer);
    const turn = this.turn;
    this.turn = undefined;
    this.recording = false;
    if (!turn) return;
    const usage = turn.usage;
    const promptTokens = Number.isSafeInteger(usage?.promptTokenCount)
      ? usage!.promptTokenCount!
      : undefined;
    const rawResponse =
      usage?.responseTokenCount ?? usage?.candidatesTokenCount;
    const responseTokens = Number.isSafeInteger(rawResponse)
      ? rawResponse!
      : promptTokens !== undefined && Number.isSafeInteger(usage?.totalTokenCount)
        ? Math.max(0, usage!.totalTokenCount! - promptTokens)
        : undefined;
    // Settle actual reported token cost when available; otherwise use a realistic
    // per-turn fallback instead of penalizing the entire reservation ceiling.
    const actual =
      promptTokens !== undefined && responseTokens !== undefined
        ? Math.min(
            LIVE_TURN_RESERVE_MICROS,
            promptTokens * 3 + responseTokens * 12
          )
        : interrupted
          ? LIVE_TURN_FALLBACK_MICROS
          : LIVE_TURN_FALLBACK_MICROS;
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
