import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createElement } from 'react';
import { and, eq } from 'drizzle-orm';
import { renderToStaticMarkup } from 'react-dom/server';

import { CreditVideoLinks } from '../src/components/credit-video-links';
import {
  creditVideoMetadata,
  normalizeCreditVideos,
  readCreditVideos,
} from '../src/lib/credit-video';

const directory = await mkdtemp(join(tmpdir(), 'tubitle-credit-video-'));
Object.assign(process.env, {
  DATABASE_PROVIDER: 'sqlite',
  DATABASE_URL: `file:${directory}/test.db`,
  NODE_ENV: 'test',
  AUTH_SECRET: 'credit-video-test-only',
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
const { user, credit } = await import('../src/config/db/schema');
const { withMembershipCharge, getMembershipCredits } =
  await import('../src/lib/membership-credits');
const subtitles = await import('../src/modules/subtitle-ai/service');
const video = { videoId: 'abcdefghijk', videoTitle: 'A YouTube video title' };
await db()
  .insert(user)
  .values(
    ['new-credit', 'legacy-credit', 'other-credit', 'no-title'].map((id) => ({
      id,
      name: id,
      email: `${id}@example.test`,
    }))
  );
after(async () => {
  await rm(directory, { recursive: true, force: true });
});

test('video metadata is validated, deduplicated and rendered as safe links with the complete title', () => {
  const title = '<script>alert(1)</script> & a very long title';
  const videos = normalizeCreditVideos([
    { ...video, videoTitle: title },
    video,
    { videoId: 'javascript:bad', videoTitle: 'Bad' },
  ]);
  assert.equal(videos.length, 1);
  assert.deepEqual(readCreditVideos(creditVideoMetadata(videos)), videos);
  assert.deepEqual(readCreditVideos('bad json'), []);
  const html = renderToStaticMarkup(
    createElement(CreditVideoLinks, { videos })
  );
  assert.match(html, /youtube\.com\/watch\?v=abcdefghijk/);
  assert.match(html, /&lt;script&gt;/);
  assert.ok(!html.includes('<script>'));
  assert.match(html, /noopener noreferrer/);
});
test('all video-related charges retain title snapshots without changing amounts or retry billing', async () => {
  for (const action of ['analysis', 'pdf', 'podcast', 'subtitle'] as const) {
    await withMembershipCharge({
      userId: 'new-credit',
      action,
      requestId: action,
      videos: [video],
    });
    await withMembershipCharge({
      userId: 'new-credit',
      action,
      requestId: action,
      videos: [{ ...video, videoTitle: 'Renamed later' }],
    });
  }
  const rows = await db()
    .select()
    .from(credit)
    .where(
      and(
        eq(credit.userId, 'new-credit'),
        eq(credit.transactionType, 'consume')
      )
    );
  assert.equal(rows.length, 4);
  assert.ok(
    rows.every(
      (row: { metadata: string | null }) =>
        readCreditVideos(row.metadata)[0]?.videoTitle === video.videoTitle
    )
  );
  assert.equal((await getMembershipCredits('new-credit')).balance, 81);
});
test('old charges remain unchanged when the video is reopened with a title', async () => {
  const input = {
    videoId: video.videoId,
    source: 'en',
    target: 'ja',
    cues: [{ text: 'Hello.', startMs: 0, endMs: 1000 }],
  };
  const task = await subtitles.start('legacy-credit', input, 'test-model');
  assert.equal(
    task.id,
    subtitles.translationIdentity(
      { ...input, videoTitle: 'New title' },
      'test-model'
    )
  );
  await subtitles.start(
    'legacy-credit',
    { ...input, videoTitle: 'New title' },
    'test-model'
  );
  const rows = await db()
    .select()
    .from(credit)
    .where(
      and(
        eq(credit.userId, 'legacy-credit'),
        eq(credit.transactionType, 'consume')
      )
    );
  assert.equal(rows.length, 1);
  assert.deepEqual(readCreditVideos(rows[0].metadata), []);
  assert.equal((await getMembershipCredits('legacy-credit')).balance, 98);
  await withMembershipCharge({
    userId: 'no-title',
    action: 'pdf',
    requestId: 'old-pdf',
  });
  await withMembershipCharge({
    userId: 'no-title',
    action: 'pdf',
    requestId: 'old-pdf',
    videos: [video],
  });
  await withMembershipCharge({
    userId: 'no-title',
    action: 'pdf',
    requestId: 'new-pdf',
    videos: [video],
  });
  const pdfs = await db()
    .select()
    .from(credit)
    .where(
      and(eq(credit.userId, 'no-title'), eq(credit.transactionType, 'consume'))
    );
  assert.equal(pdfs.length, 2);
  assert.equal(
    pdfs.filter(
      (row: { metadata: string | null }) =>
        readCreditVideos(row.metadata).length === 0
    ).length,
    1
  );
  assert.equal(
    pdfs.filter(
      (row: { metadata: string | null }) =>
        readCreditVideos(row.metadata).length === 1
    ).length,
    1
  );
  assert.equal((await getMembershipCredits('no-title')).balance, 98);
});
test('the credits history API displays and searches the saved title without exposing another account', async () => {
  const { testLogin } = await import('./helpers/login');
  const { GET } = await import('../src/routes/api/user/credits');
  const login = await testLogin('credits-title-api');
  await withMembershipCharge({
    userId: login.userId,
    action: 'subtitle',
    requestId: 'title-api',
    videos: [video],
  });
  const response = await GET({
    request: new Request(
      'http://localhost:3000/api/user/credits?search=YouTube',
      { headers: { cookie: login.cookie } }
    ),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.total, 1);
  assert.deepEqual(body.data.items[0].videos, [video]);
  assert.equal(body.data.items[0].description, 'AI subtitle translation');
});

test('PDF and analysis APIs carry the originating video title into their credit records', async () => {
  const { testLogin } = await import('./helpers/login');
  const { chargePdfDownload } = await import('../src/routes/api/credits');
  const { handleExtensionAnalysis } =
    await import('../src/routes/api/extension/analysis');
  const { saveConfigs } = await import('../src/modules/config/service');
  const login = await testLogin('credit-title-flows');
  const headers = {
    'content-type': 'application/json',
    origin: 'chrome-extension://' + 'a'.repeat(32),
    'x-tubitle-extension': '1',
    'x-tubitle-account': login.userId,
    cookie: login.cookie,
  };
  const pdf = await chargePdfDownload(
    new Request('http://localhost:3000/api/credits', {
      method: 'POST',
      headers,
      body: JSON.stringify({ requestId: crypto.randomUUID(), videos: [video] }),
    })
  );
  assert.equal(pdf.status, 200);
  await saveConfigs({
    openai_base_url: 'https://ai.example.test/v1',
    openai_api_key: 'test-only-key',
    openai_model: 'test-model',
  });
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      Response.json({
        choices: [
          {
            finish_reason: 'stop',
            message: { content: 'Translation: Hello.\nStructure: Greeting.' },
          },
        ],
      });
    const analysis = await handleExtensionAnalysis(
      new Request('http://localhost:3000/api/extension/analysis', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          sentence: 'Hello.',
          requestId: crypto.randomUUID(),
          targetLanguage: 'en',
          ...video,
        }),
      })
    );
    assert.equal(analysis.status, 200);
    await analysis.text();
  } finally {
    globalThis.fetch = original;
  }
  const rows = await db()
    .select()
    .from(credit)
    .where(
      and(
        eq(credit.userId, login.userId),
        eq(credit.transactionType, 'consume')
      )
    );
  assert.equal(rows.length, 2);
  assert.ok(
    rows.every(
      (row: { metadata: string | null }) =>
        readCreditVideos(row.metadata)[0]?.videoTitle === video.videoTitle
    )
  );
  assert.equal((await getMembershipCredits(login.userId)).balance, 98);
});
