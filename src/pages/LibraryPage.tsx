import React, { useState, useCallback, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Play, Pause, Search, SortAsc, Music, ListMusic, Plus, Check, Trash2, Upload, HardDrive } from 'lucide-react';
import { trackApi, playlistApi } from '../services/api';
import { getCachedTrackIds } from '../utils/offlineStorage';
import { usePlayerStore } from '../store/playerStore';
import { useAuthStore } from '../store/authStore';
import { useUIStore } from '../store/uiStore';
import { TrackThumbnail } from '../components/ui/TrackThumbnail';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { formatDuration, debounce } from '../utils/helpers';
import { Track } from '../types';
import { PageLoader } from '../components/ui/Spinner';
import toast from 'react-hot-toast';

const SORT_OPTIONS = [
  { value: 'created_at', label: 'Date Added' },
  { value: 'title', label: 'Title' },
  { value: 'artist', label: 'Artist' },
  { value: 'play_count', label: 'Most Played' },
  { value: 'duration', label: 'Duration' },
];

const TrackMenu: React.FC<{ track: Track; onClose: () => void; userId: string }> = ({ track, onClose, userId }) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const { data: playlists } = useQuery({
    queryKey: ['playlists', userId],
    queryFn: () => playlistApi.list(userId),
    enabled: !!userId,
  });
  const addMutation = useMutation({
    mutationFn: (playlistId: string) => playlistApi.addTrack(playlistId, track.id),
    onSuccess: (_data, playlistId) => {
      const name = playlists?.find((p) => p.id === playlistId)?.title ?? 'playlist';
      queryClient.invalidateQueries({ queryKey: ['playlists'] });
      queryClient.invalidateQueries({ queryKey: ['playlist'] });
      toast.success(`Added to ${name}`);
      onClose();
    },
    onError: (e: any) => toast.error(e.message || 'Failed to add to playlist'),
  });

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onClose]);

  return (
    <div ref={menuRef} className="absolute right-0 bottom-full mb-1 w-52 rounded-xl border border-white/[0.08] shadow-2xl z-50 overflow-hidden" style={{ background: 'rgba(18,18,28,0.97)', backdropFilter: 'blur(20px)' }}>
      <div className="px-3 py-2 border-b border-white/[0.06]">
        <p className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">Add to playlist</p>
      </div>
      {!playlists || playlists.length === 0 ? (
        <div className="px-3 py-3 text-sm text-slate-500">No playlists yet</div>
      ) : (
        <div className="max-h-48 overflow-y-auto">
          {playlists.map((pl) => (
            <button key={pl.id} disabled={addMutation.isPending} onClick={() => addMutation.mutate(pl.id)}
              className="w-full flex items-center gap-2 px-3 py-2 text-sm text-slate-300 hover:bg-white/[0.06] hover:text-white transition-colors text-left">
              <ListMusic className="w-3.5 h-3.5 flex-shrink-0 text-slate-500" />
              <span className="truncate">{pl.title}</span>
              {addMutation.isPending && addMutation.variables === pl.id && <Check className="w-3.5 h-3.5 ml-auto text-pulse-400 animate-pulse" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export const LibraryPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('created_at');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');
  const [menuTrackId, setMenuTrackId] = useState<string | null>(null);
  const [offlineIds, setOfflineIds] = useState<Set<string>>(new Set());
  const { user } = useAuthStore();
  const { setUploadModal } = useUIStore();
  const { currentTrack, isPlaying, playAll, togglePlay } = usePlayerStore();
  const queryClient = useQueryClient();

  const debouncedSearch = useCallback(debounce((q: string) => setSearch(q), 300), []);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      getCachedTrackIds()
        .then((ids) => { if (active) setOfflineIds(ids); })
        .catch(() => {});
    };
    // Background sync caches one track at a time, so coalesce the updates.
    const scheduleRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(refresh, 250);
    };
    refresh();
    window.addEventListener('pulsevault-offline-changed', scheduleRefresh);
    window.addEventListener('online', scheduleRefresh);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      window.removeEventListener('pulsevault-offline-changed', scheduleRefresh);
      window.removeEventListener('online', scheduleRefresh);
    };
  }, []);

  const { data: tracks = [], isLoading } = useQuery({
    queryKey: ['tracks', user?.id, search, sort, order],
    queryFn: () => trackApi.list(user!.id, { search: search || undefined, sort, order }),
    enabled: !!user?.id,
  });

  const deleteMutation = useMutation({
    mutationFn: (track: Track) => trackApi.remove(track),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['tracks'] }); toast.success('Track deleted'); },
    onError: (e: any) => toast.error(e.message || 'Delete failed'),
  });

  if (isLoading) return <div className="h-96 flex items-center justify-center"><PageLoader /></div>;

  return (
    <div className="p-4 md:p-6 space-y-5 md:space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-display font-bold text-white">Library</h1>
          <p className="text-slate-400 text-sm mt-1">
            {tracks.length} tracks
            {tracks.length > 0 && (
              <> · {tracks.filter((track) => offlineIds.has(track.id)).length} saved offline</>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {tracks.length > 0 && (
            <Button variant="neon" icon={<Play className="w-4 h-4" fill="white" />} onClick={() => playAll(tracks)}>Play All</Button>
          )}
          <Button variant="outline" icon={<Upload className="w-4 h-4" />} onClick={() => setUploadModal(true)}>Upload</Button>
        </div>
      </div>

      <div className="flex gap-3 flex-wrap">
        <div className="flex-1 min-w-48">
          <Input placeholder="Search your library..." icon={<Search className="w-4 h-4" />} onChange={(e) => debouncedSearch(e.target.value)} />
        </div>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className="input-field w-40">
          {SORT_OPTIONS.map((o) => (<option key={o.value} value={o.value}>{o.label}</option>))}
        </select>
        <Button variant="ghost" icon={<SortAsc className={`w-4 h-4 ${order === 'desc' ? 'rotate-180' : ''} transition-transform`} />} onClick={() => setOrder((o) => o === 'asc' ? 'desc' : 'asc')} />
      </div>

      {tracks.length === 0 ? (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-20 h-20 rounded-full bg-pulse-500/10 flex items-center justify-center mb-4">
            <Music className="w-10 h-10 text-pulse-400" />
          </div>
          <h3 className="text-xl font-semibold text-white mb-2">No tracks yet</h3>
          <p className="text-slate-400 mb-6">Upload your music to get started</p>
          <Button variant="neon" icon={<Upload className="w-4 h-4" />} onClick={() => setUploadModal(true)}>Upload music</Button>
        </motion.div>
      ) : (
        <div className="space-y-1">
          <div className="hidden md:grid grid-cols-[32px_48px_1fr_120px_80px_60px_80px] gap-3 px-4 py-2 text-xs font-medium text-slate-500 uppercase tracking-wider border-b border-white/[0.04]">
            <span>#</span><span /><span>Title</span><span>Album</span><span>Plays</span><span>Time</span><span />
          </div>
          <AnimatePresence>
            {tracks.map((track, idx) => {
              const isCurrentlyPlaying = currentTrack?.id === track.id && isPlaying;
              const isMenuOpen = menuTrackId === track.id;
              return (
                <motion.div key={track.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }} transition={{ delay: idx * 0.02 }}
                  className={`grid grid-cols-[28px_40px_1fr_72px] md:grid-cols-[32px_48px_1fr_120px_80px_60px_80px] gap-2 md:gap-3 px-2 md:px-4 py-2 rounded-xl transition-all group cursor-pointer items-center ${isCurrentlyPlaying ? 'bg-pulse-500/10 border border-pulse-500/20' : ''} ${isMenuOpen ? 'bg-white/[0.04]' : 'hover:bg-white/[0.03]'}`}
                  onClick={() => playAll(tracks, idx)}>
                  <div className="flex items-center justify-center">
                    <span className={`text-sm tabular-nums md:group-hover:hidden ${isCurrentlyPlaying ? 'hidden' : 'text-slate-500'}`}>{idx + 1}</span>
                    <button onClick={(e) => { e.stopPropagation(); isCurrentlyPlaying ? togglePlay() : playAll(tracks, idx); }} className={`hidden md:group-hover:flex items-center justify-center ${isCurrentlyPlaying ? '!flex' : ''}`}>
                      {isCurrentlyPlaying ? <Pause className="w-4 h-4 text-pulse-400" fill="currentColor" /> : <Play className="w-4 h-4 text-slate-400 hover:text-white" fill="currentColor" />}
                    </button>
                  </div>
                  <TrackThumbnail src={track.thumbnail_url} title={track.title} size="sm" isPlaying={isCurrentlyPlaying} />
                  <div className="min-w-0">
                    <p className={`text-sm font-medium truncate ${isCurrentlyPlaying ? 'text-pulse-300' : 'text-white'}`}>
                      {track.title}
                      {offlineIds.has(track.id) && (
                        <span title="Saved offline on this device" className="inline-flex align-middle ml-1.5">
                          <HardDrive className="w-3 h-3 text-emerald-400" />
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-400 truncate">{track.artist || 'Unknown Artist'}</p>
                  </div>
                  <p className="hidden md:block text-sm text-slate-500 truncate">{track.album || '—'}</p>
                  <p className="hidden md:block text-sm text-slate-500 tabular-nums">{track.play_count}</p>
                  <p className="hidden md:block text-sm text-slate-400 tabular-nums">{formatDuration(track.duration)}</p>
                  <div className="flex items-center justify-end gap-1 md:opacity-0 md:group-hover:opacity-100 transition-opacity relative">
                    <button onClick={(e) => { e.stopPropagation(); setMenuTrackId(isMenuOpen ? null : track.id); }}
                      className={`p-1 rounded-lg hover:bg-white/10 transition-colors ${isMenuOpen ? 'text-white bg-white/10' : 'text-slate-400 hover:text-white'}`} title="Add to playlist">
                      <Plus className="w-4 h-4" />
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); if (confirm('Delete this track?')) deleteMutation.mutate(track); }}
                      className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-red-400 transition-colors" title="Delete">
                      <Trash2 className="w-4 h-4" />
                    </button>
                    {isMenuOpen && user && <TrackMenu track={track} userId={user.id} onClose={() => setMenuTrackId(null)} />}
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
};
