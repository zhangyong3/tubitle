import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createClient } from '@libsql/client';
import { eq, sql } from 'drizzle-orm';

const directory = await mkdtemp(join(tmpdir(), 'tubitle-sqlite-concurrency-'));
const dbUrl = `file:${directory}/test.db`;

Object.assign(process.env, {
  DATABASE_PROVIDER: 'sqlite',
  DATABASE_URL: dbUrl,
  AUTH_SECRET: 'isolated-sqlite-concurrency-secret-not-a-real-credential',
  NODE_ENV: 'test',
  VITE_APP_URL: 'http://localhost:3000',
});

execFileSync(
  process.execPath,
  [
    'node_modules/drizzle-kit/bin.cjs',
    'push',
    '--dialect=sqlite',
    '--schema=./src/config/db/schema.sqlite.ts',
    `--url=${dbUrl}`,
    '--force',
  ],
  { stdio: 'pipe', env: process.env }
);

const { createDb } = await import('../src/core/db/create-db');
const { isSqliteBusyError, withSqliteBusyRetry } =
  await import('../src/core/db/sqlite-retry');
const { aiAllowance } = await import('../src/config/db/schema');

after(async () => {
  await rm(directory, { recursive: true, force: true });
});

function makeDb() {
  return createDb({
    database_provider: 'sqlite',
    database_url: dbUrl,
    db_singleton_enabled: 'false',
  });
}

test('local file SQLite applies busy_timeout=5000 and WAL before first query', async () => {
  const conn = makeDb();
  const timeoutRows = await conn.all(sql`PRAGMA busy_timeout`);
  const journalRows = await conn.all(sql`PRAGMA journal_mode`);

  const timeout = Object.values(timeoutRows[0] ?? {})[0];
  const journal = String(Object.values(journalRows[0] ?? {})[0]).toLowerCase();

  assert.equal(Number(timeout), 5000);
  assert.equal(journal, 'wal');
});

test('busy_timeout=5000 is preserved after client.transaction() opens a fresh handle', async () => {
  const conn = makeDb();
  await conn.transaction(async (tx: any) => {
    await tx.all(sql`SELECT 1`);
  });
  const timeoutRows = await conn.all(sql`PRAGMA busy_timeout`);
  const timeout = Object.values(timeoutRows[0] ?? {})[0];
  assert.equal(Number(timeout), 5000);
});

test('concurrent multi-connection batch writes succeed without SQLITE_BUSY', async () => {
  const connA = makeDb();
  const connB = makeDb();

  const key = 'concurrency-counter';
  await connA.insert(aiAllowance).values({ id: key, used: 0, reserved: 0 });

  const workers = 30;
  await Promise.all(
    Array.from({ length: workers }, (_, i) => {
      const conn = i % 2 === 0 ? connA : connB;
      return conn.batch([
        conn
          .select({ used: aiAllowance.used })
          .from(aiAllowance)
          .where(eq(aiAllowance.id, key)),
        conn
          .update(aiAllowance)
          .set({ used: sql`${aiAllowance.used} + 1` })
          .where(eq(aiAllowance.id, key)),
      ]);
    })
  );

  const [row] = await connA
    .select()
    .from(aiAllowance)
    .where(eq(aiAllowance.id, key));
  assert.equal(row.used, workers);
});

test('batch write waits cleanly while another connection holds BEGIN IMMEDIATE lock', async () => {
  const conn = makeDb();
  const key = 'lock-contention-key';
  await conn.insert(aiAllowance).values({ id: key, used: 0, reserved: 0 });

  // Raw second connection holds an exclusive write lock for 150ms.
  const rawBlocker = createClient({ url: dbUrl });
  const tx = await rawBlocker.transaction('write');
  await tx.execute({
    sql: 'UPDATE ai_allowance SET reserved = 1 WHERE id = ?',
    args: [key],
  });

  const releaseTimer = setTimeout(() => {
    void tx.commit().finally(() => rawBlocker.close());
  }, 150);

  try {
    await conn.batch([
      conn
        .select({ used: aiAllowance.used })
        .from(aiAllowance)
        .where(eq(aiAllowance.id, key)),
      conn
        .update(aiAllowance)
        .set({ used: sql`${aiAllowance.used} + 1` })
        .where(eq(aiAllowance.id, key)),
    ]);
  } finally {
    clearTimeout(releaseTimer);
  }

  const [row] = await conn
    .select()
    .from(aiAllowance)
    .where(eq(aiAllowance.id, key));
  assert.equal(row.used, 1);
  assert.equal(row.reserved, 1);
});

test('withSqliteBusyRetry retries wrapped SQLITE_BUSY errors, skips non-busy errors, and avoids nested multiplication', async () => {
  let busyAttempts = 0;
  const result = await withSqliteBusyRetry(
    async () => {
      busyAttempts++;
      if (busyAttempts < 3) {
        const inner = Object.assign(new Error('SQLITE_BUSY: database is locked'), {
          code: 'SQLITE_BUSY_SNAPSHOT',
        });
        throw new Error('Failed query', { cause: inner });
      }
      return 'ok';
    },
    { maxAttempts: 4, baseDelayMs: 5 }
  );
  assert.equal(result, 'ok');
  assert.equal(busyAttempts, 3);

  let constraintAttempts = 0;
  await assert.rejects(
    withSqliteBusyRetry(
      async () => {
        constraintAttempts++;
        throw Object.assign(new Error('NOT NULL constraint failed'), {
          code: 'SQLITE_CONSTRAINT_NOTNULL',
        });
      },
      { maxAttempts: 4, baseDelayMs: 5 }
    )
  );
  assert.equal(constraintAttempts, 1);
  assert.equal(
    isSqliteBusyError(Object.assign(new Error('x'), { code: 'SQLITE_BUSY' })),
    true
  );
  assert.equal(
    isSqliteBusyError(
      Object.assign(new Error('x'), { code: 'SQLITE_CONSTRAINT' })
    ),
    false
  );

  // Nested retry should not multiply attempts once inner exhausts.
  let nestedAttempts = 0;
  await assert.rejects(
    withSqliteBusyRetry(
      () =>
        withSqliteBusyRetry(
          async () => {
            nestedAttempts++;
            throw Object.assign(new Error('SQLITE_BUSY'), {
              code: 'SQLITE_BUSY',
            });
          },
          { maxAttempts: 3, baseDelayMs: 5 }
        ),
      { maxAttempts: 3, baseDelayMs: 5 }
    )
  );
  assert.equal(nestedAttempts, 3);
});
