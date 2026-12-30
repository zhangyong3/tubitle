import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { DictionarySnapshot } from '../src/lib/dictionary-snapshots';

const dir = await mkdtemp(join(tmpdir(), 'tubitle-learning-'));
Object.assign(process.env, {
  DATABASE_PROVIDER: 'sqlite',
  DATABASE_URL: `file:${dir}/test.db`,
  AUTH_SECRET: 'isolated-learning-test-secret-not-a-real-credential',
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
    `--url=${process.env.DATABASE_URL}`,
    '--force',
  ],
  { stdio: 'pipe', env: process.env }
);
const { db } = await import('../src/core/db');
const { user, subscription, learningRecord } = await import('../src/config/db/schema');
const learning = await import('../src/modules/learning/service');
const { learningInput, videoLink } =
  await import('../src/lib/learning');
const { handleLearning } = await import('../src/routes/api/learning');
const { readLearningBody } = await import('../src/server/learning/api');
await db()
  .insert(user)
  .values([
    { id: 'alice', name: 'Alice', email: 'alice@example.test' },
    { id: 'bob', name: 'Bob', email: 'bob@example.test' },
  ]);
// Existing ownership/search tests use a paid account; dedicated tests below cover Free limits.
await db().insert(subscription).values({ id: 'alice-plan', userId: 'alice', subscriptionNo: 'alice-plan', subscriptionId: 'alice-plan', paymentProvider: 'test', status: 'active', productId: 'tubitle-pro-monthly', currentPeriodEnd: new Date(Date.now() + 86400000) });
after(async () => {
  await rm(dir, { recursive: true, force: true });
});
const input = {
  kind: 'sentence' as const,
  text: 'Keep showing up.',
  videoId: 'abcdefghijk',
  startSeconds: 134,
};

test('accepts bounded records and rejects forged ownership and malformed positions', () => {
  assert.ok(learningInput.safeParse(input).success);
  for (const bad of [
    { ...input, userId: 'bob' },
    { ...input, videoId: 'https://evil.test' },
    { ...input, startSeconds: -1 },
    { ...input, startSeconds: 1.5 },
    { ...input, endSeconds: 100 },
    { ...input, text: ' ' },
    { ...input, text: 'x'.repeat(2001) },
  ])
    assert.equal(learningInput.safeParse(bad).success, false);
});
test('video links preserve the source position', () => {
  assert.equal(videoLink('abcdefghijk', 134), 'https://www.youtube.com/watch?v=abcdefghijk&t=134s');
});
test('concurrent duplicate saves create a single owned record', async () => {
  const rows = await Promise.all(
    Array.from({ length: 5 }, () =>
      learning.create('alice', { ...input, clientRecordId: 'same-request' })
    )
  );
  assert.equal(new Set(rows.map((r) => r.id)).size, 1);
  assert.equal((await learning.list('alice')).total, 1);
});
test('another account cannot list, update, delete or export an owned record', async () => {
  const row = await learning.create('alice', {
    ...input,
    clientRecordId: 'private-record',
  });
  assert.equal((await learning.list('bob')).total, 0);
  assert.equal(await learning.updateStatus('bob', row.id, 'mastered'), null);
  await learning.remove('bob', row.id);
  assert.equal((await learning.exportRecords('bob')).length, 0);
  assert.ok(
    (await learning.exportRecords('alice')).some(
      (r: { id: string }) => r.id === row.id
    )
  );
});
test('search is literal; status and kind filters work; deleted records disappear', async () => {
  const row = await learning.create('alice', {
    ...input,
    kind: 'word',
    text: '100%_certain',
    clientRecordId: 'literal',
  });
  assert.equal((await learning.list('alice', { search: '%_' })).total, 1);
  await learning.updateStatus('alice', row.id, 'mastered');
  const filtered = await learning.list('alice', {
    kind: 'word',
    status: 'mastered',
  });
  assert.equal(filtered.total, 1);
  assert.equal(filtered.summary.mastered, 1);
  await learning.remove('alice', row.id);
  assert.equal((await learning.list('alice', { search: '%_' })).total, 0);
  assert.ok(
    !(await learning.exportRecords('alice')).some(
      (r: { id: string }) => r.id === row.id
    )
  );
  await assert.rejects(() =>
    learning.create('alice', { ...input, clientRecordId: 'literal' })
  );
});
test('API refuses anonymous reads and cross-origin writes', async () => {
  assert.equal(
    (await handleLearning(new Request('http://localhost:3000/api/learning')))
      .status,
    401
  );
  assert.equal(
    (
      await handleLearning(
        new Request('http://localhost:3000/api/learning', {
          method: 'PATCH',
          headers: {
            origin: 'https://evil.test',
            'content-type': 'application/json',
          },
          body: JSON.stringify(input),
        })
      )
    ).status,
    403
  );
});
test('batch deletion tombstones owned records and invalidates only their linked podcasts', async () => {
  const { eq } = await import('drizzle-orm');
  const { testLogin } = await import('./helpers/login');
  const { podcastEpisode, podcastSource } = await import('../src/config/db/schema');
  const login = await testLogin('batch-delete');
  const first = await learning.create(login.userId, { ...input, sourceLanguage: 'en' });
  const second = await learning.create(login.userId, { ...input, kind: 'word', text: 'keep' });
  const retained = await learning.create(login.userId, { ...input, text: 'Still in my library.' });
  const foreign = await learning.create('alice', { ...input, clientRecordId: 'foreign-batch-delete' });
  const episodeId = 'batch-delete-podcast';
  const now = new Date();
  await db().update(learningRecord).set({ lastPodcastAt: now }).where(eq(learningRecord.id, first.id));
  await db().insert(podcastEpisode).values({
    id: episodeId, userId: login.userId, kind: 'free', sourceLanguage: 'en', translationLanguage: 'zh',
    title: 'Saved podcast', status: 'ready', createdAt: now, expiresAt: new Date(now.getTime() + 60000),
  });
  await db().insert(podcastSource).values({ id: 'batch-delete-link', episodeId, recordId: first.id });
  const deleteBatch = (ids: string[]) => {
    globalThis.__minIntervalRateLimitStore = new Map();
    return handleLearning(new Request('http://localhost:3000/api/learning', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', cookie: login.cookie },
      body: JSON.stringify({ ids }),
    }));
  };
  assert.equal((await deleteBatch([])).status, 400);
  for (let i = 0; i < 2; i++) {
    const response = await deleteBatch([first.id, second.id, first.id, foreign.id]);
    assert.equal((await response.json()).code, 0);
  }
  assert.deepEqual((await learning.list(login.userId)).items.map((item: { id: string }) => item.id), [retained.id]);
  assert.ok((await learning.exportRecords('alice')).some((item: { id: string }) => item.id === foreign.id));
  const [deleted] = await db().select().from(learningRecord).where(eq(learningRecord.id, first.id));
  assert.equal(deleted.text, '');
  assert.match(deleted.podcastFingerprint, /^[a-f0-9]{64}$/);
  const [episode] = await db().select().from(podcastEpisode).where(eq(podcastEpisode.id, episodeId));
  assert.equal(episode.status, 'deleting');
  assert.equal(episode.title, '');
});

test('request reader rejects oversized and non-JSON bodies', async () => {
  await assert.rejects(
    () =>
      readLearningBody(
        new Request('http://localhost/api', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: 'x'.repeat(33000) }),
        })
      ),
    /too large/
  );
  await assert.rejects(
    () =>
      readLearningBody(
        new Request('http://localhost/api', {
          method: 'POST',
          body: 'not-json',
        })
      ),
    /Expected JSON/
  );
});

test('extension target language changes only the authenticated account preference', async () => {
  const { testLogin } = await import('./helpers/login');
  const { eq } = await import('drizzle-orm');
  const { updateExtensionPreferences } = await import('../src/routes/api/extension/preferences');
  const login = await testLogin('target-language');
  await db().update(user).set({ locale: 'en-US', podcastLanguage: 'ja' }).where(eq(user.id, login.userId));
  const request = (body: unknown, account = login.userId, cookie = login.cookie) => new Request(
    'http://localhost:3000/api/extension/preferences',
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie,
        origin: 'chrome-extension://' + 'a'.repeat(32),
        'x-tubitle-extension': '1',
        'x-tubitle-account': account,
      },
      body: JSON.stringify(body),
    }
  );
  assert.equal((await updateExtensionPreferences(request({ targetLanguage: 'fr' }, 'bob'))).status, 401);
  assert.equal((await updateExtensionPreferences(request({ targetLanguage: 'unknown' }))).status, 400);
  assert.equal((await updateExtensionPreferences(request({ targetLanguage: 'zh-TW' }))).status, 200);
  const [account] = await db().select().from(user).where(eq(user.id, login.userId));
  assert.equal(account.locale, 'zh-TW');
  assert.equal(account.podcastLanguage, 'ja');
  const podcasts = await import('../src/modules/podcasts/service');
  assert.equal((await podcasts.preference(login.userId)).language, 'ja');
  const legacy = await testLogin('target-language-legacy');
  await db().update(user).set({ locale: 'fr', podcastLanguage: null }).where(eq(user.id, legacy.userId));
  const legacyRequest = request({ targetLanguage: 'ko' }, legacy.userId, legacy.cookie);
  assert.equal((await updateExtensionPreferences(legacyRequest)).status, 200);
  assert.equal((await podcasts.preference(legacy.userId)).language, 'fr');
});

test('account emails use the saved account language', async () => {
  const { testLogin } = await import('./helpers/login');
  const { eq } = await import('drizzle-orm');
  const { getAuth } = await import('../src/core/auth');
  const { saveConfigs } = await import('../src/modules/config/service');
  const login = await testLogin('account-email-locale');
  const [account] = await db()
    .update(user)
    .set({ locale: 'ja' })
    .where(eq(user.id, login.userId))
    .returning();
  const config = {
    email_provider: 'resend',
    email_verification_enabled: 'true',
    resend_api_key: 'test-only-resend-key',
    resend_sender_email: 'Tubitle <notices@example.test>',
  };
  const originalFetch = globalThis.fetch;
  const sent: { subject: string; html: string; text?: string }[] = [];
  globalThis.fetch = async (_url, init) => {
    sent.push(JSON.parse(String(init?.body)));
    return Response.json({ id: 'test-email' });
  };
  try {
    await saveConfigs(config);
    const auth = getAuth(config);
    const headers = new Headers({ 'accept-language': 'en-US' });
    await auth.api.requestPasswordReset({
      body: { email: account.email, redirectTo: 'http://localhost:3000/reset-password' },
      headers,
    });
    await auth.api.sendVerificationEmail({
      body: { email: account.email, callbackURL: 'http://localhost:3000/settings' },
      headers,
    });
    assert.equal(sent.length, 2);
    assert.match(sent[0].subject, /パスワードを再設定/);
    assert.match(sent[0].text ?? '', /このリンクの有効期限は1時間/);
    assert.match(sent[1].subject, /メールアドレスを確認/);
    assert.match(sent[1].html, /lang="ja"/);
  } finally {
    globalThis.fetch = originalFetch;
    await saveConfigs({ email_verification_enabled: 'false', resend_api_key: '', resend_sender_email: '' });
    getAuth({ email_verification_enabled: 'false' });
  }
});

test('extension upload API authenticates account, persists analysis and acknowledges deleted retries', async () => {
  const { testLogin } = await import('./helpers/login');
  const { handleExtensionLearning } =
    await import('../src/routes/api/extension/learning');
  const login = await testLogin('upload');
  const request = (data: unknown, cookie = login.cookie) => {
    globalThis.__minIntervalRateLimitStore = new Map();
    return new Request('http://localhost:3000/api/extension/learning', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie, origin: 'chrome-extension://' + 'a'.repeat(32), 'x-tubitle-extension': '1', 'x-tubitle-account': login.userId,
      },
      body: JSON.stringify(data),
    });
  };
  const { handleExtensionLearning: handle } = await import('../src/routes/api/extension/learning');
  for (const patch of [ { origin: 'https://evil.test' }, { 'x-tubitle-extension': '' } ]) {
    const req = request({ ...input, clientRecordId: 'blocked' });
    const headers = new Headers(req.headers);
    for (const [key, value] of Object.entries(patch)) headers.set(key, value!);
    globalThis.__minIntervalRateLimitStore = new Map();
    assert.equal((await handle(new Request(req, {headers}))).status, 403);
  }
  const switched = request({ ...input, clientRecordId: 'wrong-account' });
  switched.headers.set('x-tubitle-account', 'another-account');
  assert.equal((await handle(switched)).status, 401);
  const data = {
    ...input,
    clientRecordId: 'extension-analysis',
    analysis: '结构分析\n' + '这是一个例句。'.repeat(2000),
  };
  assert.equal(
    (await handleExtensionLearning(request({ ...data, userId: 'alice' })))
      .status,
    400
  );
  assert.equal(
    (await handleExtensionLearning(request(data, 'invalid'))).status,
    401
  );
  assert.equal((await handleExtensionLearning(request(data))).status, 200);
  assert.equal((await handleExtensionLearning(request(data))).status, 200);
  const rows = (await learning.list(login.userId)).items.filter(
    (row: { clientRecordId: string }) =>
      row.clientRecordId === data.clientRecordId
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].analysis, data.analysis);
  assert.equal(
    (await learning.list('alice')).items.some(
      (row: { clientRecordId: string }) =>
        row.clientRecordId === data.clientRecordId
    ),
    false
  );
  await learning.remove(login.userId, rows[0].id);
  assert.equal((await handleExtensionLearning(request(data))).status, 200);
  assert.equal(
    (await learning.list(login.userId)).items.some(
      (row: { clientRecordId: string }) =>
        row.clientRecordId === data.clientRecordId
    ),
    false
  );
  assert.equal(
    (
      await handleExtensionLearning(
        request({
          ...data,
          clientRecordId: 'long',
          analysis: 'x'.repeat(50001),
        })
      )
    ).status,
    400
  );
  const { getAuth } = await import('../src/core/auth');
  await getAuth().api.signOut({ headers: new Headers({cookie: login.cookie}) });
  assert.equal((await handleExtensionLearning(request(data))).status, 401);
});

test('manual record creation is no longer available', async () => {
  assert.equal((await handleLearning(new Request('http://localhost:3000/api/learning', {method: 'POST'}))).status, 405);
});


test('extension account discovery accepts credentialed GET without Origin but still validates session and writes', async () => {
  const { eq } = await import('drizzle-orm');
  const { testLogin } = await import('./helpers/login');
  const { handleExtensionLearning } = await import('../src/routes/api/extension/learning');
  const { authorizeExtension } = await import('../src/server/learning/extension-auth');
  const login = await testLogin('no-origin');
  const image = 'https://example.test/avatar.png';
  await db().update(user).set({ image }).where(eq(user.id, login.userId));
  const headers = { cookie: login.cookie, 'x-tubitle-extension': '1' };
  const url = 'http://localhost:3000/api/extension/learning';
  const access = await authorizeExtension(new Request(url, { headers }));
  assert.equal(access.response?.status, undefined);
  assert.equal(access.userId, login.userId);
  globalThis.__minIntervalRateLimitStore = new Map();
  const profile = await handleExtensionLearning(new Request(url, { headers }));
  assert.equal(profile.status, 200);
  assert.equal((await profile.json()).data.image, image);
  for (const extra of [{ origin: 'https://evil.test' }, { origin: 'null' }, { 'x-tubitle-extension': '' }] as Record<string, string>[]) {
    const denied = await authorizeExtension(new Request(url, { headers: { ...headers, ...extra } }));
    assert.equal(denied.response?.status, 403);
  }
  const anonymous = await authorizeExtension(new Request(url, { headers: { 'x-tubitle-extension': '1' } }));
  assert.equal(anonymous.response?.status, 401);
  const write = await authorizeExtension(new Request(url, { method: 'POST', headers }));
  assert.equal(write.response?.status, 403);
});


test('library can refresh four loaded pages in a burst and still limits sustained reads', async () => {
  const { testLogin } = await import('./helpers/login');
  const login = await testLogin('library-pagination');
  globalThis.__minIntervalRateLimitStore = new Map();
  const realNow = Date.now;
  let now = realNow();
  Date.now = () => now;
  try {
    for (let page = 1; page <= 4; page++) {
      const response = await handleLearning(new Request(`http://localhost:3000/api/learning?page=${page}`, {
        headers: { cookie: login.cookie },
      }));
      assert.equal(response.status, 200, `page ${page}: ${await response.text()}`);
    }
    let limited: Response | undefined;
    for (let page = 5; page <= 30; page++) {
      const response = await handleLearning(new Request(`http://localhost:3000/api/learning?page=${page}`, {
        headers: { cookie: login.cookie },
      }));
      if (response.status === 429) { limited = response; break; }
      assert.equal(response.status, 200);
    }
    assert.ok(limited, 'a sustained burst must still be rate limited');
    assert.equal(limited.headers.get('retry-after'), '1');
    now += 30;
    const recovered = await handleLearning(new Request('http://localhost:3000/api/learning?page=1', {
      headers: { cookie: login.cookie },
    }));
    assert.equal(recovered.status, 200, 'read capacity recovers after an interval');
  } finally {
    Date.now = realNow;
    globalThis.__minIntervalRateLimitStore = new Map();
  }
});

test('enriches an existing word with saved dictionary content without duplicating or replacing notes', async () => {
  const { DICTIONARY_SNAPSHOT_PREFIX, readDictionarySnapshots } = await import('../src/lib/dictionary-snapshots');
  const word = { ...input, clientRecordId: 'saved-dictionary-regression', kind: 'word' as const, text: 'actually', note: 'my note' };
  const original = await learning.create('alice', word);
  const analysis = DICTIONARY_SNAPSHOT_PREFIX + JSON.stringify([{provider:'youdao',name:'有道词典',language:'en',lemma:'actually',senses:[{partOfSpeech:'adv.',definitions:['实际上'],examples:['It actually works.']}]}]);
  const enriched = await learning.create('alice', {...word, note:'',analysis});
  assert.equal(enriched.id, original.id);
  assert.equal(enriched.note, 'my note');
  assert.equal(readDictionarySnapshots(enriched.analysis)[0]?.senses[0]?.definitions[0], '实际上');
  await learning.create('alice', {...word,analysis:''});
  assert.equal((await learning.list('alice', { search: 'actually' })).items.find((item: {id:string}) => item.id === original.id)?.analysis, analysis);
});

test('renders saved dictionary definitions as text and rejects malformed snapshots', async () => {
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { SavedDictionaries } = await import('../src/blocks/saved-dictionaries');
  const { DICTIONARY_SNAPSHOT_PREFIX, readDictionarySnapshots } = await import('../src/lib/dictionary-snapshots');
  const value = DICTIONARY_SNAPSHOT_PREFIX + JSON.stringify([{provider:'youdao',name:'有道词典',language:'en',lemma:'actually',senses:[{partOfSpeech:'adv.',definitions:['实际上 <script>alert(1)</script>'],examples:[]}]}]);
  const html = renderToStaticMarkup(React.createElement(SavedDictionaries, { value }));
  assert.ok(html.includes('Youdao Dictionary'));
  assert.ok(!html.includes('有道词典'));
  assert.ok(html.includes('实际上 &lt;script&gt;'));
  assert.ok(!html.includes('<script>'));
  assert.deepEqual(readDictionarySnapshots(DICTIONARY_SNAPSHOT_PREFIX + '{bad'), []);
  assert.deepEqual(readDictionarySnapshots(DICTIONARY_SNAPSHOT_PREFIX + '[{"provider":"unknown"}]'), []);
});

test('renders newly synced Free Dictionary definitions, translations, examples and credits', async () => {
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { SavedDictionaries, SavedDictionarySource } = await import('../src/blocks/saved-dictionaries');
  const { DICTIONARY_SNAPSHOT_PREFIX, readDictionarySnapshots } = await import('../src/lib/dictionary-snapshots');
  const { learningPdfRow } = await import('../src/lib/learning-pdf');
  const { learningAnkiTsv } = await import('../src/lib/learning-anki');
  const { toPracticeCard } = await import('../src/lib/practice');
  const source = {
    provider: 'free-dictionary', name: 'FreeDictionaryAPI.com', language: 'en', lemma: 'community',
    translationLanguage: 'zh', sourceUrl: 'https://en.wiktionary.org/wiki/community',
    senses: [
      { partOfSpeech: 'noun', definitions: ['people in the same area'], examples: ['She served her community.'], definitionTranslations: ['社区居民'] },
      { partOfSpeech: 'noun', definitions: ['people with common interests'], examples: ['A community of scientists.'], definitionTranslations: ['志趣相投的人'] },
    ],
  };
  const word = {
    ...input, clientRecordId: 'free-dictionary-community', kind: 'word' as const, text: 'community',
    targetLanguage: 'zh', note: 'my note',
  };
  const initial = await learning.create('alice', word);
  const analysis = DICTIONARY_SNAPSHOT_PREFIX + JSON.stringify([source]);
  const saved = await learning.create('alice', { ...word, note: '', analysis });
  assert.equal(saved.id, initial.id);
  assert.equal(saved.note, 'my note');
  const record = { ...saved, createdAt: saved.createdAt.toISOString(), updatedAt: saved.updatedAt.toISOString() };
  assert.equal(readDictionarySnapshots(saved.analysis)[0]?.senses[0]?.definitionTranslations?.[0], '社区居民');
  assert.deepEqual(toPracticeCard(saved)?.dictionaryEntry, source);
  const html = renderToStaticMarkup(React.createElement(SavedDictionaries, { value: analysis }));
  assert.match(html, /FreeDictionaryAPI\.com[\s\S]*people in the same area[\s\S]*lang="zh"[^>]*>社区居民[\s\S]*<blockquote>She served her community\.<\/blockquote>/);
  assert.ok(html.includes(source.sourceUrl));
  const matchClue = renderToStaticMarkup(React.createElement(SavedDictionarySource, {
    source: toPracticeCard(saved)!.dictionaryEntry!, showLemma: false, showTranslations: false,
  }));
  assert.ok(matchClue.includes('people in the same area') && matchClue.includes('A community of scientists.'));
  assert.ok(!matchClue.includes('社区居民') && !matchClue.includes('志趣相投的人'));
  const pdfRow = learningPdfRow(record);
  const paragraphs = pdfRow.notes?.flatMap(note => note.paragraphs);
  assert.ok(paragraphs?.some(paragraph => paragraph.text === '社区居民'));
  assert.equal(pdfRow.hasWiktionary, true);
  assert.ok(!paragraphs?.some(paragraph => paragraph.text === 'CC BY-SA 4.0'));
  const anki = learningAnkiTsv([record]);
  assert.ok(anki.includes('社区居民') && anki.includes(source.sourceUrl));
  assert.deepEqual(readDictionarySnapshots(DICTIONARY_SNAPSHOT_PREFIX + JSON.stringify([
    { ...source, sourceUrl: 'javascript:alert(1)' },
  ])), []);
});

test('Free admits five concurrent additions, permits retries at the cap and does not refund deleted daily additions', async () => {
  const userId = 'free-daily';
  await db().insert(user).values({ id: userId, name: userId, email: `${userId}@example.test` });
  const attempts = await Promise.allSettled(Array.from({length: 12}, (_, i) => learning.create(userId, { ...input, clientRecordId: `daily-${i}` })));
  const saved = attempts.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
  assert.equal(saved.length, 5);
  assert.equal((await learning.list(userId)).total, 5);
  assert.ok(attempts.filter(r => r.status === 'rejected').every(r => r.status === 'rejected' && r.reason.reason === 'LEARNING_DAILY_LIMIT'));
  assert.equal((await learning.create(userId, { ...input, clientRecordId: saved[0].clientRecordId })).id, saved[0].id);
  await learning.remove(userId, saved[0].id);
  await assert.rejects(learning.create(userId, { ...input, clientRecordId: 'after-delete' }), { reason: 'LEARNING_DAILY_LIMIT' });
  assert.equal((await learning.list(userId)).total, 4);
  assert.equal(await learning.create(userId, { ...input, clientRecordId: saved[0].clientRecordId }, true), null);
});

test('Free caps active records at 100, releases storage on deletion and ignores yesterday for daily additions', async () => {
  const userId = 'free-total';
  await db().insert(user).values({ id: userId, name: userId, email: `${userId}@example.test` });
  const yesterday = new Date(Date.now() - 86400000);
  for (let i = 0; i < 100; i++) await db().insert(learningRecord).values({ ...learningInput.parse(input), id: `total-${i}`, userId, clientRecordId: `total-${i}`, createdAt: yesterday, updatedAt: yesterday, status: 'new' });
  await assert.rejects(learning.create(userId, { ...input, clientRecordId: 'total-over' }), { reason: 'LEARNING_TOTAL_LIMIT' });
  assert.equal((await learning.list(userId)).total, 100);
  await learning.remove(userId, 'total-0');
  await learning.create(userId, { ...input, clientRecordId: 'total-after-delete' });
  assert.equal((await learning.list(userId)).total, 100);
});

test('Pro has no daily or total record cap and expired Pro uses Free limits', async () => {
  for (const userId of ['library-pro', 'library-expired']) {
    await db().insert(user).values({ id: userId, name: userId, email: `${userId}@example.test` });
    await db().insert(subscription).values({ id: userId, userId, subscriptionNo: userId, subscriptionId: userId, paymentProvider: 'test', status: 'active', productId: 'tubitle-pro-monthly', currentPeriodEnd: new Date(Date.now() + (userId === 'library-pro' ? 86400000 : -86400000)) });
  }
  for (let i = 0; i < 105; i++) await learning.create('library-pro', { ...input, clientRecordId: `pro-${i}` });
  assert.equal((await learning.list('library-pro')).total, 105);
  for (let i = 0; i < 5; i++) await learning.create('library-expired', { ...input, clientRecordId: `expired-${i}` });
  await assert.rejects(learning.create('library-expired', { ...input, clientRecordId: 'expired-over' }), { reason: 'LEARNING_DAILY_LIMIT' });
});

test('extension discovery exposes plan and a sixth Free upload gets an actionable quota response', async () => {
  const { testLogin } = await import('./helpers/login');
  const { handleExtensionLearning } = await import('../src/routes/api/extension/learning');
  const login = await testLogin('free-upload-cap');
  const request = (body?: unknown) => {
    globalThis.__minIntervalRateLimitStore = new Map();
    return new Request('http://localhost:3000/api/extension/learning', { method: body ? 'POST' : 'GET', headers: {
      cookie: login.cookie, origin: 'chrome-extension://' + 'a'.repeat(32), 'x-tubitle-extension': '1', 'x-tubitle-account': login.userId, 'content-type': 'application/json',
    }, ...(body ? {body: JSON.stringify(body)} : {}) });
  };
  assert.equal((await (await handleExtensionLearning(request())).json()).data.plan, 'free');
  for (let i = 0; i < 5; i++) assert.equal((await handleExtensionLearning(request({...input, clientRecordId: `upload-${i}`}))).status, 200);
  const blocked = await handleExtensionLearning(request({...input, clientRecordId: 'upload-over'}));
  assert.equal(blocked.status, 403);
  assert.equal((await blocked.json()).data.reason, 'LEARNING_DAILY_LIMIT');
});

test('registration captures a validated browser time zone and refuses later profile edits to it', async () => {
  const { getAuth } = await import('../src/core/auth');
  const { eq } = await import('drizzle-orm');
  const response = await getAuth().api.signUpEmail({
    body: { name: 'Timezone', email: `timezone-${crypto.randomUUID()}@example.test`, password: 'Isolated-qa-password-123!' },
    headers: new Headers({cookie:'tubitle_registration_timezone=America%2FLos_Angeles'}), asResponse:true,
  });
  assert.equal(response.status, 200);
  const payload = await response.json();
  const cookie = response.headers.getSetCookie().map((value: string) => value.split(';')[0]).join('; ');
  const read = async () => (await db().select({zone:user.registrationTimeZone}).from(user).where(eq(user.id,payload.user.id)))[0].zone;
  assert.equal(await read(), 'America/Los_Angeles');
  await assert.rejects(getAuth().api.updateUser({headers:new Headers({cookie}),body:{name:'Still same zone', registrationTimeZone:'Asia/Tokyo'} as any}), /not allowed/);
  assert.equal(await read(), 'America/Los_Angeles');
});

test('learning additions count the registration-local day rather than the server day', async () => {
  const { quotaDayWindow } = await import('../src/lib/quota-timezone');
  const userId='library-timezone';
  await db().insert(user).values({id:userId,name:userId,email:`${userId}@example.test`,registrationTimeZone:'Pacific/Honolulu'});
  const {start} = quotaDayWindow(new Date(), 'Pacific/Honolulu');
  for(let i=0;i<5;i++) await db().insert(learningRecord).values({...learningInput.parse(input),id:`local-${i}`,userId,clientRecordId:`local-${i}`,createdAt:new Date(start.getTime()+1),updatedAt:new Date(),status:'new'});
  await assert.rejects(learning.create(userId,{...input,clientRecordId:'local-over'}),{reason:'LEARNING_DAILY_LIMIT'});
});

test('batched playback totals are idempotent, monotonic and separate from library record limits', async () => {
  const { learningActivity } = await import('../src/config/db/schema');
  const { eq } = await import('drizzle-orm');
  const userId = 'playback-statistics';
  await db().insert(user).values({id:userId,name:userId,email:`${userId}@example.test`});
  const clientId=crypto.randomUUID();
  const data={type:'activity' as const,clientId,days:[{day:new Date().toISOString().slice(0,10),sentences:10,durationMs:600000}]};
  await Promise.all([learning.saveActivity(userId,data),learning.saveActivity(userId,data)]);
  await learning.saveActivity(userId,{...data,days:[{...data.days[0],sentences:5,durationMs:300000}]});
  let rows=await db().select().from(learningActivity).where(eq(learningActivity.userId,userId));
  assert.equal(rows.length,1); assert.equal(rows[0].sentences,10); assert.equal(rows[0].durationMs,600000);
  await learning.saveActivity(userId,{...data,days:[{...data.days[0],sentences:12,durationMs:720000}]});
  rows=await db().select().from(learningActivity).where(eq(learningActivity.userId,userId));
  assert.equal(rows[0].sentences,12); assert.equal(rows[0].durationMs,720000);
  await learning.saveActivity(userId,{...data,clientId:crypto.randomUUID()});
  assert.equal((await db().select().from(learningActivity).where(eq(learningActivity.userId,userId))).length,2);
  assert.equal((await learning.list(userId)).total,0);
});

test('activity uploads require the session owner, reject invalid data and return account status without an extra GET', async () => {
  const {testLogin}=await import('./helpers/login');
  const {handleExtensionLearning}=await import('../src/routes/api/extension/learning');
  const login=await testLogin('activity-upload');
  const request=(body:unknown,owner=login.userId)=>{
    globalThis.__minIntervalRateLimitStore=new Map();
    return new Request('http://localhost:3000/api/extension/learning',{method:'POST',headers:{cookie:login.cookie,origin:'chrome-extension://'+'a'.repeat(32),'x-tubitle-extension':'1','x-tubitle-account':owner,'content-type':'application/json'},body:JSON.stringify(body)});
  };
  const body={type:'activity',clientId:crypto.randomUUID(),days:[{day:'2026-11-26',sentences:2,durationMs:600000}]};
  const saved=await handleExtensionLearning(request(body));
  assert.equal(saved.status,200);assert.equal((await saved.json()).data.userId,login.userId);
  assert.equal((await handleExtensionLearning(request(body,'wrong-account'))).status,401);
  for(const patch of [{days:[{day:'2026-02-31',sentences:2,durationMs:10}]},{days:[{day:'2026-11-26',sentences:-1,durationMs:10}]},{userId:'someone-else'}]) assert.equal((await handleExtensionLearning(request({...body,...patch}))).status,400);
  assert.equal((await learning.list(login.userId)).total,0);
});

test('date-range exports include all records for the account and exclude the next day', async () => {
  const start = new Date('2026-12-01T16:00:00.000Z');
  const end = new Date('2026-12-02T16:00:00.000Z');
  const owner = 'range-export';
  await db().insert(user).values({ id: owner, name: 'Export', email: 'export@example.test' });
  const rows = Array.from({ length: 25 }, (_, index) => ({
    ...input,
    kind: index % 2 ? 'word' : 'sentence',
    id: `range-${index}`,
    clientRecordId: `range-${index}`,
    userId: owner,
    context: '',
    translation: '',
    note: '',
    videoTitle: '',
    createdAt: new Date(start.getTime() + index * 1000),
    updatedAt: start,
  }));
  await db().insert(learningRecord).values([
    ...rows,
    { ...rows[0], id: 'range-before', clientRecordId: 'range-before', createdAt: new Date(start.getTime() - 1) },
    { ...rows[0], id: 'range-after', clientRecordId: 'range-after', createdAt: end },
    { ...rows[0], id: 'range-deleted', clientRecordId: 'range-deleted', deletedAt: start },
    { ...rows[0], id: 'range-other-user', clientRecordId: 'range-other-user', userId: 'bob' },
  ]);

  const exported = await learning.exportRecords(owner, { start, end });
  assert.deepEqual(exported.map((row: { id: string }) => row.id), rows.toReversed().map((row) => row.id));
});

test('flashcard sync is account scoped and ignores duplicate or older reviews', async () => {
  const { testLogin } = await import('./helpers/login');
  const { handleFlashcards } = await import('../src/routes/api/learning/flashcards');
  const owner = await testLogin('flashcard-owner');
  const stranger = await testLogin('flashcard-stranger');
  const record = await learning.create(owner.userId, { ...input, clientRecordId: 'android-review' });
  const reviewedAt = Math.floor(Date.now() / 1000) * 1000;
  const endpoint = 'http://localhost:3000/api/learning/flashcards';
  const request = (cookie: string, body?: object, origin = 'http://localhost:3000') => {
    globalThis.__minIntervalRateLimitStore = new Map();
    return new Request(endpoint + (body ? '' : '?id=' + record.id), {
      method: body ? 'POST' : 'GET',
      headers: { cookie, origin, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
  };
  const review = { recordId: record.id, reviewedAt, days: 3 };
  assert.equal((await handleFlashcards(request(stranger.cookie, review))).status, 404);
  assert.deepEqual((await (await handleFlashcards(request(stranger.cookie))).json()).data, []);
  assert.equal((await handleFlashcards(request(owner.cookie, review, 'https://example.test'))).status, 403);
  const first = await (await handleFlashcards(request(owner.cookie, review))).json();
  assert.equal(first.data.reviewDueAt, new Date(reviewedAt + 3 * 86_400_000).toISOString());
  for (const stale of [{ ...review, days: 1 }, { ...review, reviewedAt: reviewedAt - 1000 }]) {
    assert.deepEqual((await (await handleFlashcards(request(owner.cookie, stale))).json()).data, first.data);
  }
  assert.equal((await learning.list(owner.userId)).items[0].status, 'learning');
  await learning.remove(owner.userId, record.id);
  assert.equal((await handleFlashcards(request(owner.cookie, review))).status, 404);
});

test('sentence flashcards carry saved analysis for both older and newer records', async () => {
  const { toPracticeCard } = await import('../src/lib/practice');
  const sections = [
    '结构：主语和谓语',
    '词汇：semester',
    '短语：finish up',
    '句型分析：现在进行时',
    '语境背景：学期将结束',
  ].join('\n\n');
  const saved = {
    ...input, id: 'sentence-card', kind: 'sentence', text: 'I am finishing up the semester.',
    sourceLanguage: 'en', targetLanguage: 'zh', videoTitle: '', context: '', note: '',
    analysis: `翻译：我快结束这个学期了。\n\n${sections}`,
  };
  for (const translation of ['', '我快结束这个学期了。']) {
    const card = toPracticeCard({ ...saved, translation });
    assert.equal(card?.meaning, '我快结束这个学期了。');
    assert.equal(card?.sentenceAnalysis, sections);
  }
  const translationOnly = toPracticeCard({ ...saved, translation: '学期快结束了。', analysis: null });
  assert.equal(translationOnly?.meaning, '学期快结束了。');
  assert.equal(translationOnly?.sentenceAnalysis, undefined);
});

test('cloze blanks an attested phrase or saved word and grades the original form', async () => {
  const { toPracticeCard } = await import('../src/lib/practice');
  const { clozeMeaningHint, normalizeClozeAnswer, toClozeQuestion } = await import('../src/lib/practice-exercises');
  const saved = {
    ...input, id: 'cloze-card', kind: 'sentence', text: 'I came across an old friend at the station.',
    context: '', note: '', videoTitle: '', sourceLanguage: 'en', targetLanguage: 'zh',
    translation: '我在车站偶遇了一位老朋友。',
    analysis: '词汇：\n- station：车站\n**短语：**\n1. **head out**：出发\n2. **come across**：偶遇',
  };
  const card = toPracticeCard(saved)!;
  const cloze = toClozeQuestion(card);
  assert.deepEqual(cloze, { kind: 'cloze', card, before: 'I ', answer: 'came across', after: ' an old friend at the station.' });
  assert.equal(toClozeQuestion({ ...card, sentenceAnalysis: '短语：head out：出发' }), undefined);
  assert.equal(toClozeQuestion({ ...card, kind: 'word', text: 'station', context: card.text })?.answer, 'station');
  assert.equal(toClozeQuestion({ ...card, kind: 'word', text: 'car', context: 'She carried the parcel.' }), undefined);
  assert.equal(normalizeClozeAnswer('  CAME   ACROSS ', 'en'), 'came across');
  assert.notEqual(normalizeClozeAnswer('come across', 'en'), normalizeClozeAnswer(cloze!.answer, 'en'));
  assert.equal(clozeMeaningHint(cloze!).text, '偶遇');
  assert.equal(clozeMeaningHint({
    ...cloze!,
    card: { ...card, sentenceAnalysis: '短语：come across：偶然遇见。例句：I came across a friend.' },
  }).text, '偶然遇见。');
  assert.equal(clozeMeaningHint({
    ...cloze!,
    card: { ...card, sentenceAnalysis: '短语：\n- come across：偶然遇见\n- came across：不经意间遇到\n- head out：出发' },
  }).text, '偶然遇见\n不经意间遇到');
  assert.equal(clozeMeaningHint({
    ...cloze!,
    card: { ...card, sentenceAnalysis: undefined, meaning: '我偶然 came across 一位朋友。' },
  }).text, '我偶然 … 一位朋友。');
  assert.equal(clozeMeaningHint({
    ...cloze!,
    answer: 'station',
    card: {
      ...card, kind: 'word', text: 'station',
      dictionaryEntry: {
        provider: 'free-dictionary', name: 'Test', language: 'en', lemma: 'station',
        senses: [{ partOfSpeech: 'noun', definitions: ['A station is a place for trains.'], examples: [] }],
      },
    },
  }).text, 'A … is a place for trains.');
});

test('vocabulary questions use distinct saved expressions and avoid competing definitions', async () => {
  const { choiceRound, maskPracticeExpression } = await import('../src/lib/practice-exercises');
  const { toPracticeCard } = await import('../src/lib/practice');
  const fixtures = [
    ['postpone', 'delay'],
    ['defer', 'delay'],
    ['inspect', 'examine'],
    ['finish', 'complete'],
    ['discuss', 'talk about'],
  ].map(([text, translation]) => toPracticeCard({
    ...input, id: text, kind: 'word', text, translation, context: '', note: '',
    analysis: null, videoTitle: '', sourceLanguage: 'en', targetLanguage: 'en',
  })!);
  const questions = choiceRound(fixtures, () => 0.5);
  assert.equal(questions.length, 5);
  for (const question of questions) {
    assert.equal(new Set(question.options).size, 4);
    assert.ok(question.options.includes(question.answer));
    if (question.definition === 'delay')
      assert.ok(!question.options.includes(question.answer === 'defer' ? 'postpone' : 'defer'));
  }
  assert.deepEqual(choiceRound(fixtures.slice(0, 3)), []);
  assert.equal(maskPracticeExpression('I came across a friend. You may come across one, too.', 'come across', 'en'), 'I … a friend. You may … one, too.');
});

test('practice groups saved expressions, shares the review schedule, and counts retries once', async () => {
  const { randomUUID } = await import('node:crypto');
  const { eq } = await import('drizzle-orm');
  const { practiceAttempt } = await import('../src/config/db/schema');
  const { loadPractice, submitPractice } = await import('../src/modules/practice/service');
  const { handlePractice } = await import('../src/routes/api/learning/practice');
  const { DICTIONARY_SNAPSHOT_PREFIX } = await import('../src/lib/dictionary-snapshots');
  const { matchingRound } = await import('../src/lib/practice');
  const account = 'practice-test';
  const now = new Date('2026-12-11T16:10:00.000Z');
  await db().insert(user).values({
    id: account,
    name: 'Practice Test',
    email: 'practice@example.test',
    registrationTimeZone: 'Asia/Shanghai',
  });
  const fixtures = [
    ['put-off', 'put off', '推迟'],
    ['put-off-duplicate', 'Put off', '推迟'],
    ['put-off-other-meaning', 'put off', '使反感'],
    ['come-across', 'come across', '我在市场偶遇了一位旧友。'],
    ['take-for-granted', 'take for granted', '视为理所当然'],
    ['figure-out', 'figure out', '弄明白'],
    ['without-answer', 'bring up', ''],
  ];
  const definitions: Record<string, string> = {
    'put-off': 'To delay until a later time.',
    'put-off-duplicate': 'To delay until a later time.',
    'put-off-other-meaning': 'To cause someone to lose interest.',
    'come-across': 'To find by chance.',
    'take-for-granted': 'To assume without question.',
    'figure-out': 'To reach an understanding.',
  };
  for (const [id, text, translation] of fixtures) {
    const wordnet = id === 'come-across';
    const dictionaries: DictionarySnapshot[] = [{
      provider: wordnet ? 'wordnet' : 'free-dictionary',
      name: wordnet ? 'Open English WordNet' : 'FreeDictionaryAPI.com',
      language: 'en', lemma: text.toLowerCase(),
      senses: [{ partOfSpeech: 'verb', definitions: [definitions[id]], examples: [] }],
    }];
    if (wordnet) dictionaries.push({
      provider: 'bing', name: 'Bing', language: 'en', lemma: text,
      senses: [{ partOfSpeech: 'verb', definitions: ['To meet by chance.'], examples: ['I came across a friend.'] }],
    });
    const analysis = translation ? DICTIONARY_SNAPSHOT_PREFIX + JSON.stringify(dictionaries) : '';
    await db().insert(learningRecord).values({
      ...input, id, kind: 'word', userId: account, clientRecordId: id, text, translation, analysis,
      sourceLanguage: 'en', targetLanguage: id === 'figure-out' ? 'ja' : 'zh-CN',
      context: id === 'come-across' ? 'I came across an old friend at the market.' : 'They had to put off the meeting.',
      endSeconds: id === 'come-across' ? input.startSeconds + 4 : null,
      note: id === 'come-across' ? '' : '语境译文：他们不得不推迟会议。', videoTitle: 'Example', createdAt: new Date(now.getTime() - 86400000), updatedAt: now,
    });
  }

  const before = await loadPractice(account, now);
  assert.equal(before.due, 5);
  assert.equal(before.recall, null);
  assert.equal(before.match.length, 4);
  assert.equal(new Set(before.match.map(card => card.text.toLowerCase())).size, 4);
  assert.equal(before.match.find(card => card.text === 'come across')?.dictionaryEntry?.provider, 'wordnet');
  assert.equal(before.queue.find(card => card.id === 'come-across')?.endSeconds, input.startSeconds + 4);
  assert.equal(before.queue.find(card => card.id === 'come-across')?.contextTranslation, '我在市场偶遇了一位旧友。');
  assert.equal(before.queue.find(card => card.id === 'figure-out')?.endSeconds, null);
  assert.equal(before.match.find(card => card.text === 'figure out')?.answerLanguage, 'ja');
  assert.deepEqual(matchingRound(before.match.map(card => ({ ...card, dictionaryEntry: undefined }))), []);
  assert.equal(before.choice.length, 4);
  const question = before.choice.find(({ recordId }) => recordId === 'come-across');
  const lookup = question?.lookup;
  assert.deepEqual(question?.video, {
    videoId: input.videoId,
    startSeconds: input.startSeconds,
    endSeconds: input.startSeconds + 4,
  });
  assert.equal(lookup?.context, 'I came across an old friend at the market.');
  assert.equal(lookup?.contextTranslation, '我在市场偶遇了一位旧友。');
  assert.deepEqual(lookup?.sources.map(({ provider }) => provider), ['wordnet', 'bing']);
  assert.deepEqual(lookup?.sources[1].senses[0].examples, ['I came across a friend.']);
  assert.deepEqual(before.listening.map(({ id }) => id), ['come-across']);
  assert.equal(before.cloze.find(({ card }) => card.id === 'come-across')?.answer, 'came across');
  assert.deepEqual(before.cloze.find(({ card }) => card.id === 'come-across')?.sources, lookup?.sources);
  assert.equal(before.days.at(-1)?.day, '2026-12-12');

  const record = before.queue.find(card => card.meaning === '推迟')!;
  const first = { id: randomUUID(), recordId: record.id, result: 'again' as const };
  assert.equal(await submitPractice('bob', first, now), false);
  assert.deepEqual(await Promise.all([submitPractice(account, first, now), submitPractice(account, first, now)]), [true, true]);
  const attempts = await db().select().from(practiceAttempt).where(eq(practiceAttempt.userId, account));
  assert.equal(attempts.length, 1);
  const savedState = await db().select().from(learningRecord).where(eq(learningRecord.id, record.id));
  assert.equal(savedState[0].status, 'learning');
  assert.equal(savedState[0].reviewDueAt?.getTime(), now.getTime() + 600000);

  const later = new Date(now.getTime() + 60_000);
  await submitPractice(account, { ...first, id: randomUUID() }, later);
  const matched = before.match.find(card => card.text === 'come across')!;
  await submitPractice(account, { id: randomUUID(), recordId: matched.id, result: 'matched' }, later);
  const choice = { id: randomUUID(), recordId: matched.id, result: 'choice' as const };
  const cloze = { id: randomUUID(), recordId: matched.id, result: 'cloze' as const };
  assert.equal(await submitPractice(account, choice, later), true);
  assert.equal(await submitPractice(account, cloze, later), true);
  assert.equal(await submitPractice(account, cloze, later), true);
  assert.equal(await submitPractice('bob', choice, later), false);
  const afterPractice = await db().select().from(practiceAttempt).where(eq(practiceAttempt.userId, account));
  assert.equal(afterPractice.filter(({ result }: { result: string }) => result === 'cloze').length, 1);
  const stats = await loadPractice(account, later);
  assert.equal(stats.due, 4);
  assert.equal(stats.completed, 1);
  assert.equal(stats.practiced, 2);
  assert.equal(stats.recall, 0);
  assert.equal(stats.difficult[0].forgotten, 2);
  assert.equal(stats.days.at(-1)?.count, 2);
  const laterStats = await loadPractice(account, new Date(now.getTime() + 11 * 60_000));
  assert.equal(laterStats.due, 5);

  await learning.remove(account, record.id);
  assert.equal(await submitPractice(account, { ...first, id: randomUUID() }, later), false);
  assert.equal((await handlePractice(new Request('http://localhost:3000/api/learning/practice'))).status, 401);
});

test('channel subscriptions persist across requests and stay scoped to their owner', async () => {
  const { testLogin } = await import('./helpers/login');
  const { handleChannelSubscriptions } = await import('../src/routes/api/learning/channels');
  const owner = await testLogin('channel-owner');
  const stranger = await testLogin('channel-stranger');
  const channel = { id: 'UC' + 'c'.repeat(22), title: 'Subscribed channel', avatar: '' };
  let address = 30;
  function request(login: typeof owner, method: string, expected = login.userId) {
    const url = new URL('http://localhost:3000/api/learning/channels');
    if (method === 'DELETE') url.searchParams.set('id', channel.id);
    return new Request(url, {
      method,
      headers: {
        cookie: login.cookie,
        origin: url.origin,
        'content-type': 'application/json',
        'x-tubitle-account': expected,
        'cf-connecting-ip': '192.0.2.' + address++,
      },
      ...(method === 'POST' ? { body: JSON.stringify([channel, channel]) } : {}),
    });
  }

  const added = await handleChannelSubscriptions(request(owner, 'POST'));
  assert.equal(added.status, 200);
  await new Promise(resolve => setTimeout(resolve, 160));
  const fetched = await handleChannelSubscriptions(request(owner, 'GET'));
  assert.deepEqual((await fetched.json()).data, [channel]);
  const otherList = await handleChannelSubscriptions(request(stranger, 'GET'));
  assert.deepEqual((await otherList.json()).data, []);
  await new Promise(resolve => setTimeout(resolve, 160));
  assert.equal((await handleChannelSubscriptions(request(stranger, 'DELETE', owner.userId))).status, 409);
  assert.equal((await handleChannelSubscriptions(request(owner, 'DELETE'))).status, 200);
  await new Promise(resolve => setTimeout(resolve, 160));
  const removed = await handleChannelSubscriptions(request(owner, 'GET'));
  assert.deepEqual((await removed.json()).data, []);
});

test('beta codes grant Pro and spendable credits once without consuming registration invites', async () => {
  const { eq } = await import('drizzle-orm');
  const { betaRedemption, credit, inviteCode } =
    await import('../src/config/db/schema');
  const { adminOperations } = await import('../src/lib/admin-operations');
  const { executeAdmin } = await import('../src/server/admin/execute');
  const {
    createBetaCodes,
    createInviteCode,
    deleteInviteCode,
    redeemBetaCode,
    redeemInviteCode,
    validateInviteCode,
  } = await import('../src/modules/invite-codes/service');
  const { getMembershipCredits, getPodcastQuota, withMembershipCharge } =
    await import('../src/lib/membership-credits');
  const { planFor } = await import('../src/lib/learning-plan');
  const { MONTHLY_MEMBERSHIP_CREDITS, MEMBERSHIP_CREDIT_COSTS } =
    await import('../src/config/learning-plans');

  const accounts = [
    { id: 'beta-first', name: 'Beta first', email: 'beta-first@example.test' },
    {
      id: 'beta-second',
      name: 'Beta second',
      email: 'beta-second@example.test',
    },
  ];
  await db().insert(user).values(accounts);
  const params = {
    count: 2,
    maxUses: 1,
    trialDays: 40,
    bonusCredits: 123,
    expiresAt: new Date(Date.now() + 86400000),
  };
  const operation = adminOperations.find(
    (item) => item.name === 'beta_codes_create'
  )!;
  const input = { ...params, expiresAt: params.expiresAt.toISOString() };
  await assert.rejects(
    () =>
      executeAdmin(operation, input, {
        userId: 'alice',
        permissions: ['admin.invite_codes.write'],
      }),
    { message: 'Forbidden' }
  );
  const response = await executeAdmin(operation, input, {
    userId: 'alice',
    permissions: [operation.permission],
  });
  const {
    data: [shared, other],
  } = await response.json();
  assert.notEqual(shared.code, other.code);
  assert.equal((await validateInviteCode(shared.code)).valid, false);
  assert.equal(
    (await redeemInviteCode({ userId: accounts[0].id, code: shared.code })).ok,
    false
  );
  assert.deepEqual(await redeemBetaCode('alice', shared.code), {
    ok: false,
    error: 'BETA_ACTIVE_PRO',
  });

  const results = await Promise.all(
    accounts.map((account) =>
      redeemBetaCode(account.id, shared.code.toLowerCase())
    )
  );
  assert.equal(results.filter((result) => result.ok).length, 1);
  const [winner, loser] = results[0].ok ? accounts : [...accounts].reverse();
  const awarded = results.find((result) => result.ok)!;
  assert.deepEqual(await redeemBetaCode(loser.id, shared.code), {
    ok: false,
    error: 'BETA_CODE_EXHAUSTED',
  });
  assert.deepEqual(await redeemBetaCode(winner.id, shared.code), awarded);
  assert.deepEqual(await redeemBetaCode(winner.id, other.code), {
    ok: false,
    error: 'BETA_ALREADY_REDEEMED',
  });
  const [record] = await db()
    .select()
    .from(betaRedemption)
    .where(eq(betaRedemption.userId, winner.id));
  const [claim] = await db()
    .select()
    .from(inviteCode)
    .where(eq(inviteCode.id, shared.id));
  const [bonus] = await db()
    .select()
    .from(credit)
    .where(eq(credit.id, record.grantId));
  assert.equal(claim.usedCount, 1);
  assert.equal(+bonus.expiresAt!, +record.proEndsAt);

  const membership = await getMembershipCredits(winner.id);
  assert.equal(membership.plan, 'pro');
  assert.equal(membership.subscription, null);
  assert.equal(
    membership.balance,
    MONTHLY_MEMBERSHIP_CREDITS.pro + params.bonusCredits
  );
  // Exhaust the monthly bucket to prove bonus credits are spendable and
  // podcast charges still count against the current period's quota.
  await db()
    .update(credit)
    .set({ remainingCredits: 0 })
    .where(eq(credit.id, membership.grantId));
  await withMembershipCharge({
    userId: winner.id,
    action: 'podcast',
    requestId: 'beta-bonus-only',
  });
  assert.equal((await getPodcastQuota(winner.id, membership)).used, 1);
  assert.equal(
    (await getMembershipCredits(winner.id)).balance,
    params.bonusCredits - MEMBERSHIP_CREDIT_COSTS.podcast
  );
  assert.equal(await planFor(winner.id, record.proEndsAt), 'free');
  const expiredMembership = await getMembershipCredits(winner.id, record.proEndsAt);
  assert.equal(expiredMembership.balance, MONTHLY_MEMBERSHIP_CREDITS.free);
  assert.equal(expiredMembership.bonusGrantId, undefined);

  await deleteInviteCode(other.id);
  assert.deepEqual(await redeemBetaCode(loser.id, other.code), {
    ok: false,
    error: 'INVALID_BETA_CODE',
  });
  const [expired] = await createBetaCodes({
    ...params,
    count: 1,
    note: '',
    createdBy: 'alice',
    expiresAt: new Date(0),
  });
  assert.deepEqual(await redeemBetaCode(loser.id, expired.code), {
    ok: false,
    error: 'BETA_CODE_EXPIRED',
  });
  const registration = await createInviteCode({ maxUses: 1, trialDays: 5 });
  assert.deepEqual(await redeemBetaCode(loser.id, registration.code), {
    ok: false,
    error: 'INVALID_BETA_CODE',
  });
  assert.equal(
    (await redeemInviteCode({ userId: loser.id, code: registration.code })).ok,
    true
  );
});

test('multi-source records validate source URLs, filter by sourceType, and unlock TTS listening practice', async () => {
  const { canListenToCard } = await import('../src/lib/practice-exercises');
  const { toPracticeCard } = await import('../src/lib/practice');
  const { handleToolLearning } = await import('../src/routes/api/tools/learning');
  const { testLogin } = await import('./helpers/login');

  assert.equal(
    learningInput.safeParse({
      kind: 'word',
      text: 'ubiquitous',
      videoId: '',
      startSeconds: 0,
      sourceType: 'web',
      sourceUrl: 'javascript:alert(1)',
    }).success,
    false
  );

  const login = await testLogin('multi-source-user');
  const postTool = (payload: Record<string, unknown>) =>
    handleToolLearning(
      new Request('http://localhost:3000/api/tools/learning', {
        method: 'POST',
        headers: {
          cookie: login.cookie,
          origin: 'http://localhost:3000',
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
      })
    );

  // Rejects non-tool sourceType (e.g. youtube)
  assert.equal(
    (
      await postTool({
        kind: 'word',
        text: 'ubiquitous',
        videoId: '',
        startSeconds: 0,
        sourceType: 'youtube',
      })
    ).status,
    400
  );
  await new Promise((r) => setTimeout(r, 170));

  // Accepts epub & dictionary records
  const epubResp = await postTool({
    clientRecordId: 'epub-rec-1',
    kind: 'word',
    text: 'ubiquitous',
    translation: '无处不在的',
    context: 'Notifications have become so ubiquitous in modern life.',
    contextParagraph:
      'Notifications have become so ubiquitous in modern life. Silence feels rare.',
    videoId: '',
    videoTitle: 'The Architecture of Focus · Chapter 1',
    startSeconds: 0,
    sourceType: 'epub',
    sourceLocator: JSON.stringify({
      bookHash: 'a94f1c8e20b7d312',
      cfi: 'epubcfi(/6/2!/4/2/1:0)',
    }),
  });
  assert.equal(epubResp.status, 200);
  await new Promise((r) => setTimeout(r, 170));

  const dictResp = await postTool({
    clientRecordId: 'dict-rec-1',
    kind: 'word',
    text: 'serendipity',
    translation: '机缘巧合',
    videoId: '',
    videoTitle: 'Tubitle Dictionary',
    startSeconds: 0,
    sourceType: 'dictionary',
  });
  assert.equal(dictResp.status, 200);

  const webSaved = await learning.create(login.userId, {
    clientRecordId: 'web-rec-1',
    kind: 'sentence',
    text: 'Genuine fluency depends on living paragraphs.',
    translation: '真正的流利度取决于鲜活的段落。',
    context: 'Genuine fluency depends on living paragraphs.',
    videoId: '',
    videoTitle: 'Tech Review Essay',
    startSeconds: 0,
    sourceType: 'web',
    sourceUrl:
      'https://techreview.example.com/post#:~:text=Genuine%20fluency%20depends',
  });
  assert.equal(webSaved?.sourceType, 'web');

  const epubOnly = await learning.list(login.userId, { sourceType: 'epub' });
  assert.equal(epubOnly.total, 1);
  assert.equal(epubOnly.items[0]?.sourceType, 'epub');

  const webCard = toPracticeCard({
    ...webSaved!,
    analysis: webSaved!.analysis ?? null,
    sourceLanguage: 'en',
    targetLanguage: 'zh',
  });
  assert.ok(webCard);
  assert.equal(canListenToCard(webCard), true);

  // YouTube records without endSeconds still stay out of listening mode
  const ytCard = toPracticeCard({
    id: 'yt-no-end',
    kind: 'sentence',
    text: 'Hello world',
    context: 'Hello world',
    translation: '你好世界',
    note: '',
    analysis: null,
    videoId: 'abcdefghijk',
    videoTitle: 'YT',
    startSeconds: 10,
    endSeconds: null,
    sourceType: 'youtube',
    sourceLanguage: 'en',
    targetLanguage: 'zh',
  });
  assert.ok(ytCard);
  assert.equal(canListenToCard(ytCard), false);
});

test('Anki TSV export embeds click-to-play YouTube clip, collapsed dictionary, and structured sentence analysis', async () => {
  const { learningAnkiTsv } = await import('../src/lib/learning-anki');
  const { DICTIONARY_SNAPSHOT_PREFIX } = await import(
    '../src/lib/dictionary-snapshots'
  );
  const dict: DictionarySnapshot = {
    provider: 'free-dictionary',
    name: 'Wiktionary',
    language: 'en',
    lemma: 'procrastinate',
    phonetics: ['/prəˈkræs.tɪ.neɪt/'],
    sourceUrl: 'https://en.wiktionary.org/wiki/procrastinate',
    translationLanguage: 'zh',
    senses: [
      {
        partOfSpeech: 'verb',
        definitions: ['To delay taking action.'],
        examples: ['Stop procrastinating.'],
        definitionTranslations: ['拖延行动。'],
      },
    ],
  };
  const tsv = learningAnkiTsv([
    {
      id: 'w1',
      clientRecordId: 'w1',
      kind: 'word',
      text: 'procrastinate',
      sourceLanguage: 'en',
      targetLanguage: 'zh',
      context: 'Why do we procrastinate on important things?',
      translation: '拖延；耽搁',
      note: '语境译文：为什么我们总是在重要的事情上拖延？',
      analysis: DICTIONARY_SNAPSHOT_PREFIX + JSON.stringify([dict]),
      videoId: 'arj7oStGLkU',
      videoTitle: 'Inside the mind of a master procrastinator',
      startSeconds: 185,
      endSeconds: 193,
      sourceType: 'youtube',
      status: 'new',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 's1',
      clientRecordId: 's1',
      kind: 'sentence',
      text: 'Keep showing up every day.',
      sourceLanguage: 'en',
      targetLanguage: 'zh',
      context: 'Keep showing up every day.',
      translation: '每天坚持出现。',
      note: '日常打卡提醒',
      analysis: [
        '结构：祈使句，keep doing sth. 表示持续做某事。',
        '短语：',
        '- show up：出现，露面',
      ].join('\n'),
      videoId: 'UF8uR6Z6KLc',
      videoTitle: 'Stanford Commencement',
      startSeconds: 612,
      endSeconds: null,
      sourceType: 'youtube',
      status: 'learning',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ]);

  const dataLines = tsv
    .trimEnd()
    .split('\n')
    .filter((line) => !line.startsWith('#'));
  assert.equal(dataLines.length, 2);

  // Word card checks: front speaker button, no top hero card when dictionary exists,
  // click-to-play embed URL, nightMode styles, collapsed dictionary with phonetics + speaker
  const wordRow = dataLines[0]!;
  assert.ok(wordRow.includes('speechSynthesis'));
  assert.ok(!wordRow.includes('<section class=""tt-hr"">'));
  assert.ok(
    wordRow.includes(
      'https://www.youtube.com/embed/arj7oStGLkU?start=185&amp;end=193&amp;autoplay=1'
    )
  );
  assert.ok(
    wordRow.includes(
      'data-t=""Why do we procrastinate on important things?""'
    )
  );
  assert.ok(wordRow.includes('https://i.ytimg.com/vi/arj7oStGLkU/hqdefault.jpg'));
  assert.ok(wordRow.includes('3:05 - 3:13 · 8s'));
  assert.ok(wordRow.includes('.nightMode .tt-anki'));
  assert.ok(wordRow.includes('<details class=""tt-dc"">'));
  assert.ok(!wordRow.includes('<details class=""tt-dc"" open>'));
  assert.ok(wordRow.includes('<div class=""tt-dp""><span dir=""auto"" class=""tt-ph"">/prəˈkræs.tɪ.neɪt/</span><button type=""button"" class=""tt-spk""'));
  assert.ok(wordRow.includes('<mark>procrastinate</mark>'));

  // Sentence card checks: estimated endSeconds fallback, structured analysis list, personal note
  const sentenceRow = dataLines[1]!;
  assert.ok(
    sentenceRow.includes(
      'https://www.youtube.com/embed/UF8uR6Z6KLc?start=612&amp;end='
    )
  );
  assert.ok(sentenceRow.includes('<ul class=""tt-al"">'));
  assert.ok(sentenceRow.includes('<span class=""tt-tm"">show up</span>'));
  assert.ok(sentenceRow.includes('日常打卡提醒'));

  // Non-YouTube sources: Web, EPUB, and Dictionary
  const multiSourceTsv = learningAnkiTsv([
    {
      id: 'web-1',
      clientRecordId: 'web-1',
      kind: 'word',
      text: 'resilience',
      sourceLanguage: 'en',
      targetLanguage: 'zh',
      context: '',
      contextParagraph: 'True resilience grows through deliberate recovery.',
      translation: '韧性；恢复力',
      note: '',
      analysis: null,
      videoId: '',
      videoTitle: 'How Teams Recover',
      startSeconds: 0,
      endSeconds: null,
      sourceType: 'web',
      sourceUrl: 'https://example.com/articles/resilience#:~:text=resilience',
      sourceLocator: JSON.stringify({ domain: 'example.com' }),
      status: 'new',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'epub-1',
      clientRecordId: 'epub-1',
      kind: 'sentence',
      text: 'Small habits compound into remarkable outcomes.',
      sourceLanguage: 'en',
      targetLanguage: 'zh',
      context: 'Small habits compound into remarkable outcomes.',
      translation: '微小的习惯会复利成非凡的结果。',
      note: '',
      analysis: null,
      videoId: '',
      videoTitle: 'Atomic Habits',
      startSeconds: 0,
      endSeconds: null,
      sourceType: 'epub',
      sourceLocator: JSON.stringify({
        bookTitle: 'Atomic Habits',
        chapter: 'Chapter 1: The Surprising Power',
      }),
      status: 'new',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'dict-1',
      clientRecordId: 'dict-1',
      kind: 'word',
      text: 'ephemeral',
      sourceLanguage: 'en',
      targetLanguage: 'zh',
      context: '',
      contextParagraph: 'Fame in the digital age is often ephemeral.',
      translation: '短暂的；转瞬即逝的',
      note: '',
      analysis: null,
      videoId: '',
      videoTitle: '',
      startSeconds: 0,
      endSeconds: null,
      sourceType: 'dictionary',
      status: 'new',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ]);

  const multiRows = multiSourceTsv
    .trimEnd()
    .split('\n')
    .filter((line) => !line.startsWith('#'));
  assert.equal(multiRows.length, 3);

  // Web card: contextParagraph rendered + highlighted, safe web URL link, no YouTube embed, tagged
  assert.ok(multiRows[0]!.includes('<mark>resilience</mark>'));
  assert.ok(multiRows[0]!.includes('https://example.com/articles/resilience'));
  assert.ok(multiRows[0]!.includes('tubitle::from::web'));
  assert.ok(!multiRows[0]!.includes('youtube.com/embed/'));

  // EPUB card: book title + chapter metadata, no YouTube embed, tagged
  assert.ok(multiRows[1]!.includes('Atomic Habits'));
  assert.ok(multiRows[1]!.includes('Chapter 1: The Surprising Power'));
  assert.ok(multiRows[1]!.includes('tubitle::from::epub'));
  assert.ok(!multiRows[1]!.includes('youtube.com/embed/'));

  // Dictionary card: contextParagraph example highlighted, tagged
  assert.ok(multiRows[2]!.includes('<mark>ephemeral</mark>'));
  assert.ok(multiRows[2]!.includes('tubitle::from::dictionary'));
  assert.ok(!multiRows[2]!.includes('youtube.com/embed/'));
});

test('Anki export charges 1 credit per 5 matched items and supports kind/source filtering', async () => {
  const { ankiExportCredits } = await import('../src/config/learning-plans');
  const { getMembershipCredits, withMembershipCharge } = await import(
    '../src/lib/membership-credits'
  );
  assert.equal(ankiExportCredits(0), 0);
  assert.equal(ankiExportCredits(1), 1);
  assert.equal(ankiExportCredits(5), 1);
  assert.equal(ankiExportCredits(6), 2);
  assert.equal(ankiExportCredits(10), 2);
  assert.equal(ankiExportCredits(11), 3);

  const userId = 'anki-credits-user';
  await db()
    .insert(user)
    .values({ id: userId, name: userId, email: `${userId}@example.test` });
  await db().insert(subscription).values({
    id: `${userId}-plan`,
    userId,
    subscriptionNo: `${userId}-plan`,
    subscriptionId: `${userId}-plan`,
    paymentProvider: 'test',
    status: 'active',
    productId: 'tubitle-pro-monthly',
    currentPeriodEnd: new Date(Date.now() + 86400000),
  });

  // Seed 6 records: 4 YouTube words + 2 Web sentences
  for (let i = 0; i < 4; i++) {
    await learning.create(userId, {
      ...input,
      kind: 'word',
      text: `word-${i}`,
      clientRecordId: `anki-w-${i}`,
      sourceType: 'youtube',
    });
  }
  for (let i = 0; i < 2; i++) {
    await learning.create(userId, {
      ...input,
      kind: 'sentence',
      text: `Sentence ${i}.`,
      videoId: '',
      startSeconds: 0,
      clientRecordId: `anki-s-${i}`,
      sourceType: 'web',
      sourceUrl: 'https://example.com/post',
    });
  }

  const start = new Date(Date.now() - 86400000);
  const end = new Date(Date.now() + 86400000);
  const allMatched = await learning.exportRecords(userId, {
    start,
    end,
    kinds: ['word', 'sentence'],
    sources: ['youtube', 'web'],
  });
  assert.equal(allMatched.length, 6);
  const wordsOnly = await learning.exportRecords(userId, {
    start,
    end,
    kinds: ['word'],
    sources: ['youtube'],
  });
  assert.equal(wordsOnly.length, 4);

  const before = (await getMembershipCredits(userId)).balance;
  const reqId = '11111111-1111-4111-8111-111111111111';
  await withMembershipCharge({
    userId,
    action: 'anki',
    credits: ankiExportCredits(allMatched.length),
    requestId: reqId,
  });
  // Idempotent retry with same requestId should not double-charge
  await withMembershipCharge({
    userId,
    action: 'anki',
    credits: ankiExportCredits(allMatched.length),
    requestId: reqId,
  });
  const after = (await getMembershipCredits(userId)).balance;
  assert.equal(before - after, 2);
});
