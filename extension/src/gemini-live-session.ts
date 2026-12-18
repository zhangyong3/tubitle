import { sendMessage } from "./shared/messaging";
import { TUBITLE_SITE_URL } from "./shared/learning-sync";
import type { VoiceEnd, VoiceLanguage, VoiceReference, VoiceTicket } from "../../web/src/lib/voice-protocol";

type Speaker = "user" | "assistant";
type LiveMessage = {
  setupComplete?: object;
  active?: { remainingMs: number };
  ended?: VoiceEnd;
  serverContent?: {
    interrupted?: boolean;
    turnComplete?: boolean;
    inputTranscription?: { text?: string; finished?: boolean };
    outputTranscription?: { text?: string; finished?: boolean };
    modelTurn?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> };
  };
};

export interface MicrophoneDevice {
  id: string;
  label: string;
}

interface SessionEvents {
  ready: () => void;
  active: (remainingMs: number) => void;
  disconnected: (error: string) => void;
  speaking: (active: boolean) => void;
  input: (level: number) => void;
  microphones: (devices: MicrophoneDevice[], activeId: string) => void;
  transcript: (speaker: Speaker, text: string, newLine: boolean) => void;
}

export class GeminiLiveSession {
  private audio?: AudioContext;
  private stream?: MediaStream;
  private capture?: AudioWorkletNode;
  private microphone?: MediaStreamAudioSourceNode;
  private socket?: WebSocket;
  private timer?: ReturnType<typeof setTimeout>;
  private captureTimer?: ReturnType<typeof setTimeout>;
  private closed = false;
  private ready = false;
  private priming = false;
  private capturing = false;
  private muted = false;
  private speechFrames = 0;
  private quietFrames = 0;
  private sentAudio = false;
  private level = -1;
  private discardAudio = false;
  private responseActive = false;
  private nextPlayback = 0;
  private playback = new Set<AudioBufferSourceNode>();
  private transcriptOpen = { user: false, assistant: false };

  constructor(private readonly events: SessionEvents) {}

  async connect(video: VoiceReference, language: VoiceLanguage): Promise<void> {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("当前页面无法访问麦克风");
      const audio = new AudioContext();
      this.audio = audio;
      const resumed = audio.resume();
      // Handle rejection even while Chrome is presenting its microphone prompt.
      void resumed.catch(() => undefined);
      let admission = await sendMessage<VoiceTicket>({ type: "VOICE_TICKET" });
      const issuedAt = Date.now();
      if (this.closed) return;
      const stream = await this.requestMicrophone();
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

      if (Date.now() - issuedAt > 20_000) admission = await sendMessage<VoiceTicket>({ type: "VOICE_TICKET" });
      const { ticket } = admission;
      if (this.closed) return;
      const url = new URL("/api/extension/voice/socket", TUBITLE_SITE_URL);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      const socket = new WebSocket(url);
      this.socket = socket;
      socket.binaryType = "arraybuffer";
      socket.onopen = () => this.send({ ticket, video, language });
      socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
        try {
          this.receive(JSON.parse(typeof data === "string" ? data : new TextDecoder().decode(data)) as LiveMessage);
        } catch {
          this.fail("Gemini 语聊响应无法读取");
        }
      };
      socket.onerror = () => this.fail("Gemini 语聊连接失败");
      socket.onclose = () => this.fail(this.ready ? "Gemini 语聊已断开" : "语聊暂不可用，请稍后重试");
      this.timer = setTimeout(() => this.fail("Gemini 语聊连接超时"), 18_000);
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      this.fail(name === "NotAllowedError" || name === "SecurityError"
        ? "无法使用麦克风，请在插件设置中授权"
        : name === "NotFoundError" || name === "NotReadableError"
          ? "没有可用的麦克风"
          : error instanceof Error ? error.message : "Gemini 语聊连接失败");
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
    if (!this.capturing || !this.sentAudio || this.closed) return;
    this.sentAudio = false;
    this.speechFrames = 0;
    this.quietFrames = 0;
    this.send({ audioStreamEnd: true });
  }

  setLanguage(language: VoiceLanguage): void {
    this.interrupt();
    this.send({ language });
  }

  focusOn(sentence?: string): void {
    this.interrupt();
    this.send({ focus: sentence?.slice(0, 1600) ?? null });
  }

  interrupt(): void {
    this.discardAudio = this.responseActive;
    this.stopPlayback();
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    clearTimeout(this.captureTimer);
    this.stopPlayback();
    this.disconnectMicrophone();
    this.capture?.port.close();
    this.capture?.disconnect();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.socket?.close();
    void this.audio?.close().catch(() => undefined);
  }

  private fail(error: string): void {
    if (this.closed) return;
    this.close();
    this.events.disconnected(error);
  }

  private send(message: object): void {
    if (!this.closed && this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  async switchMicrophone(deviceId: string): Promise<void> {
    const audio = this.audio;
    const capture = this.capture;
    if (!audio || !capture || !this.capturing || this.closed) return;
    const next = await this.requestMicrophone(deviceId);
    if (this.closed) {
      next.getTracks().forEach((track) => track.stop());
      return;
    }
    let source: MediaStreamAudioSourceNode | undefined;
    try {
      if (!this.muted) source = audio.createMediaStreamSource(next);
    } catch (error) {
      next.getTracks().forEach((track) => track.stop());
      throw error;
    }
    this.finishSpeech();
    this.setInputLevel(0);
    const previous = this.stream;
    this.disconnectMicrophone();
    this.useMicrophone(next, !this.muted);
    previous?.getTracks().forEach((track) => track.stop());
    capture.port.postMessage("reset");
    if (source) {
      this.microphone = source;
      source.connect(capture);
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

  private useMicrophone(stream: MediaStream, enabled = false): void {
    this.stream = stream;
    const tracks = stream.getAudioTracks();
    for (const track of tracks) {
      track.enabled = enabled;
      track.addEventListener("ended", () => {
        if (this.stream === stream) this.fail("麦克风已断开");
      });
    }
    const track = tracks[0];
    const id = track?.getSettings?.().deviceId ?? "";
    const current = { id, label: track?.label ?? "" };
    const devices = navigator.mediaDevices.enumerateDevices?.();
    if (devices) {
      void devices.then((values) => {
        if (this.closed || this.stream !== stream) return;
        const microphones = values.filter(({ kind, deviceId }) => kind === "audioinput" && deviceId)
          .map(({ deviceId, label }) => ({ id: deviceId, label }));
        if (!microphones.some((entry) => entry.id === id)) microphones.unshift(current);
        this.events.microphones(microphones, id);
      }).catch(() => {
        if (!this.closed && this.stream === stream) this.events.microphones([current], id);
      });
    } else {
      this.events.microphones([current], id);
    }
  }

  private connectMicrophone(): void {
    if (!this.audio || !this.stream || !this.capture) throw new Error("Microphone graph unavailable");
    this.stream.getAudioTracks().forEach((track) => { track.enabled = true; });
    this.capture.port.postMessage("reset");
    this.microphone = this.audio.createMediaStreamSource(this.stream);
    this.microphone.connect(this.capture);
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
    const samples = new Int16Array(data);
    let energy = 0;
    for (const sample of samples) energy += sample * sample;
    const rms = Math.sqrt(energy / samples.length) / 32768;
    const audible = rms >= 0.006;
    this.setInputLevel(rms >= 0.001 ? Math.min(1, Math.ceil(rms * 60) / 10) : 0);
    if (this.socket?.readyState !== WebSocket.OPEN || this.socket.bufferedAmount > 128_000) return;
    this.send({ audio: btoa(String.fromCharCode(...new Uint8Array(data))) });
    this.sentAudio = true;
    if (audible) {
      this.speechFrames = Math.min(3, this.speechFrames + 1);
      this.quietFrames = 0;
    } else if (this.speechFrames && ++this.quietFrames >= 23) {
      // The worklet emits 40 ms frames. Give Gemini's own VAD about 920 ms
      // of silence first, then flush speech it may still be holding.
      if (this.speechFrames === 3) this.finishSpeech();
      else {
        this.speechFrames = 0;
        this.quietFrames = 0;
      }
    }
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
      this.setMuted(false);
      this.events.active(message.active.remainingMs);
    }
    if (message.ended) {
      const reasons: Record<VoiceEnd, string> = {
        LOGIN_REQUIRED: "请先登录 Tubitle 后使用语聊",
        PRO_REQUIRED: "AI 语聊仅限 Pro 会员",
        INSUFFICIENT_CREDITS: "积分不足，语聊已停止",
        VOICE_UNAVAILABLE: "语聊暂不可用，请稍后重试",
        VOICE_FAILED: "Gemini 语聊已断开",
        TIME_LIMIT: "本次语聊已达 15 分钟上限"
      };
      this.fail(reasons[message.ended] || "Gemini 语聊已断开");
      return;
    }
    const content = message.serverContent;
    if (!content || !this.capturing) return;
    if (content.interrupted) {
      this.stopPlayback();
      this.transcriptOpen.assistant = false;
    }
    if (content.modelTurn) this.responseActive = true;
    for (const [speaker, update] of [
      ["user", content.inputTranscription], ["assistant", content.outputTranscription]
    ] as const) {
      if (update?.text) this.events.transcript(speaker, update.text, !this.transcriptOpen[speaker]);
      if (update) this.transcriptOpen[speaker] = !update.finished;
    }
    if (!this.discardAudio && !content.interrupted) {
      for (const part of content.modelTurn?.parts ?? []) {
        if (part.inlineData?.data && part.inlineData.mimeType?.startsWith("audio/pcm")) this.play(part.inlineData.data);
      }
    }
    if (content.turnComplete || content.interrupted) {
      this.discardAudio = false;
      this.responseActive = false;
      if (content.turnComplete) this.transcriptOpen = { user: false, assistant: false };
    }
  }

  private play(encoded: string): void {
    const audio = this.audio;
    if (!audio) return;
    const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
    const length = Math.floor(bytes.length / 2);
    if (!length) return;
    const pcm = new DataView(bytes.buffer);
    const buffer = audio.createBuffer(1, length, 24_000);
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < length; index++) samples[index] = pcm.getInt16(index * 2, true) / 32768;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.destination);
    const start = Math.max(this.nextPlayback, audio.currentTime + 0.035);
    this.nextPlayback = start + buffer.duration;
    if (!this.playback.size) this.events.speaking(true);
    this.playback.add(source);
    source.onended = () => {
      source.disconnect();
      if (this.playback.delete(source) && !this.playback.size && !this.closed) this.events.speaking(false);
    };
    source.start(start);
  }

  private stopPlayback(): void {
    for (const source of this.playback) source.stop();
    this.playback.clear();
    this.nextPlayback = 0;
    if (!this.closed) this.events.speaking(false);
  }
}
