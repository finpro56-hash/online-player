export interface VideoRecord {
  id: string;
  name: string;
  size: number;
  lastModified: number;
  currentTime: number;
  duration: number;
  playbackRate: number;
  updatedAt: number;
  handle: FileSystemFileHandle | null;
}

export function makeFileFingerprint(file: {
  name: string;
  size: number;
  lastModified: number;
}): string {
  return `${file.name}::${file.size}::${file.lastModified}`;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSeconds = Math.floor(seconds);
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx++;
  }
  return `${value.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function srtToVtt(srtText: string): string {
  const withoutBom = srtText.replace(/^\uFEFF/, '');
  const normalized = withoutBom.replace(/\r\n?/g, '\n').trim();
  const body = normalized.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  return body ? `WEBVTT\n\n${body}\n` : 'WEBVTT\n\n';
}

export function computeResumeTime(savedTime: number, duration: number): number {
  if (!Number.isFinite(savedTime) || savedTime <= 2) return 0;
  if (Number.isFinite(duration) && duration > 0 && savedTime >= duration - 3) {
    return 0;
  }
  return savedTime;
}

export function computeProgressPercent(currentTime: number, duration: number): number {
  if (!Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 0) {
    return 0;
  }
  const pct = Math.round((currentTime / duration) * 100);
  return Math.max(0, Math.min(100, pct));
}

export function sortRecentVideos(items: VideoRecord[]): VideoRecord[] {
  return [...items].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function filterRecentVideos(items: VideoRecord[], query: string): VideoRecord[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return sortRecentVideos(items);
  return sortRecentVideos(items).filter((item) =>
    item.name.toLowerCase().includes(trimmed),
  );
}

// ===== IndexedDB Persistence =====
const DB_NAME = 'uniplay-pwa-db';
const DB_VERSION = 1;
const STORE_NAME = 'videos';

let dbPromise: Promise<IDBDatabase> | null = null;

function getDB(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is unavailable in this environment.'));
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return dbPromise;
}

export async function getVideoRecord(id: string): Promise<VideoRecord | null> {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve((req.result as VideoRecord | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function putRecordRaw(record: VideoRecord): Promise<void> {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const req = tx.objectStore(STORE_NAME).put(record);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function saveVideoRecord(record: VideoRecord): Promise<VideoRecord> {
  try {
    await putRecordRaw(record);
    return record;
  } catch {
    const fallbackRecord: VideoRecord = { ...record, handle: null };
    await putRecordRaw(fallbackRecord);
    return fallbackRecord;
  }
}

export async function getAllVideoRecords(): Promise<VideoRecord[]> {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve(sortRecentVideos((req.result as VideoRecord[]) || []));
    req.onerror = () => reject(req.error);
  });
}

export async function deleteVideoRecord(id: string): Promise<void> {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const req = tx.objectStore(STORE_NAME).delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function clearVideoRecords(): Promise<void> {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const req = tx.objectStore(STORE_NAME).clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}
