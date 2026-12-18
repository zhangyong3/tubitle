const targetRate = 16000;
const frameSize = 640;

class TubeTitleVoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Int16Array(frameSize);
    this.length = 0;
    this.weight = 0;
    this.sum = 0;
    this.port.onmessage = () => {
      this.length = 0;
      this.weight = 0;
      this.sum = 0;
    };
  }

  process(inputs) {
    const samples = inputs[0]?.[0];
    if (!samples) return true;
    for (const sample of samples) {
      // Average the input samples that overlap each 16 kHz output sample.
      // Integer weights preserve timing across worklet blocks and frame boundaries.
      let remaining = targetRate;
      while (remaining > 0) {
        const weight = Math.min(remaining, sampleRate - this.weight);
        this.sum += sample * weight;
        this.weight += weight;
        remaining -= weight;
        if (this.weight !== sampleRate) continue;
        const clipped = Math.max(-1, Math.min(1, this.sum / sampleRate));
        this.frame[this.length++] = clipped * (clipped < 0 ? 32768 : 32767);
        this.weight = 0;
        this.sum = 0;
        if (this.length === frameSize) {
          this.port.postMessage(this.frame.buffer, [this.frame.buffer]);
          this.frame = new Int16Array(frameSize);
          this.length = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor("tubetitle-voice-capture", TubeTitleVoiceCapture);
