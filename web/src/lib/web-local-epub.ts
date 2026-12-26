export interface EpubParagraph {
  id: string;
  cfi: string;
  text: string;
}

export interface EpubChapter {
  title: string;
  paragraphs: EpubParagraph[];
}

export interface LocalEpubBook {
  hash: string;
  title: string;
  author: string;
  isSample?: boolean;
  chapters: EpubChapter[];
  lastChapterIndex: number;
  addedAt: number;
}

export interface EpubReadingProgress {
  chapterIndex: number;
  scrollTop: number;
  scrollRatio: number;
  paraId?: string;
  updatedAt: number;
}

const DB_NAME = 'tubitle-web-local-epub';
const DB_VERSION = 1;
const STORE_NAME = 'books';
const PROGRESS_STORAGE_KEY = 'tubitle-epub-reading-progress-v1';
const LAST_BOOK_STORAGE_KEY = 'tubitle-epub-last-book-v1';

export function readAllEpubProgress(): Record<string, EpubReadingProgress> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, EpubReadingProgress>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function readEpubProgress(bookHash: string): EpubReadingProgress | null {
  return readAllEpubProgress()[bookHash] ?? null;
}

export function saveEpubProgress(
  bookHash: string,
  progress: EpubReadingProgress
): void {
  if (typeof window === 'undefined') return;
  try {
    const all = readAllEpubProgress();
    all[bookHash] = progress;
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}

export function removeEpubProgress(bookHash: string): void {
  if (typeof window === 'undefined') return;
  try {
    const all = readAllEpubProgress();
    delete all[bookHash];
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage errors
  }
}

export function readLastEpubBookHash(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(LAST_BOOK_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveLastEpubBookHash(bookHash: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_BOOK_STORAGE_KEY, bookHash);
  } catch {
    // ignore storage errors
  }
}

export const SAMPLE_EPUB_BOOK: LocalEpubBook = {
  hash: 'a94f1c8e20b7d312',
  title: 'The Architecture of Focus',
  author: 'Tubitle Sample Edition',
  isSample: true,
  lastChapterIndex: 0,
  addedAt: 0,
  chapters: [
    {
      title: 'Chapter 1 · The Quiet Threshold',
      paragraphs: [
        {
          id: 'c1-p0',
          cfi: 'epubcfi(/6/2!/4/2/1:0)',
          text: 'Notifications have become so ubiquitous that unbroken silence now feels almost luxurious. Yet every craft worth mastering begins on the far side of distraction.',
        },
        {
          id: 'c1-p1',
          cfi: 'epubcfi(/6/2!/4/4/1:0)',
          text: 'Switching tabs every ninety seconds imposes a steep cognitive tax. Even when you return to a book, a residue of unfinished alerts lingers in working memory and erodes your grasp of subtle nuance.',
        },
        {
          id: 'c1-p2',
          cfi: 'epubcfi(/6/2!/4/6/1:0)',
          text: 'Deep readers cultivate a resilient rhythm: they stay inside one paragraph long enough to hear its cadence, look up an unfamiliar word without abandoning the page, and let context do the heavy lifting.',
        },
      ],
    },
    {
      title: 'Chapter 2 · Compounding Context',
      paragraphs: [
        {
          id: 'c2-p0',
          cfi: 'epubcfi(/6/4!/4/2/1:0)',
          text: 'A pragmatic learner treats every chapter as a living laboratory rather than a test. Instead of highlighting half the page into ephemeral notes, capture the single sentence that genuinely surprised you.',
        },
        {
          id: 'c2-p1',
          cfi: 'epubcfi(/6/4!/4/4/1:0)',
          text: 'Compounding works quietly in language acquisition. Encountering a phrase in an essay on Tuesday, hearing it again in a podcast on Thursday, and using it in a two-minute conversation on Friday locks it in permanently.',
        },
      ],
    },
    {
      title: 'Chapter 3 · From Input to Voice',
      paragraphs: [
        {
          id: 'c3-p0',
          cfi: 'epubcfi(/6/6!/4/2/1:0)',
          text: 'The threshold between passive comprehension and active fluency is surprisingly narrow. Once you articulate a borrowed expression in your own story, it stops belonging to the author and starts belonging to you.',
        },
        {
          id: 'c3-p1',
          cfi: 'epubcfi(/6/6!/4/4/1:0)',
          text: "True serendipity in reading arrives when a sentence from an old novel solves a phrasing problem in today's meeting—proof that patient input always pays compound dividends.",
        },
      ],
    },
  ],
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME, { keyPath: 'hash' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listLocalEpubBooks(): Promise<LocalEpubBook[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openDb();
  try {
    const books = await new Promise<LocalEpubBook[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as LocalEpubBook[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    return books.sort((a, b) => b.addedAt - a.addedAt);
  } finally {
    db.close();
  }
}

export async function saveLocalEpubBook(book: LocalEpubBook): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(book);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function removeLocalEpubBook(hash: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(hash);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

interface ZipEntry {
  read(): Promise<Uint8Array>;
}

async function unzipEntries(bytes: Uint8Array): Promise<Map<string, ZipEntry>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (
    let i = bytes.length - 22;
    i >= Math.max(0, bytes.length - 65557);
    i--
  ) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Invalid EPUB / ZIP archive.');
  const cdOffset = view.getUint32(eocd + 16, true);
  const cdCount = view.getUint16(eocd + 10, true);
  const map = new Map<string, ZipEntry>();
  let ptr = cdOffset;
  const decoder = new TextDecoder();

  for (let i = 0; i < cdCount; i++) {
    if (ptr + 46 > bytes.length || view.getUint32(ptr, true) !== 0x02014b50)
      break;
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localOffset = view.getUint32(ptr + 42, true);
    const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));

    map.set(name, {
      read: async () => {
        const lNameLen = view.getUint16(localOffset + 26, true);
        const lExtraLen = view.getUint16(localOffset + 28, true);
        const start = localOffset + 30 + lNameLen + lExtraLen;
        const slice = bytes.subarray(start, start + compSize);
        if (method === 0) return slice;
        if (method === 8 && typeof DecompressionStream !== 'undefined') {
          const ds = new DecompressionStream('deflate-raw');
          const writer = ds.writable.getWriter();
          void writer.write(slice as BufferSource);
          void writer.close();
          return new Uint8Array(await new Response(ds.readable).arrayBuffer());
        }
        throw new Error(`Unsupported compression method (${method})`);
      },
    });
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return map;
}

function resolveRelativePath(baseDir: string, href: string): string {
  const cleanHref = href.split('#')[0] ?? href;
  const combined = (baseDir + cleanHref).split('/');
  const resolved: string[] = [];
  for (const part of combined) {
    if (!part || part === '.') continue;
    if (part === '..') resolved.pop();
    else resolved.push(part);
  }
  return resolved.join('/');
}

export async function parseLocalEpubFile(file: File): Promise<LocalEpubBook> {
  if (file.size > 150 * 1024 * 1024) {
    throw new Error('EPUB file exceeds 150 MB browser safety limit.');
  }
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const hashBuf = await crypto.subtle.digest(
    'SHA-256',
    bytes.slice(0, Math.min(bytes.length, 65536))
  );
  const hash = Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 16);

  const entries = await unzipEntries(bytes);
  const decoder = new TextDecoder('utf-8');
  const readText = async (path: string): Promise<string> => {
    const entry =
      entries.get(path) ?? entries.get(decodeURIComponent(path));
    if (!entry) return '';
    return decoder.decode(await entry.read());
  };

  const parser = new DOMParser();
  const containerXml = await readText('META-INF/container.xml');
  const containerDoc = parser.parseFromString(containerXml, 'application/xml');
  const opfPath = containerDoc
    .querySelector('rootfile')
    ?.getAttribute('full-path');
  if (!opfPath) throw new Error('Invalid EPUB: missing container.xml rootfile');

  const opfDir = opfPath.includes('/')
    ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1)
    : '';
  const opfDoc = parser.parseFromString(
    await readText(opfPath),
    'application/xml'
  );
  const title =
    opfDoc.querySelector('title')?.textContent?.trim() ||
    file.name.replace(/\.epub$/i, '');
  const author =
    opfDoc.querySelector('creator')?.textContent?.trim() || 'Local EPUB';

  const manifest = new Map<string, string>();
  opfDoc.querySelectorAll('manifest > item').forEach((item) => {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    if (id && href) manifest.set(id, href);
  });

  const chapters: EpubChapter[] = [];
  const spineRefs = Array.from(opfDoc.querySelectorAll('spine > itemref')).slice(
    0,
    120
  );

  for (let i = 0; i < spineRefs.length; i++) {
    const idref = spineRefs[i]?.getAttribute('idref');
    const href = idref ? manifest.get(idref) : undefined;
    if (!href) continue;
    const html = await readText(resolveRelativePath(opfDir, href));
    if (!html) continue;
    const doc = parser.parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style, nav, iframe, object').forEach((n) =>
      n.remove()
    );
    const heading =
      doc.querySelector('h1, h2, h3, title')?.textContent?.trim() ||
      `Section ${chapters.length + 1}`;
    const rawBlocks = Array.from(
      doc.querySelectorAll('p, blockquote, li')
    )
      .map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim())
      .filter((t) => t.length >= 20);
    if (!rawBlocks.length) continue;

    chapters.push({
      title: heading.slice(0, 80),
      paragraphs: rawBlocks.slice(0, 200).map((text, pIdx) => ({
        id: `ch-${chapters.length}-p-${pIdx}`,
        cfi: `epubcfi(/6/${(i + 1) * 2}!/4/${(pIdx + 1) * 2}/1:0)`,
        text,
      })),
    });
  }

  if (!chapters.length) {
    throw new Error('No readable text chapters were found in this EPUB.');
  }

  return {
    hash,
    title,
    author,
    chapters,
    lastChapterIndex: 0,
    addedAt: Date.now(),
  };
}
