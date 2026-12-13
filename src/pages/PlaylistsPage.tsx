import React from 'react';
import { motion } from 'framer-motion';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus, Play, Music, ListMusic, Trash2 } from 'lucide-react';
import { playlistApi } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { Button } from '../components/ui/Button';
import { useUIStore } from '../store/uiStore';
import { usePlayerStore } from '../store/playerStore';
import { Playlist } from '../types';
import { PageLoader } from '../components/ui/Spinner';
import toast from 'react-hot-toast';

export const PlaylistsPage: React.FC = () => {
  const { user } = useAuthStore();
  const { setCreatePlaylistModal } = useUIStore();
  const { playAll } = usePlayerStore();
  const queryClient = useQueryClient();

  const { data: playlists = [], isLoading } = useQuery({
    queryKey: ['playlists', user?.id],
    queryFn: () => playlistApi.list(user!.id),
    enabled: !!user?.id,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => playlistApi.remove(id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['playlists'] }); toast.success('Playlist deleted'); },
  });

  const handlePlay = async (pl: Playlist) => {
    try {
      const full = await playlistApi.get(pl.id);
      const tracks = (full.tracks || []).map((t) => t.track).filter(Boolean) as any[];
      if (!tracks.length) { toast.error('Playlist is empty'); return; }
      playAll(tracks, 0, full);
    } catch (e: any) { toast.error(e.message || 'Could not load playlist'); }
  };

  if (isLoading) return <div className="h-96 flex items-center justify-center"><PageLoader /></div>;

  return (
    <div className="p-4 md:p-6 space-y-5 md:space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-display font-bold text-white">Playlists</h1>
          <p className="text-slate-400 text-sm mt-1">{playlists.length} playlists</p>
        </div>
        <Button variant="neon" icon={<Plus className="w-4 h-4" />} onClick={() => setCreatePlaylistModal(true)}>New Playlist</Button>
      </div>

      {playlists.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-20 h-20 rounded-full bg-pulse-500/10 flex items-center justify-center mb-4">
            <ListMusic className="w-10 h-10 text-pulse-400" />
          </div>
          <h3 className="text-xl font-semibold text-white mb-2">No playlists yet</h3>
          <p className="text-slate-400 mb-6">Create a playlist to organize your music</p>
          <Button variant="neon" icon={<Plus className="w-4 h-4" />} onClick={() => setCreatePlaylistModal(true)}>Create Playlist</Button>
        </div>
      ) : (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {playlists.map((playlist, idx) => (
            <motion.div key={playlist.id} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: idx * 0.05 }} className="glass-card-hover p-3 group cursor-pointer">
              <Link to={`/playlist/${playlist.id}`}>
                <div className="aspect-square rounded-xl overflow-hidden mb-3 relative">
                  {playlist.cover_url ? (
                    <img src={playlist.cover_url} alt={playlist.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-pulse-800/50 to-vault-600 flex items-center justify-center">
                      <Music className="w-10 h-10 text-pulse-400/50" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-all flex items-center justify-center">
                    <button onClick={(e) => { e.preventDefault(); handlePlay(playlist); }}
                      className="w-12 h-12 rounded-full bg-pulse-500 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all shadow-neon-purple scale-90 group-hover:scale-100">
                      <Play className="w-5 h-5 text-white fill-white ml-0.5" />
                    </button>
                  </div>
                </div>
              </Link>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link to={`/playlist/${playlist.id}`}><p className="font-medium text-white truncate text-sm">{playlist.title}</p></Link>
                  <p className="text-xs text-slate-500 mt-0.5">{playlist.track_count ?? 0} tracks</p>
                </div>
                <button onClick={() => { if (confirm('Delete this playlist?')) deleteMutation.mutate(playlist.id); }} className="p-1 text-slate-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </motion.div>
          ))}
        </motion.div>
      )}
    </div>
  );
};
