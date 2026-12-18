import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it } from "vitest";

const worklet = readFileSync(new URL("../public/voice-capture.js", import.meta.url), "utf8");
it.each([16_000, 44_100, 48_000])("sends 40 ms of 16 kHz PCM from a %s Hz Chrome audio graph", (sampleRate) => {
  const frames = [];
  let create;
  runInNewContext(worklet, {
    sampleRate,
    AudioWorkletProcessor: class {
      port = { postMessage: (buffer) => frames.push(buffer) };
    },
    registerProcessor: (_name, Processor) => {
      create = () => new Processor();
    }
  });
  const processor = create();
  const block = new Float32Array(128).fill(0.25);
  for (let i = 0; i < Math.ceil(sampleRate * 0.08 / block.length); i++) processor.process([[block]]);
  expect(frames).toHaveLength(2);
  const samples = new Int16Array(frames[0]);
  expect(samples.length).toBe(640);
  expect(samples.every((sample) => sample === 8191)).toBe(true);
});
