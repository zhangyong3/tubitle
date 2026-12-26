import type { OnlineDictionaryResult } from '../../../extension/src/shared/online-dictionaries';
import type { WordNetLookup } from '@/lib/wordnet';

const FREE_DEF_1 =
  'The knowledge or skill acquired by a period of practical observation or participation in an activity.';
const FREE_DEF_2 =
  'An event or occurrence which leaves an impression on someone.';
const FREE_DEF_3 =
  'To observe, encounter, or undergo an event or situation directly.';

const WN_DEF_1 =
  'the accumulation of knowledge or skill that results from direct participation in events or activities';
const WN_DEF_2 =
  'an event as apprehended';

export const DEFAULT_DICT_SEED_WORD = 'experience';

export const DEFAULT_FREE_DICT_SEED: OnlineDictionaryResult = {
  lemma: 'experience',
  phonetics: ['/ɪkˈspɪə.ɹi.əns/', '/ɪkˈspɪɹ.i.əns/'],
  sourceUrl: 'https://en.wiktionary.org/wiki/experience',
  sourceLanguageName: 'English',
  senses: [
    {
      partOfSpeech: 'noun',
      definitions: [FREE_DEF_1],
      examples: [
        'She has five years of experience teaching English to adults.',
      ],
    },
    {
      partOfSpeech: 'noun',
      definitions: [FREE_DEF_2],
      examples: [
        'Living abroad for a year was an unforgettable experience.',
      ],
    },
    {
      partOfSpeech: 'verb',
      definitions: [FREE_DEF_3],
      examples: [
        'We experienced a few delays on our way to the airport.',
      ],
    },
  ],
};

export const DEFAULT_WORDNET_SEED: WordNetLookup = {
  lemma: 'experience',
  senses: [
    {
      partOfSpeech: 'noun',
      definitions: [WN_DEF_1],
      examples: [],
    },
    {
      partOfSpeech: 'noun',
      definitions: [WN_DEF_2],
      examples: [],
    },
  ],
};

const SEED_TRANSLATIONS: Record<string, Record<string, string>> = {
  zh: {
    [FREE_DEF_1]: '通过一段时间的实际观察或亲身参与活动而获得的知识或技能；经验。',
    [FREE_DEF_2]: '给人留下印象的事件或经历。',
    [FREE_DEF_3]: '亲身经历、遇到或感受到某件事或某种情况。',
    [WN_DEF_1]: '通过直接参与事件或活动而积累的知识或技能',
    [WN_DEF_2]: '亲身领会到的事件或经历',
  },
  'zh-TW': {
    [FREE_DEF_1]: '透過一段時間的實際觀察或親身參與活動而獲得的知識或技能；經驗。',
    [FREE_DEF_2]: '給人留下印象的事件或經歷。',
    [FREE_DEF_3]: '親身經歷、遇到或感受到某件事或某種情況。',
    [WN_DEF_1]: '透過直接參與事件或活動而累積的知識或技能',
    [WN_DEF_2]: '親身領會到的事件或經歷',
  },
  ja: {
    [FREE_DEF_1]: '実際の観察や活動への参加を通じて得られる知識や技能、経験。',
    [FREE_DEF_2]: '人の心に印象を残す出来事や体験。',
    [FREE_DEF_3]: '出来事や状況を直接見聞きしたり体験したりすること。',
    [WN_DEF_1]: '出来事や活動への直接的な参加によって蓄積される知識や技能',
    [WN_DEF_2]: '経験として捉えられる出来事',
  },
  ko: {
    [FREE_DEF_1]: '일정 기간의 실제 관찰이나 활동 참여를 통해 얻은 지식이나 기술, 경험.',
    [FREE_DEF_2]: '사람에게 깊은 인상을 남기는 사건이나 체험.',
    [FREE_DEF_3]: '어떤 사건이나 상황을 직접 겪거나 체험하다.',
    [WN_DEF_1]: '사건이나 활동에 직접 참여함으로써 축적되는 지식이나 기술',
    [WN_DEF_2]: '직접 받아들인 사건이나 경험',
  },
};

export function getSeededDictionaryLookup(
  word: string,
  queryLang: string,
  locale: string
): {
  freeDict: OnlineDictionaryResult;
  wordnet: WordNetLookup;
  translations: Map<string, string>;
} | null {
  if (
    queryLang !== 'en' ||
    word.trim().toLowerCase() !== DEFAULT_DICT_SEED_WORD
  ) {
    return null;
  }
  const localized = SEED_TRANSLATIONS[locale] ?? {};
  return {
    freeDict: DEFAULT_FREE_DICT_SEED,
    wordnet: DEFAULT_WORDNET_SEED,
    translations: new Map(Object.entries(localized)),
  };
}
