import { describe, expect, it } from "vitest";
import { isRateLimitError, translateMissingWithAdaptiveConcurrency } from "./pdf-background-translate";

describe("pdf background adaptive translation", () => {
  it("recognizes HTTP 429/503 and rate-limit error messages", () => {
    expect(isRateLimitError(Object.assign(new Error("limit"), { status: 429 }))).toBe(true);
    expect(isRateLimitError(new Error("Too Many Requests"))).toBe(true);
    expect(isRateLimitError(new Error("服务触发限流，请稍后再试"))).toBe(true);
    expect(isRateLimitError(new Error("network offline"))).toBe(false);
  });

  it("ramps up concurrency on clean runs and backs off + retries when rate-limited", async () => {
    const controller = new AbortController();
    let active = 0;
    let maxObserved = 0;
    const attempts = new Map<number, number>();
    const results: number[] = [];

    const completed = await translateMissingWithAdaptiveConcurrency({
      indexes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
      initialConcurrency: 6,
      minConcurrency: 2,
      maxConcurrency: 8,
      baseBackoffMs: 10,
      maxBackoffMs: 30,
      signal: controller.signal,
      translateOne: async (index) => {
        active += 1;
        maxObserved = Math.max(maxObserved, active);
        const count = (attempts.get(index) ?? 0) + 1;
        attempts.set(index, count);
        await new Promise((r) => setTimeout(r, 5));
        active -= 1;
        if (index === 2 && count === 1) {
          throw Object.assign(new Error("HTTP 429 Too Many Requests"), { status: 429 });
        }
        results.push(index);
      },
    });

    expect(completed).toBe(true);
    expect(maxObserved).toBeGreaterThanOrEqual(4);
    expect(attempts.get(2)).toBe(2);
    expect(results.sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});
