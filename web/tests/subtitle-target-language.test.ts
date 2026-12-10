import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { translateSubtitleChunk } from '../src/core/ai/subtitle-translation';

const originalFetch = globalThis.fetch;
after(() => {
  globalThis.fetch = originalFetch;
});
const config = {
  openai_base_url: 'https://ai.example.test/v1',
  openai_api_key: 'test-only',
  openai_model: 'test-model',
};
const input = {
  videoId: 'abcdefghijk',
  source: 'en',
  target: 'ja',
  cues: [
    {
      text: 'We talked about the weather and decided to go home before the rain.',
      startMs: 0,
      endMs: 5000,
    },
  ],
};
test('Japanese subtitle tasks reject Chinese output instead of applying it as a successful translation', async () => {
  globalThis.fetch = async () =>
    Response.json({
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: JSON.stringify([
              {
                id: 0,
                translation:
                  '我们谈论了天气，并决定在下雨之前回家。这就是为什么他们说应该早点出发。',
              },
            ]),
          },
        },
      ],
    });
  await assert.rejects(
    translateSubtitleChunk(input, 0, 1, config),
    /AI_TARGET_LANGUAGE_MISMATCH/
  );
});
test('the model request names Japanese explicitly and preserves the requested target', async () => {
  let prompt = '';
  globalThis.fetch = async (_url, init) => {
    prompt = JSON.parse(String(init?.body)).messages[0].content;
    return Response.json({
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: JSON.stringify([
              {
                id: 0,
                translation:
                  '天気について話し、雨が降る前に帰ることにしました。',
              },
            ]),
          },
        },
      ],
    });
  };
  assert.deepEqual(await translateSubtitleChunk(input, 0, 1, config), [
    '天気について話し、雨が降る前に帰ることにしました。',
  ]);
  assert.match(prompt, /Japanese \(ja\)/);
});

test('every supported target is explicitly named in the actual model request, without falling back to Chinese', async () => {
  const targets: Record<string, string> = {
    zh: 'Simplified Chinese',
    'zh-TW': 'Traditional Chinese',
    en: 'English',
    ja: 'Japanese',
    ko: 'Korean',
    fr: 'French',
    de: 'German',
    es: 'Spanish',
    pt: 'Portuguese',
    ru: 'Russian',
    it: 'Italian',
    ar: 'Arabic',
    th: 'Thai',
    vi: 'Vietnamese',
  };
  for (const [target, name] of Object.entries(targets)) {
    let prompt = '';
    globalThis.fetch = async (_url, init) => {
      prompt = JSON.parse(String(init?.body)).messages[0].content;
      return Response.json({
        choices: [
          {
            finish_reason: 'stop',
            message: { content: '[{"id":0,"translation":"Example"}]' },
          },
        ],
      });
    };
    await translateSubtitleChunk({ ...input, target }, 0, 1, config);
    assert.ok(prompt.includes(`into ${name} (${target})`), target);
    assert.ok(
      prompt.includes(`Write every translation in natural ${name} (${target})`),
      target
    );
  }
});
test('legitimate Japanese kanji-only titles and quoted Chinese terms are not rejected', async () => {
  const { subtitleTargetMismatch } = await import('../src/lib/subtitle-ai');
  assert.equal(
    subtitleTargetMismatch(
      ['東京都市計画研究資料', '国際経済政策研究報告書'],
      'ja'
    ),
    false
  );
  assert.equal(
    subtitleTargetMismatch(
      ['「这是什么」という中国語の表現を学びます。'],
      'ja'
    ),
    false
  );
  assert.equal(
    subtitleTargetMismatch(
      [
        '我们谈论了天气，并决定在下雨之前回家。这就是为什么他们说应该早点出发。',
      ],
      'zh'
    ),
    false
  );
});
