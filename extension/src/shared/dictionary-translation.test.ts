import { afterEach, expect, it, vi } from 'vitest';
import { localizeDictionaryResult, presentDictionaryResult, translateDictionaryText } from './dictionary-translation';
import { parseYoudao, type OnlineDictionaryResult } from './online-dictionaries';
import { LANGUAGES } from './languages';
import { DEFAULT_SETTINGS } from './settings';

const signal = () => new AbortController().signal;
afterEach(() => vi.unstubAllGlobals());
const bing: OnlineDictionaryResult = { lemma: 'learn', phonetics: ['/lɜːn/'], senses: [{ partOfSpeech: 'v.', definitions: ['学习'], examples: ['I learn Japanese. — 我学习日语。'] }] };

it('renders Bing and Youdao definitions in Japanese while retaining the original example and pronunciation', async () => {
  const youdao = parseYoudao({ ec: { word: { trs: [{ pos: 'v.', tran: '学习' }] } } }, 'learn', 'en');
  for (const raw of [bing, youdao]) {
    const translate = vi.fn(async (text: string) => text === '学习' ? '学ぶ' : '私は日本語を学びます。');
    const result = await localizeDictionaryResult(raw, 'ja', signal(), translate);
    expect(result.senses[0]?.definitions).toEqual(['学ぶ']);
    expect(translate).toHaveBeenCalledWith('学习', 'zh', 'ja', expect.any(AbortSignal));
    expect(raw.senses[0]?.definitions).toEqual(['学习']);
    expect(result.lemma).toBe('learn');
    if (raw === bing) {
      expect(result.phonetics).toEqual(['/lɜːn/']);
      expect(result.senses[0]?.examples).toEqual(['I learn Japanese. — 私は日本語を学びます。']);
    }
  }
});

it('relocalizes cached raw definitions when the target changes and preserves Traditional Chinese', async () => {
  const translate = vi.fn(async (_text: string, _source: string, target: string) => target === 'ja' ? '学ぶ' : target === 'zh-TW' ? '學習' : 'learn');
  for (const [target, expected] of [['ja', '学ぶ'], ['en', 'learn'], ['zh-TW', '學習']]) {
    expect((await localizeDictionaryResult(bing, target!, signal(), translate)).senses[0]?.definitions).toEqual([expected]);
  }
  translate.mockClear();
  expect((await localizeDictionaryResult(bing, 'zh', signal(), translate)).senses[0]?.definitions).toEqual(['学习']);
  expect(translate).not.toHaveBeenCalled();
});

it('fails explicitly instead of showing the wrong language when translation fails, is empty, or is cancelled', async () => {
  await expect(localizeDictionaryResult(bing, 'ja', signal(), async () => { throw new Error('offline'); })).rejects.toThrow('offline');
  await expect(localizeDictionaryResult(bing, 'ja', signal(), async () => '')).rejects.toThrow('有效译文');
  const controller = new AbortController();
  controller.abort();
  const translate = vi.fn();
  await expect(localizeDictionaryResult(bing, 'ja', controller.signal, translate)).rejects.toThrow();
  expect(translate).not.toHaveBeenCalled();
});

it('uses the selected Chrome Translator with the exact target from settings', async () => {
  const translate = vi.fn(async () => '学ぶ');
  const availability = vi.fn(async () => 'available');
  vi.stubGlobal('chrome', { storage: { local: { get: async () => ({ settings: { ...DEFAULT_SETTINGS, provider: 'chrome-local', targetLanguage: 'ja' } }) } } });
  vi.stubGlobal('Translator', { availability, create: async () => ({ translate }) });
  expect(await translateDictionaryText('学习', 'zh', 'ja', signal())).toBe('学ぶ');
  expect(availability).toHaveBeenCalledWith({ sourceLanguage: 'zh', targetLanguage: 'ja' });
  expect(translate).toHaveBeenCalledWith('学习', { signal: expect.any(AbortSignal) });
});

it.each(LANGUAGES.map(([code]) => code))('uses the selected %s target for Chinese dictionary glosses', async (target) => {
  const translate = vi.fn(async (text: string) => text);
  await localizeDictionaryResult(bing, target, signal(), translate);
  if (target === 'zh') expect(translate).not.toHaveBeenCalled();
  else {
    expect(translate.mock.calls).toEqual([
      ['学习', 'zh', target, expect.any(AbortSignal)],
      ['我学习日语。', 'zh', target, expect.any(AbortSignal)],
    ]);
  }
});

it('passes each side of a bilingual gloss with its actual source language', async () => {
  const raw = parseYoudao({ ce: { word: { trs: [{ '#text': 'study', '#tran': '学习' }] } } }, '学习', 'zh');
  const translate = vi.fn(async () => '学ぶ');
  const result = await localizeDictionaryResult(raw, 'ja', signal(), translate);
  expect(result.senses[0]?.definitions).toEqual(['学ぶ']);
  expect(translate.mock.calls).toEqual([
    ['study', 'en', 'ja', expect.any(AbortSignal)],
    ['学习', 'zh', 'ja', expect.any(AbortSignal)],
  ]);
});

it('retains dictionary entries when Chrome cannot translate them, and propagates cancellation', async () => {
  const error = new Error('Chrome 不支持此翻译语言对，请切换引擎');
  const translate = vi.fn(async () => { throw error; });
  expect(await presentDictionaryResult(bing, 'ja', signal(), translate)).toEqual({ result: bing, translationError: error.message });
  const controller = new AbortController();
  await expect(presentDictionaryResult(bing, 'ja', controller.signal, async () => {
    controller.abort();
    throw error;
  })).rejects.toMatchObject({ name: 'AbortError' });
});
