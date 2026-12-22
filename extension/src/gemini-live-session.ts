import { CoachAudio } from "./coach-audio";
import type { CoachAction, CoachUpdate } from "../../web/src/lib/coach-protocol";
import { knownUiMessage } from "./shared/i18n";
import { sendMessage } from "./shared/messaging";
import { TUBITLE_SITE_URL } from "./shared/learning-sync";
import { DEFAULT_SETTINGS, getSettings } from "./shared/settings";
import { getVoicePreferences } from "./shared/voice-preferences";
import { SpeechGate } from "./shared/speech-vad";
import { VoiceRecording } from "./voice-recording";
import type { VoiceEnd, VoiceMode, VoiceReference, VoiceTicket } from "../../web/src/lib/voice-protocol";

const BUILT_IN_MICROPHONE = /built[ -]?in|integrated|internal|macbook|内[置建]|內[置建]|内蔵|내장|intégré|integrad[oa]|integriert|встроен/i;
const DEFAULT_USER_IDLE_TIMEOUT_MS = 10_000;

type Speaker = "user" | "assistant";
type LiveMessage = {
  coach?: CoachUpdate;
  setupComplete?: object;
  active?: { remainingMs: number };
  ended?: VoiceEnd;
  serverContent?: {
    interrupted?: boolean;
    turnComplete?: boolean;
    generationComplete?: boolean;
    inputTranscription?: { text?: string; finished?: boolean };
    outputTranscription?: { text?: string; finished?: boolean };
    modelTurn?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> };
  };
};

interface SessionEvents {
  coach?: (event: CoachUpdate, audio: CoachAudio) => void;
  ready: () => void;
  active: (remainingMs: number, owner: string) => void;
  disconnected: (error: string) => void;
  ended?: () => void;
  recording?: (active: boolean) => void;
  recorded?: (blob: Blob | undefined) => void;
  speaking: (active: boolean) => void;
  input: (level: number) => void;
  transcript: (speaker: Speaker, text: string, newLine: boolean) => void;
}

export class GeminiLiveSession {
  readonly coachAudio = new CoachAudio();
  private coachState?: CoachUpdate;
  private coachDrain = false;
  private coachSubmitAt = 0;
  private coachBuffer = 0.2;
  private coachTimer?: ReturnType<typeof setTimeout>;
  private audio?: AudioContext;
  private stream?: MediaStream;
  private capture?: AudioWorkletNode;
  private microphone?: MediaStreamAudioSourceNode;
  private socket?: WebSocket;
  private timer?: ReturnType<typeof setTimeout>;
  private captureTimer?: ReturnType<typeof setTimeout>;
  private speakingQuietTimer?: ReturnType<typeof setTimeout>;
  private idleTimer?: ReturnType<typeof setTimeout>;
  private speakingActive = false;
  private turnAudioStarted = false;
  private closed = false;
  private finishing = false;
  private mode: VoiceMode = "standard";
  private pushToTalkMode = false;
  private recordOnConnect = false;
  private recording?: VoiceRecording;
  private ready = false;
  private owner = "";
  private priming = false;
  private capturing = false;
  private muted = false;
  private speechFrames = 0;
  private quietFrames = 0;
  private readonly speechGate = new SpeechGate();
  private sentAudio = false;
  private level = -1;
  private discardAudio = false;
  private responseActive = false;
  private nextPlayback = 0;
  private playback = new Set<AudioBufferSourceNode>();
  private transcriptOpen = { user: false, assistant: false };

  constructor(
    private readonly events: SessionEvents,
    private readonly idleTimeoutMs = DEFAULT_USER_IDLE_TIMEOUT_MS
  ) {}

  private clearIdleTimer(): void {
    clearTimeout(this.idleTimer);
    this.idleTimer = undefined;
  }

  private scheduleIdleTimerIfWaiting(): void {
    if (
      this.closed ||
      this.finishing ||
      !this.capturing ||
      this.responseActive ||
      this.speakingActive ||
      this.playback.size > 0 ||
      this.speechGate.active ||
      this.idleTimeoutMs <= 0
    ) {
      return;
    }
    this.clearIdleTimer();
    this.idleTimer = setTimeout(() => {
      if (
        this.closed ||
        this.finishing ||
        !this.capturing ||
        this.responseActive ||
        this.speakingActive ||
        this.playback.size > 0 ||
        this.speechGate.active
      ) {
        return;
      }
      this.fail("超过 10 秒未检测到回应，已自动结束语聊以节省积分");
    }, this.idleTimeoutMs);
  }

  get voiceMode(): VoiceMode {
    return this.mode;
  }

  get pushToTalk(): boolean {
    return this.pushToTalkMode;
  }

  async connect(video: VoiceReference, sessionId?: string): Promise<void> {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("当前页面无法访问麦克风");
      const audio = new AudioContext();
      this.audio = audio;
      const resumed = audio.resume();
      // Handle rejection even while Chrome is presenting its microphone prompt.
      void resumed.catch(() => undefined);
      let admission = await sendMessage<VoiceTicket & { owner: string }>({ type: "VOICE_TICKET", ...(sessionId ? { sessionId } : {}) });
      const issuedAt = Date.now();
      if (this.closed) return;
      const [preferences, { learningLanguage, targetLanguage, proficiencyLevel }] = await Promise.all([
        getVoicePreferences(),
        getSettings().catch(() => DEFAULT_SETTINGS)
      ]);
      this.mode = this.events.coach ? "live" : preferences.mode;
      this.pushToTalkMode = !this.events.coach && preferences.pushToTalk;
      this.recordOnConnect = !this.events.coach && preferences.record;
      if (this.closed) return;
      const stream = await this.openPreferredMicrophone(preferences.microphone);
      if (this.closed) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.useMicrophone(stream);
      const audioReady = new Promise<void>((resolve, reject) => {
        this.timer = setTimeout(() => reject(new Error("请在语聊面板点击开始语音对话")), 4000);
        void Promise.all([resumed, audio.audioWorklet.addModule(chrome.runtime.getURL("voice-capture.js"))]).then(() => resolve(), reject);
      });
      try {
        await audioReady;
      } finally {
        clearTimeout(this.timer);
      }
      if (this.closed) return;
      const capture = new AudioWorkletNode(audio, "tubetitle-voice-capture", { channelCount: 1 });
      this.capture = capture;
      capture.port.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
        if (this.closed) return;
        if (this.priming) {
          this.priming = false;
          clearTimeout(this.captureTimer);
          this.send({ start: true });
          return;
        }
        this.sendAudio(data);
      };
      capture.onprocessorerror = () => this.fail("麦克风处理失败");
      capture.connect(audio.destination);

      if (Date.now() - issuedAt > 20_000) admission = await sendMessage<VoiceTicket & { owner: string }>({ type: "VOICE_TICKET", ...(sessionId ? { sessionId } : {}) });
      const { ticket, owner } = admission;
      if (this.closed) return;
      this.owner = owner;
      const url = new URL("/api/extension/voice/socket", TUBITLE_SITE_URL);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      const socket = new WebSocket(url);
      this.socket = socket;
      socket.binaryType = "arraybuffer";
      const resolvedLanguage =
        preferences.language !== "auto"
          ? preferences.language
          : this.mode === "standard"
            ? targetLanguage
            : undefined;
      socket.onopen = () => this.send({
        ticket,
        mode: this.mode,
        ...(this.events.coach ? { scene: "retell" } : {}),
        video,
        learningLanguage,
        ...(proficiencyLevel ? { proficiencyLevel } : {}),
        ...(resolvedLanguage ? { language: resolvedLanguage } : {}),
        ...(preferences.voice ? { voice: preferences.voice } : {})
      });
      socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
        try {
          this.receive(JSON.parse(typeof data === "string" ? data : new TextDecoder().decode(data)) as LiveMessage);
        } catch {
          this.fail("无法读取 AI 语音服务的响应");
        }
      };
      socket.onerror = () => {
        if (!this.finishing) this.fail("AI 语音服务连接失败");
      };
      socket.onclose = () => {
        if (!this.finishing) this.fail(this.ready ? "AI 语音服务已断开" : "AI 语音服务暂不可用，请稍后重试");
      };
      this.timer = setTimeout(() => this.fail("AI 语音服务连接超时"), 18_000);
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      this.fail(name === "NotAllowedError" || name === "SecurityError"
        ? "无法使用麦克风，请在插件设置中授权"
        : name === "NotFoundError" || name === "NotReadableError"
          ? "没有可用的麦克风"
          : error instanceof Error ? error.message : "AI 语音服务连接失败");
    }
  }

  startCapture(): void {
    if (!this.ready || this.closed || this.priming || this.capturing) return;
    this.priming = true;
    try {
      this.connectMicrophone();
    } catch {
      this.fail("麦克风处理失败");
      return;
    }
    // Confirm the browser is producing frames before authorizing any charge.
    this.captureTimer = setTimeout(() => this.fail("麦克风处理失败"), 3500);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    clearTimeout(this.captureTimer);
    if (muted) {
      this.finishSpeech();
      this.disconnectMicrophone();
      this.setInputLevel(0);
    } else if (this.capturing) {
      try {
        if (!this.microphone) this.connectMicrophone();
        this.captureTimer = setTimeout(() => this.fail("麦克风处理失败"), 3500);
      } catch {
        this.fail("麦克风处理失败");
      }
    }
  }

  finishSpeech(): void {
    this.speechGate.reset();
    if (!this.capturing || !this.sentAudio || this.closed) return;
    this.sentAudio = false;
    this.speechFrames = 0;
    this.quietFrames = 0;
    this.send({ audioStreamEnd: true });
    this.scheduleIdleTimerIfWaiting();
  }

  focusOn(sentence?: string): void {
    this.clearIdleTimer();
    this.interrupt();
    this.send({ focus: sentence?.slice(0, 1600) ?? null });
  }

  interrupt(): void {
    this.discardAudio = this.responseActive;
    this.stopPlayback();
    if (this.mode === "standard") this.send({ interrupt: true });
    if (this.finishing) this.finishFromModel();
  }

  private startRecording(): void {
    if (!this.audio || this.recording) return;
    try {
      const recording = new VoiceRecording(this.audio);
      this.recording = recording;
      if (this.microphone) recording.add(this.microphone);
      for (const source of this.playback) recording.add(source);
      this.events.recording?.(true);
    } catch {
      void this.recording?.stop();
      this.recording = undefined;
      this.events.recorded?.(undefined);
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.coachTimer);
    clearTimeout(this.timer);
    clearTimeout(this.captureTimer);
    clearTimeout(this.speakingQuietTimer);
    this.clearIdleTimer();
    this.stopPlayback();
    this.disconnectMicrophone();
    this.capture?.port.close();
    this.capture?.disconnect();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.socket?.close();
    const closeAudio = () => void this.audio?.close().catch(() => undefined);
    if (this.recording) {
      void this.recording.stop().then((blob) => this.events.recorded?.(blob)).finally(closeAudio);
    } else closeAudio();
  }

  private finishFromModel(): void {
    if (this.closed) return;
    this.close();
    this.events.ended?.();
  }

  private fail(error: string): void {
    if (this.closed) return;
    this.close();
    this.events.disconnected(knownUiMessage(error, "AI 语音服务暂不可用，请稍后重试"));
  }

  private send(message: object): void {
    if (!this.closed && this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  private async openPreferredMicrophone(saved: string): Promise<MediaStream> {
    if (saved) {
      try {
        return await this.requestMicrophone(saved);
      } catch (error) {
        if (!(error instanceof DOMException) || !["OverconstrainedError", "NotFoundError", "NotReadableError"].includes(error.name)) throw error;
      }
    }
    // Device labels can be blank until microphone access is granted.
    const fallback = await this.requestMicrophone();
    const devices = await navigator.mediaDevices.enumerateDevices?.().catch(() => []);
    if (this.closed) return fallback;
    const inputs = devices?.filter(({ kind, deviceId }) => kind === "audioinput" && deviceId && deviceId !== "default");
    const builtIn = inputs?.find(({ label }) => BUILT_IN_MICROPHONE.test(label));
    if (!builtIn || fallback.getAudioTracks().some((track) =>
      track.getSettings().deviceId === builtIn.deviceId || track.label === builtIn.label
    )) return fallback;
    try {
      const preferred = await this.requestMicrophone(builtIn.deviceId);
      fallback.getTracks().forEach((track) => track.stop());
      return preferred;
    } catch {
      return fallback;
    }
  }

  private requestMicrophone(deviceId?: string): Promise<MediaStream> {
    return navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
        ...(deviceId ? { deviceId: { exact: deviceId } } : {})
      },
      video: false
    });
  }

  private useMicrophone(stream: MediaStream): void {
    this.stream = stream;
    for (const track of stream.getAudioTracks()) {
      track.enabled = false;
      track.addEventListener("ended", () => {
        if (this.stream === stream) this.fail("麦克风已断开");
      });
    }
  }

  private connectMicrophone(): void {
    if (!this.audio || !this.stream || !this.capture) throw new Error("Microphone graph unavailable");
    this.stream.getAudioTracks().forEach((track) => { track.enabled = true; });
    this.capture.port.postMessage("reset");
    this.microphone = this.audio.createMediaStreamSource(this.stream);
    this.microphone.connect(this.capture);
    this.recording?.add(this.microphone);
  }

  private disconnectMicrophone(): void {
    this.microphone?.disconnect();
    this.microphone = undefined;
    this.stream?.getAudioTracks().forEach((track) => { track.enabled = false; });
  }

  private setInputLevel(level: number): void {
    if (level === this.level) return;
    this.level = level;
    this.events.input(level);
  }

  private sendAudio(data: ArrayBuffer): void {
    if (!this.capturing || this.muted || !data.byteLength) return;
    clearTimeout(this.captureTimer);

    if (this.events.coach) {
      const phase = this.coachState?.phase;
      if (phase !== "retell" && phase !== "retry") return;
      if (!this.socket || this.socket.bufferedAmount > 256000) return this.fail("AI 语音服务连接失败");
      const frames = phase === "retell" ? this.coachAudio.original : this.coachAudio.retry;
      frames.push(new Int16Array(data));
      const gate = this.speechGate.process(data, false);
      this.setInputLevel(gate.level);
      this.send({ audio: btoa(String.fromCharCode(...new Uint8Array(data))) });
      if (frames.length >= (phase === "retell" ? 750 : 250) ||
          (phase === "retry" && gate.speechEnded && frames.length > 45)) this.coachAction("submit");
      return;
    }

    // Hands-free mode (both Standard & Live): gate all audio through SpeechGate
    // so ambient room noise and speaker echo are never streamed to ASR / Gemini Live,
    // while 240 ms pre-roll preserves the first syllable when the learner speaks.
    if (!this.pushToTalkMode) {
      const assistantSpeaking = this.playback.size > 0 || this.responseActive;
      const result = this.speechGate.process(data, assistantSpeaking);
      this.setInputLevel(result.level);
      if (result.speechStarted || result.speaking) {
        this.clearIdleTimer();
      }
      if (result.speechStarted && assistantSpeaking && this.mode === "standard") {
        this.interrupt();
      }
      if (this.socket?.readyState !== WebSocket.OPEN) return;
      for (const frame of result.framesToSend) {
        if (this.socket.bufferedAmount > 128_000) break;
        this.send({ audio: btoa(String.fromCharCode(...new Uint8Array(frame))) });
        this.sentAudio = true;
      }
      if (result.speechEnded) {
        this.finishSpeech();
      }
      return;
    }

    // Push-to-talk mode: stream directly while the learner holds Space / mic button.
    this.clearIdleTimer();
    const samples = new Int16Array(data);
    let energy = 0;
    for (const sample of samples) energy += sample * sample;
    const rms = Math.sqrt(energy / samples.length) / 32768;
    this.setInputLevel(rms >= 0.001 ? Math.min(1, Math.ceil(rms * 60) / 10) : 0);
    if (this.socket?.readyState !== WebSocket.OPEN || this.socket.bufferedAmount > 128_000) return;
    this.send({ audio: btoa(String.fromCharCode(...new Uint8Array(data))) });
    this.sentAudio = true;
  }

  coachAction(action: CoachAction) {
    if (this.closed || !this.events.coach) return;
    if (action === "submit") this.coachSubmitAt = performance.now();
    if (this.coachState?.phase === "retry" || this.coachState?.phase === "retell") {
      if (this.muted) return;
      this.muted = true;
      clearTimeout(this.coachTimer);
      this.disconnectMicrophone();
      this.setInputLevel(0);
    }
    this.send({ coachAction: action });
  }

  private coachTurnFinished() {
    if (!this.coachDrain || this.playback.size || this.closed) return;
    this.coachDrain = false;
    const state = this.coachState;
    if (state?.phase === "feedback") {
      this.coachAction(state.result === "pause" && state.attempt === 1 ? "again" : "submit");
    } else if (state?.phase === "question" || state?.phase === "demo") {
      this.coachAction("listen");
    }
  }

  private updateCoach(state: CoachUpdate) {
    this.coachState = state;
    this.coachDrain = false;
    const clips = this.coachAudio;
    if (state.phase === "retell" || state.phase === "retry") {
      if (state.phase === "retry") clips.retry = [];
      this.speechGate.reset();
      this.setMuted(false);
      this.coachTimer = setTimeout(() => this.coachAction("submit"), state.phase === "retell" ? 30000 : 10000);
    } else if (state.phase === "demo") {
      if (!clips.target && state.target?.startMs !== undefined) {
        clips.target = state.target;
        this.playPcm(clips.clip("original"), 16000);
      }
      clips.demo = [];
    }
    this.events.coach?.(state, clips);
    if (state.phase === "done") this.finishFromModel();
  }

  private receive(message: LiveMessage): void {
    if (this.closed) return;
    if (message.setupComplete && !this.ready) {
      this.ready = true;
      this.events.ready();
    }
    if (message.active && !this.capturing) {
      clearTimeout(this.timer);
      this.capturing = true;
      // In Live mode, Gemini immediately starts the opening assistant turn on active;
      // keep barge-in gating active right away so room noise never aborts the opening.
      if (this.mode === "live") this.responseActive = true;
      this.setMuted(Boolean(this.events.coach) || this.pushToTalkMode);
      if (this.recordOnConnect) this.startRecording();
      this.events.active(message.active.remainingMs, this.owner);
    }
    if (message.coach) this.updateCoach(message.coach);
    if (message.ended === "USER_REQUESTED_END") {
      this.finishing = true;
      this.capturing = false;
      clearTimeout(this.captureTimer);
      this.disconnectMicrophone();
      const stream = this.stream;
      this.stream = undefined;
      stream?.getTracks().forEach((track) => track.stop());
      if (!this.playback.size) this.finishFromModel();
      else {
        const playbackMs = Math.max(0, this.nextPlayback - (this.audio?.currentTime ?? 0)) * 1000;
        this.timer = setTimeout(() => this.finishFromModel(), playbackMs + 5000);
      }
      return;
    }
    if (message.ended) {
      const reasons: Record<Exclude<VoiceEnd, "USER_REQUESTED_END">, string> = {
        LOGIN_REQUIRED: "请先登录 Tubitle 后使用语聊",
        PRO_REQUIRED: "实时语音模式仅限 Pro 会员",
        INSUFFICIENT_CREDITS: "积分不足，语聊已停止",
        VOICE_DAILY_LIMIT: "今天的免费语聊已用完，请明天再试",
        VOICE_BUDGET_EXHAUSTED: "今日语聊体验额度已用完，请稍后再试",
        VOICE_UNAVAILABLE: "AI 语音服务暂不可用，请稍后重试",
        VOICE_FAILED: "AI 语音服务已断开",
        TIME_LIMIT: "本次语聊已达到时长上限"
      };
      this.fail(reasons[message.ended] || "AI 语音服务已断开");
      return;
    }
    const content = message.serverContent;
    if (!content || !this.capturing) return;
    if (content.interrupted) {
      this.stopPlayback();
      this.transcriptOpen.assistant = false;
    }
    if (content.modelTurn) {
      this.responseActive = true;
      this.clearIdleTimer();
    }
    for (const [speaker, update] of [
      ["user", content.inputTranscription], ["assistant", content.outputTranscription]
    ] as const) {
      if (update?.text) {
        this.clearIdleTimer();
        const other = speaker === "user" ? "assistant" : "user";
        this.transcriptOpen[other] = false;
        this.events.transcript(speaker, update.text, !this.transcriptOpen[speaker]);
      }
      if (update) this.transcriptOpen[speaker] = !update.finished;
    }
    if (!this.discardAudio && !content.interrupted) {
      for (const part of content.modelTurn?.parts ?? []) {
        if (part.inlineData?.data && part.inlineData.mimeType?.startsWith("audio/pcm")) this.play(part.inlineData.data);
      }
    }
    if (content.turnComplete || content.generationComplete || content.interrupted) {
      this.discardAudio = false;
      this.responseActive = false;
      this.turnAudioStarted = false;
      if (content.turnComplete) this.transcriptOpen = { user: false, assistant: false };
      if (this.events.coach && content.turnComplete) {
        this.coachDrain = true;
        this.coachTurnFinished();
      } else if (!this.events.coach) this.scheduleIdleTimerIfWaiting();
    }
  }

  private play(encoded: string): void {
    const audio = this.audio;
    if (!audio) return;
    const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
    const pcm = new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2));
    if (this.coachState?.phase === "demo") this.coachAudio.demo.push(pcm);
    this.playPcm(pcm, 24000);
  }

  private playPcm(pcm: Int16Array, rate: number): void {
    const audio = this.audio;
    if (!audio) return;
    const length = pcm.length;
    if (!length) return;

    const buffer = audio.createBuffer(1, length, rate);
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < length; index++) samples[index] = pcm[index]! / 32768;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.destination);
    this.recording?.add(source);
    // Build a 200 ms jitter cushion on the first chunk of a fresh assistant turn
    // so minor network jitter mid-sentence does not drain the buffer. If an
    // underrun still happens mid-turn, recover with a tiny 20 ms lead instead of
    // inserting a jarring 120 ms silence gap between syllables.
    const isFreshTurn = !this.turnAudioStarted && !this.playback.size;
    this.turnAudioStarted = true;
    if (this.events.coach && !isFreshTurn && this.nextPlayback < audio.currentTime) {
      this.coachBuffer = Math.min(0.45, this.coachBuffer + 0.08);
    }
    const leadSeconds = isFreshTurn ? this.coachBuffer : 0.02;
    const start = Math.max(this.nextPlayback, audio.currentTime + leadSeconds);
    if (this.events.coach && this.coachSubmitAt && rate === 24000) {
      console.info("[coach] scheduled response", {
        phase: this.coachState?.phase,
        delayMs: Math.round(performance.now() - this.coachSubmitAt + (start - audio.currentTime) * 1000)
      });
      this.coachSubmitAt = 0;
    }
    this.nextPlayback = start + buffer.duration;
    clearTimeout(this.speakingQuietTimer);
    this.clearIdleTimer();
    if (!this.speakingActive) {
      this.speakingActive = true;
      this.events.speaking(true);
    }
    this.playback.add(source);
    source.onended = () => {
      source.disconnect();
      if (this.playback.delete(source) && !this.playback.size && !this.closed) {
        if (this.events.coach) this.coachTurnFinished();
        if (this.finishing) this.finishFromModel();
        else {
          clearTimeout(this.speakingQuietTimer);
          this.speakingQuietTimer = setTimeout(() => {
            if (!this.playback.size && this.speakingActive && !this.closed) {
              this.speakingActive = false;
              // If audio playback fully drained with no new model chunks arriving,
              // ensure responseActive cannot stay stuck true and block user speech or idle timeout.
              this.responseActive = false;
              this.events.speaking(false);
              if (!this.events.coach) this.scheduleIdleTimerIfWaiting();
            }
          }, 350);
        }
      }
    };
    source.start(start);
  }

  private stopPlayback(): void {
    clearTimeout(this.speakingQuietTimer);
    for (const source of this.playback) source.stop();
    this.playback.clear();
    this.nextPlayback = 0;
    this.turnAudioStarted = false;
    if (this.speakingActive && !this.closed) {
      this.speakingActive = false;
      this.events.speaking(false);
    }
  }
}
