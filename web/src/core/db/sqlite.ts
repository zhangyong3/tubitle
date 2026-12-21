import { createClient, type Client, type TransactionMode } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';

import { withSqliteBusyRetry } from './sqlite-retry';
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
 * 4. Retries transient SQLITE_BUSY / SQLITE_LOCKED errors with jittered backoff.
 */
function wrapLocalSqliteClient(client: Client, databaseUrl: string): Client {
  if (!isLocalFileSqlite(databaseUrl)) return client;

  const rawExecute = client.execute.bind(client);
  const rawBatch = client.batch.bind(client);
  const rawMigrate = client.migrate.bind(client);
  const rawTransaction = client.transaction.bind(client);
  const rawExecuteMultiple = client.executeMultiple.bind(client);
  const rawClose = client.close.bind(client);

  let pragmasReady: Promise<void> | null = null;

  const ensurePragmas = (): Promise<void> => {
    if (!pragmasReady) {
      pragmasReady = (async () => {
        await rawExecute(`PRAGMA busy_timeout = ${LOCAL_SQLITE_BUSY_TIMEOUT_MS}`);
        if (
          !isInMemorySqlite(databaseUrl) &&
          !walConfiguredUrls.has(databaseUrl)
        ) {
          walConfiguredUrls.add(databaseUrl);
          try {
            await withSqliteBusyRetry(() =>
              rawExecute('PRAGMA journal_mode = WAL')
            );
            await withSqliteBusyRetry(() =>
              rawExecute('PRAGMA synchronous = NORMAL')
            );
          } catch {
            // Allow retry on a future connection if WAL setup couldn't run yet.
            walConfiguredUrls.delete(databaseUrl);
          }
        }
      })().catch((error) => {
        pragmasReady = null;
        throw error;
      });
    }
    return pragmasReady;
  };

  return new Proxy(client, {
    get(target, prop) {
      if (prop === 'execute') {
        return async (...args: Parameters<Client['execute']>) => {
          await ensurePragmas();
          return withSqliteBusyRetry(() => rawExecute(...args));
        };
      }
      if (prop === 'batch') {
        return async (
          stmts: Parameters<Client['batch']>[0],
          mode?: TransactionMode
        ) => {
          await ensurePragmas();
          const effectiveMode: TransactionMode =
            !mode || mode === 'deferred' ? 'write' : mode;
          return withSqliteBusyRetry(() => rawBatch(stmts, effectiveMode));
        };
      }
      if (prop === 'migrate') {
        return async (...args: Parameters<Client['migrate']>) => {
          await ensurePragmas();
          return withSqliteBusyRetry(() => rawMigrate(...args));
        };
      }
      if (prop === 'executeMultiple') {
        return async (...args: Parameters<Client['executeMultiple']>) => {
          await ensurePragmas();
          return withSqliteBusyRetry(() => rawExecuteMultiple(...args));
        };
      }
      if (prop === 'transaction') {
        return async (mode?: TransactionMode) => {
          await ensurePragmas();
          try {
            return await withSqliteBusyRetry(() =>
              rawTransaction(mode ?? 'write')
            );
          } finally {
            // @libsql/client resets its internal DB handle on transaction(),
            // so the next statement opens a new connection needing busy_timeout.
            pragmasReady = null;
          }
        };
      }
      if (prop === 'close') {
        return () => {
          pragmasReady = null;
          return rawClose();
        };
      }

      const value = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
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

  // In Cloudflare Workers, create new connection each time
  if (isCloudflareWorker) {
    const client = createClient({
      url: databaseUrl,
      ...options,
    });
    return drizzle({ client });
  }

  // Singleton mode: reuse existing instance
  if (config.db_singleton_enabled === 'true') {
    if (sqliteDbInstance) return sqliteDbInstance;

    const client = wrapLocalSqliteClient(
      createClient({
        url: databaseUrl,
        ...options,
      }),
      databaseUrl
    );
    sqliteDbInstance = drizzle({ client });
    return sqliteDbInstance;
  }

  // Non-singleton mode: create new connection each time
  const client = wrapLocalSqliteClient(
    createClient({
      url: databaseUrl,
      ...options,
    }),
    databaseUrl
  );
  return drizzle({ client });
}
