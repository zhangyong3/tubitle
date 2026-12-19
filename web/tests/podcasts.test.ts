import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const dir = await mkdtemp(join(tmpdir(), 'tubitle-podcast-'));
Object.assign(process.env, {
  DATABASE_PROVIDER: 'sqlite',
  DATABASE_URL: `file:${dir}/test.db`,
  NODE_ENV: 'test',
  AUTH_SECRET: 'isolated-podcast-test-not-a-real-secret',
  VITE_APP_URL: 'http://localhost:3000',
});
execFileSync(
  process.execPath,
  [
    'node_modules/drizzle-kit/bin.cjs',
    'push',
    '--dialect=sqlite',
    '--schema=./src/config/db/schema.sqlite.ts',
    `--url=${process.env.DATABASE_URL}`,
    '--force',
  ],
  { stdio: 'pipe', env: process.env }
);
const { db } = await import('../src/core/db');
const { eq, and } = await import('drizzle-orm');
const schema = await import('../src/config/db/schema');
const service = await import('../src/modules/podcasts/service');
const { getMembershipCredits, getPodcastQuota, withMembershipCharge } = await import('../src/lib/membership-credits');
const usage = await import('../src/modules/member-usage/service');
const runner = await import('../src/server/podcasts/runner');
const { validateScript, validateTeachingOrder, RETENTION_MS, usageDay } =
  await import('../src/lib/podcast');
const { ttsLanguage, mp3Duration } =
  await import('../src/server/podcasts/provider');
const { executeAdmin, findOperation } =
  await import('../src/server/admin/execute');
after(() => rm(dir, { recursive: true, force: true }));
async function seed(id: string, pro = false) {
  await db()
    .insert(schema.user)
    .values({
      id,
      name: id,
      email: `${id}@example.test`,
      podcastLanguage: 'en',
      podcastLanguageNotice: 0,
    });
  if (pro)
    await db()
      .insert(schema.subscription)
      .values({
        id: `${id}-plan`,
        userId: id,
        subscriptionNo: `${id}-plan`,
        subscriptionId: `${id}-plan`,
        status: 'active',
        productId: 'tubitle-pro-monthly',
        paymentProvider: 'test',
        currentPeriodEnd: new Date(Date.now() + 86400000 * 60),
      });
  for (let i = 0; i < 5; i++)
    await db()
      .insert(schema.learningRecord)
      .values({
        id: `${id}-${i}`,
        userId: id,
        clientRecordId: `${id}-${i}`,
        kind: 'word',
        text: `単語${i}`,
        context: '日本語の学習',
        translation: 'word',
        note: '',
        videoId: 'abcdefghijk',
        videoTitle: 'test',
        startSeconds: i,
        sourceLanguage: 'ja',
        targetLanguage: 'zh',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
}
function providers(fail = false) {
  return {
    script: async (records: any[], source: string, target: string) => ({
      title: 'New situations',
      segments: Array.from({ length: 10 }, (_, i) => ({
        language: i % 2 ? source : target,
        sourceRecordIds: [records[i % 5].id],
        spokenText: 'A complete teaching segment.',
      })),
    }),
    speech: async () => {
      if (fail) throw new Error('TTS_PROVIDER_FAILED');
      return { audio: new Uint8Array([1, 2, 3]), durationMs: 25000 };
    },
    write: async () => {},
    remove: async () => {},
  };
}
async function complete(id: string) {
  for (let i = 0; i < 12; i++) await runner.runEpisode(id, {}, providers());
}
test('publishing a podcast sends one Resend notification after it becomes ready', async () => {
  const userId = 'podcast-ready-email';
  await seed(userId);
  await db().update(schema.user)
    .set({ locale: 'zh' })
    .where(eq(schema.user.id, userId));
  const row = await service.createEpisode(userId);
  const config = {
    app_url: 'https://app.example.test',
    resend_api_key: 'test-only-resend-key',
    resend_sender_email: 'Tubitle <notices@example.test>',
  };
  const originalFetch = globalThis.fetch;
  const sent: { to: string[]; subject: string; text: string; html: string }[] = [];
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), 'https://api.resend.com/emails');
    assert.equal((await service.ownedEpisode(userId, row.id)).status, 'ready');
    sent.push(JSON.parse(String(init?.body)));
    return Response.json({ id: 'mock-delivery' });
  };
  try {
    for (let i = 0; i < 13; i++) await runner.runEpisode(row.id, config, providers());
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].to, [`${userId}@example.test`]);
    assert.equal(sent[0].subject, '你的学习播客《New situations》已生成');
    assert.match(sent[0].html, /linear-gradient/);
    assert.match(sent[0].html, />Tubitle</);
    assert.match(sent[0].html, /时长 4:10/);
    assert.match(sent[0].html, /立即收听/);
    assert.ok(sent[0].html.includes(`href="https://app.example.test/zh/settings/podcasts?episode=${row.id}"`));
    assert.doesNotMatch(sent[0].text, /https?:\/\//);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('podcast email uses the recipient locale and links to an available language', async () => {
  const { sendPodcastReadyEmail } = await import('../src/server/podcasts/notification');
  const originalFetch = globalThis.fetch;
  const sent: { subject: string; text: string; html: string }[] = [];
  globalThis.fetch = async (_url, init) => {
    sent.push(JSON.parse(String(init?.body)));
    return Response.json({ id: 'mock-delivery' });
  };
  const config = {
    app_url: 'http://127.0.0.1:3100',
    resend_api_key: 'test-only-resend-key',
    resend_sender_email: 'Tubitle <notices@example.test>',
  };
  try {
    for (const locale of ['zh-CN', 'ja-JP', 'en', 'de', null, 'zh-Hant']) {
      assert.equal((await sendPodcastReadyEmail(config, {
        email: 'podcast-email@example.test', locale,
      }, { id: 'sample', title: 'First steps', durationMs: 82000 }))?.success, true);
    }
    assert.deepEqual(sent.map(({ subject }) => subject), [
      '你的学习播客《First steps》已生成',
      '学習ポッドキャスト「First steps」ができました',
      'Your learning podcast “First steps” is ready',
      'Deine Lernpodcast-Folge „First steps“ ist fertig',
      'Your learning podcast “First steps” is ready',
      '你的學習播客《First steps》已產生',
    ]);
    assert.match(sent[0].text, /即可收听/);
    assert.match(sent[1].text, /音声を聴いたり/);
    assert.ok(sent[0].html.includes('href="https://tubitle.com/zh/settings/podcasts?episode=sample"'));
    assert.ok(sent[1].html.includes('href="https://tubitle.com/ja/settings/podcasts?episode=sample"'));
    assert.ok(sent.slice(2, -1).every(({ html }) =>
      html.includes('href="https://tubitle.com/settings/podcasts?episode=sample"')
    ));
    assert.ok(sent[5].html.includes('href="https://tubitle.com/zh/settings/podcasts?episode=sample"'));
    assert.ok(sent.every(({ text, html }) => !text.includes('https://') && !html.includes('127.0.0.1')));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('language support and script validation protect coverage, ownership and bytes', () => {
  assert.equal(ttsLanguage('ja'), 'ja-JP');
  assert.equal(ttsLanguage('zh-TW'), 'cmn-TW');
  assert.throws(() => ttsLanguage('xx'));
  const sources = [{ id: 'a' }];
  const raw = {
    title: 'Lesson',
    segments: Array.from({ length: 5 }, () => ({
      language: 'ja',
      sourceRecordIds: ['a'],
      spokenText: '例文',
    })),
  };
  assert.equal(validateScript(raw, sources, 'ja', 'en').segments.length, 5);
  assert.throws(() =>
    validateScript(
      {
        ...raw,
        segments: raw.segments.map((s) => ({
          ...s,
          sourceRecordIds: ['someone-else'],
        })),
      },
      sources,
      'ja',
      'en'
    )
  );
  assert.throws(() =>
    validateScript(
      { ...raw, segments: raw.segments.map((s) => ({ ...s, language: 'fr' })) },
      sources,
      'ja',
      'en'
    )
  );
  assert.throws(() => mp3Duration(new Uint8Array([1, 2, 3])));
});
test('concurrent free reservations produce one episode; success alone spends credits; ownership enforced', async () => {
  await seed('trial');
  const results = await Promise.allSettled(
    Array.from({ length: 5 }, () => service.createEpisode('trial'))
  );
  const rows = await service.listEpisodes('trial');
  assert.equal(rows.length, 1);
  assert.ok(results.some((r) => r.status === 'fulfilled'));
  assert.equal((await getMembershipCredits('trial')).balance, 100);
  assert.equal(await service.ownedEpisode('other', rows[0].id), null);
  const claims = await Promise.all(
    Array.from({ length: 4 }, () => service.claim(rows[0].id))
  );
  assert.equal(claims.filter(Boolean).length, 1);
  await service.checkpoint(rows[0].id, claims.find(Boolean).leaseToken, {
    status: 'queued',
  });
  await complete(rows[0].id);
  const ready = await service.ownedEpisode('trial', rows[0].id);
  assert.equal(ready.status, 'ready');
  assert.equal(ready.durationMs, 250000);
  assert.equal((await getMembershipCredits('trial')).balance, 85);
  await assert.rejects(service.createEpisode('trial'), /PODCAST_MONTHLY_LIMIT/);
});
test('Pro auto-generation fills a legacy blank language from registration and honors later choices', async () => {
  const id = 'pro-default-podcast-language';
  await seed(id, true);
  await db().update(schema.user).set({ podcastLanguage: null, locale: 'zh-TW' })
    .where(eq(schema.user.id, id));
  await db().insert(schema.podcastPreference).values({ userId: id, language: '', enabled: 1 });

  await service.schedule(100);
  const preference = await service.preference(id);
  assert.equal(preference.language, 'zh-TW');
  assert.ok(preference.activeEpisodeId);
  const episode = await service.ownedEpisode(id, preference.activeEpisodeId);
  assert.equal(episode?.kind, 'pro');
  assert.equal(episode?.translationLanguage, 'zh-TW');
  await service.setPreference(id, { language: 'fr' });
  assert.equal((await service.preference(id)).language, 'fr');
  assert.equal((await service.ownedEpisode(id, preference.activeEpisodeId))?.translationLanguage, 'zh-TW');
});

test('language changes affect new tasks only and dismissing the notice does not clear settings', async () => {
  await seed('language');
  const first = await service.createEpisode('language');
  await service.setPreference('language', { language: 'fr' });
  assert.equal(
    (await service.ownedEpisode('language', first.id)).translationLanguage,
    'en'
  );
  assert.equal((await service.preference('language')).language, 'fr');
  await service.setPreference('language', { dismissNotice: true });
  assert.equal((await service.preference('language')).language, 'fr');
});
test('failed segment is resumed without regenerating script or previous audio; credits are not consumed', async () => {
  await seed('failure');
  const row = await service.createEpisode('failure');
  await runner.runEpisode(row.id, {}, providers());
  await runner.runEpisode(row.id, {}, providers(true));
  const failed = await service.ownedEpisode('failure', row.id);
  assert.equal(failed.status, 'retry');
  assert.equal(failed.errorCode, 'TTS_PROVIDER_FAILED');
  assert.ok(failed.script);
  const membership = await getMembershipCredits('failure');
  assert.equal(membership.balance, 100);
  assert.equal((await getPodcastQuota('failure', membership)).remaining, 1);
  await db()
    .update(schema.podcastEpisode)
    .set({ retryAt: null })
    .where(eq(schema.podcastEpisode.id, row.id));
  await runner.runEpisode(row.id, {}, providers());
  const resumed = await service.ownedEpisode('failure', row.id);
  assert.equal(resumed.status, 'queued');
  assert.equal(resumed.errorCode, null);
  assert.equal(JSON.parse(resumed.manifest).length, 1);
});
test('pro cancellation retains entitlement until paid end; 72-hour and fresh material rules apply', async () => {
  await seed('pro', true);
  await service.setPreference('pro', { enabled: true });
  await db()
    .update(schema.subscription)
    .set({ status: 'pending_cancel' })
    .where(eq(schema.subscription.userId, 'pro'));
  const row = await service.createEpisode('pro');
  await complete(row.id);
  assert.equal((await service.ownedEpisode('pro', row.id)).status, 'ready');
  await assert.rejects(service.createEpisode('pro'), /PODCAST_NOT_DUE/);
  await db()
    .update(schema.podcastPreference)
    .set({ nextDueAt: null })
    .where(eq(schema.podcastPreference.userId, 'pro'));
  await assert.rejects(service.createEpisode('pro'), /NOT_ENOUGH_MATERIAL/);
});
test('source deletion invalidates scripts immediately and late workers cannot republish', async () => {
  await seed('deleted');
  const row = await service.createEpisode('deleted');
  await runner.runEpisode(row.id, {}, providers());
  await service.invalidateForRecord('deleted', 'deleted-0');
  assert.equal(await service.ownedEpisode('deleted', row.id), null);
  await runner.runEpisode(row.id, {}, providers());
  assert.equal(await service.ownedEpisode('deleted', row.id), null);
});
test('usage is daily, monotonic across retries, capped by device count and rejects expired uploads', async () => {
  await seed('usage');
  const day = usageDay();
  const data = {
    clientId: crypto.randomUUID(),
    days: [{ day, sentences: 10, durationMs: 60000 }],
  };
  await Promise.all([
    usage.savePlayback('usage', data),
    usage.savePlayback('usage', data),
  ]);
  await usage.savePlayback('usage', {
    ...data,
    days: [{ day, sentences: 5, durationMs: 30000 }],
  });
  await usage.recordTranslation('usage');
  await usage.recordTranslation('usage');
  const result = await usage.usageFor('usage');
  assert.equal(result.days.length, 1);
  assert.equal(result.totals.playbackMs, 60000);
  assert.equal(result.totals.translations, 2);
  for (let i = 0; i < 9; i++)
    await usage.savePlayback('usage', {
      ...data,
      clientId: crypto.randomUUID(),
    });
  await assert.rejects(
    usage.savePlayback('usage', { ...data, clientId: crypto.randomUUID() }),
    /ACTIVITY_DEVICE_LIMIT/
  );
  await usage.savePlayback('usage', {
    ...data,
    days: [{ day: '2020-01-01', sentences: 100, durationMs: 9000 }],
  });
  assert.equal((await usage.usageFor('usage')).days.length, 1);
});
test('30-day expiry denies reads immediately; cleanup removes children and content without returning credits', async () => {
  await seed('expiry');
  const row = await service.createEpisode('expiry');
  await complete(row.id);
  const now = new Date();
  await db()
    .update(schema.podcastEpisode)
    .set({ expiresAt: now })
    .where(eq(schema.podcastEpisode.id, row.id));
  assert.equal(await service.ownedEpisode('expiry', row.id, now), null);
  await db()
    .insert(schema.memberUsageDay)
    .values({ id: 'old', userId: 'expiry', day: '2020-01-01', updatedAt: now });
  let removed = false;
  await runner.cleanup(
    { podcast_storage: 'local' },
    async (id) => {
      if (id === row.id) removed = true;
    },
    now
  );
  assert.ok(removed);
  assert.equal(
    (
      await db()
        .select()
        .from(schema.podcastEpisode)
        .where(eq(schema.podcastEpisode.id, row.id))
    ).length,
    0
  );
  assert.equal(
    (
      await db()
        .select()
        .from(schema.podcastSource)
        .where(eq(schema.podcastSource.episodeId, row.id))
    ).length,
    0
  );
  assert.equal((await getMembershipCredits('expiry')).balance, 85);
  await assert.rejects(
    service.createEpisode('expiry', new Date(), { recordIds: ['expiry-0'] }),
    /PODCAST_MONTHLY_LIMIT/
  );
});
test('cleanup failure scrubs script, retains only inaccessible retryable object references', async () => {
  await seed('cleanup-failure');
  const row = await service.createEpisode('cleanup-failure');
  await runner.runEpisode(row.id, {}, providers());
  await db()
    .update(schema.podcastEpisode)
    .set({ expiresAt: new Date(0) })
    .where(eq(schema.podcastEpisode.id, row.id));
  await runner.cleanup({ podcast_storage: 'local' }, async () => {
    throw new Error('storage down');
  });
  const [stored] = await db()
    .select()
    .from(schema.podcastEpisode)
    .where(eq(schema.podcastEpisode.id, row.id));
  assert.equal(stored.status, 'deleting');
  assert.equal(stored.script, null);
  assert.equal(await service.ownedEpisode('cleanup-failure', row.id), null);
});
test('admin usage and podcast content each require dedicated permissions', async () => {
  const actor = {
    userId: 'admin-test',
    permissions: ['admin.access', 'admin.users.read'],
  };
  await assert.rejects(
    executeAdmin(findOperation('users_usage'), { userId: 'trial' }, actor),
    /Forbidden/
  );
  await assert.rejects(
    executeAdmin(findOperation('users_podcasts'), { userId: 'trial' }, actor),
    /Forbidden/
  );
  const res = await executeAdmin(
    findOperation('users_podcasts'),
    { userId: 'trial' },
    { ...actor, permissions: ['admin.podcasts.read'] }
  );
  assert.equal(res.status, 200);
});

test('playback retries do not double count and seeking to the end cannot mark an episode complete', async () => {
  await seed('progress');
  const row = await service.createEpisode('progress');
  await complete(row.id);
  const client = crypto.randomUUID();
  const start = new Date();
  await service.updateProgress(
    'progress',
    row.id,
    { client, sequence: 1, segment: 0, offset: 0, deltaMs: 0 },
    start
  );
  const later = new Date(start.getTime() + 15000);
  const body = {
    client,
    sequence: 2,
    segment: 0,
    offset: 15000,
    deltaMs: 15000,
  };
  await service.updateProgress('progress', row.id, body, later);
  await service.updateProgress('progress', row.id, body, later);
  assert.equal(
    (await service.ownedEpisode('progress', row.id)).listenedMs,
    15000
  );
  await service.updateProgress(
    'progress',
    row.id,
    { client, sequence: 3, segment: 9, offset: 25000, deltaMs: 15000 },
    new Date(later.getTime() + 15000)
  );
  assert.equal(
    (await service.ownedEpisode('progress', row.id)).completedAt,
    null
  );
  await assert.rejects(
    service.updateProgress('other', row.id, body),
    /NOT_FOUND/
  );
});
test('registration snapshots webpage language rather than Accept-Language, and it cannot be edited through auth profile', async () => {
  const { getAuth } = await import('../src/core/auth');
  const response = await getAuth().api.signUpEmail({
    body: {
      name: 'language-registration',
      email: 'registration-podcast@example.test',
      password: 'Isolated-qa-password-123!',
    },
    headers: new Headers({
      cookie: 'tubitle_registration_language=zh',
      'accept-language': 'ja-JP',
    }),
    asResponse: true,
  });
  assert.equal(response.status, 200);
  const payload = await response.json();
  const [account] = await db()
    .select()
    .from(schema.user)
    .where(eq(schema.user.id, payload.user.id));
  assert.equal(account.podcastLanguage, 'zh');
  assert.equal(account.locale, 'ja-JP');
  const cookie = response.headers
    .getSetCookie()
    .map((s: string) => s.split(';')[0])
    .join('; ');
  await assert.rejects(
    getAuth().api.updateUser({
      headers: new Headers({ cookie }),
      body: { podcastLanguage: 'fr' } as any,
    }),
    /not allowed/
  );
  await service.setPreference(account.id, { language: 'ja' });
  const [updated] = await db()
    .select()
    .from(schema.user)
    .where(eq(schema.user.id, account.id));
  assert.equal(updated.podcastLanguage, 'ja');
  assert.equal(updated.locale, 'ja-JP');
});

test('expired Pro tasks block without consuming a free experience and can resume after renewal', async () => {
  await seed('expired-pro', true);
  const row = await service.createEpisode('expired-pro');
  await db()
    .update(schema.subscription)
    .set({ currentPeriodEnd: new Date(0) })
    .where(eq(schema.subscription.userId, 'expired-pro'));
  await runner.runEpisode(row.id, {}, providers());
  assert.equal(
    (await service.ownedEpisode('expired-pro', row.id)).status,
    'blocked'
  );
  assert.equal((await service.preference('expired-pro')).trialConsumedAt, null);
  await db()
    .update(schema.subscription)
    .set({ currentPeriodEnd: new Date(Date.now() + 60 * 86400000) })
    .where(eq(schema.subscription.userId, 'expired-pro'));
  await service.retryEpisode('expired-pro', row.id);
  await complete(row.id);
  assert.equal(
    (await service.ownedEpisode('expired-pro', row.id)).status,
    'ready'
  );
  assert.equal((await service.preference('expired-pro')).trialConsumedAt, null);
});
test('deleting an unfinished episode cannot bypass the account creation interval', async () => {
  await seed('creation-limit');
  const row = await service.createEpisode('creation-limit');
  await service.markDeleting('creation-limit', row.id);
  await runner.cleanupEpisode(row.id, {}, async () => {});
  await assert.rejects(
    service.createEpisode('creation-limit'),
    /PODCAST_NOT_DUE/
  );
  assert.equal(
    (await service.preference('creation-limit')).trialConsumedAt,
    null
  );
});
test('audio supports authenticated range reads, expiration and private admin permission checks', async () => {
  const { audioResponse } = await import('../src/server/podcasts/api');
  const { writeAudio, deleteEpisodeAudio } =
    await import('../src/server/podcasts/storage');
  const { handleAdminPodcastAudio } =
    await import('../src/routes/api/admin/podcasts/$id/audio/$segment');
  const row = await service.ownedEpisode(
    'trial',
    (await service.listEpisodes('trial'))[0].id
  );
  const config = { podcast_storage: 'local' };
  const manifest = JSON.parse(row.manifest);
  await writeAudio(manifest[0].key, new Uint8Array([10, 20, 30, 40]), config);
  try {
    const range = await audioResponse(
      row,
      0,
      new Request('http://localhost:3000/audio', {
        headers: { range: 'bytes=1-2' },
      }),
      config
    );
    assert.equal(range.status, 206);
    assert.equal(range.headers.get('content-range'), 'bytes 1-2/4');
    assert.deepEqual([...new Uint8Array(await range.arrayBuffer())], [20, 30]);
    assert.equal(
      (
        await audioResponse(
          { ...row, expiresAt: new Date(0) },
          0,
          new Request('http://localhost:3000/audio'),
          config
        )
      ).status,
      404
    );
    const unauthorized = await handleAdminPodcastAudio(
      new Request('http://localhost:3000/admin/audio'),
      row.id,
      '0'
    );
    assert.equal(unauthorized.status, 401);
    const { testLogin } = await import('./helpers/login');
    const regular = await testLogin('no-private-podcast-permission');
    const forbidden = await handleAdminPodcastAudio(
      new Request('http://localhost:3000/admin/audio', {
        headers: { cookie: regular.cookie },
      }),
      row.id,
      '0'
    );
    assert.equal(forbidden.status, 403);
    assert.equal((await service.ownedEpisode('trial', row.id)).listenedMs, 0);
  } finally {
    await deleteEpisodeAudio(row.id, config);
  }
});
test('scheduled cleanup enqueues deletions while immediately scrubbing expired scripts', async () => {
  await seed('queued-cleanup');
  const row = await service.createEpisode('queued-cleanup');
  await runner.runEpisode(row.id, {}, providers());
  await db()
    .update(schema.podcastEpisode)
    .set({ expiresAt: new Date(0) })
    .where(eq(schema.podcastEpisode.id, row.id));
  const ids: string[] = [];
  await runner.cleanup(
    { podcast_storage: 'local' },
    undefined,
    new Date(),
    async (id) => {
      ids.push(id);
    }
  );
  assert.ok(ids.includes(row.id));
  assert.equal(await service.ownedEpisode('queued-cleanup', row.id), null);
  const [pending] = await db()
    .select()
    .from(schema.podcastEpisode)
    .where(eq(schema.podcastEpisode.id, row.id));
  assert.equal(pending.script, null);
  await runner.cleanupEpisode(row.id, {}, async () => {});
});

test('script provider repairs harmless formatting and announces the example in its source language', async () => {
  const { generateScript } = await import('../src/server/podcasts/provider');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ choices: [{
    finish_reason: 'stop',
    message: { content: '\x60\x60\x60json\n' + JSON.stringify({
      lessons: [
        { recordId: 'unrequested', explanation: 'Ignore this.' },
        { recordId: 'word', explanation: 'This entry has no example.' },
        { recordId: ' word ', explanation: 'umsonst.', examples: [
          { original: '', explanation: '' },
          { original: 'Le musée est gratuit le dimanche.', explanation: 'Der Eintritt ist sonntags kostenlos.' },
          { original: 'Ce guide est gratuit.', explanation: 'Dieser Reiseführer ist kostenlos.' },
        ] },
      ],
    }) + '\n\x60\x60\x60' },
  }] });
  try {
    const script = await generateScript(
      [{ id: 'word', kind: 'word', text: 'gratuit', context: 'Le repas est gratuit.' }],
      'fr', 'de', { openai_api_key: 'test-only-key', podcast_model: 'test-model' }
    );
    assert.equal(script.title, 'gratuit');
    assert.deepEqual(script.segments.map(({ spokenText }) => spokenText), [
      'Le repas est gratuit.',
      'Hier bedeutet „gratuit“: umsonst.',
      'Par exemple, Le musée est gratuit le dimanche.',
      'Der Eintritt ist sonntags kostenlos.',
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('script provider assembles mixed materials in their input order from teaching pairs', async () => {
  const { generateScript } = await import('../src/server/podcasts/provider');
  const sources = [
    { id: 'word', kind: 'word', text: 'go', context: 'It is time to go.' },
    {
      id: 'same-context', kind: 'word', text: 'time', context: 'It is time to go!',
    },
    {
      id: 'sentence',
      kind: 'sentence',
      text: 'He called it a day and headed out after wrapping things up for the time being.',
      analysis: '短语：\n- call it a day\n- head out\n- wrap things up\n- for the time being',
    },
  ];
  const phraseExamples = [
    { phrase: 'Call it a day', original: 'Let’s call it a day at five.', explanation: '表示结束今天的工作。' },
    { phrase: 'Head out', original: 'I’m going to head out soon.', explanation: '表示出发或离开。' },
    { phrase: 'Wrap things up', original: 'We should wrap things up before lunch.', explanation: '表示把手头的事收尾。' },
    { phrase: 'For the time being', original: 'We’ll stay here for the time being.', explanation: '表示暂时。' },
  ];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ choices: [{
    finish_reason: 'stop',
    message: { content: JSON.stringify({
      title: 'Word and sentence',
      lessons: [
        { recordId: 'sentence', explanation: '他决定收工。', examples: phraseExamples },
        { recordId: 'same-context', explanation: '到了该做某事的时候。', examples: [
          { original: 'For example, It is time to go!', explanation: '重复原句。' },
          { original: 'It is time to eat.', explanation: '该吃饭了。' },
        ] },
        {
          recordId: 'word',
          explanation: '离开。',
          examples: [
            { original: 'For example, We should go now.', explanation: '我们该走了。' },
          ],
        },
      ],
    }) },
  }] });
  try {
    const script = await generateScript(sources, 'en', 'zh', {
      openai_api_key: 'test-only-key', podcast_model: 'test-model',
    });
    assert.deepEqual(script.segments.map((s) => [s.sourceRecordIds[0], s.language]), [
      ['word', 'en'], ['word', 'zh'], ['word', 'en'], ['word', 'zh'],
      ['same-context', 'zh'], ['same-context', 'en'], ['same-context', 'zh'],
      ...Array.from({ length: 5 }, () => [['sentence', 'en'], ['sentence', 'zh']]).flat(),
    ]);
    assert.equal(script.segments[0].spokenText, sources[0].context);
    assert.equal(script.segments[2].spokenText, 'For example, We should go now.');
    assert.equal(script.segments[1].spokenText, '此处的「go」指的是离开。');
    assert.equal(script.segments[4].spokenText, '此处的「time」指的是到了该做某事的时候。');
    assert.equal(script.segments[5].spokenText, 'For example, It is time to eat.');
    assert.equal(script.segments[7].spokenText, sources[2].text);
    assert.equal(script.segments[8].spokenText, '这句的意思是：他决定收工。');
    assert.deepEqual(
      script.segments.slice(9).map((segment) => segment.spokenText),
      phraseExamples.flatMap(({ phrase, original, explanation }) => [
        `${phrase}. For example, ${original}`,
        `此处的「${phrase}」指的是${explanation}`,
      ])
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('script provider accepts a single example object and reports missing teaching content', async () => {
  const { generateScript } = await import('../src/server/podcasts/provider');
  const sources = [{ id: 'sample', kind: 'word', text: '見る', context: '映画を見る。' }];
  const config = { openai_api_key: 'test-only-key', podcast_model: 'test-model' };
  const originalFetch = globalThis.fetch;
  let examples: unknown = { original: 'テレビを見る。', explanation: '这里是看电视。' };
  globalThis.fetch = async () => Response.json({ choices: [{
    finish_reason: 'stop',
    message: { content: JSON.stringify([{
      recordId: 'sample', explanation: '这里的「見る」表示观看。', examples,
    }]) },
  }] });
  try {
    const script = await generateScript(sources, 'ja', 'zh-TW', config);
    assert.equal(script.segments[2].spokenText, '例えば、テレビを見る。');
    examples = [];
    await assert.rejects(generateScript(sources, 'ja', 'zh-TW', config), /SCRIPT_COVERAGE/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('script provider uses the supported completion-token parameter', async () => {
  const { generateScript } = await import('../src/server/podcasts/provider');
  const originalFetch = globalThis.fetch;
  const sources = Array.from({ length: 5 }, (_, index) => ({
    id: `parameter-${index}`,
    kind: index === 4 ? 'sentence' : 'word',
    text: 'point',
    context: `This is original sentence number ${index} containing the point.`,
    analysis: 'saved analysis',
    translation: 'translation',
  }));
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(String(init?.body));
    const deepseek = new URL(String(url)).hostname === 'api.deepseek.com';
    assert.equal(init?.redirect, 'manual');
    assert.equal(body[deepseek ? 'max_tokens' : 'max_completion_tokens'], 6500);
    assert.equal(deepseek ? 'max_completion_tokens' in body : 'max_tokens' in body, false);
    assert.deepEqual(body.thinking, deepseek ? { type: 'disabled' } : undefined);
    assert.equal('temperature' in body, false);
    const sent = JSON.parse(body.messages[1].content);
    assert.equal(sent[0].kind, 'word');
    assert.equal(sent[0].originalSentence, sources[0].context);
    assert.equal(sent[4].kind, 'sentence');
    assert.equal(sent[4].analysis, 'saved analysis');
    return Response.json({
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: JSON.stringify({
              title: 'Lesson',
              lessons: sources.map((row) => ({
                recordId: row.id,
                explanation: 'A short explanation.',
                examples: [{
                  original: 'A teaching segment.',
                  explanation: 'A short explanation.',
                }],
              })),
            }),
          },
        },
      ],
    });
  };
  try {
    for (const base of ['https://api.example.test/v1', 'https://api.deepseek.com']) {
      const script = await generateScript(sources, 'en', 'zh', {
        openai_api_key: 'test-only-key',
        podcast_model: 'test-model',
        openai_base_url: base,
      });
      assert.equal(script.segments.length, 20);
      sources.forEach((row, index) => {
        assert.equal(script.segments[index * 4].spokenText, row.kind === 'word' ? row.context : row.text);
        assert.equal(script.segments[index * 4 + 2].spokenText, 'For example, A teaching segment.');
      });
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('podcast stream allows frame overhead above 1 MiB for a short completed script', async () => {
  const { readScriptCompletion } = await import('../src/server/podcasts/provider');
  const encoder = new TextEncoder();
  const frame = encoder.encode(`data: ${JSON.stringify({
    id: 'chatcmpl-' + 'x'.repeat(52),
    object: 'chat.completion.chunk',
    model: 'deepseek-flash',
    choices: [{ index: 0, delta: { reasoning_content: 'planning' }, finish_reason: null }],
  })}\n\n`);
  const completion = 'data: {"choices":[{"delta":{"content":"short script"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
  let remaining = Math.ceil(1_200_000 / frame.length);
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (remaining-- > 0) controller.enqueue(frame);
      else {
        controller.enqueue(encoder.encode(completion));
        controller.close();
      }
    },
  });
  assert.equal(await readScriptCompletion(new Response(stream, {
    headers: { 'content-type': 'text/event-stream' },
  })), 'short script');
});

test('podcast scripts collect fragmented UTF-8 SSE and reject incomplete completions', async () => {
  const { readScriptCompletion } =
    await import('../src/server/podcasts/provider');
  const frames =
    'data: ' +
    JSON.stringify({
      choices: [{ delta: { content: '中文' }, finish_reason: null }],
    }) +
    '\r\n\r\ndata: ' +
    JSON.stringify({
      choices: [{ delta: { content: ' script' }, finish_reason: 'stop' }],
    }) +
    '\n\ndata: [DONE]\n\n';
  const encoded = new TextEncoder().encode(frames);
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < encoded.length; i += 7)
        controller.enqueue(encoded.slice(i, i + 7));
      controller.close();
    },
  });
  assert.equal(
    await readScriptCompletion(
      new Response(body, { headers: { 'content-type': 'text/event-stream' } })
    ),
    '中文 script'
  );
  assert.equal(
    await readScriptCompletion(
      new Response(frames, { headers: { 'content-type': 'application/json' } })
    ),
    '中文 script'
  );
  await assert.rejects(
    readScriptCompletion(
      new Response(
        'data: ' +
          JSON.stringify({ choices: [{ delta: { content: 'partial' } }] }) +
          '\n\ndata: [DONE]\n\n',
        { headers: { 'content-type': 'text/event-stream' } }
      )
    ),
    /SCRIPT_TRUNCATED/
  );
});

test('teaching order keeps each utterance and example with its immediate explanation', () => {
  const segments = Array.from({ length: 36 }, (_, i) => ({
    language: i % 2 === 0 ? 'ja' : 'fr',
    sourceRecordIds: [`point-${Math.floor(i / 6)}`],
    spokenText: 'Example or explanation',
  }));
  const raw = { title: 'Immediate explanation', segments };
  const sources = Array.from({ length: 6 }, (_, i) => ({ id: `point-${i}` }));
  const script = validateScript(raw, sources, 'ja', 'fr');
  assert.equal(validateTeachingOrder(script, 'ja', 'fr').segments.length, 36);
  assert.throws(
    () =>
      validateTeachingOrder(
        { ...script, segments: segments.slice(1) },
        'ja',
        'fr'
      ),
    /SCRIPT_TEACHING_ORDER/
  );
  assert.throws(
    () =>
      validateTeachingOrder(
        {
          ...script,
          segments: segments.map((s, i) =>
            i === 3 ? { ...s, language: 'ja' } : s
          ),
        },
        'ja',
        'fr'
      ),
    /SCRIPT_TEACHING_ORDER/
  );
  assert.throws(
    () =>
      validateTeachingOrder(
        {
          ...script,
          segments: segments.map((s, i) =>
            i === 3 ? { ...s, sourceRecordIds: ['point-1'] } : s
          ),
        },
        'ja',
        'fr'
      ),
    /SCRIPT_TEACHING_ORDER/
  );
});

test('record-specific teaching reads full word context and permits sentence phrase pairs', () => {
  const records = [
    {
      id: 'word',
      kind: 'word',
      text: 'stretch',
      context: 'We are in the final stretch of this project.',
    },
    {
      id: 'sentence',
      kind: 'sentence',
      text: 'She is ready to start.',
      context: '',
    },
  ];
  const segments = records.flatMap((r) =>
    Array.from({ length: r.kind === 'word' ? 4 : 10 }, (_, i) => ({
      language: i % 2 === 0 ? 'en' : 'zh',
      sourceRecordIds: [r.id],
      spokenText:
        i === 0 ? r.context || r.text : 'Short example or explanation.',
    }))
  );
  const script = validateScript(
    { title: 'Words and sentences', segments },
    records,
    'en',
    'zh'
  );
  assert.equal(
    validateTeachingOrder(script, 'en', 'zh', records).segments.length,
    14
  );
  assert.doesNotThrow(
    () =>
      validateTeachingOrder(
        {
          ...script,
          segments: segments.map((s, i) =>
            i === 1 ? { ...s, spokenText: '简'.repeat(46) + '。' } : s
          ),
        },
        'en',
        'zh',
        records
      )
  );
  assert.throws(
    () =>
      validateTeachingOrder(
        { ...script, segments: [...segments, ...segments.slice(-2)] },
        'en',
        'zh',
        records
      ),
    /SCRIPT_TEACHING_ORDER/
  );
  assert.doesNotThrow(
    () =>
      validateTeachingOrder(
        {
          ...script,
          segments: segments.map((s, i) =>
            i === 1 ? { ...s, spokenText: '第一句。第二句。第三句。' } : s
          ),
        },
        'en',
        'zh',
        records
      )
  );
  assert.throws(
    () =>
      validateTeachingOrder(
        {
          ...script,
          segments: segments.map((s, i) =>
            i === 0 ? { ...s, spokenText: 'stretch' } : s
          ),
        },
        'en',
        'zh',
        records
      ),
    /SCRIPT_ORIGINAL_SENTENCE/
  );
  assert.throws(
    () =>
      validateTeachingOrder(
        { ...script, segments: segments.filter((_, i) => i !== 2 && i !== 3) },
        'en',
        'zh',
        records
      ),
    /SCRIPT_TEACHING_ORDER/
  );
  assert.throws(
    () =>
      validateTeachingOrder(
        { ...script, segments: [...segments, ...segments.slice(0, 6)] },
        'en',
        'zh',
        records
      ),
    /SCRIPT_TEACHING_ORDER/
  );
});

test('concise complete episodes can publish without padding to four minutes', async () => {
  await seed('concise-episode');
  const row = await service.createEpisode('concise-episode');
  const short = {
    ...providers(),
    speech: async () => ({
      audio: new Uint8Array([1, 2, 3]),
      durationMs: 10000,
    }),
  };
  for (let i = 0; i < 12; i++) await runner.runEpisode(row.id, {}, short);
  const ready = await service.ownedEpisode('concise-episode', row.id);
  assert.equal(ready.status, 'ready');
  assert.equal(ready.durationMs, 100000);
});

test('whole-episode timeline maps global seeks and transcript jumps across boundaries', async () => {
  const { podcastTimeAt, podcastPositionAt, podcastClock } =
    await import('../src/lib/podcast-timeline');
  const parts = [
    { durationMs: 6000 },
    { durationMs: 14000 },
    { durationMs: 10000 },
  ];
  assert.equal(podcastTimeAt(parts, 1, 3500), 9500);
  assert.deepEqual(podcastPositionAt(parts, 6000), { index: 1, offsetMs: 0 });
  assert.deepEqual(podcastPositionAt(parts, 19500), {
    index: 1,
    offsetMs: 13500,
  });
  assert.deepEqual(podcastPositionAt(parts, 99999), {
    index: 2,
    offsetMs: 10000,
  });
  assert.deepEqual(podcastPositionAt(parts, -1), { index: 0, offsetMs: 0 });
  assert.deepEqual(podcastPositionAt([], 100), { index: 0, offsetMs: 0 });
  assert.equal(podcastClock(262776), '4:22');
  assert.equal(podcastClock(podcastTimeAt(parts, 2, 0)), '0:20');
});

function testWav() {
  const wav = Buffer.alloc(44 + 4800);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(24000, 24);
  wav.writeUInt32LE(48000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(4800, 40);
  return wav;
}

test('Gemini WAV duration validates PCM and storage supports both formats', async () => {
  const { wavDuration } = await import('../src/server/podcasts/provider');
  const { audioContentType, writeAudio, readAudio } = await import('../src/server/podcasts/storage');
  const wav = testWav();
  assert.equal(wavDuration(wav), 100);
  assert.throws(() => wavDuration(wav.subarray(0, 40)), /INVALID_WAV/);
  const invalid = Buffer.from(wav);
  invalid.writeUInt32LE(1, 28);
  assert.throws(() => wavDuration(invalid), /INVALID_WAV/);
  invalid.writeUInt32LE(48000, 28);
  invalid.writeUInt32LE(4801, 40);
  assert.throws(() => wavDuration(invalid), /INVALID_WAV/);
  const prefix = 'podcasts/00000000-0000-0000-0000-000000000000/00000000-0000-0000-0000-000000000000';
  assert.equal(audioContentType(`${prefix}/0.wav`), 'audio/wav');
  assert.equal(audioContentType(`${prefix}/1.mp3`), 'audio/mpeg');
  assert.throws(() => audioContentType(`${prefix}/../0.wav`), /INVALID_AUDIO_KEY/);
  const originalEnv = (globalThis as any).__CF_ENV__;
  const stored = new Map<string, Uint8Array>();
  (globalThis as any).__CF_ENV__ = { PODCAST_BUCKET: {
    put: async (key: string, bytes: Uint8Array, options: any) => {
      assert.equal(options.httpMetadata.contentType, audioContentType(key));
      stored.set(key, bytes);
    },
    get: async (key: string) => ({ arrayBuffer: async () => stored.get(key)! }),
  } };
  try {
    await writeAudio(`${prefix}/0.wav`, wav, {});
    assert.deepEqual(await readAudio(`${prefix}/0.wav`, {}), new Uint8Array(wav));
  } finally { (globalThis as any).__CF_ENV__ = originalEnv; }
});

test('synthesis returns valid audio without a speech transcription request', async () => {
  const { synthesize } = await import('../src/server/podcasts/provider');
  const originalFetch = globalThis.fetch;
  const pair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify']
  );
  const privateKey = Buffer.from(
    await crypto.subtle.exportKey('pkcs8', pair.privateKey)
  ).toString('base64');
  const config = {
    podcast_google_credentials: JSON.stringify({
      project_id: 'test-project',
      client_email: 'test@example.test',
      private_key: `-----BEGIN PRIVATE KEY-----\n${privateKey}\n-----END PRIVATE KEY-----`,
    }),
  };
  const mp3 = new Uint8Array(417 * 5);
  for (let i = 0; i < 5; i++) mp3.set([255, 251, 144, 0], i * 417);
  let literal = false;
  const requests: string[] = [];
  globalThis.fetch = async (url, init) => {
    requests.push(String(url));
    if (String(url).includes('oauth2.googleapis.com'))
      return Response.json({ access_token: 'test-only-token' });
    const body = JSON.parse(String(init?.body));
    if (String(url).includes('texttospeech.googleapis.com')) {
      assert.equal(literal, true);
      assert.equal(body.voice.name, 'cmn-CN-Chirp3-HD-Puck');
      assert.equal(body.input.text, '这是自由清单。');
      if (literal) assert.equal('prompt' in body.input, false);
      else assert.equal(body.input.prompt.includes('host'), false);
      return Response.json({
        audioContent: Buffer.from(mp3).toString('base64'),
      });
    }
    if (String(url).includes('aiplatform.googleapis.com')) {
      assert.equal(literal, false);
      assert.equal(String(url), 'https://aiplatform.googleapis.com/v1/projects/test-project/locations/global/publishers/google/models/gemini-3.8-flash-lite-tts:generateContent');
      assert.equal(body.contents[0].parts[0].text, '这是自由清单。');
      assert.ok(body.contents[0].parts[0].speechMetadata.style);
      assert.deepEqual(body.generationConfig, {
        responseModalities: ['AUDIO'],
        speechConfig: { languageCode: 'cmn-CN', voiceConfig: { voice: 'Puck' } },
      });
      return Response.json({ candidates: [{ finishReason: 'STOP', content: {
        parts: [{ inlineData: { mimeType: 'audio/wav', data: testWav().toString('base64') } }],
      } }] });
    }
    throw new Error('Unexpected transcription request');
  };
  try {
    assert.ok(
      (await synthesize('这是自由清单。', 'zh', config)).durationMs === 100
    );
    literal = true;
    assert.ok(
      (await synthesize('这是自由清单。', 'zh', config, { literal: true }))
        .durationMs > 100
    );
    assert.equal(requests.length, 4);
    assert.ok(requests.every(url => url.includes('oauth2.googleapis.com') || url.includes('texttospeech.googleapis.com') || url.includes('aiplatform.googleapis.com')));

  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('manual materials include analyzed sentences and deduplicate across pages', async () => {
  const userId = 'manual-materials';
  await seed(userId);
  const [sample] = await db()
    .select()
    .from(schema.learningRecord)
    .where(eq(schema.learningRecord.id, `${userId}-0`));
  const createdAt = new Date(sample.createdAt.getTime() + 1000);
  const material = (suffix: string, text: string) => ({
    ...sample,
    id: `${userId}-${suffix}`,
    clientRecordId: `${userId}-${suffix}`,
    text,
    sourceLanguage: 'en',
    createdAt,
  });
  const sentence = {
    ...material('analyzed', 'The bridge has a steel structure.'),
    kind: 'sentence',
    sourceLanguage: 'en-US',
    analysis: 'Saved phrase analysis',
    createdAt: sample.createdAt,
  };
  await db().insert(schema.learningRecord).values([
    ...Array.from({ length: 120 }, (_, i) =>
      material(`duplicate-${i}`, i % 2 ? 'Structure' : 'structure.')
    ),
    ...Array.from({ length: 24 }, (_, i) => material(`word-${i}`, `word ${i}`)),
    sentence,
    { ...material('plain', 'A sentence without analysis.'), kind: 'sentence' },
  ]);

  const first = await service.manualMaterials(userId, 1);
  const second = await service.manualMaterials(userId, 2);
  const bothPages = [...first.rows, ...second.rows];
  assert.equal(first.rows.length, 20);
  assert.equal(first.hasMore, true);
  assert.equal(second.rows.length, 11);
  assert.equal(second.hasMore, false);
  assert.equal(new Set(bothPages.map((row) => row.fingerprint)).size, 31);
  assert.equal(bothPages.filter((row) => /^structure\.?$/i.test(row.text)).length, 1);
  assert.ok(first.rows.some((row) => row.id === sentence.id));
  const analyzed = await service.manualMaterials(userId, 1, 'sentence');
  assert.deepEqual(analyzed.rows.map((row) => row.id), [sentence.id]);
  assert.equal(analyzed.rows[0].sourceLanguage, 'en');
  assert.ok(await service.createEpisode(userId, new Date(), {
    recordIds: [sentence.id, `${userId}-word-1`],
  }));
});

test('manual generation requires an explicit podcast language choice', async () => {
  const userId = 'podcast-language-unset';
  await seed(userId);
  await db().update(schema.user).set({ podcastLanguageNotice: 1 })
    .where(eq(schema.user.id, userId));
  const selection = { recordIds: [`${userId}-0`] };
  assert.equal(await service.needsPodcastLanguage(userId), true);
  await assert.rejects(
    service.createEpisode(userId, new Date(), selection),
    /CONFIRM_PODCAST_LANGUAGE/
  );
  await service.setPreference(userId, { language: 'en' });
  assert.equal(await service.needsPodcastLanguage(userId), false);
  assert.equal((await service.createEpisode(userId, new Date(), selection)).translationLanguage, 'en');
});

test('manual generation accepts one chosen sentence and charges 15 only at publication', async () => {
  await seed('manual-one');
  await db().update(schema.learningRecord).set({ kind: 'sentence', analysis: 'Saved analysis' })
    .where(eq(schema.learningRecord.id, 'manual-one-0'));
  assert.equal((await service.preference('manual-one')).enabled, 0);
  assert.deepEqual((await service.manualMaterials('manual-one', 1, 'sentence')).rows.map((r: any) => r.id), ['manual-one-0']);
  await assert.rejects(
    service.createEpisode('manual-one', new Date(), { recordIds: ['trial-0'] }),
    /INVALID_PODCAST_SELECTION/
  );
  const row = await service.createEpisode('manual-one', new Date(), { recordIds: ['manual-one-0'] });
  const fake = {
    ...providers(),
    script: async ([record]: any[]) => ({
      title: 'One sentence',
      segments: [
        { language: 'ja', sourceRecordIds: [record.id], spokenText: record.text },
        { language: 'en', sourceRecordIds: [record.id], spokenText: 'A brief explanation.' },
      ],
    }),
  };
  assert.equal((await getMembershipCredits('manual-one')).balance, 100);
  for (let i = 0; i < 4; i++) await runner.runEpisode(row.id, {}, fake);
  assert.equal((await service.ownedEpisode('manual-one', row.id)).status, 'ready');
  const membership = await getMembershipCredits('manual-one');
  assert.equal(membership.balance, 85);
  assert.deepEqual(await getPodcastQuota('manual-one', membership), { used: 1, limit: 1, remaining: 0 });
  await assert.rejects(
    service.createEpisode('manual-one', new Date(), { recordIds: ['manual-one-0'] }),
    /PODCAST_MONTHLY_LIMIT/
  );
  assert.ok(await service.createEpisode('manual-one', new Date(membership.resetsAt), { recordIds: ['manual-one-0'] }));
});

test('automatic generation is opt-in and skips prior normalized words even after deletion', async () => {
  await seed('auto-fresh', true);
  const uid = 'auto-fresh';
  const { remove } = await import('../src/modules/learning/service');
  await assert.rejects(service.createEpisode(uid, new Date(), { automatic: true }), /PODCAST_AUTO_DISABLED/);
  await service.setPreference(uid, { enabled: true });
  const first = await service.createEpisode(uid, new Date(), { automatic: true });
  await complete(first.id);
  const previouslyUsed = (await service.sourcesFor(first.id)).map(({ record }: any) => record.id);
  await remove(uid, 'auto-fresh-0');
  const clone = async (id: string, text: string) => {
    const [sample] = await db().select().from(schema.learningRecord).where(eq(schema.learningRecord.id, 'auto-fresh-1'));
    await db().insert(schema.learningRecord).values({ ...sample, id, clientRecordId: id, text,
      lastPodcastAt: null, podcastFingerprint: null, createdAt: new Date() });
  };
  await clone('auto-fresh-repeat', '  単語０。 ');
  await db().update(schema.podcastPreference).set({ nextDueAt: null }).where(eq(schema.podcastPreference.userId, uid));
  await assert.rejects(service.createEpisode(uid, new Date(), { automatic: true }), /NOT_ENOUGH_MATERIAL/);
  for (let i = 0; i < 5; i++) await clone(`auto-fresh-new-${i}`, `新しい単語${i}`);
  const next = await service.createEpisode(uid, new Date(), { automatic: true });
  const chosen = (await service.sourcesFor(next.id)).map(({ record }: any) => record.id);
  assert.equal(chosen.length, 5);
  assert.ok(chosen.every((id: string) => !previouslyUsed.includes(id) && id !== 'auto-fresh-repeat'));
});

test('Pro cap accepts exactly 15 charges under concurrency, counts retries once, and is shared by manual and automatic creation', async () => {
  const uid = 'pro-monthly-podcasts';
  await seed(uid, true);
  const membership = await getMembershipCredits(uid);
  const attempt = (requestId: string) => withMembershipCharge({
    userId: uid, action: 'podcast', requestId,
  });
  await Promise.all([attempt('first'), attempt('first')]);
  const results = await Promise.allSettled(
    Array.from({ length: 19 }, (_, i) => attempt(`next-${i}`))
  );
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 14);
  assert.ok(results.every(result =>
    result.status === 'fulfilled' || result.reason.message === 'PODCAST_MONTHLY_LIMIT'
  ));
  assert.deepEqual(await getPodcastQuota(uid, membership), { used: 15, limit: 15, remaining: 0 });
  assert.equal((await getMembershipCredits(uid)).balance, 1275);

  await service.setPreference(uid, { enabled: true });
  await assert.rejects(
    service.createEpisode(uid, new Date(), { recordIds: [`${uid}-0`] }),
    /PODCAST_MONTHLY_LIMIT/
  );
  await assert.rejects(
    service.createEpisode(uid, new Date(), { automatic: true }),
    /PODCAST_MONTHLY_LIMIT/
  );
  const nextCycle = await getMembershipCredits(uid, new Date(membership.resetsAt));
  assert.deepEqual(await getPodcastQuota(uid, nextCycle), { used: 0, limit: 15, remaining: 15 });
});

test('claim increments attempts, caps OOM retries, marks exhausted rows failed, and preserves literal fallback', async () => {
  await seed('oom-cap');
  const row = await service.createEpisode('oom-cap');
  const t0 = new Date();

  // Simulate 3 OOM crashes (claims that never checkpoint before lease expires)
  const c1 = await service.claim(row.id, t0);
  assert.equal(c1?.attempts, 1);
  // Active lease cannot be claimed again
  assert.equal(await service.claim(row.id, new Date(t0.getTime() + 10_000)), null);

  const t1 = new Date(t0.getTime() + 160_000);
  const c2 = await service.claim(row.id, t1);
  assert.equal(c2?.attempts, 2);

  const t2 = new Date(t1.getTime() + 160_000);
  const c3 = await service.claim(row.id, t2);
  assert.equal(c3?.attempts, 3);

  // While 3rd lease is active, pendingIds must not prematurely fail it
  const stillActive = await service.pendingIds(25, new Date(t2.getTime() + 10_000));
  assert.ok(!stillActive.some((r: { id: string }) => r.id === row.id));
  assert.equal((await service.ownedEpisode('oom-cap', row.id))?.status, 'working');

  // Once 3rd lease expires, claim() / pendingIds() marks it failed and stops picking it up
  const t3 = new Date(t2.getTime() + 160_000);
  assert.equal(await service.claim(row.id, t3), null);
  const exhausted = await service.ownedEpisode('oom-cap', row.id);
  assert.equal(exhausted?.status, 'failed');
  assert.equal(exhausted?.errorCode, 'GENERATION_FAILED');
  assert.equal(exhausted?.attempts, 3);
  assert.equal(await runner.runEpisode(row.id, {}, providers()), false);

  // Verify literal fallback semantics: first attempt non-literal, retry literal
  await seed('literal-retry');
  const ep = await service.createEpisode('literal-retry');
  assert.equal(await runner.runEpisode(ep.id, {}, providers()), true); // script step
  const literalCalls: boolean[] = [];
  const trackingProviders = (fail: boolean) => ({
    ...providers(),
    speech: async (
      _text: string,
      _lang: string,
      _cfg: Record<string, string>,
      opts?: { literal?: boolean }
    ) => {
      literalCalls.push(Boolean(opts?.literal));
      if (fail) throw new Error('TTS_PROVIDER_FAILED');
      return { audio: new Uint8Array([1, 2, 3]), durationMs: 2000 };
    },
  });
  assert.equal(await runner.runEpisode(ep.id, {}, trackingProviders(true)), true);
  await db()
    .update(schema.podcastEpisode)
    .set({ retryAt: null })
    .where(eq(schema.podcastEpisode.id, ep.id));
  assert.equal(await runner.runEpisode(ep.id, {}, trackingProviders(false)), true);
  assert.deepEqual(literalCalls, [false, true]);
});
