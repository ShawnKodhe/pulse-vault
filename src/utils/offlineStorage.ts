import { openDB, IDBPDatabase } from 'idb';
import { Track } from '../types';

const DB_NAME = 'pulsevault-offline';
const DB_VERSION = 3;
const OFFLINE_EVENT = 'pulsevault-offline-changed';

interface StoredTrack extends Track {
  cachedAt: number;
}

interface StoredAudio {
  id: string;
  blob: Blob;
  mime: string;
  size: number;
  cachedAt: number;
}

interface PulseVaultDB {
  tracks: { key: string; value: StoredTrack };
  audio: { key: string; value: StoredAudio };
}

const MIME_BY_EXT: Record<string, string> = {
  mp3: 'audio/mpeg',
  mp2: 'audio/mpeg',
  wav: 'audio/wav',
  flac: 'audio/flac',
  aac: 'audio/aac',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  webm: 'audio/webm',
};

let db: IDBPDatabase<PulseVaultDB> | null = null;
const urlCache = new Map<string, string>();
const inFlightDownloads = new Map<string, Promise<void>>();

const notify = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(OFFLINE_EVENT));
};

const getDB = async () => {
  if (db) return db;
  db = await openDB<PulseVaultDB>(DB_NAME, DB_VERSION, {
    upgrade(database, oldVersion) {
      // v0-2 stored the blob inline in the track record. Audio files are large,
      // so v3 separates metadata and blobs. The old store was never populated
      // by the app, so it is safe to recreate it.
      if (oldVersion < 3) {
        if (database.objectStoreNames.contains('tracks')) database.deleteObjectStore('tracks');
        if (database.objectStoreNames.contains('audio')) database.deleteObjectStore('audio');
      }
      if (!database.objectStoreNames.contains('tracks')) {
        database.createObjectStore('tracks', { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains('audio')) {
        database.createObjectStore('audio', { keyPath: 'id' });
      }
    },
  });
  return db;
};

export function audioMimeFor(track: Track): string {
  if (track.mime_type) return track.mime_type;
  const format = track.format ? String(track.format).toLowerCase() : '';
  if (MIME_BY_EXT[format]) return MIME_BY_EXT[format];
  const url = (track.file_url || '').split('?')[0].split('#')[0];
  const ext = url.split('.').pop()?.toLowerCase() || '';
  return MIME_BY_EXT[ext] || 'audio/mpeg';
}

function revokeUrl(trackId: string) {
  const url = urlCache.get(trackId);
  if (url) URL.revokeObjectURL(url);
  urlCache.delete(trackId);
}

// ---- Metadata -------------------------------------------------------------

export const cacheTrackMetadata = async (track: Track): Promise<void> => {
  const database = await getDB();
  await database.put('tracks', { ...track, cachedAt: Date.now() });
};

export const cacheTracksMetadata = async (tracks: Track[]): Promise<void> => {
  if (!tracks.length) return;
  const database = await getDB();
  const tx = database.transaction('tracks', 'readwrite');
  const writes = tracks.map((track) => tx.store.put({ ...track, cachedAt: Date.now() }));
  await Promise.all([...writes, tx.done]);
};

export const getCachedTrack = async (trackId: string) => {
  const database = await getDB();
  return database.get('tracks', trackId);
};

export const getCachedTracks = async (): Promise<Track[]> => {
  const database = await getDB();
  return (await database.getAll('tracks')) as Track[];
};

// ---- Audio blobs ----------------------------------------------------------

export const cacheTrackAudio = async (track: Track, audioBlob: Blob): Promise<void> => {
  const database = await getDB();
  const mime = audioBlob.type || audioMimeFor(track);
  await database.put('audio', {
    id: track.id,
    blob: audioBlob,
    mime,
    size: audioBlob.size,
    cachedAt: Date.now(),
  });
  revokeUrl(track.id);
  await cacheTrackMetadata(track);
  notify();
};

/** Backwards-compatible helper: cache metadata and optionally the audio blob. */
export const cacheTrack = async (track: Track, audioBlob?: Blob): Promise<void> => {
  await cacheTrackMetadata(track);
  if (audioBlob) await cacheTrackAudio(track, audioBlob);
};

export const getCachedAudioBlob = async (trackId: string): Promise<Blob | null> => {
  const database = await getDB();
  const entry = await database.get('audio', trackId);
  return entry?.blob ?? null;
};

export const getCachedAudioURL = async (trackId: string): Promise<string | null> => {
  const existing = urlCache.get(trackId);
  if (existing) return existing;
  const blob = await getCachedAudioBlob(trackId);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urlCache.set(trackId, url);
  return url;
};

export const isTrackCached = async (trackId: string): Promise<boolean> => {
  const database = await getDB();
  return !!(await database.getKey('audio', trackId));
};

export const getCachedTrackIds = async (): Promise<Set<string>> => {
  const database = await getDB();
  return new Set((await database.getAllKeys('audio')).map(String));
};

// ---- Download / sync ------------------------------------------------------

async function downloadTrack(track: Track, onProgress?: (pct: number) => void): Promise<void> {
  if (!track.file_url) throw new Error('This track has no audio URL.');

  const already = await getCachedAudioBlob(track.id);
  if (already) {
    await cacheTrackMetadata(track);
    onProgress?.(100);
    return;
  }

  const response = await fetch(track.file_url, { mode: 'cors', cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Could not download "${track.title}" (HTTP ${response.status})`);
  }

  const contentType = response.headers.get('content-type') || audioMimeFor(track);
  const reader = response.body?.getReader();

  if (!reader) {
    const blob = await response.blob();
    if (!blob.size) throw new Error('Downloaded file was empty.');
    await cacheTrackAudio(track, blob.type ? blob : new Blob([blob], { type: contentType }));
    onProgress?.(100);
    return;
  }

  const total = Number(response.headers.get('content-length') || 0);
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    chunks.push(value);
    loaded += value.byteLength;
    if (total) onProgress?.(Math.min(99, Math.round((loaded / total) * 100)));
  }

  if (!loaded) throw new Error('Downloaded file was empty.');
  const blob = new Blob(chunks as BlobPart[], { type: contentType });
  await cacheTrackAudio(track, blob);
  onProgress?.(100);
}

export function downloadTrackForOffline(track: Track, onProgress?: (pct: number) => void): Promise<void> {
  const existing = inFlightDownloads.get(track.id);
  if (existing) return existing;

  const promise = downloadTrack(track, onProgress).finally(() => {
    inFlightDownloads.delete(track.id);
  });
  inFlightDownloads.set(track.id, promise);
  return promise;
}

export interface OfflineSyncProgress {
  done: number;
  total: number;
  trackId?: string;
  title?: string;
}

export interface OfflineSyncOptions {
  onProgress?: (progress: OfflineSyncProgress) => void;
  isCancelled?: () => boolean;
  concurrency?: number;
}

export interface OfflineSyncResult {
  total: number;
  cached: number;
  downloaded: number;
  failed: number;
  skipped: number;
  stoppedReason?: string;
}

/**
 * Saves every track's metadata and audio into IndexedDB so the app can keep
 * playing from localhost with no internet connection.
 */
export async function syncLibraryForOffline(
  tracks: Track[],
  options: OfflineSyncOptions = {},
): Promise<OfflineSyncResult> {
  const result: OfflineSyncResult = {
    total: tracks.length,
    cached: 0,
    downloaded: 0,
    failed: 0,
    skipped: 0,
  };

  if (!tracks.length) return result;

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    result.stoppedReason = 'offline';
    result.skipped = tracks.length;
    return result;
  }

  // Ask the browser not to evict the offline library when space is low.
  try { await navigator.storage?.persist?.(); } catch { /* optional */ }

  await cacheTracksMetadata(tracks);

  const database = await getDB();
  const existing = new Set(await database.getAllKeys('audio'));
  const queue = tracks.filter((track) => !!track.file_url);
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 2, 3));

  let index = 0;
  let done = 0;

  const report = (track: Track) => {
    options.onProgress?.({
      done,
      total: queue.length,
      trackId: track.id,
      title: track.title,
    });
  };

  const worker = async () => {
    while (true) {
      if (options.isCancelled?.()) {
        result.stoppedReason = 'cancelled';
        return;
      }

      const current = index++;
      if (current >= queue.length) return;
      const track = queue[current];

      if (existing.has(track.id)) {
        result.cached++;
        done++;
        report(track);
        continue;
      }

      try {
        await downloadTrackForOffline(track);
        result.downloaded++;
      } catch (err) {
        result.failed++;
        const message = err instanceof Error ? err.message : String(err);
        if (/quota|storage|space|exceeded/i.test(message)) {
          result.stoppedReason = message;
          return;
        }
      } finally {
        done++;
        report(track);
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return result;
}

// ---- Cleanup / stats ------------------------------------------------------

export async function removeOfflineTrack(trackId: string): Promise<void> {
  const database = await getDB();
  await Promise.all([database.delete('tracks', trackId), database.delete('audio', trackId)]);
  revokeUrl(trackId);
  notify();
}

/** Remove cached tracks/audio that no longer exist in the online library. */
export async function pruneOfflineLibrary(validIds: Set<string>): Promise<void> {
  const database = await getDB();
  const trackKeys = await database.getAllKeys('tracks');
  const audioKeys = await database.getAllKeys('audio');

  const staleTracks = trackKeys.map(String).filter((id) => !validIds.has(id));
  const staleAudio = audioKeys.map(String).filter((id) => !validIds.has(id));

  if (staleTracks.length) {
    const tx = database.transaction('tracks', 'readwrite');
    await Promise.all([...staleTracks.map((id) => tx.store.delete(id)), tx.done]);
  }
  if (staleAudio.length) {
    const tx = database.transaction('audio', 'readwrite');
    await Promise.all([...staleAudio.map((id) => tx.store.delete(id)), tx.done]);
    staleAudio.forEach(revokeUrl);
    notify();
  }
}

export async function clearOfflineAudio(): Promise<void> {
  const database = await getDB();
  await database.clear('audio');
  for (const url of urlCache.values()) URL.revokeObjectURL(url);
  urlCache.clear();
  notify();
}

export async function clearOfflineLibrary(): Promise<void> {
  const database = await getDB();
  await Promise.all([database.clear('tracks'), database.clear('audio')]);
  for (const url of urlCache.values()) URL.revokeObjectURL(url);
  urlCache.clear();
  notify();
}

export async function getOfflineStats(): Promise<{ trackCount: number; audioCount: number; bytes: number }> {
  const database = await getDB();
  const [trackCount, audio] = await Promise.all([
    database.count('tracks'),
    database.getAll('audio'),
  ]);
  const bytes = audio.reduce((sum, entry) => sum + (entry.size || entry.blob?.size || 0), 0);
  return { trackCount, audioCount: audio.length, bytes };
}
