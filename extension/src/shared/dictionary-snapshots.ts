import { DICTIONARY_SNAPSHOT_PREFIX, learningPlaybackPosition, syncRecordWithoutOfflineDictionary, type LearningOwner } from './learning-sync';
import { sendMessage } from './messaging';
import { saveDictionarySnapshot } from './sidebar-history';
export interface DictionarySnapshot {
  provider: string;
  name: string;
  language: string;
  lemma: string;
  phonetics?: string[];
  sourceUrl?: string;
  translationLanguage?: string;
  senses: Array<{ partOfSpeech: string; definitions: string[]; examples: string[]; definitionTranslations?: Array<string | null> }>;
}
export { DICTIONARY_SNAPSHOT_PREFIX } from './learning-sync';
export async function persistDictionarySnapshot(word: string, snapshot: DictionarySnapshot, days: number, recordId: string, owner: LearningOwner) {
  if (snapshot.provider === 'offline') return;
  const entries = await saveDictionarySnapshot(recordId, snapshot, days, owner);
  if (!owner) return;
  const entry = entries.find(item => item.type === 'dictionary' && item.id === recordId);
  if (entry?.type !== 'dictionary' || !entry.dictionarySnapshots?.length) return;
  await sendMessage({ type: 'LEARNING_SYNC_ENQUEUE', owner, record: syncRecordWithoutOfflineDictionary({
    clientRecordId: entry.id, kind: 'word', text: word,
    ...(snapshot.translationLanguage ? { targetLanguage: snapshot.translationLanguage } : {}),
    context: entry.context || '', analysis: DICTIONARY_SNAPSHOT_PREFIX + JSON.stringify(entry.dictionarySnapshots),
    videoId: entry.videoId || '', videoTitle: entry.videoTitle || '',
    ...learningPlaybackPosition(entry.startMs, entry.endMs),
  }) });
}
