import type { AnalysisQuery } from "./analysis-stream";
import { normalizeDictionaryWord } from "./dictionary-lookup";
import type { WordNetLookup, WordNetSense } from "./wordnet";

import type { LearningOwner } from "./learning-sync";

const HISTORY_PREFIX = "sidebarHistory:";
export function sidebarHistoryKey(owner: LearningOwner): string {
  return owner === null ? `${HISTORY_PREFIX}guest` : `${HISTORY_PREFIX}account:${owner}`;
}
export { DEFAULT_HISTORY_RETENTION_DAYS } from "./history-retention";
import { historyCutoff, historyDateKey } from "./history-retention";
import { getSettings } from "./settings";

interface HistoryBase {
  id: string;
  createdAt: number;
  videoId?: string;
  videoTitle?: string;
  startMs?: number;
  endMs?: number;
  context?: string;
}

export interface DictionaryHistoryEntry extends HistoryBase {
  type: "dictionary";
  word: string;
  sourceLanguage?: string;
  // Older installations saved MDX excerpts here. They are never exported.
  definitionNote?: string;
  dictionarySnapshots?: import("./dictionary-snapshots").DictionarySnapshot[];
  wordNet?: WordNetSense[];
  wordNetLemma?: string;
}

export interface AnalysisHistoryEntry extends HistoryBase {
  type: "analysis";
  requestId: string;
  sentence: string;
  result: string;
  targetLanguage?: string;
  videoId?: string;
  startMs?: number;
}

export interface TranslationHistoryEntry extends HistoryBase {
  type: "translation";
  videoId: string;
  startMs: number;
  sentence: string;
  result: string;
}

export type SidebarHistoryEntry = DictionaryHistoryEntry | AnalysisHistoryEntry | TranslationHistoryEntry;

let writeQueue: Promise<void> = Promise.resolve();

export function parseSidebarHistory(value: unknown): SidebarHistoryEntry[] {
  if (!Array.isArray(value)) return [];
  return deduplicateHistory(value.filter((entry): entry is SidebarHistoryEntry => {
    if (!entry || typeof entry !== "object") return false;
    const item = entry as Record<string, unknown>;
    if (typeof item.id !== "string" || typeof item.createdAt !== "number" || !Number.isFinite(item.createdAt) || !Number.isFinite(new Date(item.createdAt).getTime())) return false;
    if (item.type === "dictionary") return typeof item.word === "string" && Boolean(item.word.trim());
    return ((item.type === "analysis" && typeof item.requestId === "string") ||
      (item.type === "translation" && typeof item.videoId === "string" && Number.isFinite(item.startMs))) &&
      typeof item.sentence === "string" &&
      typeof item.result === "string" &&
      Boolean(item.sentence.trim()) &&
      Boolean(item.result.trim());
  }));
}

function historyKey(entry: SidebarHistoryEntry): string {
  const text = entry.type === "dictionary" ? (normalizeDictionaryWord(entry.word) || entry.word.trim().toLowerCase()) : entry.sentence.trim().replace(/\s+/g, " ").toLowerCase();
  return `${entry.type}:${text}`;
}
export function deduplicateHistory(entries: SidebarHistoryEntry[]): SidebarHistoryEntry[] {
  const seen = new Set<string>();
  return [...entries].sort((a, b) => b.createdAt - a.createdAt).filter((entry) => {
    const key = historyKey(entry);
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
}

export function filterRecentHistory(entries: SidebarHistoryEntry[], days: number, now = Date.now()): SidebarHistoryEntry[] {
  const cutoff = historyCutoff(days, now);
  return deduplicateHistory(entries).filter((entry) => Number.isFinite(entry.createdAt) && entry.createdAt >= cutoff).sort((left, right) => right.createdAt - left.createdAt);
}

export function groupHistoryByDate<Entry extends { createdAt: number }>(entries: Entry[]): Array<{ date: string; entries: Entry[] }> {
  const groups = new Map<string, Entry[]>();
  for (const entry of [...entries].sort((a, b) => b.createdAt - a.createdAt)) {
    const date = historyDateKey(entry.createdAt);
    const group = groups.get(date) || [];
    group.push(entry); groups.set(date, group);
  }
  return [...groups].map(([date, items]) => ({ date, entries: items }));
}

export async function pruneSidebarHistory(days: number): Promise<void> {
  await enqueueWrite(async () => {
    const stored = await chrome.storage.local.get(null);
    const expired: Record<string, SidebarHistoryEntry[]> = {};
    for (const [key, entries] of Object.entries(stored)) {
      if (!key.startsWith(HISTORY_PREFIX) || !Array.isArray(entries)) continue;
      const next = filterRecentHistory(parseSidebarHistory(entries), days);
      if (next.length !== entries.length) expired[key] = next;
    }
    if (Object.keys(expired).length) await chrome.storage.local.set(expired);
  });
}

export async function getSidebarHistory(owner: LearningOwner): Promise<SidebarHistoryEntry[]> {
  const key = sidebarHistoryKey(owner);
  const stored = await chrome.storage.local.get(key);
  return filterRecentHistory(parseSidebarHistory(stored[key]), (await getSettings()).historyRetentionDays);
}

export function recordDictionaryHistory(word: string, days: number, source: Pick<DictionaryHistoryEntry, "videoId" | "videoTitle" | "startMs" | "endMs" | "context" | "sourceLanguage">, owner: LearningOwner): Promise<SidebarHistoryEntry[]> {
  const normalized = normalizeDictionaryWord(word);
  if (!normalized) return getSidebarHistory(owner);
  const entry: DictionaryHistoryEntry = {
    ...source,
    type: "dictionary",
    id: createId("dictionary"),
    word: normalized,
    createdAt: Date.now()
  };
  return writeHistory((current) => {
    const previous = current.find((item): item is DictionaryHistoryEntry =>
      item.type === "dictionary" && normalizeDictionaryWord(item.word) === normalized);
    const freeDictionary = previous?.dictionarySnapshots?.find(snapshot => snapshot.provider === "free-dictionary");
    return [
      { ...entry, wordNet: previous?.wordNet, wordNetLemma: previous?.wordNetLemma, dictionarySnapshots: freeDictionary ? [freeDictionary] : undefined },
      ...current.filter((item) => item.type !== "dictionary" || normalizeDictionaryWord(item.word) !== normalized)
    ];
  }, days, owner);
}

export function recordAnalysisHistory(
  query: AnalysisQuery,
  result: string,
  days: number,
  owner: LearningOwner
): Promise<SidebarHistoryEntry[]> {
  const entry: AnalysisHistoryEntry = {
    type: "analysis",
    id: createId("analysis"),
    requestId: query.requestId,
    sentence: query.sentence.trim(),
    result: result.trim(),
    targetLanguage: query.targetLanguage,
    videoId: query.videoId,
    videoTitle: query.videoTitle,
    startMs: query.startMs,
    createdAt: Date.now()
  };
  if (!entry.sentence || !entry.result) return getSidebarHistory(owner);
  return writeHistory((current) => [
    entry,
    ...current.filter((item) => item.type !== "analysis" || item.requestId !== query.requestId)
  ], days, owner);
}

export function saveWordNetLookup(recordId: string, word: string, lookup: WordNetLookup, days: number, owner: LearningOwner): Promise<SidebarHistoryEntry[]> {
  return writeHistory((current) => current.map((entry) =>
    entry.type === "dictionary" && entry.id === recordId
      ? { ...entry, wordNet: lookup.senses, wordNetLemma: lookup.lemma === word ? undefined : lookup.lemma }
      : entry
  ), days, owner);
}

export function recordTranslationHistory(
  note: Pick<TranslationHistoryEntry, "videoId" | "videoTitle" | "startMs" | "sentence" | "result">,
  days: number,
  owner: LearningOwner
): Promise<SidebarHistoryEntry[]> {
  const entry: TranslationHistoryEntry = { ...note, type: "translation", id: createId("translation"), createdAt: Date.now() };
  return writeHistory((current) => [
    entry,
    ...current.filter((item) => item.type !== "translation" || historyDateKey(item.createdAt) !== historyDateKey(entry.createdAt) || item.videoId !== note.videoId ||
      item.startMs !== note.startMs || item.sentence !== note.sentence)
  ], days, owner);
}

export async function deleteSidebarHistory(id: string, owner: LearningOwner): Promise<SidebarHistoryEntry[]> {
  return deleteSidebarHistoryEntries([id], owner);
}

export async function deleteSidebarHistoryEntries(ids: readonly string[], owner: LearningOwner): Promise<SidebarHistoryEntry[]> {
  const removed = new Set(ids);
  return writeHistory((current) => current.filter((entry) => !removed.has(entry.id)), (await getSettings()).historyRetentionDays, owner);
}

export async function clearSidebarHistory(owner: LearningOwner): Promise<void> {
  await enqueueWrite(async () => {
    await chrome.storage.local.remove(sidebarHistoryKey(owner));
  });
}

function writeHistory(
  update: (current: SidebarHistoryEntry[]) => SidebarHistoryEntry[],
  days: number,
  owner: LearningOwner
): Promise<SidebarHistoryEntry[]> {
  let next: SidebarHistoryEntry[] = [];
  return enqueueWrite(async () => {
    const key = sidebarHistoryKey(owner);
    const stored = await chrome.storage.local.get(key);
    const current = parseSidebarHistory(stored[key]);
    next = filterRecentHistory(update(current), days);
    await chrome.storage.local.set({ [key]: next });
  }).then(() => next);
}

function enqueueWrite(operation: () => Promise<void>): Promise<void> {
  const next = writeQueue.then(operation, operation);
  writeQueue = next.catch(() => undefined);
  return next;
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomUUID()}`;
}


export function saveDictionarySnapshot(recordId: string, snapshot: import("./dictionary-snapshots").DictionarySnapshot, days: number, owner: LearningOwner): Promise<SidebarHistoryEntry[]> {
  return writeHistory(current => current.map(entry => {
    if (entry.type !== "dictionary" || entry.id !== recordId) return entry;
    const otherSnapshots = (entry.dictionarySnapshots || []).filter(item => item.provider !== snapshot.provider);
    let dictionarySnapshots = [...otherSnapshots, snapshot];
    // Keep the complete payload below the server's 50KB analysis limit.
    if (snapshot.provider === "free-dictionary" && JSON.stringify(dictionarySnapshots).length > 48000) {
      const senses = [...snapshot.senses];
      const bounded = { ...snapshot, senses };
      dictionarySnapshots = [...otherSnapshots, bounded];
      while (senses.length && JSON.stringify(dictionarySnapshots).length > 48000) senses.pop();
      if (!senses.length) return entry;
    }
    if (JSON.stringify(dictionarySnapshots).length > 48000) return entry;
    return { ...entry, dictionarySnapshots };
  }), days, owner);
}
