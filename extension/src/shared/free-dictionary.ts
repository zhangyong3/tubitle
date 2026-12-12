import type { OnlineDictionaryResult, OnlineSense } from './online-dictionaries';

export const FREE_DICTIONARY_NAME = 'FreeDictionaryAPI.com';
export const FREE_DICTIONARY_SITE = 'https://freedictionaryapi.com';
export const FREE_DICTIONARY_LICENSE = 'https://creativecommons.org/licenses/by-sa/4.0/';

interface FreeDictionarySense {
  definition?: string;
  examples?: string[];
  subsenses?: FreeDictionarySense[];
}

interface FreeDictionaryResponse {
  word?: string;
  entries: Array<{
    language?: { name?: string };
    partOfSpeech?: string;
    pronunciations?: Array<{ type: string; text: string }>;
    senses?: FreeDictionarySense[];
  }>;
  source?: { url?: string };
}

export function wiktionaryEntryUrl(word: string): string {
  return `https://en.wiktionary.org/wiki/${encodeURIComponent(word.replaceAll(' ', '_'))}`;
}

export function wiktionarySourceUrl(value: string | undefined, word: string): string {
  if (value) {
    try {
      const url = new URL(value);
      if (url.origin === 'https://en.wiktionary.org' && url.pathname.startsWith('/wiki/')) return url.href;
    } catch { /* Fall back to the entry URL. */ }
  }
  return wiktionaryEntryUrl(word);
}

function appendSenses(target: OnlineSense[], senses: FreeDictionarySense[], partOfSpeech: string) {
  for (const sense of senses) {
    if (target.length >= 20) return;
    const definition = sense.definition?.trim();
    if (definition) {
      target.push({ partOfSpeech, definitions: [definition], examples: sense.examples ?? [] });
    }
    if (sense.subsenses?.length) appendSenses(target, sense.subsenses, partOfSpeech);
  }
}

export async function lookupFreeDictionary(word: string, language: string, signal: AbortSignal): Promise<OnlineDictionaryResult> {
  const query = word.trim();
  const response = await fetch(`${FREE_DICTIONARY_SITE}/api/v1/entries/${language}/${encodeURIComponent(query)}`, {
    method: 'GET', credentials: 'omit', redirect: 'error', signal,
  });
  if (response.status === 404) return { lemma: query, senses: [] };
  if (!response.ok) throw new Error('词典暂不可用，请稍后重试');

  return parseFreeDictionary(await response.json(), query);
}

export function parseFreeDictionary(data: FreeDictionaryResponse, query: string): OnlineDictionaryResult {
  if (!Array.isArray(data?.entries)) throw new Error('词典暂不可用，请稍后重试');
  const lemma = data.word?.trim() || query;
  if (!data.entries.length) return { lemma, senses: [] };
  const senses: OnlineSense[] = [];
  const phonetics = new Set<string>();
  for (const entry of data.entries) {
    appendSenses(senses, entry.senses ?? [], entry.partOfSpeech ?? '');
    for (const pronunciation of entry.pronunciations ?? []) {
      const text = pronunciation.text?.trim();
      if (pronunciation.type === 'ipa' && text && phonetics.size < 3) phonetics.add(text);
    }
  }
  const sourceLanguageName = data.entries[0]?.language?.name;
  return { lemma, senses, phonetics: [...phonetics], sourceUrl: wiktionarySourceUrl(data.source?.url, lemma), sourceLanguageName };
}
