import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { and, eq, sql } from 'drizzle-orm';

// Isolated database; no application modules load before the env is set.
// Default: a temp SQLite file (the batch path). ATOMIC_D1=1 runs the same
// scenarios on Cloudflare's local D1 (workerd, via wrangler) — the real D1
// batch and error semantics. ATOMIC_PG_URL (a Postgres server URL) uses a
// throwaway database for the transaction path — run via `pnpm test:atomic:pg`,
// which maps the schema to schema.postgres.ts.
const directory = await mkdtemp(join(tmpdir(), 'shipany-atomic-test-'));
const pgServer = process.env.ATOMIC_PG_URL;
const useD1 = process.env.ATOMIC_D1 === '1';
const pgDatabase = `shipany_atomic_${process.pid}`;
const psql = (sql: string) =>
  execFileSync('psql', [pgServer!, '-Atc', sql], { stdio: 'pipe' });
if (pgServer) {
  psql(`create database ${pgDatabase}`);
  const url = new URL(pgServer);
  url.pathname = `/${pgDatabase}`;
  Object.assign(process.env, {
    DATABASE_PROVIDER: 'postgresql',
    DATABASE_URL: url.toString(),
  });
} else {
  Object.assign(process.env, {
    DATABASE_PROVIDER: 'sqlite',
    DATABASE_URL: `file:${directory}/test.db`,
  });
}
Object.assign(process.env, {
  AUTH_SECRET: 'isolated-atomic-test-secret-not-a-real-credential',
  NODE_ENV: 'test',
  VITE_APP_URL: 'http://localhost:3000',
});
execFileSync(
  process.execPath,
  [
    'node_modules/drizzle-kit/bin.cjs',
    'push',
    `--dialect=${pgServer ? 'postgresql' : 'sqlite'}`,
    `--schema=./src/config/db/schema.${pgServer ? 'postgres' : 'sqlite'}.ts`,
    `--url=${process.env.DATABASE_URL}`,
    '--force',
  ],
  { stdio: 'pipe', env: process.env }
);

let disposeD1: (() => Promise<void>) | undefined;
if (useD1) {
  // Copy the pushed SQLite schema into a throwaway local D1, then point the
  // app's D1 driver at it the way src/server.ts does on Workers.
  const { createClient } = await import('@libsql/client');
  const sqlite = createClient({ url: process.env.DATABASE_URL! });
  const ddl = (
    await sqlite.execute(
      "select sql from sqlite_master where sql is not null and name not like 'sqlite_%' and name not like '__drizzle%' order by type = 'index'"
    )
  ).rows.map((r) => String(r.sql));
  sqlite.close();
  const { getPlatformProxy } = await import('wrangler');
  const proxy = await getPlatformProxy<{ DB: any }>({
    configPath: 'wrangler.jsonc',
    persist: { path: join(directory, 'd1') },
  });
  for (const statement of ddl) await proxy.env.DB.prepare(statement).run();
  (globalThis as any).__CF_ENV__ = proxy.env;
  process.env.DATABASE_PROVIDER = 'd1';
  disposeD1 = proxy.dispose;
}
const { db } = await import('../src/core/db');
const { atomic, AtomicGuardError, guard, setAtomicModeForTests } =
  await import('../src/core/db/atomic');
const schema = await import('@/config/db/schema');
const { settleCheckoutOrder, handleSubscriptionRenewal } =
  await import('../src/modules/payment/service');
const { consume, revoke, getBalance } =
  await import('../src/modules/credits/service');
const { createTask } = await import('../src/modules/ai-tasks/service');
const { redeemInviteCode } =
  await import('../src/modules/invite-codes/service');
const {
  assignPermissionsToRole,
  createPermission,
  createRole,
  getRolePermissions,
} = await import('../src/modules/rbac/service');
const { getDbConfigs, replaceCustomConfigs, saveConfigs } =
  await import('../src/modules/config/service');

// Concurrency scenarios need the backend's real locking: SQLite runs the batch
// path (as D1 does), Postgres the transaction path.
const MODES = [pgServer ? 'transaction' : 'batch'] as const;
let seq = 0;
const id = (p: string) => `${p}-${++seq}`;

before(async () => {
  // One row per insert: D1 caps bound parameters at 100 per statement.
  for (let i = 0; i < 40; i++)
    await db()
      .insert(schema.user)
      .values({ id: `u${i}`, name: `U${i}`, email: `u${i}@example.test` });
});
after(async () => {
  setAtomicModeForTests(undefined);
  await disposeD1?.();
  await rm(directory, { recursive: true, force: true });
  if (pgServer) {
    await (
      await import('../src/core/db')
    ).closeDb({
      database_provider: 'postgresql',
      database_url: process.env.DATABASE_URL!,
    } as any);
    psql(`drop database if exists ${pgDatabase} with (force)`);
  }
});

async function grantCredits(userId: string, credits: number) {
  await db()
    .insert(schema.credit)
    .values({
      id: id('c'),
      userId,
      transactionNo: id('t'),
      transactionType: 'grant',
      transactionScene: 'gift',
      credits,
      remainingCredits: credits,
      status: 'active',
    });
}
async function createdOrder(userId: string, creditsAmount = 100) {
  const orderNo = id('ORD');
  await db()
    .insert(schema.order)
    .values({
      id: orderNo,
      orderNo,
      userId,
      status: 'created',
      amount: 500,
      currency: 'usd',
      paymentProvider: 'stripe',
      paymentSessionId: orderNo,
      checkoutInfo: '{}',
      paymentType: 'one-time',
      creditsAmount,
    });
  const [row] = await db()
    .select()
    .from(schema.order)
    .where(eq(schema.order.orderNo, orderNo));
  return row;
}
const paid = (orderNo: string) => ({
  paymentStatus: 'paid',
  paymentInfo: { amount: 500, transactionId: `T-${orderNo}` },
  paymentResult: { id: orderNo },
});
const grantsFor = (orderNo: string) =>
  db()
    .select()
    .from(schema.credit)
    .where(
      and(
        eq(schema.credit.orderNo, orderNo),
        eq(schema.credit.transactionType, 'grant')
      )
    );

let user = 0;
for (const mode of MODES) {
  test(`[${mode}] a failing statement rolls back every earlier one`, async () => {
    setAtomicModeForTests(mode);
    const u = `u${user++}`;
    const order = await createdOrder(u);
    const dupId = id('c');
    await grantCredits(u, 1);
    await db()
      .insert(schema.credit)
      .values({
        id: dupId,
        userId: u,
        transactionNo: id('t'),
        transactionType: 'grant',
        transactionScene: 'gift',
        credits: 1,
        remainingCredits: 1,
        status: 'active',
      });
    await assert.rejects(
      atomic((q) => [
        q
          .update(schema.order)
          .set({ status: 'paid' })
          .where(eq(schema.order.id, order.id)),
        q
          .insert(schema.credit)
          .values({
            id: dupId,
            userId: u,
            transactionNo: id('t'),
            transactionType: 'grant',
            transactionScene: 'gift',
            credits: 1,
            remainingCredits: 1,
            status: 'active',
          }),
      ])
    );
    const [row] = await db()
      .select()
      .from(schema.order)
      .where(eq(schema.order.id, order.id));
    assert.equal(
      row.status,
      'created',
      'the update before the failure was rolled back'
    );
  });

  test(`[${mode}] a failing guard aborts with AtomicGuardError and writes nothing`, async () => {
    setAtomicModeForTests(mode);
    const u = `u${user++}`;
    const order = await createdOrder(u);
    await assert.rejects(
      atomic((q) => [
        q
          .update(schema.order)
          .set({ description: 'touched' })
          .where(eq(schema.order.id, order.id)),
        guard({
          table: schema.order,
          column: 'userId',
          where: eq(schema.order.id, order.id),
          require: eq(schema.order.status, 'paid'),
          message: 'not paid',
        }),
      ]),
      (e) => e instanceof AtomicGuardError && e.message === 'not paid'
    );
    const [row] = await db()
      .select()
      .from(schema.order)
      .where(eq(schema.order.id, order.id));
    assert.equal(row.description, null);
  });

  test(`[${mode}] concurrent settlements of one order grant exactly once`, async () => {
    setAtomicModeForTests(mode);
    const u = `u${user++}`;
    const order = await createdOrder(u);
    await Promise.all(
      Array.from({ length: 5 }, () =>
        settleCheckoutOrder(order, paid(order.orderNo), 'stripe')
      )
    );
    assert.equal((await grantsFor(order.orderNo)).length, 1);
    assert.equal(await getBalance(u), 100);
    const [row] = await db()
      .select()
      .from(schema.order)
      .where(eq(schema.order.id, order.id));
    assert.equal(row.status, 'paid');
  });

  test(`[${mode}] an order marked paid by other means is not granted again`, async () => {
    setAtomicModeForTests(mode);
    const u = `u${user++}`;
    const order = await createdOrder(u);
    await db()
      .update(schema.order)
      .set({ status: 'paid' })
      .where(eq(schema.order.id, order.id));
    await settleCheckoutOrder(order, paid(order.orderNo), 'stripe'); // stale read says "created"
    assert.equal((await grantsFor(order.orderNo)).length, 0);
  });

  test(`[${mode}] a paid order moved back to pending is never granted again`, async () => {
    setAtomicModeForTests(mode);
    const u = `u${user++}`;
    const order = await createdOrder(u);
    await settleCheckoutOrder(order, paid(order.orderNo), 'stripe');
    for (let i = 0; i < 2; i++) {
      // Whatever path resets the status (the reported exploit used the admin
      // order edit), a replayed notification must not grant again.
      await db()
        .update(schema.order)
        .set({ status: 'pending' })
        .where(eq(schema.order.id, order.id));
      const [stale] = await db()
        .select()
        .from(schema.order)
        .where(eq(schema.order.id, order.id));
      await settleCheckoutOrder(stale, paid(order.orderNo), 'stripe');
      await db()
        .update(schema.order)
        .set({ status: 'pending', paidAt: null })
        .where(eq(schema.order.id, order.id));
      const [wiped] = await db()
        .select()
        .from(schema.order)
        .where(eq(schema.order.id, order.id));
      await settleCheckoutOrder(wiped, paid(order.orderNo), 'stripe');
    }
    assert.equal((await grantsFor(order.orderNo)).length, 1);
    assert.equal(await getBalance(u), 100);
  });

  test(`[${mode}] concurrent consumes never overdraw and never half-charge`, async () => {
    setAtomicModeForTests(mode);
    const u = `u${user++}`;
    await grantCredits(u, 30);
    await grantCredits(u, 30);
    const results = await Promise.all(
      Array.from({ length: 10 }, () => consume({ userId: u, credits: 25 }))
    );
    const ok = results.filter((r) => r.success).length;
    assert.equal(ok, 2, '60 credits cover two 25-credit charges');
    assert.equal(await getBalance(u), 60 - ok * 25);
    const records = await db()
      .select()
      .from(schema.credit)
      .where(
        and(
          eq(schema.credit.userId, u),
          eq(schema.credit.transactionType, 'consume')
        )
      );
    assert.equal(
      records.length,
      ok,
      'one record per successful charge, none for failures'
    );
  });

  test(`[${mode}] one charge can span more grants than D1's 100-parameter limit`, async () => {
    setAtomicModeForTests(mode);
    const u = `u${user++}`;
    for (let i = 0; i < 150; i++) await grantCredits(u, 1);
    assert.equal((await consume({ userId: u, credits: 140 })).success, true);
    assert.equal(await getBalance(u), 10);
  });

  test(`[${mode}] revoking twice restores once`, async () => {
    setAtomicModeForTests(mode);
    const u = `u${user++}`;
    await grantCredits(u, 50);
    const { consumedCredit } = await consume({ userId: u, credits: 20 });
    await Promise.all([
      revoke(consumedCredit!.id!),
      revoke(consumedCredit!.id!),
      revoke(consumedCredit!.id!),
    ]);
    assert.equal(await getBalance(u), 50);
  });

  test(`[${mode}] an AI task without enough credits leaves no task behind`, async () => {
    setAtomicModeForTests(mode);
    const u = `u${user++}`;
    await grantCredits(u, 10);
    await assert.rejects(
      createTask({
        userId: u,
        mediaType: 'image',
        provider: 'x',
        model: 'm',
        prompt: 'p',
        costCredits: 11,
      }),
      /Insufficient/
    );
    const task = await createTask({
      userId: u,
      mediaType: 'image',
      provider: 'x',
      model: 'm',
      prompt: 'p',
      costCredits: 10,
    });
    assert.equal(task.userId, u);
    assert.ok(JSON.parse(task.taskInfo).creditId);
    assert.equal(await getBalance(u), 0);
    const tasks = await db()
      .select()
      .from(schema.aiTask)
      .where(eq(schema.aiTask.userId, u));
    assert.equal(tasks.length, 1);
  });

  test(`[${mode}] concurrent renewals of one period create one order`, async () => {
    setAtomicModeForTests(mode);
    const u = `u${user++}`;
    const subscriptionNo = id('SUB');
    const subscriptionId = id('sub_provider');
    await db()
      .insert(schema.subscription)
      .values({
        id: subscriptionNo,
        subscriptionNo,
        userId: u,
        status: 'active',
        paymentProvider: 'stripe',
        subscriptionId,
        amount: 500,
        currency: 'usd',
        creditsAmount: 40,
        currentPeriodStart: new Date('2026-01-01'),
        currentPeriodEnd: new Date('2026-02-01'),
      });
    const session = {
      subscriptionId,
      paymentStatus: 'paid',
      subscriptionInfo: {
        currentPeriodStart: new Date('2026-02-01'),
        currentPeriodEnd: new Date('2026-03-01'),
      },
      paymentInfo: {},
      paymentResult: {},
    };
    await Promise.all(
      Array.from({ length: 4 }, () =>
        handleSubscriptionRenewal(session, 'stripe')
      )
    );
    const renewals = await db()
      .select()
      .from(schema.order)
      .where(
        and(
          eq(schema.order.subscriptionNo, subscriptionNo),
          eq(schema.order.paymentType, 'renew')
        )
      );
    assert.equal(renewals.length, 1);
    assert.equal(await getBalance(u), 40);
  });

  test(`[${mode}] an invite code can't be redeemed past maxUses`, async () => {
    setAtomicModeForTests(mode);
    const code = id('CODE');
    await db()
      .insert(schema.inviteCode)
      .values({ id: code, code, maxUses: 2, usedCount: 0, trialDays: 7 });
    const users = Array.from({ length: 5 }, () => `u${user++}`);
    const results = await Promise.all(
      users.map((userId) => redeemInviteCode({ userId, code }))
    );
    assert.equal(results.filter((r) => r.ok).length, 2);
    const [row] = await db()
      .select()
      .from(schema.inviteCode)
      .where(eq(schema.inviteCode.id, code));
    assert.equal(row.usedCount, 2);
  });

  test(`[${mode}] assignPermissionsToRole handles >40 permissions atomically under D1 parameter limits`, async () => {
    setAtomicModeForTests(mode);
    const createdRole = await createRole({
      name: id('bulk_role'),
      title: 'Bulk Role',
    });
    const permIds: string[] = [];
    for (let i = 0; i < 45; i++) {
      const p = await createPermission({
        code: `${id('perm')}.${i}`,
        resource: 'test',
        action: `a${i}`,
        title: `Perm ${i}`,
      });
      permIds.push(p.id);
    }

    await assignPermissionsToRole(createdRole.id, permIds);
    const assigned = await getRolePermissions(createdRole.id);
    assert.equal(assigned.length, 45);

    // Replace with a smaller set
    await assignPermissionsToRole(createdRole.id, permIds.slice(0, 5));
    const replaced = await getRolePermissions(createdRole.id);
    assert.equal(replaced.length, 5);
  });

  test(`[${mode}] saveConfigs and replaceCustomConfigs persist atomically on batch path`, async () => {
    setAtomicModeForTests(mode);
    const k1 = id('cfg_a');
    const k2 = id('cfg_b');
    const k3 = id('cfg_c');

    await saveConfigs({ [k1]: 'v1', [k2]: 'v2' });
    let loaded = await getDbConfigs(true);
    assert.equal(loaded[k1], 'v1');
    assert.equal(loaded[k2], 'v2');

    // Upsert mix of existing + new keys
    await saveConfigs({ [k1]: 'v1-updated', [k3]: 'v3' });
    loaded = await getDbConfigs(true);
    assert.equal(loaded[k1], 'v1-updated');
    assert.equal(loaded[k2], 'v2');
    assert.equal(loaded[k3], 'v3');

    // Replace custom configs: update k1, drop k2/k3, add k4
    const k4 = id('cfg_d');
    await replaceCustomConfigs([
      { key: k1, value: 'v1-custom' },
      { key: k4, value: 'v4' },
    ]);
    loaded = await getDbConfigs(true);
    assert.equal(loaded[k1], 'v1-custom');
    assert.equal(loaded[k4], 'v4');
    assert.equal(loaded[k2], undefined);
    assert.equal(loaded[k3], undefined);
  });

  test(`[${mode}] guard with requireRow aborts and rolls back when 0 rows match`, async () => {
    setAtomicModeForTests(mode);
    const u = `u${user++}`;
    const order = await createdOrder(u);
    await assert.rejects(
      atomic((q) => [
        q
          .update(schema.order)
          .set({ description: 'should-rollback' })
          .where(eq(schema.order.id, order.id)),
        guard({
          table: schema.order,
          column: 'userId',
          where: eq(schema.order.id, 'non-existent-order-id'),
          require: sql`1 = 1`,
          requireRow: true,
          message: 'missing target row',
        }),
      ]),
      (e) => e instanceof AtomicGuardError && e.message === 'missing target row'
    );
    const [row] = await db()
      .select()
      .from(schema.order)
      .where(eq(schema.order.id, order.id));
    assert.equal(row.description, null);

    // Default (requireRow omitted): 0 matched rows still passes (used by absence guards).
    await atomic((q) => [
      guard({
        table: schema.order,
        column: 'userId',
        where: eq(schema.order.id, 'non-existent-order-id'),
        require: sql`1 = 0`,
        message: 'already exists',
      }),
      q
        .update(schema.order)
        .set({ description: 'allowed' })
        .where(eq(schema.order.id, order.id)),
    ]);
    const [afterRow] = await db()
      .select()
      .from(schema.order)
      .where(eq(schema.order.id, order.id));
    assert.equal(afterRow.description, 'allowed');
  });
}

if (!pgServer) {
  test('20261220_p1_indexes.sql migration applies cleanly on SQLite', async () => {
    const migrationSql = await readFile(
      join(process.cwd(), 'migrations/sqlite/20261220_p1_indexes.sql'),
      'utf8'
    );
    const statements = migrationSql
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    assert.equal(statements.length, 12);

    const { createClient } = await import('@libsql/client');
    const client = createClient({ url: process.env.DATABASE_URL! });
    try {
      for (const stmt of statements) {
        await client.execute(stmt);
      }
      const expected = [
        'idx_order_payment_session',
        'idx_order_subscription_no',
        'idx_order_paid_at',
        'idx_order_refunded_at',
        'idx_podcast_pref_schedule',
        'idx_podcast_pref_active_episode',
        'idx_credit_created_at',
        'idx_credit_user_scene_created',
        'idx_learning_activity_day',
        'idx_ai_guest_created_at',
        'idx_guest_post_order_no',
        'idx_session_expires_at',
      ];
      const existing = new Set(
        (
          await client.execute(
            "select name from sqlite_master where type = 'index'"
          )
        ).rows.map((r) => String(r.name))
      );
      for (const idx of expected) {
        assert.ok(existing.has(idx), `expected index ${idx} to exist`);
      }
    } finally {
      client.close();
    }
  });
}
