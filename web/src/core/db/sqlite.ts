import { createClient, type Client, type TransactionMode } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';

import { isSqliteBusyError, withSqliteBusyRetry } from './sqlite-retry';
import type { DbConfig } from './types';

const isCloudflareWorker =
  typeof globalThis !== 'undefined' && 'Cloudflare' in globalThis;

// SQLite/libsql singleton
let sqliteDbInstance: ReturnType<typeof drizzle> | null = null;
const walConfiguredUrls = new Set<string>();

const LOCAL_SQLITE_BUSY_TIMEOUT_MS = 5000;

function isLocalFileSqlite(databaseUrl: string): boolean {
  return databaseUrl.startsWith('file:');
}

function isInMemorySqlite(databaseUrl: string): boolean {
  return databaseUrl === 'file::memory:' || databaseUrl.includes('mode=memory');
}

/**
 * Harden local file-backed SQLite clients against SQLITE_BUSY under concurrent
 * access (e.g. web server + voice WebSocket + background worker sharing local.db):
 *
 * 1. Awaits `PRAGMA busy_timeout = 5000` BEFORE the first query runs (and again
 *    after `transaction()`, since @libsql/client opens a fresh handle after a
 *    transaction).
 * 2. Enables persistent WAL mode (`journal_mode = WAL`, `synchronous = NORMAL`)
 *    once per process per database file so readers never block writers.
 * 3. Upgrades default/'deferred' `batch()` calls to `'write'` (`BEGIN IMMEDIATE`).
 *    Drizzle's libsql driver omits `mode`, defaulting to `BEGIN DEFERRED`, where
 *    SQLite ignores `busy_timeout` and aborts immediately with SQLITE_BUSY on
 *    read->write lock upgrades.
 * 4. Retries transient SQLITE_BUSY / SQLITE_LOCKED errors with jittered backoff
 *    and recycles the underlying @libsql/client handle on SQLITE_BUSY to avoid
 *    libsql's leaked-statement bug ("cannot commit transaction - SQL statements
 *    in progress") on subsequent batches.
 */
function wrapLocalSqliteClient(
  createRawClient: () => Client,
  databaseUrl: string
): Client {
  if (!isLocalFileSqlite(databaseUrl)) return createRawClient();

  const canRecycle = !isInMemorySqlite(databaseUrl);
  let currentClient = createRawClient();
  let pragmasClient: Client | null = null;
  let pragmasReady: Promise<void> | null = null;
  let closed = false;

  const recycleClient = (failedClient: Client) => {
    if (!canRecycle || closed || currentClient !== failedClient) return;
    currentClient = createRawClient();
    pragmasReady = null;
    pragmasClient = null;
    try {
      failedClient.close();
    } catch {
      /* ignore close errors on a poisoned handle */
    }
  };

  const ensurePragmas = (client: Client): Promise<void> => {
    if (!pragmasReady || pragmasClient !== client) {
      pragmasClient = client;
      const setup = (async () => {
        await client.execute(
          `PRAGMA busy_timeout = ${LOCAL_SQLITE_BUSY_TIMEOUT_MS}`
        );
        if (canRecycle && !walConfiguredUrls.has(databaseUrl)) {
          walConfiguredUrls.add(databaseUrl);
          try {
            await client.execute('PRAGMA journal_mode = WAL');
            await client.execute('PRAGMA synchronous = NORMAL');
          } catch {
            // Allow retry on a future connection if WAL setup couldn't run yet.
            walConfiguredUrls.delete(databaseUrl);
          }
        }
      })().catch((error) => {
        if (pragmasReady === setup) {
          pragmasReady = null;
          pragmasClient = null;
        }
        throw error;
      });
      pragmasReady = setup;
    }
    return pragmasReady;
  };

  const runWithRecovery = <T>(
    op: (client: Client) => Promise<T>,
    options?: { resetPragmasAfter?: boolean }
  ): Promise<T> =>
    withSqliteBusyRetry(async () => {
      if (closed) {
        return op(currentClient);
      }
      const activeClient = currentClient;
      await ensurePragmas(activeClient);
      try {
        return await op(activeClient);
      } catch (error) {
        if (isSqliteBusyError(error)) {
          recycleClient(activeClient);
        }
        throw error;
      } finally {
        if (options?.resetPragmasAfter && currentClient === activeClient) {
          pragmasReady = null;
          pragmasClient = null;
        }
      }
    });

  return new Proxy({} as Client, {
    get(_target, prop) {
      if (prop === 'execute') {
        return (...args: Parameters<Client['execute']>) =>
          runWithRecovery((client) => client.execute(...args));
      }
      if (prop === 'batch') {
        return (
          stmts: Parameters<Client['batch']>[0],
          mode?: TransactionMode
        ) => {
          const effectiveMode: TransactionMode =
            !mode || mode === 'deferred' ? 'write' : mode;
          return runWithRecovery((client) =>
            client.batch(stmts, effectiveMode)
          );
        };
      }
      if (prop === 'migrate') {
        return (...args: Parameters<Client['migrate']>) =>
          runWithRecovery((client) => client.migrate(...args));
      }
      if (prop === 'executeMultiple') {
        return (...args: Parameters<Client['executeMultiple']>) =>
          runWithRecovery((client) => client.executeMultiple(...args));
      }
      if (prop === 'transaction') {
        return (mode?: TransactionMode) =>
          runWithRecovery(
            (client) => client.transaction(mode ?? 'write'),
            { resetPragmasAfter: true }
          );
      }
      if (prop === 'close') {
        return () => {
          closed = true;
          pragmasReady = null;
          pragmasClient = null;
          return currentClient.close();
        };
      }
      if (prop === 'closed') {
        return closed || currentClient.closed;
      }

      const value = Reflect.get(currentClient, prop, currentClient);
      return typeof value === 'function' ? value.bind(currentClient) : value;
    },
  });
}

export function createSqliteDb(config: DbConfig) {
  const databaseUrl = config.database_url;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set');
  }

  const options: Record<string, string> = {};
  if (config.database_auth_token) {
    options.authToken = config.database_auth_token;
  }

  const createRawClient = () =>
    createClient({
      url: databaseUrl,
      ...options,
    });

  // In Cloudflare Workers, create new connection each time
  if (isCloudflareWorker) {
    const client = createRawClient();
    return drizzle({ client });
  }

  // Singleton mode: reuse existing instance
  if (config.db_singleton_enabled === 'true') {
    if (sqliteDbInstance) return sqliteDbInstance;

    const client = wrapLocalSqliteClient(createRawClient, databaseUrl);
    sqliteDbInstance = drizzle({ client });
    return sqliteDbInstance;
  }

  // Non-singleton mode: create new connection each time
  const client = wrapLocalSqliteClient(createRawClient, databaseUrl);
  return drizzle({ client });
}
