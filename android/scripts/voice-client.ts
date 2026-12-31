import { SpeechGate } from "../../extension/src/shared/speech-vad";

export type MobileVoiceMode = "standard" | "live";
export type MobileVoiceName = "Kore" | "Aoede" | "Puck" | "Charon" | "Zephyr";
export type MobileVoiceStyle = "patient" | "gentle" | "humorous" | "sarcastic";
export type MobileVoiceInputState = "listening" | "transcribing" | "thinking" | "retry";

const LIVE_PLAYBACK_RATES: Record<MobileVoiceStyle, number> = {
  patient: 1,
  gentle: 0.98,
  humorous: 1.05,
  sarcastic: 1.06,
};

export interface MobileVoiceSubtitle {
  timeSeconds: number;
  text: string;
  clipId?: number;
  clipDurationMs?: number;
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
  style?: MobileVoiceStyle;
  language: string;
  targetLanguage?: string;
  learningLanguage: string;
  proficiencyLevel?: "A" | "B" | "C";
  pushToTalk?: boolean;
  guided?: boolean;
  record?: boolean;
  video: MobileVoiceVideo;
  onStatus: (status: {
    phase: "connecting" | "ready" | "active" | "ended";
    speaking?: boolean;
    listening?: boolean;
    inputState?: MobileVoiceInputState;
    remainingMs?: number;
    reason?: string;
    message?: string;
  }) => void;
  onTranscript: (entry: {
    role: "user" | "assistant";
    text: string;
    finished?: boolean;
  }) => void;
  onRecorded?: (blob: Blob | null) => void;
  onGuidedReplay?: (requestId: string, clipId: number) => void;
  onGuidedReplayClosed?: (requestId: string) => void;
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
  PRO_REQUIRED: "实时语音模式仅限 Pro 会员与 7 天试用专享。",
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
  private recDest: MediaStreamAudioDestinationNode | null = null;
  private recMicSource: MediaStreamAudioSourceNode | null = null;
  private recorder: MediaRecorder | null = null;
  private recChunks: Blob[] = [];
  private recMimeType = "";
  private nextPlayTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private pcmBuffer = new Int16Array(0);
  private speechGate = new SpeechGate();
  private speechFrames = 0;
  private sentAudio = false;
  private responseActive = false;
  private choicePending = false;
  private finishing = false;
  private finishTimer: ReturnType<typeof setTimeout> | null = null;
  private inputState: MobileVoiceInputState = "listening";
  private pushToTalk: boolean;
  private pttPressed = false;
  private ready = false;
  private closed = false;
  private sessionId = crypto.randomUUID();
  private lastRemainingMs = 0;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private pendingReplay: { requestId: string; clipId: number } | null = null;
  private replayTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly options: MobileVoiceOptions) {
    this.pushToTalk = options.mode === "standard";
  }

  setPushToTalk(enabled: boolean): void {
    this.pushToTalk = enabled;
    this.speechGate.reset();
    if (enabled && this.sentAudio) {
      this.finishSpeech();
    }
  }

  setPttPressed(pressed: boolean): void {
    if (!this.pushToTalk || this.closed || !this.ready || this.finishing) return;
    if (pressed && !this.pttPressed) {
      this.pttPressed = true;
      this.sentAudio = false;
      this.speechFrames = 0;
      this.pcmBuffer = new Int16Array(0);
      this.interruptPlayback();
      this.sendJson({ interrupt: true });
      this.inputState = "listening";
      this.options.onStatus({
        phase: "active",
        listening: true,
        speaking: false,
        inputState: "listening",
        remainingMs: this.lastRemainingMs,
      });
    } else if (!pressed && this.pttPressed) {
      this.pttPressed = false;
      this.flushTailPcm();
      this.finishSpeech();
      this.options.onStatus({
        phase: "active",
        listening: false,
        speaking: false,
        inputState: this.inputState,
        remainingMs: this.lastRemainingMs,
      });
    }
  }

  private flushTailPcm(): void {
    if (this.pcmBuffer.length > 0 && this.ws?.readyState === WebSocket.OPEN) {
      const padded = new Int16Array(FRAME_SAMPLES);
      padded.set(this.pcmBuffer.subarray(0, FRAME_SAMPLES), 0);
      const bytes = new Uint8Array(padded.buffer, padded.byteOffset, padded.byteLength);
      this.sendJson({ audio: bytesToBase64(bytes) });
      this.sentAudio = true;
    }
    this.pcmBuffer = new Int16Array(0);
  }

  private finishSpeech(): void {
    this.speechGate.reset();
    this.speechFrames = 0;
    if (this.sentAudio) {
      this.sentAudio = false;
      this.sendJson({ audioStreamEnd: true });
    }
  }

  focusOn(sentence: string | null, guided = false): void {
    if (this.closed || !this.ready) return;
    this.interruptPlayback();
    const useGuided = !sentence && Boolean(guided);
    this.sendJson({
      focus: sentence ? sentence.slice(0, 1600) : null,
      ...(useGuided ? { guided: true } : {}),
    });
  }

  reportGuidedPlayback(
    requestId: string,
    status: "playing" | "completed" | "skipped" | "failed"
  ): void {
    if (this.closed || !this.ready) return;
    if (status === "playing") {
      this.pauseRecording();
    } else if (status === "completed" || status === "skipped" || status === "failed") {
      this.resumeRecording();
    }
    this.sendJson({ guidedPlayback: { requestId, status } });
  }

  interrupt(): void {
    if (this.closed || !this.ready) return;
    this.interruptPlayback();
    this.sendJson({ interrupt: true });
  }

  async start(): Promise<void> {
    if (this.closed) return;
    this.options.onStatus({ phase: "connecting" });

    // 1. Request microphone permission (inside user gesture) and voice admission ticket in parallel.
    const micTask = (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        return { error: "当前设备不支持麦克风录音。" };
      }
      try {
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
        try {
          this.playbackCtx = new AudioCtx({ sampleRate: PLAYBACK_RATE });
        } catch {
          this.playbackCtx = new AudioCtx();
        }
        if (this.playbackCtx.state === "suspended") {
          await this.playbackCtx.resume().catch(() => undefined);
        }
        this.captureCtx = new AudioCtx();
        if (this.captureCtx.state === "suspended") {
          await this.captureCtx.resume().catch(() => undefined);
        }
        return { error: null as string | null };
      } catch {
        return { error: "请允许 Tubitle 使用麦克风权限后再试。" };
      }
    })();

    const ticketTask = (async () => {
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
          return { ticket: "", reason, message: END_MESSAGES[reason] || payload.message };
        }
        return { ticket: payload.data.ticket, reason: "", message: "" };
      } catch {
        return {
          ticket: "",
          reason: "VOICE_UNAVAILABLE",
          message: "无法连接语音服务，请检查网络后重试。",
        };
      }
    })();

    const [micResult, ticketResult] = await Promise.all([micTask, ticketTask]);
    if (this.closed) {
      this.cleanup();
      return;
    }
    if (micResult.error) {
      this.fail("VOICE_UNAVAILABLE", micResult.error);
      return;
    }
    if (!ticketResult.ticket) {
      this.fail(ticketResult.reason || "VOICE_UNAVAILABLE", ticketResult.message);
      return;
    }
    const ticket = ticketResult.ticket;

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
          ...(Number.isInteger(item.clipId) &&
          Number(item.clipDurationMs) >= 500 &&
          Number(item.clipDurationMs) <= 15000
            ? {
                clipId: item.clipId,
                clipDurationMs: Math.round(Number(item.clipDurationMs)),
              }
            : {}),
        }))
        .filter((item) => item.text);
      const hasClips = subtitles.some((item) => item.clipId !== undefined);
      const guidedActive = Boolean(
        this.options.guided && !this.options.video.focusSentence && hasClips
      );
      // Match desktop extension exactly:
      // - Explicit reply language always wins.
      // - In Standard mode, "auto" resolves to user's native targetLanguage (e.g. "zh")
      //   so Azure Multilingual STT recognizes Chinese/Korean + English mixed speech
      //   and the AI teacher explains in the user's native language with learning-language practice.
      // - In Live mode, "auto" is omitted so Gemini Live detects any language natively.
      const resolvedLanguage =
        this.options.language && this.options.language !== "auto"
          ? this.options.language
          : this.options.mode === "standard"
            ? this.options.targetLanguage
            : undefined;
      this.sendJson({
        ticket,
        mode: this.options.mode,
        voice: this.options.voice,
        ...(this.options.style && this.options.style !== "patient"
          ? { style: this.options.style }
          : {}),
        ...(resolvedLanguage ? { language: resolvedLanguage } : {}),
        learningLanguage: this.options.learningLanguage || "en",
        ...(this.options.targetLanguage
          ? { targetLanguage: this.options.targetLanguage }
          : {}),
        ...(hasClips ? { guided: guidedActive } : {}),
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
    if (msg.voiceChoicePending !== undefined) {
      this.choicePending = Boolean(msg.voiceChoicePending);
    }
    if (
      msg.voiceInputState === "transcribing" ||
      msg.voiceInputState === "thinking" ||
      msg.voiceInputState === "retry"
    ) {
      this.inputState = msg.voiceInputState;
      this.options.onStatus({
        phase: "active",
        speaking: this.activeSources.size > 0,
        listening: this.pushToTalk ? this.pttPressed : this.speechGate.active,
        inputState: this.inputState,
        remainingMs: this.lastRemainingMs,
      });
    }
    if (msg.liveTurnRecovered) {
      this.speechGate.reset();
      this.sentAudio = false;
    }
    if (typeof msg.ended === "string") {
      const reason = msg.ended;
      if (reason === "USER_REQUESTED_END" && this.activeSources.size > 0) {
        this.finishing = true;
        this.stopMicOnly();
        const remainingAudioMs = Math.max(
          0,
          (this.nextPlayTime - (this.playbackCtx?.currentTime ?? 0)) * 1000
        );
        this.finishTimer = setTimeout(() => {
          this.fail(reason, END_MESSAGES[reason]);
        }, remainingAudioMs + 1500);
        return;
      }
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
      if (this.options.mode === "live") this.responseActive = true;
      if (this.options.record) this.startRecording();
      this.startCountdown();
      this.options.onStatus({
        phase: "active",
        listening: !this.pushToTalk,
        speaking: false,
        inputState: "listening",
        remainingMs: remaining,
      });
      return;
    }
    if (msg.guidedReplay && typeof msg.guidedReplay === "object") {
      const replay = msg.guidedReplay as { requestId?: string; clipId?: number };
      if (typeof replay.requestId === "string" && Number.isInteger(replay.clipId)) {
        if (!this.options.onGuidedReplay) {
          this.sendJson({ guidedPlayback: { requestId: replay.requestId, status: "skipped" } });
        } else {
          this.pendingReplay = { requestId: replay.requestId, clipId: replay.clipId! };
          this.schedulePendingReplay();
        }
      }
      return;
    }
    if (typeof msg.guidedReplayClosed === "string") {
      if (this.pendingReplay?.requestId === msg.guidedReplayClosed) {
        this.clearPendingReplayTimer();
        this.pendingReplay = null;
      }
      this.resumeRecording();
      this.options.onGuidedReplayClosed?.(msg.guidedReplayClosed);
      return;
    }
    const content = msg.serverContent as
      | {
          interrupted?: boolean;
          turnComplete?: boolean;
          generationComplete?: boolean;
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
      this.responseActive = false;
    }
    if (content.turnComplete || content.generationComplete) {
      this.responseActive = false;
      if (this.pendingReplay && this.activeSources.size === 0) {
        this.startPendingReplay();
      }
    }
    if (content.inputTranscription) {
      if (content.inputTranscription.text) this.inputState = "listening";
      this.options.onTranscript({
        role: "user",
        text: content.inputTranscription.text || "",
        finished: Boolean(content.inputTranscription.finished),
      });
    }
    if (content.outputTranscription) {
      this.responseActive = true;
      this.options.onTranscript({
        role: "assistant",
        text: content.outputTranscription.text || "",
        finished: Boolean(content.outputTranscription.finished),
      });
    }
    if (content.modelTurn?.parts?.length) {
      this.responseActive = true;
      this.inputState = "listening";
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
        listening: this.pushToTalk ? this.pttPressed : this.speechGate.active,
        inputState: this.inputState,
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
    const ctx = this.captureCtx || new AudioCtx();
    this.captureCtx = ctx;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }
    const source = ctx.createMediaStreamSource(this.stream);
    const processor = ctx.createScriptProcessor(2048, 1, 1);
    this.processor = processor;

    processor.onaudioprocess = (event) => {
      if (this.closed || !this.ready || this.finishing) return;
      const input = event.inputBuffer.getChannelData(0);
      if (!input.length) return;
      if (this.pushToTalk && !this.pttPressed) return;

      const downsampled = downsampleTo16k(input, ctx.sampleRate);
      const merged = new Int16Array(this.pcmBuffer.length + downsampled.length);
      merged.set(this.pcmBuffer, 0);
      merged.set(downsampled, this.pcmBuffer.length);

      let offset = 0;
      while (merged.length - offset >= FRAME_SAMPLES) {
        const frame = merged.subarray(offset, offset + FRAME_SAMPLES);
        const frameCopy = new Int16Array(frame);
        const frameBuf = frameCopy.buffer;
        offset += FRAME_SAMPLES;

        if (this.pushToTalk) {
          if (this.ws?.readyState === WebSocket.OPEN && this.ws.bufferedAmount <= 128_000) {
            this.sendJson({ audio: bytesToBase64(new Uint8Array(frameBuf)) });
            this.sentAudio = true;
          }
          continue;
        }

        // Hands-free mode: use the exact same adaptive SpeechGate as the desktop extension
        // (240 ms pre-roll, noise floor tracking, echo suppression while AI talks, 1.4 s hangover).
        const assistantSpeaking = this.activeSources.size > 0 || this.responseActive;
        const result = this.speechGate.process(frameBuf, assistantSpeaking, this.choicePending);
        if (result.speechStarted) {
          this.inputState = "listening";
          if (assistantSpeaking && this.options.mode === "standard") {
            this.interruptPlayback();
            this.responseActive = false;
            this.sendJson({ interrupt: true });
          }
          this.options.onStatus({
            phase: "active",
            speaking: this.activeSources.size > 0,
            listening: true,
            inputState: "listening",
            remainingMs: this.lastRemainingMs,
          });
        }
        if (this.ws?.readyState === WebSocket.OPEN) {
          for (const outBuf of result.framesToSend) {
            if (this.ws.bufferedAmount > 128_000) break;
            this.sendJson({ audio: bytesToBase64(new Uint8Array(outBuf)) });
            this.sentAudio = true;
          }
        }
        if (this.sentAudio && this.options.mode === "standard") {
          this.speechFrames++;
        }
        if (result.speechEnded || (this.options.mode === "standard" && this.speechFrames >= 600)) {
          this.finishSpeech();
        }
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
    const playbackRate =
      this.options.mode === "live"
        ? LIVE_PLAYBACK_RATES[this.options.style || "patient"] ?? 1
        : 1;
    src.playbackRate.value = playbackRate;
    src.connect(ctx.destination);
    if (this.recDest) {
      try {
        src.connect(this.recDest);
      } catch {
        /* ignore */
      }
    }
    this.clearPendingReplayTimer();
    const startAt = Math.max(ctx.currentTime + 0.02, this.nextPlayTime);
    this.nextPlayTime = startAt + buffer.duration / playbackRate;
    this.activeSources.add(src);
    this.options.onStatus({
      phase: "active",
      speaking: true,
      listening: false,
      inputState: "listening",
      remainingMs: this.lastRemainingMs,
    });
    src.onended = () => {
      this.activeSources.delete(src);
      if (this.activeSources.size === 0 && !this.closed) {
        if (this.finishing) {
          if (this.finishTimer) clearTimeout(this.finishTimer);
          this.fail("USER_REQUESTED_END", END_MESSAGES.USER_REQUESTED_END);
          return;
        }
        if (this.pendingReplay) {
          this.schedulePendingReplay();
        }
        this.options.onStatus({
          phase: "active",
          speaking: false,
          listening: this.pushToTalk ? this.pttPressed : this.speechGate.active,
          inputState: this.inputState,
          remainingMs: this.lastRemainingMs,
        });
      }
    };
    src.start(startAt);
  }

  private clearPendingReplayTimer(): void {
    if (this.replayTimer) {
      clearTimeout(this.replayTimer);
      this.replayTimer = null;
    }
  }

  private startPendingReplay(): void {
    const next = this.pendingReplay;
    if (!next || this.activeSources.size > 0 || this.closed) return;
    this.clearPendingReplayTimer();
    this.pendingReplay = null;
    this.responseActive = false;
    this.pauseRecording();
    this.options.onGuidedReplay?.(next.requestId, next.clipId);
  }

  private schedulePendingReplay(): void {
    if (!this.pendingReplay || this.activeSources.size > 0 || this.closed) return;
    if (!this.responseActive) {
      this.startPendingReplay();
      return;
    }
    this.clearPendingReplayTimer();
    this.replayTimer = setTimeout(() => {
      this.replayTimer = null;
      this.startPendingReplay();
    }, 350);
  }

  private stopMicOnly(): void {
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
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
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

  private pauseRecording(): void {
    try {
      if (this.recorder && this.recorder.state === "recording") {
        this.recorder.pause();
      }
    } catch {
      /* ignore */
    }
  }

  private resumeRecording(): void {
    try {
      if (this.recorder && this.recorder.state === "paused") {
        this.recorder.resume();
      }
    } catch {
      /* ignore */
    }
  }

  private startRecording(): void {
    if (this.recorder || !this.playbackCtx || !this.stream) return;
    if (typeof MediaRecorder === "undefined") return;
    try {
      const dest = this.playbackCtx.createMediaStreamDestination();
      const micSource = this.playbackCtx.createMediaStreamSource(this.stream);
      micSource.connect(dest);
      this.recDest = dest;
      this.recMicSource = micSource;

      const candidates = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
      ];
      const mimeType =
        candidates.find((t) => MediaRecorder.isTypeSupported?.(t)) || "";
      this.recMimeType = mimeType;
      this.recChunks = [];
      const recorder = mimeType
        ? new MediaRecorder(dest.stream, { mimeType })
        : new MediaRecorder(dest.stream);
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) this.recChunks.push(event.data);
      };
      recorder.start(1000);
      this.recorder = recorder;
    } catch {
      this.recDest = null;
      this.recMicSource = null;
      this.recorder = null;
    }
  }

  private finalizeRecording(): Promise<Blob | null> {
    const recorder = this.recorder;
    this.recorder = null;
    if (!recorder) return Promise.resolve(null);
    return new Promise((resolve) => {
      const emit = () => {
        const blob = this.recChunks.length
          ? new Blob(this.recChunks, {
              type: this.recMimeType || recorder.mimeType || "audio/webm",
            })
          : null;
        this.recChunks = [];
        resolve(blob);
      };
      if (recorder.state === "inactive") {
        emit();
        return;
      }
      const timeout = setTimeout(emit, 1500);
      recorder.onstop = () => {
        clearTimeout(timeout);
        emit();
      };
      try {
        recorder.stop();
      } catch {
        clearTimeout(timeout);
        emit();
      }
    });
  }

  private cleanup(): void {
    this.clearPendingReplayTimer();
    // Close WebSocket first so the server releases the concurrent voice slot immediately.
    try {
      this.ws?.close();
    } catch {
      /* ignore */
    }
    this.ws = null;
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    if (this.finishTimer) {
      clearTimeout(this.finishTimer);
      this.finishTimer = null;
    }
    this.interruptPlayback();
    const recPromise = this.finalizeRecording();
    const ctxToClose = this.playbackCtx;
    this.playbackCtx = null;
    try {
      this.recMicSource?.disconnect();
    } catch {
      /* ignore */
    }
    this.recMicSource = null;
    this.recDest = null;
    this.stopMicOnly();
    void recPromise.then((blob) => {
      try {
        void ctxToClose?.close();
      } catch {
        /* ignore */
      }
      if (blob && blob.size > 0) {
        this.options.onRecorded?.(blob);
      }
    });
  }
}
