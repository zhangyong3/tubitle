import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createClient } from '@libsql/client';

import { loadResourceSeed, resourceSeedSql } from '../scripts/resource-seed';
import { resourceSearch, type ResourceInput } from '../src/lib/resources';

const dir = await mkdtemp(join(tmpdir(), 'tubitle-resources-test-'));
const url = `file:${dir}/test.db`;
const origin = 'http://localhost:3000';
Object.assign(process.env, {
  DATABASE_PROVIDER: 'sqlite',
  DATABASE_URL: url,
  AUTH_SECRET: 'isolated-resources-test-secret',
  NODE_ENV: 'test',
  VITE_APP_URL: origin,
});
execFileSync(
  process.execPath,
  [
    'node_modules/drizzle-kit/bin.cjs',
    'push',
    '--dialect=sqlite',
    '--schema=./src/config/db/schema.sqlite.ts',
    `--url=${url}`,
    '--force',
  ],
  { stdio: 'pipe' }
);

const client = createClient({ url });
const { handleResourceAdmin } = await import('../src/server/resources/admin');
const { browseResources, findPublicChannel, listPublicResources } =
  await import('../src/modules/resources/service');
const { testLogin } = await import('./helpers/login');

after(async () => {
  client.close();
  await rm(dir, { recursive: true, force: true });
});

const seed = loadResourceSeed();
const draft = {
  kind: 'channel',
  id: 'UC0000000000000000000001',
  slug: 'test-channel',
  title: 'Test channel',
} as const;

function request(
  method: string,
  cookie?: string,
  body?: unknown,
  path = '',
  trustedOrigin = origin
) {
  return new Request(`${origin}/api/admin/resources${path}`, {
    method,
    headers: { ...(cookie ? { cookie } : {}), origin: trustedOrigin },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function grant(userId: string, roleId: string, codes: string[]) {
  await client.execute({
    sql: 'INSERT INTO role (id, name, title, status) VALUES (?, ?, ?, ?)',
    args: [roleId, roleId, roleId, 'active'],
  });
  await client.execute({
    sql: 'INSERT INTO user_role (id, user_id, role_id) VALUES (?, ?, ?)',
    args: [`${roleId}-user`, userId, roleId],
  });
  for (const code of codes) {
    await client.execute({
      sql: 'INSERT INTO permission (id, code, resource, action, title) VALUES (?, ?, ?, ?, ?) ON CONFLICT(code) DO NOTHING',
      args: [code, code, 'resources', 'test', code],
    });
    await client.execute({
      sql: 'INSERT INTO role_permission (id, role_id, permission_id) SELECT ?, ?, id FROM permission WHERE code = ?',
      args: [`${roleId}:${code}`, roleId, code],
    });
  }
}

test('migration and repeated seed preserve existing records and cover the public catalog', async () => {
  await client.execute('DROP TABLE public_learning_resource');
  const learner = await testLogin('private-resource-fixture');
  await client.execute({
    sql: `INSERT INTO learning_record
      (id, user_id, client_record_id, kind, text, context, translation, note,
       video_id, video_title, start_seconds, created_at, updated_at)
      VALUES ('private-fixture', ?, 'private-client-id', 'sentence',
        'private learning', '', '', '', 'NG-de6quWkE', 'Private entry', 0, 1, 1)`,
    args: [learner.userId],
  });
  await client.execute(
    "INSERT INTO role (id, name, title, status) VALUES ('existing-admin', 'admin', 'Admin', 'active')"
  );
  const migration = await readFile(
    new URL(
      '../migrations/sqlite/20261209_public_learning_resources.sql',
      import.meta.url
    ),
    'utf8'
  );
  const sql = resourceSeedSql(seed);
  await client.executeMultiple(migration);
  await client.executeMultiple(migration);
  await client.executeMultiple(sql);
  await client.executeMultiple(sql);
  const { channels, videos } = await listPublicResources();
  assert.equal(channels.length, 22);
  assert.equal(videos.length, 38);
  assert.equal(channels[0].slug, 'bbc-learning-english');
  assert.ok(
    videos.every((row) => row.sourceUrl.startsWith('https://') && row.checkedOn)
  );
  assert.ok(!('reviewedBy' in channels[0]));
  assert.doesNotMatch(
    JSON.stringify({ channels, videos }),
    /private learning|private-fixture/
  );
  assert.equal(
    (
      await client.execute({
        sql: 'SELECT count(*) AS count FROM role_permission WHERE role_id = ?',
        args: ['existing-admin'],
      })
    ).rows[0].count,
    4
  );
  assert.equal(
    (
      await client.execute(
        "SELECT text FROM learning_record WHERE id = 'private-fixture'"
      )
    ).rows[0].text,
    'private learning'
  );
  const result = await browseResources(
    resourceSearch({
      q: 'Grocery',
      level: 'A2',
      accent: 'canadian',
      skill: 'listening',
      topic: 'travel',
    }),
    'videos'
  );
  assert.deepEqual(
    result.videos.map(({ resource }) => resource.id),
    ['NG-de6quWkE']
  );
  assert.ok((await findPublicChannel('bbc-learning-english'))?.related.length);
  assert.equal(await findPublicChannel('nonexistent'), null);
  await client.execute(
    "UPDATE public_learning_resource SET description = 'Editorial update' WHERE slug = 'ted-ed'"
  );
  await client.executeMultiple(sql);
  assert.equal(
    (await findPublicChannel('ted-ed'))?.channel.description,
    'Editorial update'
  );
});

test('admin permissions, cross-origin writes, review, revision and retirement', async () => {
  const writer = await testLogin('resource-writer');
  const reviewer = await testLogin('resource-reviewer');
  const plain = await testLogin('resource-regular');
  await grant(writer.userId, 'resource-writer', [
    'admin.access',
    'admin.resources.read',
    'admin.resources.write',
  ]);
  await grant(reviewer.userId, 'resource-reviewer', [
    'admin.access',
    'admin.resources.*',
  ]);
  assert.equal((await handleResourceAdmin(request('GET'))).status, 401);
  assert.equal(
    (await handleResourceAdmin(request('GET', plain.cookie))).status,
    403
  );
  assert.equal(
    (
      await handleResourceAdmin(
        request('POST', writer.cookie, draft, '', 'https://unrelated.example')
      )
    ).status,
    403
  );
  assert.equal(
    (await handleResourceAdmin(request('POST', writer.cookie, draft))).status,
    201
  );
  assert.equal(await findPublicChannel(draft.slug), null);
  const publish = { item: draft, version: 1, status: 'published' };
  assert.equal(
    (await handleResourceAdmin(request('PUT', writer.cookie, publish))).status,
    403
  );
  assert.equal(
    (await handleResourceAdmin(request('PUT', reviewer.cookie, publish)))
      .status,
    400
  );
  const item = {
    ...draft,
    description: 'Written by an editor.',
    practice: 'Listen and summarize.',
    sourceUrl: 'https://www.youtube.com/channel/' + draft.id,
    checkedOn: '2026-12-09',
  };
  const reviewed = await handleResourceAdmin(
    request('PUT', reviewer.cookie, { ...publish, item })
  );
  assert.equal(reviewed.status, 200);
  assert.ok(await findPublicChannel(draft.slug));
  assert.equal((await reviewed.json()).data.reviewedBy, reviewer.userId);
  assert.equal(
    (
      await handleResourceAdmin(
        request('PUT', reviewer.cookie, { ...publish, item })
      )
    ).status,
    409
  );
  assert.equal(
    (
      await handleResourceAdmin(
        request('PUT', writer.cookie, { item, status: 'draft', version: 2 })
      )
    ).status,
    403
  );
  const removePath = `?id=${draft.id}&version=2`;
  assert.equal(
    (
      await handleResourceAdmin(
        request('DELETE', writer.cookie, undefined, removePath)
      )
    ).status,
    403
  );
  assert.equal(
    (
      await handleResourceAdmin(
        request('DELETE', reviewer.cookie, undefined, removePath)
      )
    ).status,
    200
  );
  assert.equal(await findPublicChannel(draft.slug), null);
  const bbc = seed[0];
  const response = await handleResourceAdmin(
    request('DELETE', reviewer.cookie, undefined, `?id=${bbc.id}&version=1`)
  );
  assert.equal(response.status, 200);
  assert.ok(
    (await listPublicResources()).videos.every(
      (row) => row.channelId !== bbc.id
    )
  );
  await client.executeMultiple(resourceSeedSql(seed));
  assert.equal(await findPublicChannel(bbc.slug), null);
});

test('batch import deduplicates, updates drafts and rolls back an invalid parent', async () => {
  const user = await testLogin('resource-importer');
  await grant(user.userId, 'resource-importer', [
    'admin.access',
    'admin.resources.read',
    'admin.resources.write',
  ]);
  const parent = {
    ...draft,
    id: 'UC0000000000000000000002',
    slug: 'batch-channel',
  };
  const video = {
    kind: 'video',
    id: 'abcdefghijk',
    channelId: parent.id,
    title: 'Batch video',
    slug: 'batch-video',
  };
  async function importBatch(items: unknown[], updateDrafts = false) {
    return handleResourceAdmin(
      request('POST', user.cookie, { items, updateDrafts }, '/import'),
      true
    );
  }
  const first = await importBatch([video, parent, parent]);
  assert.equal(first.status, 200);
  assert.deepEqual((await first.json()).data, { written: 2, skipped: 1 });
  assert.deepEqual((await (await importBatch([video, parent])).json()).data, {
    written: 0,
    skipped: 2,
  });
  const existingPublished: ResourceInput = seed.find(
    (r) => r.slug === 'english-with-lucy'
  )!;
  const updated = await importBatch(
    [
      { ...video, title: 'Updated draft' },
      { ...existingPublished, title: 'Should stay untouched' },
    ],
    true
  );
  assert.deepEqual((await updated.json()).data, { written: 1, skipped: 1 });
  assert.equal(
    (await findPublicChannel(existingPublished.slug))?.channel.title,
    existingPublished.title
  );
  assert.equal(
    (
      await client.execute({
        sql: 'SELECT title, version FROM public_learning_resource WHERE id = ?',
        args: [video.id],
      })
    ).rows[0].title,
    'Updated draft'
  );
  const invalid = await importBatch([
    {
      ...video,
      id: 'lmnopqrstuv',
      slug: 'invalid-parent',
      channelId: 'UC0000000000000000000099',
    },
    { ...parent, id: 'UC0000000000000000000003', slug: 'rollback-channel' },
  ]);
  assert.equal(invalid.status, 409);
  assert.equal(
    (
      await client.execute(
        "SELECT count(*) AS count FROM public_learning_resource WHERE slug = 'rollback-channel'"
      )
    ).rows[0].count,
    0
  );
});
