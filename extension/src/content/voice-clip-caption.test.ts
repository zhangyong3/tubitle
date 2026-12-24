import { expect, it, vi } from "vitest";
import { CaptionAutoPause } from "./auto-pause";

for (const enabled of [true, false]) {
  it(`tracks the replayed sentence without auto-pausing (auto-pause: ${enabled})`, () => {
    const captions = [
      { id: "old", text: "I'm going to pretend", startMs: 1000, endMs: 3000 },
      { id: "target", text: "This will come in handy.", startMs: 26000, endMs: 29000 },
      { id: "next", text: "For example.", startMs: 29000, endMs: 31000 }
    ];
    const player = { currentTime: 2, paused: false, pause: vi.fn() };
    const autoPause = new CaptionAutoPause();
    autoPause.enabled = enabled;
    expect(autoPause.update(player, captions)).toBe(0);
    player.currentTime = 26.3;
    expect(autoPause.update(player, captions, true)).toBe(1);
    player.currentTime = 29.05;
    expect(autoPause.update(player, captions, true)).toBe(2);
    expect(player.pause).not.toHaveBeenCalled();
    player.currentTime = 29.15;
    autoPause.update(player, captions);
    player.currentTime = 31.1;
    autoPause.update(player, captions);
    expect(player.pause).toHaveBeenCalledTimes(enabled ? 1 : 0);
  });
}
