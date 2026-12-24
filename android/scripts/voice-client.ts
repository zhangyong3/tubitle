export type MobileVoiceMode = "standard" | "live";
export type MobileVoiceName = "Kore" | "Aoede" | "Puck" | "Charon" | "Zephyr";

export interface MobileVoiceSubtitle {
  timeSeconds: number;
  text: string;
}

export interface MobileVoiceVideo {
  videoId: string;
  title: string;
  subtitleLanguage?: string;
  focusSentence?: string;
  subtitles: MobileVoiceSubtitle[];
  partialTranscript: boolean;
}

export interface MobileVoiceOptions {
  accountId: string;
  mode: MobileVoiceMode;
  voice: MobileVoiceName;
  language: string;
  learningLanguage: string;
  proficiencyLevel?: "A" | "B" | "C";
  pushToTalk: boolean;
  video: MobileVoiceVideo;
  onStatus: (status: {
    phase: "connecting" | "ready" | "active" | "ended";
    speaking?: boolean;
    listening?: boolean;
    remainingMs?: number;
    reason?: string;
    message?: string;
  }) => void;
  onTranscript: (entry: {
    role: "user" | "assistant";
    text: string;
    finished?: boolean;
  }) => void;
}

const TARGET_RATE = 16000;
const FRAME_SAMPLES = 640; // 40ms @ 16kHz
const PLAYBACK_RATE = 24000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function base64ToInt16(encoded: string): Int16Array {
  const binary = atob(encoded);
  const len = binary.length - (binary.length % 2);
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
  return new Int16Array(bytes.buffer);
}

function downsampleTo16k(input: Float32Array, sourceRate: number): Int16Array {
  if (sourceRate === TARGET_RATE) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  const ratio = sourceRate / TARGET_RATE;
  const outLength = Math.floor(input.length / ratio);
  const out = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = input[idx] ?? 0;
    const b = input[idx + 1] ?? a;
    const sample = Math.max(-1, Math.min(1, a + (b - a) * frac));
    out[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return out;
}

const END_MESSAGES: Record<string, string> = {
  LOGIN_REQUIRED: "请先登录 Tubitle 账号后再使用语聊。",
  PRO_REQUIRED: "Live 实时发音纠错为 Pro 会员与 7 天试用专享。",
  INSUFFICIENT_CREDITS: "可用积分不足，升级 Pro 或购买加油包后可继续使用。",
  VOICE_DAILY_LIMIT: "今日免费语音次数已用完，升级 Pro 解锁更多时长。",
  VOICE_TRIAL_OFFER: "今日免费语音次数已用完，可免绑卡领取 7 天 Pro 试用继续聊。",
  VOICE_BUDGET_EXHAUSTED: "今日语音体验额度已达上限，请明天再试或升级 Pro。",
  VOICE_TURN_TIMEOUT: "实时语聊本轮响应超时，请重新发起语聊。",
  VOICE_UNAVAILABLE: "AI 语音服务暂不可用，请稍后重试。",
  TIME_LIMIT: "本次语聊时长已到，欢迎随时发起新对话。",
  USER_REQUESTED_END: "本次语聊已结束。",
  VOICE_FAILED: "AI 语音服务已断开，请重试。",
};

export class MobileVoiceSession {
  private ws: WebSocket | null = null;
  private stream: MediaStream | null = null;
  private captureCtx: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private playbackCtx: AudioContext | null = null;
  private nextPlayTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private pcmBuffer = new Int16Array(0);
  private pushToTalk: boolean;
  private pttPressed = false;
  private speechActive = false;
  private lastVoiceAt = 0;
  private ready = false;
  private closed = false;
  private sessionId = crypto.randomUUID();
  private lastRemainingMs = 0;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly options: MobileVoiceOptions) {
    this.pushToTalk = options.pushToTalk;
  }

  setPushToTalk(enabled: boolean): void {
    this.pushToTalk = enabled;
    if (enabled && this.speechActive) {
      this.speechActive = false;
      this.sendJson({ audioStreamEnd: true });
    }
  }

  setPttPressed(pressed: boolean): void {
    if (!this.pushToTalk || this.closed || !this.ready) return;
    if (pressed && !this.pttPressed) {
      this.pttPressed = true;
      this.interruptPlayback();
      this.sendJson({ interrupt: true });
      this.options.onStatus({
        phase: "active",
        listening: true,
        speaking: false,
        remainingMs: this.lastRemainingMs,
      });
    } else if (!pressed && this.pttPressed) {
      this.pttPressed = false;
      this.pcmBuffer = new Int16Array(0);
      this.sendJson({ audioStreamEnd: true });
      this.options.onStatus({
        phase: "active",
        listening: false,
        speaking: false,
        remainingMs: this.lastRemainingMs,
      });
    }
  }

  focusOn(sentence: string | null): void {
    if (this.closed || !this.ready) return;
    this.interruptPlayback();
    this.sendJson({ focus: sentence ? sentence.slice(0, 1600) : null });
  }

  interrupt(): void {
    if (this.closed || !this.ready) return;
    this.interruptPlayback();
    this.sendJson({ interrupt: true });
  }

  async start(): Promise<void> {
    if (this.closed) return;
    this.options.onStatus({ phase: "connecting" });

    // 1. Request microphone permission early while inside user gesture.
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        this.fail("VOICE_UNAVAILABLE", "当前设备不支持麦克风录音。");
        return;
      }
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.playbackCtx = new AudioCtx({ sampleRate: PLAYBACK_RATE });
      if (this.playbackCtx.state === "suspended") {
        await this.playbackCtx.resume().catch(() => undefined);
      }
    } catch {
      this.fail("VOICE_UNAVAILABLE", "请允许 Tubitle 使用麦克风权限后再试。");
      return;
    }

    if (this.closed) {
      this.cleanup();
      return;
    }

    // 2. Request voice admission ticket.
    let ticket = "";
    try {
      const response = await fetch("/api/extension/voice", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "x-tubitle-extension": "1",
          "x-tubitle-account": this.options.accountId,
        },
        body: JSON.stringify({
          sessionId: this.sessionId,
          mode: this.options.mode,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        code?: number;
        message?: string;
        data?: { ticket?: string; reason?: string };
      };
      if (!response.ok || payload.code !== 0 || !payload.data?.ticket) {
        const reason = payload.data?.reason || "VOICE_UNAVAILABLE";
        this.fail(reason, END_MESSAGES[reason] || payload.message);
        return;
      }
      ticket = payload.data.ticket;
    } catch {
      this.fail("VOICE_UNAVAILABLE", "无法连接语音服务，请检查网络后重试。");
      return;
    }

    if (this.closed) {
      this.cleanup();
      return;
    }

    // 3. Connect WebSocket.
    const protocol = location.protocol === "https:" ? "wss://" : "ws://";
    const ws = new WebSocket(`${protocol}${location.host}/api/extension/voice/socket`);
    this.ws = ws;

    ws.addEventListener("open", () => {
      if (this.closed) return;
      const subtitles = this.options.video.subtitles
        .slice(0, 120)
        .map((item) => ({
          timeSeconds: Math.max(0, Math.round(item.timeSeconds || 0)),
          text: String(item.text || "").slice(0, 160),
        }))
        .filter((item) => item.text);
      this.sendJson({
        ticket,
        mode: this.options.mode,
        voice: this.options.voice,
        language: this.options.language || "auto",
        learningLanguage: this.options.learningLanguage || "en",
        ...(this.options.proficiencyLevel
          ? { proficiencyLevel: this.options.proficiencyLevel }
          : {}),
        video: {
          videoId: this.options.video.videoId,
          title: String(this.options.video.title || "").slice(0, 300),
          ...(this.options.video.subtitleLanguage
            ? {
                subtitleLanguage: this.options.video.subtitleLanguage.slice(
                  0,
                  40
                ),
              }
            : {}),
          ...(this.options.video.focusSentence
            ? { focusSentence: this.options.video.focusSentence.slice(0, 1600) }
            : {}),
          subtitles,
          partialTranscript: Boolean(this.options.video.partialTranscript),
        },
      });
    });

    ws.addEventListener("message", (event) => {
      if (this.closed || typeof event.data !== "string") return;
      try {
        this.handleServerMessage(JSON.parse(event.data));
      } catch {
        /* Ignore malformed JSON */
      }
    });

    ws.addEventListener("close", () => {
      if (!this.closed) {
        this.fail(
          "VOICE_FAILED",
          this.ready
            ? END_MESSAGES.VOICE_FAILED
            : END_MESSAGES.VOICE_UNAVAILABLE
        );
      }
    });

    ws.addEventListener("error", () => {
      if (!this.closed) {
        this.fail("VOICE_FAILED", END_MESSAGES.VOICE_FAILED);
      }
    });
  }

  stop(): void {
    if (this.closed) return;
    this.closed = true;
    this.cleanup();
    this.options.onStatus({
      phase: "ended",
      reason: "USER_REQUESTED_END",
      message: END_MESSAGES.USER_REQUESTED_END,
    });
  }

  private handleServerMessage(msg: Record<string, unknown>): void {
    if (typeof msg.ended === "string") {
      const reason = msg.ended;
      this.fail(reason, END_MESSAGES[reason] || END_MESSAGES.VOICE_FAILED);
      return;
    }
    if (msg.setupComplete && !this.ready) {
      this.ready = true;
      this.options.onStatus({ phase: "ready" });
      this.startMicPipeline();
      this.sendJson({ start: true });
      return;
    }
    if (msg.active && typeof msg.active === "object") {
      const remaining = Number(
        (msg.active as { remainingMs?: number }).remainingMs || 0
      );
      this.lastRemainingMs = remaining;
      this.startCountdown();
      this.options.onStatus({
        phase: "active",
        listening: !this.pushToTalk,
        speaking: false,
        remainingMs: remaining,
      });
      return;
    }
    const content = msg.serverContent as
      | {
          interrupted?: boolean;
          turnComplete?: boolean;
          inputTranscription?: { text?: string; finished?: boolean };
          outputTranscription?: { text?: string; finished?: boolean };
          modelTurn?: {
            parts?: Array<{
              inlineData?: { data?: string; mimeType?: string };
            }>;
          };
        }
      | undefined;
    if (!content) return;
    if (content.interrupted) {
      this.interruptPlayback();
    }
    if (content.inputTranscription) {
      this.options.onTranscript({
        role: "user",
        text: content.inputTranscription.text || "",
        finished: Boolean(content.inputTranscription.finished),
      });
    }
    if (content.outputTranscription) {
      this.options.onTranscript({
        role: "assistant",
        text: content.outputTranscription.text || "",
        finished: Boolean(content.outputTranscription.finished),
      });
    }
    if (content.modelTurn?.parts?.length) {
      for (const part of content.modelTurn.parts) {
        if (part.inlineData?.data) {
          this.enqueuePcm24k(part.inlineData.data);
        }
      }
    }
  }

  private startCountdown(): void {
    if (this.countdownTimer) clearInterval(this.countdownTimer);
    this.countdownTimer = setInterval(() => {
      if (this.closed) return;
      this.lastRemainingMs = Math.max(0, this.lastRemainingMs - 1000);
      this.options.onStatus({
        phase: "active",
        speaking: this.activeSources.size > 0,
        listening: this.pushToTalk ? this.pttPressed : this.speechActive,
        remainingMs: this.lastRemainingMs,
      });
    }, 1000);
  }

  private startMicPipeline(): void {
    if (!this.stream || this.closed) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = new AudioCtx();
    this.captureCtx = ctx;
    const source = ctx.createMediaStreamSource(this.stream);
    const processor = ctx.createScriptProcessor(2048, 1, 1);
    this.processor = processor;

    processor.onaudioprocess = (event) => {
      if (this.closed || !this.ready) return;
      const input = event.inputBuffer.getChannelData(0);
      if (!input.length) return;

      if (this.pushToTalk) {
        if (!this.pttPressed) return;
      } else {
        // Compute simple RMS energy to gate silence and prevent speaker echo loops.
        let sum = 0;
        for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
        const rms = Math.sqrt(sum / input.length);
        const now = Date.now();
        const threshold = this.activeSources.size > 0 ? 0.032 : 0.015;
        const hangoverMs = this.options.mode === "standard" ? 1150 : 650;
        if (rms >= threshold) {
          if (!this.speechActive) {
            this.speechActive = true;
            if (this.activeSources.size > 0) {
              this.interruptPlayback();
              this.sendJson({ interrupt: true });
            }
          }
          this.lastVoiceAt = now;
        } else if (this.speechActive && now - this.lastVoiceAt >= hangoverMs) {
          this.speechActive = false;
          this.pcmBuffer = new Int16Array(0);
          this.sendJson({ audioStreamEnd: true });
          return;
        } else if (!this.speechActive) {
          return;
        }
      }

      const downsampled = downsampleTo16k(input, ctx.sampleRate);
      const merged = new Int16Array(this.pcmBuffer.length + downsampled.length);
      merged.set(this.pcmBuffer, 0);
      merged.set(downsampled, this.pcmBuffer.length);

      let offset = 0;
      while (merged.length - offset >= FRAME_SAMPLES) {
        const frame = merged.subarray(offset, offset + FRAME_SAMPLES);
        const bytes = new Uint8Array(
          frame.buffer,
          frame.byteOffset,
          frame.byteLength
        );
        this.sendJson({ audio: bytesToBase64(bytes) });
        offset += FRAME_SAMPLES;
      }
      this.pcmBuffer = merged.slice(offset);
    };

    source.connect(processor);
    processor.connect(ctx.destination);
  }

  private enqueuePcm24k(base64: string): void {
    const ctx = this.playbackCtx;
    if (!ctx || this.closed) return;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }
    const samples = base64ToInt16(base64);
    if (!samples.length) return;
    const buffer = ctx.createBuffer(1, samples.length, PLAYBACK_RATE);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) channel[i] = samples[i] / 32768;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    const startAt = Math.max(ctx.currentTime + 0.02, this.nextPlayTime);
    this.nextPlayTime = startAt + buffer.duration;
    this.activeSources.add(src);
    this.options.onStatus({
      phase: "active",
      speaking: true,
      listening: false,
      remainingMs: this.lastRemainingMs,
    });
    src.onended = () => {
      this.activeSources.delete(src);
      if (this.activeSources.size === 0 && !this.closed) {
        this.options.onStatus({
          phase: "active",
          speaking: false,
          listening: this.pushToTalk ? this.pttPressed : this.speechActive,
          remainingMs: this.lastRemainingMs,
        });
      }
    };
    src.start(startAt);
  }

  private interruptPlayback(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        /* ignore */
      }
    }
    this.activeSources.clear();
    if (this.playbackCtx) {
      this.nextPlayTime = this.playbackCtx.currentTime;
    }
  }

  private sendJson(payload: object): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private fail(reason: string, message?: string): void {
    if (this.closed) return;
    this.closed = true;
    this.cleanup();
    this.options.onStatus({
      phase: "ended",
      reason,
      message: message || END_MESSAGES[reason] || END_MESSAGES.VOICE_FAILED,
    });
  }

  private cleanup(): void {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    this.interruptPlayback();
    try {
      this.processor?.disconnect();
    } catch {
      /* ignore */
    }
    this.processor = null;
    try {
      void this.captureCtx?.close();
    } catch {
      /* ignore */
    }
    this.captureCtx = null;
    try {
      void this.playbackCtx?.close();
    } catch {
      /* ignore */
    }
    this.playbackCtx = null;
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    try {
      this.ws?.close();
    } catch {
      /* ignore */
    }
    this.ws = null;
  }
}
