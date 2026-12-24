import { describe, expect, it } from "vitest";
import { SpeechGate } from "./speech-vad";

function toneFrame(amplitude: number, freqHz = 250): ArrayBuffer {
  const samples = new Int16Array(640);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = Math.round(Math.sin((2 * Math.PI * freqHz * i) / 16000) * amplitude);
  }
  return samples.buffer;
}

function silenceFrame(): ArrayBuffer {
  return new Int16Array(640).buffer;
}

describe("SpeechGate", () => {
  it("gates pure silence and single-frame clicks without sending audio", () => {
    const gate = new SpeechGate();
    for (let i = 0; i < 20; i++) {
      const res = gate.process(silenceFrame());
      expect(res.framesToSend).toHaveLength(0);
      expect(res.speechStarted).toBe(false);
      expect(res.speechEnded).toBe(false);
    }
    // Single-frame mechanical click should not open the gate
    expect(gate.process(toneFrame(4000, 250)).framesToSend).toHaveLength(0);
    expect(gate.process(silenceFrame()).framesToSend).toHaveLength(0);
    expect(gate.active).toBe(false);
  });

  it("flushes pre-roll on confirmed speech onset and tolerates thinking pauses up to 1.4s", () => {
    const gate = new SpeechGate();
    // 4 frames of pre-roll silence
    for (let i = 0; i < 4; i++) gate.process(silenceFrame());

    // 2 onset frames (not yet confirmed)
    expect(gate.process(toneFrame(2500)).framesToSend).toHaveLength(0);
    expect(gate.process(toneFrame(2500)).framesToSend).toHaveLength(0);

    // 3rd onset frame confirms speech and flushes pre-roll + onset frames
    const started = gate.process(toneFrame(2500));
    expect(started.speechStarted).toBe(true);
    expect(started.framesToSend.length).toBeGreaterThanOrEqual(4);

    // 34 frames of thinking pause (1360 ms) should NOT end speech
    for (let i = 0; i < 34; i++) {
      const pause = gate.process(silenceFrame());
      expect(pause.speechEnded).toBe(false);
      expect(pause.speaking).toBe(true);
    }

    // 35th frame (1400 ms) ends speech and closes the gate
    const ended = gate.process(silenceFrame());
    expect(ended.speechEnded).toBe(true);
    expect(ended.speaking).toBe(false);

    // Subsequent silence is gated again (saves ASR cost)
    expect(gate.process(silenceFrame()).framesToSend).toHaveLength(0);
  });

  it("adapts to steady ambient fan noise and does not false-trigger", () => {
    const gate = new SpeechGate();
    // Steady low-level fan noise (rms ~ 0.015)
    for (let i = 0; i < 40; i++) {
      gate.process(toneFrame(500, 120));
    }
    expect(gate.active).toBe(false);
  });

  it("does not let AI speaker echo inflate noiseFloor and deafen user speech right after AI finishes", () => {
    const gate = new SpeechGate();
    // Simulate 8 seconds (200 frames) of AI speaker echo (rms ~ 0.028) while AI is speaking
    for (let i = 0; i < 200; i++) {
      const res = gate.process(toneFrame(1300, 300), true);
      expect(res.framesToSend).toHaveLength(0);
    }
    // AI stops speaking; user speaks normally ("Go on", rms ~ 0.025)
    gate.process(toneFrame(1150, 250), false);
    gate.process(toneFrame(1150, 250), false);
    const onset = gate.process(toneFrame(1150, 250), false);
    expect(onset.speechStarted).toBe(true);
    expect(onset.framesToSend.length).toBeGreaterThanOrEqual(3);
  });
});

it("accepts a brief answer after a question while keeping the echo guard during playback", () => {
  const gate = new SpeechGate();
  const speech = () => toneFrame(1200);
  for (let i = 0; i < 6; i++) {
    expect(gate.process(speech(), true, true).speechStarted).toBe(false);
  }
  expect(gate.process(speech(), false, true).speechStarted).toBe(false);
  expect(gate.process(speech(), false, true).speechStarted).toBe(true);
  for (let i = 0; i < 19; i++) expect(gate.process(silenceFrame(), false, true).speechEnded).toBe(false);
  expect(gate.process(silenceFrame(), false, true).speechEnded).toBe(true);
});
