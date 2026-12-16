import { supabase } from '../lib/supabase';
import { Track, Playlist, PlaylistTrack, PlayHistoryItem, User } from '../types';
import {
  cacheTrackAudio,
  cacheTracksMetadata,
  getCachedTracks,
  removeOfflineTrack,
} from '../utils/offlineStorage';

function unwrap<T>(data: T | null, error: any): T {
  if (error) throw error;
  return data as T;
}

function isOfflineOrNetworkError(error: any): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const message = String(error?.message || error || '').toLowerCase();
  return /fetch|network|offline|load failed|failed to fetch|timeout|timed out|econn|connection/.test(message);
}

function filterAndSortTracks(
  tracks: Track[],
  opts?: { search?: string; sort?: string; order?: 'asc' | 'desc'; limit?: number },
): Track[] {
  const search = opts?.search?.trim().toLowerCase();
  let result = search
    ? tracks.filter((track) =>
        [track.title, track.artist, track.album].some((value) =>
          String(value || '').toLowerCase().includes(search),
        ),
      )
    : [...tracks];

  const sort = opts?.sort || 'created_at';
  const direction = opts?.order === 'asc' ? 1 : -1;

  result.sort((a: any, b: any) => {
    const av = a?.[sort];
    const bv = b?.[sort];
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    if (typeof av === 'string' || typeof bv === 'string') {
      return String(av).localeCompare(String(bv)) * direction;
    }
    return (Number(av) - Number(bv)) * direction;
  });

  if (opts?.limit) result = result.slice(0, opts.limit);
  return result;
}

function readLocalJSON<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeLocalJSON(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be full; cache is best-effort.
  }
}

const playlistsCacheKey = (userId: string) => `pulsevault-playlists-${userId}`;
const playlistCacheKey = (playlistId: string) => `pulsevault-playlist-${playlistId}`;

function invalidatePlaylistCache(playlistId?: string, userId?: string) {
  try {
    if (playlistId) localStorage.removeItem(playlistCacheKey(playlistId));
    if (userId) localStorage.removeItem(playlistsCacheKey(userId));
    else {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('pulsevault-playlists-')) localStorage.removeItem(key);
      }
    }
  } catch {
    // ignore
  }
}

export async function getAudioDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      resolve(Number.isFinite(audio.duration) ? audio.duration : 0);
      URL.revokeObjectURL(audio.src);
    };
    audio.onerror = () => { resolve(0); URL.revokeObjectURL(audio.src); };
    audio.src = URL.createObjectURL(file);
  });
}

const publicUrl = (bucket: string, path: string) => {
  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
};

// ---- PROFILE ----
export const profileApi = {
  async get(userId: string): Promise<User> {
    const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).single();
    return unwrap(data, error) as User;
  },
  async update(userId: string, patch: Partial<Pick<User, 'username' | 'bio' | 'avatar_url'>>) {
    const { data, error } = await supabase.from('profiles').update(patch).eq('id', userId).select().single();
    return unwrap(data, error) as User;
  },
  async uploadAvatar(userId: string, file: File) {
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
    const path = `${userId}/avatar-${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage.from('covers').upload(path, file, { upsert: true, contentType: file.type });
    if (upErr) throw upErr;
    const url = publicUrl('covers', path);
    return this.update(userId, { avatar_url: url });
  },
};

// ---- TRACKS ----
export const trackApi = {
  async list(userId: string, opts?: { search?: string; sort?: string; order?: 'asc' | 'desc'; limit?: number }) {
    try {
      let q = supabase.from('tracks').select('*').eq('user_id', userId);
      if (opts?.search) {
        const s = `%${opts.search}%`;
        q = q.or(`title.ilike.${s},artist.ilike.${s},album.ilike.${s}`);
      }
      const sort = opts?.sort || 'created_at';
      q = q.order(sort, { ascending: opts?.order === 'asc', nullsFirst: false });
      if (opts?.limit) q = q.limit(opts.limit);
      const { data, error } = await q;
      const tracks = unwrap(data, error) as Track[];
      // Keep metadata in IndexedDB for offline browsing.
      void cacheTracksMetadata(tracks).catch(() => {});
      return tracks;
    } catch (error) {
      const cached = await getCachedTracks().catch(() => [] as Track[]);
      const own = cached.filter((track) => track.user_id === userId);
      if (own.length && isOfflineOrNetworkError(error)) {
        return filterAndSortTracks(own, opts);
      }
      if (isOfflineOrNetworkError(error)) return [];
      throw error;
    }
  },

  async get(id: string) {
    const { data, error } = await supabase.from('tracks').select('*').eq('id', id).single();
    return unwrap(data, error) as Track;
  },

  async upload(userId: string, file: File, meta: { title?: string; artist?: string; album?: string }) {
    const duration = await getAudioDuration(file);
    const ext = (file.name.split('.').pop() || 'mp3').toLowerCase();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const filePath = `${userId}/${Date.now()}-${safeName}`;
    const { error: upErr } = await supabase.storage.from('tracks').upload(filePath, file, {
      contentType: file.type || 'audio/mpeg',
      upsert: false,
    });
    if (upErr) throw upErr;
    const fileUrl = publicUrl('tracks', filePath);

    const { data, error } = await supabase.from('tracks').insert({
      user_id: userId,
      title: meta.title?.trim() || file.name.replace(/\.[^.]+$/, ''),
      artist: meta.artist?.trim() || 'Unknown Artist',
      album: meta.album?.trim() || '',
      duration,
      file_url: fileUrl,
      file_path: filePath,
      format: ext,
      file_size: file.size,
      source: 'upload',
    }).select().single();
    if (error) {
      // cleanup uploaded file on db failure
      await supabase.storage.from('tracks').remove([filePath]);
      throw error;
    }

    const track = data as Track;
    // Save the original local file immediately so it is playable offline.
    try {
      await cacheTrackAudio(track, file);
    } catch (cacheError) {
      console.warn('Could not save uploaded track offline:', cacheError);
    }
    return track;
  },

  async remove(track: Pick<Track, 'id' | 'file_path'>) {
    if (track.file_path) await supabase.storage.from('tracks').remove([track.file_path]);
    const { error } = await supabase.from('tracks').delete().eq('id', track.id);
    if (error) throw error;
    await removeOfflineTrack(track.id).catch(() => {});
  },

  async incrementPlay(trackId: string) {
    // fire-and-forget RPC; ignore errors (e.g. not created yet)
    const { error } = await supabase.rpc('increment_play_count', { t_id: trackId });
    if (error) console.warn('Could not increment play count:', error.message);
  },

  async recordPlay(userId: string, trackId: string, durationPlayed: number) {
    await supabase.from('play_history').insert({
      user_id: userId,
      track_id: trackId,
      duration_listened: Math.floor(durationPlayed || 0),
    });
    await this.incrementPlay(trackId);
  },

  async recent(userId: string, limit = 10): Promise<PlayHistoryItem[]> {
    const { data, error } = await supabase
      .from('play_history')
      .select('id, played_at, duration_listened, track:tracks(*)')
      .eq('user_id', userId)
      .order('played_at', { ascending: false })
      .limit(limit);
    if (error) {
      // The play_history table may not exist yet (see supabase/schema.sql).
      console.warn('Could not load play history:', error.message);
      return [];
    }
    // normalize joined track (supabase returns object or null)
    return (data || []).map((row: any) => ({
      id: row.id,
      played_at: row.played_at,
      duration_listened: row.duration_listened,
      track: Array.isArray(row.track) ? row.track[0] ?? null : row.track ?? null,
    }));
  },

  async mostPlayed(userId: string, limit = 10) {
    try {
      const { data, error } = await supabase
        .from('tracks')
        .select('*')
        .eq('user_id', userId)
        .gt('play_count', 0)
        .order('play_count', { ascending: false })
        .limit(limit);
      if (error) throw error;
      return (data || []) as Track[];
    } catch (error) {
      const cached = await getCachedTracks().catch(() => [] as Track[]);
      const own = cached.filter((track) => track.user_id === userId);
      if (own.length && isOfflineOrNetworkError(error)) {
        return filterAndSortTracks(own, { sort: 'play_count', order: 'desc', limit });
      }
      if (isOfflineOrNetworkError(error)) return [];
      throw error;
    }
  },
};

// ---- PLAYLISTS ----
export const playlistApi = {
  async list(userId: string) {
    try {
      const { data, error } = await supabase
        .from('playlists')
        .select('*, playlist_tracks(count)')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false });
      if (error) throw error;
      const playlists = (data || []).map((p: any) => ({
        ...p,
        track_count: p.playlist_tracks?.[0]?.count ?? 0,
      })) as Playlist[];
      writeLocalJSON(playlistsCacheKey(userId), playlists);
      return playlists;
    } catch (error) {
      const cached = readLocalJSON<Playlist[]>(playlistsCacheKey(userId));
      if (cached?.length && isOfflineOrNetworkError(error)) return cached;
      if (isOfflineOrNetworkError(error)) return [];
      throw error;
    }
  },

  async get(id: string) {
    try {
      const { data, error } = await supabase
        .from('playlists')
        .select('*, playlist_tracks(id, position, added_at, track:tracks(*))')
        .eq('id', id)
        .single();
      if (error) throw error;
      const p: any = data;
      const tracks: PlaylistTrack[] = (p.playlist_tracks || [])
        .map((pt: any) => ({
          id: pt.id,
          position: pt.position,
          added_at: pt.added_at,
          track: Array.isArray(pt.track) ? pt.track[0] : pt.track,
        }))
        .filter((pt: PlaylistTrack) => pt.track)
        .sort((a: PlaylistTrack, b: PlaylistTrack) => a.position - b.position);
      const total_duration = tracks.reduce((sum, t) => sum + (t.track?.duration || 0), 0);
      const playlist = { ...p, tracks, track_count: tracks.length, total_duration } as Playlist;
      writeLocalJSON(playlistCacheKey(id), playlist);
      return playlist;
    } catch (error) {
      const cached = readLocalJSON<Playlist>(playlistCacheKey(id));
      if (cached && isOfflineOrNetworkError(error)) return cached;
      throw error;
    }
  },

  async create(userId: string, payload: { title: string; description?: string; is_public?: boolean; coverFile?: File | null }) {
    let cover_url: string | null = null;
    if (payload.coverFile) {
      const ext = (payload.coverFile.name.split('.').pop() || 'jpg').toLowerCase();
      const coverPath = `${userId}/playlist-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from('covers').upload(coverPath, payload.coverFile, { upsert: true, contentType: payload.coverFile.type });
      if (upErr) throw upErr;
      cover_url = publicUrl('covers', coverPath);
    }
    const { data, error } = await supabase.from('playlists').insert({
      user_id: userId,
      title: payload.title,
      description: payload.description || '',
      is_public: !!payload.is_public,
      cover_url,
    }).select().single();
    const playlist = unwrap(data, error) as Playlist;
    invalidatePlaylistCache(playlist.id, userId);
    return playlist;
  },

  async remove(id: string) {
    const { error } = await supabase.from('playlists').delete().eq('id', id);
    if (error) throw error;
    invalidatePlaylistCache(id);
  },

  async addTrack(playlistId: string, trackId: string) {
    // determine next position
    const { data: existing } = await supabase.from('playlist_tracks').select('position').eq('playlist_id', playlistId).order('position', { ascending: false }).limit(1);
    const nextPos = (existing?.[0]?.position ?? -1) + 1;
    const { error } = await supabase.from('playlist_tracks').insert({ playlist_id: playlistId, track_id: trackId, position: nextPos });
    if (error) throw error;
    await supabase.from('playlists').update({ updated_at: new Date().toISOString() }).eq('id', playlistId);
    invalidatePlaylistCache(playlistId);
  },

  async removeTrack(playlistId: string, trackId: string) {
    const { error } = await supabase.from('playlist_tracks').delete().eq('playlist_id', playlistId).eq('track_id', trackId);
    if (error) throw error;
    await supabase.from('playlists').update({ updated_at: new Date().toISOString() }).eq('id', playlistId);
    invalidatePlaylistCache(playlistId);
  },
};

// ---- ANALYTICS (simple, client-computed where convenient) ----
export const analyticsApi = {
  async summary(userId: string) {
    try {
      const since = new Date(Date.now() - 7 * 86400000).toISOString();
      const [{ count: totalTracks }, { data: playsAgg }, { count: recentPlays }] = await Promise.all([
        supabase.from('tracks').select('*', { count: 'exact', head: true }).eq('user_id', userId),
        supabase.from('tracks').select('play_count, duration').eq('user_id', userId),
        supabase.from('play_history').select('*', { count: 'exact', head: true }).eq('user_id', userId).gte('played_at', since),
      ]);
      const totalPlays = (playsAgg || []).reduce((s: number, t: any) => s + (t.play_count || 0), 0);
      const totalDuration = (playsAgg || []).reduce((s: number, t: any) => s + (t.duration || 0), 0);
      return {
        totalTracks: totalTracks || 0,
        totalPlays,
        totalDuration,
        recentPlays: recentPlays || 0,
      };
    } catch (error) {
      const cached = await getCachedTracks().catch(() => [] as Track[]);
      const own = cached.filter((track) => track.user_id === userId);
      if (own.length && isOfflineOrNetworkError(error)) {
        return {
          totalTracks: own.length,
          totalPlays: own.reduce((sum, track) => sum + (track.play_count || 0), 0),
          totalDuration: own.reduce((sum, track) => sum + (track.duration || 0), 0),
          recentPlays: 0,
        };
      }
      throw error;
    }
  },
};
