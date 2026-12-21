const SQLITE_BUSY_CODE_RE = /^SQLITE_(?:BUSY|LOCKED)(?:_[A-Z_]+)?$/;
const SQLITE_BUSY_MSG_RE =
  /\bSQLITE_(?:BUSY|LOCKED)\b|database is locked|database table is locked/i;

// Track busy errors that already exhausted retries in an inner layer (e.g. the
// local SQLite client wrapper) so outer wrappers (e.g. atomic()) do not
// multiply retry attempts.
const exhaustedBusyErrors = new WeakSet<object>();

export function sqliteErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current; depth++) {
    if (typeof current === 'object') {
      const code = (current as { code?: unknown }).code;
      if (typeof code === 'string' && /^SQLITE_[A-Z_]+$/.test(code)) {
        return code;
      }
      current = (current as { cause?: unknown }).cause;
    } else {
      break;
    }
  }
  return undefined;
}

export function isSqliteBusyError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current; depth++) {
    if (typeof current === 'object') {
      const code = (current as { code?: unknown }).code;
      if (typeof code === 'string' && SQLITE_BUSY_CODE_RE.test(code)) {
        return true;
      }
      const message = (current as { message?: unknown }).message;
      if (typeof message === 'string' && SQLITE_BUSY_MSG_RE.test(message)) {
        return true;
      }
      current = (current as { cause?: unknown }).cause;
    } else if (typeof current === 'string' && SQLITE_BUSY_MSG_RE.test(current)) {
      return true;
    } else {
      break;
    }
  }
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withSqliteBusyRetry<T>(
  fn: () => Promise<T>,
  options?: { maxAttempts?: number; baseDelayMs?: number }
): Promise<T> {
  const maxAttempts = Math.max(1, options?.maxAttempts ?? 6);
  const baseDelayMs = Math.max(5, options?.baseDelayMs ?? 25);

  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      const alreadyExhausted =
        typeof error === 'object' &&
        error !== null &&
        exhaustedBusyErrors.has(error);
      if (alreadyExhausted || !isSqliteBusyError(error)) {
        throw error;
      }
      if (attempt >= maxAttempts) {
        if (typeof error === 'object' && error !== null) {
          exhaustedBusyErrors.add(error);
        }
        throw error;
      }
      const jitter = 0.75 + Math.random() * 0.5;
      const delayMs = Math.round(baseDelayMs * 2 ** (attempt - 1) * jitter);
      await sleep(delayMs);
    }
  }
}
