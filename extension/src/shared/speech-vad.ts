export interface SpeechGateOptions {
  /** Minimum RMS threshold (0..1) for quiet rooms. Default 0.012. */
  minRms?: number;
  /** Multiplier above the adaptive noise floor required to trigger speech. Default 2.6. */
  noiseMultiplier?: number;
  /** Consecutive speech frames (40 ms each) required to confirm onset. Default 3 (120 ms). */
  onsetFrames?: number;
  /** Silent frames (40 ms each) tolerated before ending an utterance. Default 35 (1400 ms). */
  hangoverFrames?: number;
  /** Pre-roll frames buffered before onset so word beginnings are not clipped. Default 6 (240 ms). */
  preRollFrames?: number;
}

export interface SpeechGateResult {
  /** Audio frames to transmit to the server (empty during gated silence). */
  framesToSend: ArrayBuffer[];
  /** True when the user just finished speaking after the hangover window. */
  speechEnded: boolean;
  /** True when speech onset was just confirmed (useful for barge-in). */
  speechStarted: boolean;
  /** Normalized input level (0..1) for UI metering. */
  level: number;
  /** Whether the gate is currently in an active speech state. */
  speaking: boolean;
}

/**
 * Computes frame RMS (0..1) and zero-crossing rate (0..1) for 16 kHz Int16 PCM.
 */
export function analyzePcmFrame(data: ArrayBuffer): { rms: number; zcr: number } {
  const samples = new Int16Array(data);
  if (!samples.length) return { rms: 0, zcr: 0 };
  let energy = 0;
  let crossings = 0;
  let prev = samples[0]!;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i]!;
    energy += s * s;
    if (i > 0 && ((s >= 0 && prev < 0) || (s < 0 && prev >= 0))) crossings++;
    prev = s;
  }
  const rms = Math.sqrt(energy / samples.length) / 32768;
  const zcr = samples.length > 1 ? crossings / (samples.length - 1) : 0;
  return { rms, zcr };
}

/**
 * Lightweight adaptive speech-gated VAD for 40 ms 16 kHz Int16 PCM frames.
 * - Tracks ambient noise floor so steady fan/AC noise does not trigger ASR billing.
 * - Requires multi-frame onset confirmation + voiced ZCR check to reject keyboard clicks.
 * - Buffers pre-roll frames during silence and only streams audio once speech starts.
 * - Tolerates 1.4 s thinking pauses by default so language learners are not cut off mid-sentence.
 */
export class SpeechGate {
  private readonly minRms: number;
  private readonly noiseMultiplier: number;
  private readonly onsetFrames: number;
  private readonly hangoverFrames: number;
  private readonly preRollFrames: number;

  private noiseFloor = 0.003;
  private speaking = false;
  private onsetCount = 0;
  private silenceCount = 0;
  private preRoll: ArrayBuffer[] = [];

  constructor(options: SpeechGateOptions = {}) {
    this.minRms = options.minRms ?? 0.011;
    this.noiseMultiplier = options.noiseMultiplier ?? 2.4;
    this.onsetFrames = options.onsetFrames ?? 3;
    this.hangoverFrames = options.hangoverFrames ?? 35;
    this.preRollFrames = options.preRollFrames ?? 6;
  }

  get active(): boolean {
    return this.speaking;
  }

  reset(): void {
    this.speaking = false;
    this.onsetCount = 0;
    this.silenceCount = 0;
    this.preRoll = [];
  }

  process(data: ArrayBuffer, assistantSpeaking = false, shortReply = false): SpeechGateResult {
    const { rms, zcr } = analyzePcmFrame(data);
    const level = rms >= 0.001 ? Math.min(1, Math.ceil(rms * 60) / 10) : 0;

    // Raise threshold significantly while AI audio plays so desktop speaker echo
    // and ambient room noise never trigger false barge-in interruptions.
    const baseThreshold = Math.max(this.minRms, this.noiseFloor * this.noiseMultiplier);
    const onsetThreshold = assistantSpeaking
      ? Math.max(0.032, baseThreshold * 2.4)
      : shortReply ? Math.max(0.008, baseThreshold * 0.8) : baseThreshold;
    const requiredOnsetFrames = assistantSpeaking
      ? this.onsetFrames + 2
      : shortReply ? Math.min(2, this.onsetFrames) : this.onsetFrames;
    const sustainThreshold = Math.max(this.minRms * 0.75, this.noiseFloor * 1.8);

    // Human speech at 16 kHz has ZCR typically below 0.45; broadband mechanical clicks spike higher.
    const speechLikeSpectrum = zcr <= 0.45;
    const isSpeechFrame = this.speaking
      ? rms >= sustainThreshold
      : rms >= onsetThreshold && speechLikeSpectrum;

    if (!this.speaking) {
      // Update noise floor adaptively during non-speech frames ONLY when the AI is
      // not speaking; otherwise desktop speaker echo inflates noiseFloor while the
      // AI talks and deafens the mic to normal user speech right afterward.
      if (!isSpeechFrame) {
        if (!assistantSpeaking) {
          const alpha = rms < this.noiseFloor ? 0.15 : 0.03;
          this.noiseFloor = Math.min(0.015, this.noiseFloor * (1 - alpha) + rms * alpha);
        }
        this.onsetCount = 0;
        this.pushPreRoll(data);
        return { framesToSend: [], speechEnded: false, speechStarted: false, level, speaking: false };
      }

      this.onsetCount++;
      this.pushPreRoll(data);
      if (this.onsetCount < requiredOnsetFrames) {
        return { framesToSend: [], speechEnded: false, speechStarted: false, level, speaking: false };
      }

      // Speech onset confirmed: flush buffered pre-roll frames so the first syllable is preserved.
      this.speaking = true;
      this.silenceCount = 0;
      const framesToSend = this.preRoll;
      this.preRoll = [];
      return { framesToSend, speechEnded: false, speechStarted: true, level, speaking: true };
    }

    // Currently speaking: stream every frame until hangover silence elapses.
    if (isSpeechFrame) {
      this.silenceCount = 0;
      return { framesToSend: [data], speechEnded: false, speechStarted: false, level, speaking: true };
    }

    this.silenceCount++;
    const silenceLimit = shortReply ? Math.min(20, this.hangoverFrames) : this.hangoverFrames;
    if (this.silenceCount >= silenceLimit) {
      this.speaking = false;
      this.onsetCount = 0;
      this.silenceCount = 0;
      this.preRoll = [];
      return { framesToSend: [], speechEnded: true, speechStarted: false, level, speaking: false };
    }

    return { framesToSend: [data], speechEnded: false, speechStarted: false, level, speaking: true };
  }

  private pushPreRoll(data: ArrayBuffer): void {
    this.preRoll.push(data);
    const maxBuffer = this.preRollFrames + this.onsetFrames;
    if (this.preRoll.length > maxBuffer) {
      this.preRoll.shift();
    }
  }
}
