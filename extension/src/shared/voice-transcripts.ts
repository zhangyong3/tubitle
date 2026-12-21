export interface VoiceLine {
  speaker: "user" | "assistant";
  text: string;
}

export interface SavedVoiceTranscript {
  id: string;
  videoId: string;
  videoTitle?: string;
  startedAt: number;
  focusSentence?: string;
  durationSeconds?: number;
  lines: VoiceLine[];
  recording?: Blob;
}

const STORE = "transcripts";
const CHANNEL = "tubitle-voice-transcripts";

export function subscribeVoiceTranscripts(listener: () => void): () => void {
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = listener;
  return () => channel.close();
}

function notifyVoiceTranscriptsChanged(): void {
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage(null);
  channel.close();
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

export async function loadVoiceTranscripts(videoId?: string): Promise<SavedVoiceTranscript[]> {
  const database = await openVoiceTranscripts();
  try {
    const transcripts = await new Promise<SavedVoiceTranscript[]>((resolve, reject) => {
      const store = database.transaction(STORE).objectStore(STORE);
      const request = videoId === undefined ? store.getAll() : store.index("videoId").getAll(videoId);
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
    notifyVoiceTranscriptsChanged();
    return saved;
  } finally {
    database.close();
  }
}

export async function deleteVoiceTranscripts(ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  const database = await openVoiceTranscripts();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE, "readwrite");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      const store = transaction.objectStore(STORE);
      for (const id of ids) store.delete(id);
    });
    notifyVoiceTranscriptsChanged();
  } finally {
    database.close();
  }
}
