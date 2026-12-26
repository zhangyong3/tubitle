export const SYNC_STATE_KEY = 'learningSyncStateV2';
export const LEARNING_OWNER_KEY = 'learningOwner';
export type LearningOwner = string | null; // null is a verified signed-out session
export const SYNC_ALARM = 'learning-sync';
declare const __TUBITLE_SITE_URL__: string | undefined;
// Set by the release build; local development requires no user configuration.
export const TUBITLE_SITE_URL = typeof __TUBITLE_SITE_URL__ === 'string' ? __TUBITLE_SITE_URL__ : 'http://127.0.0.1:3100';
export const TRANSCRIPT_PDF_SIGN_IN_REQUIRED = '登录后下载 PDF';
export const VOICE_SIGN_IN_REQUIRED = '请先登录 Tubitle 后使用语聊';

export function learningPageUrl(page: 'learning-library' | 'sign-in' | 'pricing' | 'settings/membership' | 'settings/credits' | 'tools/dictionary' | 'tools/epub-reader', uiLanguage: string) {
  const language = uiLanguage.split('-')[0];
  return `${TUBITLE_SITE_URL}${language === 'zh' || language === 'ja' ? `/${language}` : ''}/${page}`;
}
export interface SyncRecord {
  clientRecordId: string;
  kind: 'word' | 'sentence';
  text: string;
  sourceLanguage?: string;
  targetLanguage?: string;
  context?: string;
  translation?: string;
  note?: string;
  analysis?: string;
  videoId: string;
  videoTitle?: string;
  startSeconds: number;
  endSeconds?: number;
  sourceType?: 'youtube' | 'epub' | 'web' | 'dictionary';
  sourceUrl?: string;
  sourceLocator?: string;
  contextParagraph?: string;
}

export function learningPlaybackPosition(startMs = 0, endMs?: number) {
  const startSeconds = Math.max(0, Math.floor(startMs / 1000));
  return endMs !== undefined && Number.isFinite(endMs) && endMs > startMs
    ? { startSeconds, endSeconds: Math.ceil(endMs / 1000) }
    : { startSeconds };
}
export interface SyncStatus {
  owner?: LearningOwner;
  creditsBalance?: number;
  todayVoiceSeconds?: number;
  connected: boolean;
  name?: string;
  image?: string | null;
  pending: number;
  lastSyncedAt?: number;
  error?: string;
}

export const DICTIONARY_SNAPSHOT_PREFIX = 'tubitle-dictionaries-v1:';

// Apply again at upload time so queues saved by older versions remain local-only.
export function syncRecordWithoutOfflineDictionary(record: SyncRecord): SyncRecord {
  if (record.kind !== 'word' || !record.analysis?.startsWith(DICTIONARY_SNAPSHOT_PREFIX)) return record;
  let analysis: string | undefined;
  try {
    const snapshots: unknown = JSON.parse(record.analysis.slice(DICTIONARY_SNAPSHOT_PREFIX.length));
    if (Array.isArray(snapshots)) {
      const online = snapshots.filter(snapshot => snapshot && ['free-dictionary', 'bing', 'youdao', 'wordnet'].includes(snapshot.provider));
      if (online.length) analysis = DICTIONARY_SNAPSHOT_PREFIX + JSON.stringify(online);
    }
  } catch { /* Never upload an unparseable dictionary payload. */ }
  return { ...record, analysis };
}
