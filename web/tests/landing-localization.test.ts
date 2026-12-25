import assert from 'node:assert/strict';
import test from 'node:test';

import { getLearnYouTubeCopy } from '../src/content/learn-english-with-youtube';
import { getBilingualLandingCopy } from '../src/content/youtube-bilingual-subtitles';

function shape(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(shape);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, shape(child)])
    );
  }
  return typeof value;
}

for (const locale of ['ja', 'ko', 'zh-TW'] as const) {
  test(`landing pages contain complete local copy for ${locale}`, () => {
    const fallback = locale === 'zh-TW' ? 'zh' : 'en';
    for (const getCopy of [getLearnYouTubeCopy, getBilingualLandingCopy]) {
      const base = getCopy(fallback);
      const translated = getCopy(locale);
      assert.deepEqual(shape(translated), shape(base));
      for (const [key, value] of Object.entries(translated)) {
        // English learning examples and brand names may stay identical
        // within arrays, but an entire section must never fall back.
        assert.notDeepEqual(value, Reflect.get(base, key), `${locale}: ${key}`);
      }
    }
  });
}
