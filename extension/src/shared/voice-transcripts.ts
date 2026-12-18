export interface VoiceLine {
  speaker: "user" | "assistant";
  text: string;
}

export interface SavedVoiceTranscript {
  id: string;
  videoId: string;
  videoTitle?: string;
  startedAt: number;
  lines: VoiceLine[];
  recording?: Blob;
}

const STORE = "transcripts";
const listeners = new Set<(record: SavedVoiceTranscript) => void>();

export function subscribeVoiceTranscripts(listener: (record: SavedVoiceTranscript) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function openVoiceTranscripts(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("tubetitle-voice", 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, { keyPath: "id" });
      store.createIndex("videoId", "videoId");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadVoiceTranscripts(videoId: string): Promise<SavedVoiceTranscript[]> {
  const database = await openVoiceTranscripts();
  try {
    const transcripts = await new Promise<SavedVoiceTranscript[]>((resolve, reject) => {
      const request = database.transaction(STORE).objectStore(STORE).index("videoId").getAll(videoId);
      request.onsuccess = () => resolve(request.result as SavedVoiceTranscript[]);
      request.onerror = () => reject(request.error);
    });
    return transcripts.sort((a, b) => a.startedAt - b.startedAt);
  } finally {
    database.close();
  }
}

export async function saveVoiceTranscript(transcript: SavedVoiceTranscript): Promise<SavedVoiceTranscript> {
  const database = await openVoiceTranscripts();
  try {
    const saved = await new Promise<SavedVoiceTranscript>((resolve, reject) => {
      const transaction = database.transaction(STORE, "readwrite");
      let record = transcript;
      transaction.oncomplete = () => resolve(record);
      transaction.onabort = () => reject(transaction.error);
      const store = transaction.objectStore(STORE);
      const existing = store.get(transcript.id);
      existing.onsuccess = () => {
        const previous = existing.result as SavedVoiceTranscript | undefined;
        // A text-only save queued near hangup must never erase the paired recording.
        if (previous?.recording && !transcript.recording) record = previous;
        else store.put(record);
      };
    });
    for (const listener of listeners) listener(saved);
    return saved;
  } finally {
    database.close();
  }
}
