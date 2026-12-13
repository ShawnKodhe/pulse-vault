import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Play, Pause, ArrowLeft, Music, Clock, Trash2, Globe, Lock } from 'lucide-react';
import { playlistApi } from '../services/api';
import { usePlayerStore } from '../store/playerStore';
import { TrackThumbnail } from '../components/ui/TrackThumbnail';
import { Button } from '../components/ui/Button';
import { formatDuration } from '../utils/helpers';
import { Playlist, Track } from '../types';
import { PageLoader } from '../components/ui/Spinner';
import toast from 'react-hot-toast';

export const PlaylistDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { currentTrack, isPlaying, playAll, togglePlay } = usePlayerStore();

  const { data: playlist, isLoading, isError } = useQuery({
    queryKey: ['playlist', id],
    queryFn: () => playlistApi.get(id!),
    enabled: !!id,
  });

  const removeMutation = useMutation({
    mutationFn: (trackId: string) => playlistApi.removeTrack(id!, trackId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['playlist', id] });
      queryClient.invalidateQueries({ queryKey: ['playlists'] });
      toast.success('Removed from playlist');
    },
    onError: (e: any) => toast.error(e.message || 'Failed to remove track'),
  });

  if (isLoading) return <div className="h-96 flex items-center justify-center"><PageLoader /></div>;

  if (isError || !playlist) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="w-20 h-20 rounded-full bg-pulse-500/10 flex items-center justify-center mb-4">
          <Music className="w-10 h-10 text-pulse-400" />
        </div>
        <h3 className="text-xl font-semibold text-white mb-2">Playlist not found</h3>
        <p className="text-slate-400 mb-6">It may have been deleted.</p>
        <Button variant="neon" icon={<ArrowLeft className="w-4 h-4" />} onClick={() => navigate('/playlists')}>
          Back to Playlists
        </Button>
      </div>
    );
  }

  const tracks: Track[] = (playlist.tracks || []).map((t) => t.track).filter(Boolean) as Track[];
  const isPlaylistPlaying = isPlaying && tracks.some((t) => t.id === currentTrack?.id);

  const handlePlayAll = () => {
    if (tracks.length === 0) { toast.error('This playlist is empty'); return; }
    if (tracks.some((t) => t.id === currentTrack?.id)) togglePlay();
    else playAll(tracks, 0, playlist as Playlist);
  };

  return (
    <div className="p-4 md:p-6 space-y-5 md:space-y-6">
      <button onClick={() => navigate('/playlists')} className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors text-sm">
        <ArrowLeft className="w-4 h-4" /> Playlists
      </button>

      <div className="flex flex-col sm:flex-row gap-4 sm:gap-6 items-start sm:items-end">
        <div className="w-36 h-36 sm:w-48 sm:h-48 rounded-2xl overflow-hidden flex-shrink-0 shadow-2xl shadow-pulse-500/20">
          {playlist.cover_url ? (
            <img src={playlist.cover_url} alt={playlist.title} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-pulse-800/50 to-vault-600 flex items-center justify-center">
              <Music className="w-16 h-16 text-pulse-400/50" />
            </div>
          )}
        </div>

        <div className="flex-1 min-w-0 space-y-3">
          <div className="flex items-center gap-2 text-xs text-slate-400 uppercase tracking-wider">
            {playlist.is_public ? <Globe className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            <span>{playlist.is_public ? 'Public' : 'Private'} playlist</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-display font-bold text-white break-words">{playlist.title}</h1>
          {playlist.description && <p className="text-slate-400">{playlist.description}</p>
          }
          <p className="text-sm text-slate-500">
            {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'} · {formatDuration(playlist.total_duration || 0)}
          </p>
          <div className="flex items-center gap-3 pt-2">
            <Button
              variant="neon"
              icon={isPlaylistPlaying ? <Pause className="w-4 h-4" fill="white" /> : <Play className="w-4 h-4" fill="white" />}
              onClick={handlePlayAll}
              disabled={tracks.length === 0}
            >
              {isPlaylistPlaying ? 'Pause' : 'Play'}
            </Button>
          </div>
        </div>
      </div>

      {tracks.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="w-16 h-16 rounded-full bg-pulse-500/10 flex items-center justify-center mb-4">
            <Music className="w-8 h-8 text-pulse-400" />
          </div>
          <h3 className="text-lg font-semibold text-white mb-1">No tracks yet</h3>
          <p className="text-slate-400 text-sm">Add tracks from your library using the + button.</p>
        </div>
      ) : (
        <div className="space-y-1">
          <div className="hidden md:grid grid-cols-[32px_48px_1fr_120px_60px_40px] gap-3 px-4 py-2 text-xs font-medium text-slate-500 uppercase tracking-wider border-b border-white/[0.04]">
            <span>#</span><span /><span>Title</span><span>Album</span><span className="flex justify-end"><Clock className="w-3.5 h-3.5" /></span><span />
          </div>
          <AnimatePresence>
            {tracks.map((track, idx) => {
              const isCurrent = currentTrack?.id === track.id && isPlaying;
              return (
                <motion.div
                  key={track.id}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  transition={{ delay: idx * 0.02 }}
                  className={`grid grid-cols-[28px_40px_1fr_36px] md:grid-cols-[32px_48px_1fr_120px_60px_40px] gap-2 md:gap-3 px-2 md:px-4 py-2 rounded-xl transition-all group cursor-pointer items-center ${isCurrent ? 'bg-pulse-500/10 border border-pulse-500/20' : 'hover:bg-white/[0.03]'}`}
                  onClick={() => playAll(tracks, idx, playlist as Playlist)}
                >
                  <div className="flex items-center justify-center">
                    <span className={`text-sm tabular-nums md:group-hover:hidden ${isCurrent ? 'hidden' : 'text-slate-500'}`}>{idx + 1}</span>
                    <button
                      onClick={(e) => { e.stopPropagation(); isCurrent ? togglePlay() : playAll(tracks, idx, playlist as Playlist); }}
                      className={`hidden md:group-hover:flex items-center justify-center ${isCurrent ? '!flex' : ''}`}
                    >
                      {isCurrent ? <Pause className="w-4 h-4 text-pulse-400" fill="currentColor" /> : <Play className="w-4 h-4 text-slate-400 hover:text-white" fill="currentColor" />}
                    </button>
                  </div>
                  <TrackThumbnail src={track.thumbnail_url} title={track.title} size="sm" isPlaying={isCurrent} />
                  <div className="min-w-0">
                    <p className={`text-sm font-medium truncate ${isCurrent ? 'text-pulse-300' : 'text-white'}`}>{track.title}</p>
                    <p className="text-xs text-slate-400 truncate">{track.artist || 'Unknown Artist'}</p>
                  </div>
                  <p className="hidden md:block text-sm text-slate-500 truncate">{track.album || '—'}</p>
                  <p className="hidden md:block text-sm text-slate-400 tabular-nums text-right">{formatDuration(track.duration)}</p>
                  <div className="flex items-center justify-center md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={(e) => { e.stopPropagation(); removeMutation.mutate(track.id); }}
                      className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-red-400 transition-colors"
                      title="Remove from playlist"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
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
