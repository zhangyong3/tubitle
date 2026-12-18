export interface VoiceLine {
  speaker: "user" | "assistant";
  text: string;
}

export interface SavedVoiceTranscript {
  id: string;
  videoId: string;
  startedAt: number;
  lines: VoiceLine[];
}

const STORE = "transcripts";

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

export async function saveVoiceTranscript(transcript: SavedVoiceTranscript): Promise<void> {
  const database = await openVoiceTranscripts();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE, "readwrite");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      transaction.objectStore(STORE).put(transcript);
    });
  } finally {
    database.close();
  }
}
