import { z } from 'zod';
export const DICTIONARY_SNAPSHOT_PREFIX = 'tubitle-dictionaries-v1:';
export const WIKTIONARY_LICENSE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/';
const snapshots = z.array(z.object({
  provider: z.enum(['free-dictionary', 'bing', 'youdao', 'wordnet', 'offline']),
  name: z.string().max(100), language: z.string().max(40), lemma: z.string().max(200),
  phonetics: z.array(z.string().max(200)).max(3).optional(),
  sourceUrl: z.string().max(2048).regex(/^https:\/\/en\.wiktionary\.org\/wiki\/[^\s]+$/).optional(),
  translationLanguage: z.string().max(35).regex(/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2}$/).optional(),
  senses: z.array(z.object({
    partOfSpeech: z.string().max(100),
    definitions: z.array(z.string().max(8000)).max(8),
    examples: z.array(z.string().max(2000)).max(3),
    definitionTranslations: z.array(z.string().max(8000).nullable()).max(8).optional(),
  })).max(20),
})).max(5);
export type DictionarySnapshot = z.infer<typeof snapshots>[number];
export function readDictionarySnapshots(value: string | null | undefined) {
  if (!value?.startsWith(DICTIONARY_SNAPSHOT_PREFIX) || value.length > 50000) return [];
  try {
    const result = snapshots.safeParse(JSON.parse(value.slice(DICTIONARY_SNAPSHOT_PREFIX.length)));
    if (!result.success) return [];
    return result.data.sort((a, b) => Number(b.provider === 'free-dictionary') - Number(a.provider === 'free-dictionary'));
  } catch { return []; }
}

export function localizeDictionaryName(
  source: Pick<DictionarySnapshot, 'provider' | 'name'>,
  labels: { bing: string; youdao: string; offline: string },
): string {
  if (source.provider === 'bing') return labels.bing;
  if (source.provider === 'youdao') return labels.youdao;
  if (source.provider === 'offline' && (!source.name || source.name === '离线词典')) {
    return labels.offline;
  }
  return source.name;
}
