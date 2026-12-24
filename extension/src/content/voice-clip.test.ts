import { afterEach, expect, it, vi } from "vitest";
import { playVoiceClip } from "./voice-clip";

class TestPlayer extends EventTarget {
  currentTime = 0;
  playbackRate = 1.25;
  duration = 100;
  paused = true;
  seeking = false;
  ended = false;
  readyState = 4;

  async play() {
    this.paused = false;
    this.dispatchEvent(new Event("playing"));
  }

  pause() {
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
  }
}

afterEach(() => vi.useRealTimers());

it("reports playback, buffering and completion without playing past the requested end", () => {
  vi.useFakeTimers();
  const player = new TestPlayer();
  const report = vi.fn();
  playVoiceClip(player as unknown as HTMLVideoElement, 1000, 3500, () => true, report);
  expect(player.currentTime).toBe(1);
  expect(player.playbackRate).toBe(1);
  player.dispatchEvent(new Event("waiting"));
  player.dispatchEvent(new Event("playing"));
  player.currentTime = 3.5;
  player.dispatchEvent(new Event("timeupdate"));
  expect(report.mock.calls.map(([status]) => status)).toEqual(["playing", "waiting", "playing", "completed"]);
  expect(player.paused).toBe(true);
  expect(player.playbackRate).toBe(1.25);
});

it("treats a seek during the replay as a skip", () => {
  vi.useFakeTimers();
  const player = new TestPlayer();
  const report = vi.fn();
  playVoiceClip(player as unknown as HTMLVideoElement, 1000, 3500, () => true, report);
  player.seeking = true;
  player.dispatchEvent(new Event("seeking"));
  expect(report.mock.calls.map(([status]) => status)).toEqual(["playing", "skipped"]);
  expect(player.paused).toBe(true);
});
