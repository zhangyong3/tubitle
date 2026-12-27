export class VoiceRecording {
  private readonly destination: MediaStreamAudioDestinationNode;
  private readonly recorder: MediaRecorder;
  private readonly complete: Promise<Blob | undefined>;
  private finishTimeout?: ReturnType<typeof setTimeout>;
  private settle!: (blob?: Blob) => void;
  private finished = false;

  constructor(audio: AudioContext) {
    this.destination = audio.createMediaStreamDestination();
    const mimeType = "audio/webm;codecs=opus";
    try {
      this.recorder = new MediaRecorder(this.destination.stream, { mimeType, audioBitsPerSecond: 64_000 });
      this.complete = new Promise((resolve) => { this.settle = resolve; });
      const chunks: Blob[] = [];
      this.recorder.addEventListener("dataavailable", (event) => {
        if (event.data.size) chunks.push(event.data);
      });
      this.recorder.addEventListener("stop", () => this.finish(
        chunks.length ? new Blob(chunks, { type: this.recorder.mimeType }) : undefined
      ));
      this.recorder.addEventListener("error", () => this.finish());
      this.recorder.start(1000);
    } catch (error) {
      this.destination.stream.getTracks().forEach((track) => track.stop());
      throw error;
    }
  }

  add(source: AudioNode): void {
    if (!this.finished) source.connect(this.destination);
  }

  pause(): void {
    if (this.finished) return;
    try {
      if (this.recorder.state === "recording") this.recorder.pause();
    } catch {
      /* ignore */
    }
  }

  resume(): void {
    if (this.finished) return;
    try {
      if (this.recorder.state === "paused") this.recorder.resume();
    } catch {
      /* ignore */
    }
  }

  stop(): Promise<Blob | undefined> {
    if (!this.finished && this.finishTimeout === undefined) {
      this.finishTimeout = setTimeout(() => this.finish(), 3000);
      try {
        if (this.recorder.state !== "inactive") this.recorder.stop();
      } catch {
        this.finish();
      }
    }
    return this.complete;
  }

  private finish(blob?: Blob): void {
    if (this.finished) return;
    this.finished = true;
    clearTimeout(this.finishTimeout);
    this.destination.stream.getTracks().forEach((track) => track.stop());
    this.settle(blob);
  }
}
