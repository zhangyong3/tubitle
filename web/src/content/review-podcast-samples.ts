import type { Locale } from '@/paraglide/runtime.js';
import englishSample from '@/content/review-podcast-sample.en.json';
import japaneseSample from '@/content/review-podcast-sample.ja.json';
import koreanSample from '@/content/review-podcast-sample.ko.json';
import traditionalSample from '@/content/review-podcast-sample.zh-TW.json';
import chineseSample from '@/content/review-podcast-sample.zh.json';

export const reviewPodcastSamples = {
  en: englishSample,
  zh: chineseSample,
  'zh-TW': traditionalSample,
  ja: japaneseSample,
  ko: koreanSample,
} satisfies Record<Locale, unknown>;
