export interface AdaptiveTranslateOptions {
  indexes: number[];
  translateOne: (index: number, signal: AbortSignal) => Promise<void>;
  onProgress?: (done: number, total: number) => void;
  signal: AbortSignal;
  initialConcurrency?: number;
  minConcurrency?: number;
  maxConcurrency?: number;
  maxRetries?: number;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
}

export function isRateLimitError(error: unknown): boolean {
  if (!error) return false;
  if (typeof error === "object" && "status" in error) {
    const status = (error as { status?: unknown }).status;
    if (status === 429 || status === 503) return true;
  }
  const message = error instanceof Error ? error.message : String(error);
  return /\b429\b|\b503\b|rate.?limit|too many requests|throttl|quota|限流|限速|频繁|繁忙/i.test(message);
}

function errorRetryAfterMs(error: unknown): number | undefined {
  if (!error || typeof error !== "object" || !("retryAfterMs" in error)) return undefined;
  const value = (error as { retryAfterMs?: unknown }).retryAfterMs;
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0 || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export async function translateMissingWithAdaptiveConcurrency({
  indexes,
  translateOne,
  onProgress,
  signal,
  initialConcurrency = 8,
  minConcurrency = 2,
  maxConcurrency = 12,
  maxRetries = 2,
  baseBackoffMs = 800,
  maxBackoffMs = 8_000,
}: AdaptiveTranslateOptions): Promise<boolean> {
  const total = indexes.length;
  if (total === 0) return !signal.aborted;

  const queue: Array<{ index: number; attempt: number }> = indexes.map((index) => ({ index, attempt: 0 }));
  let targetConcurrency = Math.max(minConcurrency, Math.min(maxConcurrency, initialConcurrency));
  let active = 0;
  let done = 0;
  let successStreak = 0;
  let rateLimitStreak = 0;
  let paceDelayMs = 0;
  let cooldownUntil = 0;

  onProgress?.(0, total);

  return new Promise<boolean>((resolve) => {
    let finished = false;
    const finish = (completed: boolean) => {
      if (finished) return;
      finished = true;
      signal.removeEventListener("abort", onAbort);
      resolve(completed);
    };
    const onAbort = () => finish(false);
    if (signal.aborted) {
      finish(false);
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });

    const pump = () => {
      if (finished) return;
      if (signal.aborted) {
        finish(false);
        return;
      }
      if (queue.length === 0 && active === 0) {
        finish(true);
        return;
      }
      while (active < targetConcurrency && queue.length > 0) {
        const task = queue.shift()!;
        active += 1;
        void (async () => {
          try {
            const waitMs = Math.max(cooldownUntil - Date.now(), paceDelayMs);
            if (waitMs > 0) await sleep(waitMs, signal);
            if (signal.aborted) return;

            await translateOne(task.index, signal);
            if (signal.aborted) return;

            rateLimitStreak = 0;
            successStreak += 1;
            if (successStreak >= 8) {
              successStreak = 0;
              if (targetConcurrency < maxConcurrency) targetConcurrency += 1;
              if (paceDelayMs > 0) paceDelayMs = Math.max(0, paceDelayMs - 50);
            }
            done += 1;
            onProgress?.(done, total);
          } catch (error) {
            if (signal.aborted) return;
            if (isRateLimitError(error)) {
              successStreak = 0;
              rateLimitStreak += 1;
              targetConcurrency = Math.max(minConcurrency, Math.floor(targetConcurrency / 2));
              paceDelayMs = Math.min(1000, paceDelayMs > 0 ? paceDelayMs * 2 : 150);
              const backoffMs = Math.min(
                maxBackoffMs,
                errorRetryAfterMs(error) ?? baseBackoffMs * 2 ** (rateLimitStreak - 1)
              );
              cooldownUntil = Math.max(cooldownUntil, Date.now() + backoffMs);
              if (task.attempt < maxRetries) {
                queue.unshift({ index: task.index, attempt: task.attempt + 1 });
                return;
              }
            }
            // Non-rate-limit failure or exhausted retries: count as processed so export does not stall.
            done += 1;
            onProgress?.(done, total);
          } finally {
            active -= 1;
            pump();
          }
        })();
      }
    };

    pump();
  });
}
