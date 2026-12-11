import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import {
  summarizeSubtitleContext,
  translateSubtitleChunk,
} from '../src/core/ai/subtitle-translation';
import {
  addSubtitleUsage,
  needsSubtitleContext,
  subtitleLocalContext,
  type SubtitleWorkInput,
} from '../src/lib/subtitle-context';

const realFetch = globalThis.fetch;
after(() => {
  globalThis.fetch = realFetch;
});
const config = {
  openai_base_url: 'https://api.deepseek.com',
  openai_model: 'test',
  openai_api_key: 'test-only',
};
const input: SubtitleWorkInput = {
  videoId: 'abcdefghijk',
  source: 'en',
  target: 'ja',
  cues: Array.from({ length: 645 }, (_, i) => ({
    text: `Line ${i}: ${'word '.repeat(20)}`,
    startMs: i * 1000,
    endMs: i * 1000 + 999,
  })),
};

test('long-video neighbor context stays bounded even for oversized cues', () => {
  assert.ok(needsSubtitleContext(input));
  const local = subtitleLocalContext(input, 153, 182);
  assert.ok(local.length <= 16);
  assert.ok(local.every((row) => row.id < 153 || row.id >= 182));
  assert.ok(local.reduce((n, row) => n + row.text.length, 0) <= 2400);
  const oversized = {
    ...input,
    cues: input.cues.map((c) => ({ ...c, text: 'x'.repeat(6000) })),
  };
  assert.equal(
    subtitleLocalContext(oversized, 153, 182).reduce(
      (n, r) => n + r.text.length,
      0
    ),
    2400
  );
});

test('summary reads the full transcript once; translation has stable prefixes, local context and no thinking', async () => {
  const requests: any[] = [];
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    requests.push(body);
    const content =
      requests.length === 1
        ? 'Japanese translation brief'
        : JSON.stringify([{ id: 153, translation: '日本語です。' }]);
    return Response.json({
      usage: {
        prompt_tokens: 100,
        completion_tokens: 10,
        completion_tokens_details: { reasoning_tokens: 0 },
        prompt_cache_hit_tokens: 80,
        prompt_cache_miss_tokens: 20,
      },
      choices: [{ finish_reason: 'stop', message: { content } }],
    });
  };
  const record = (usage: any) => addSubtitleUsage(input, usage);
  const context = await summarizeSubtitleContext(input, config, record);
  await translateSubtitleChunk(input, 153, 154, config, context, record);
  // Return an invalid response on a different batch: it must still be counted.
  await assert.rejects(
    translateSubtitleChunk(input, 154, 155, config, context, record),
    /AI_ALIGNMENT_FAILED/
  );
  assert.equal(JSON.parse(requests[0].messages[1].content).length, 645);
  assert.deepEqual(
    requests[1].messages.slice(0, 2),
    requests[2].messages.slice(0, 2)
  );
  assert.ok(requests[1].messages[2].content.length < 4000);
  assert.ok(!requests[1].messages[2].content.includes('Line 0:'));
  for (const r of requests) assert.deepEqual(r.thinking, { type: 'disabled' });
  assert.deepEqual(input.tokenUsage, {
    calls: 3,
    missing: 0,
    input: 300,
    output: 30,
    reasoning: 0,
    cacheHit: 240,
    cacheMiss: 60,
  });
});

test('failed requests without usage are counted as unknown, not claimed to be free', async () => {
  const copy: SubtitleWorkInput = { ...input, tokenUsage: undefined };
  globalThis.fetch = async () =>
    Response.json({ error: 'busy' }, { status: 503 });
  await assert.rejects(
    summarizeSubtitleContext(copy, config, (u) => addSubtitleUsage(copy, u)),
    /AI_HTTP_503/
  );
  assert.equal(copy.tokenUsage?.calls, 1);
  assert.equal(copy.tokenUsage?.missing, 1);
});
