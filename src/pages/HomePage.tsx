import React from 'react';
import { motion } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import { Play, Music2, Clock, TrendingUp, ListMusic } from 'lucide-react';
import { trackApi, analyticsApi } from '../services/api';
import { usePlayerStore } from '../store/playerStore';
import { useAuthStore } from '../store/authStore';
import { TrackThumbnail } from '../components/ui/TrackThumbnail';
import { formatDuration, formatNumber } from '../utils/helpers';
import { Track } from '../types';

export const HomePage: React.FC = () => {
  const { user } = useAuthStore();
  const { play, currentTrack, isPlaying, togglePlay, playAll } = usePlayerStore();

  const { data: recent = [] } = useQuery({
    queryKey: ['recent', user?.id],
    queryFn: () => trackApi.recent(user!.id, 8),
    enabled: !!user?.id,
  });

  const { data: mostPlayed = [] } = useQuery({
    queryKey: ['mostPlayed', user?.id],
    queryFn: () => trackApi.mostPlayed(user!.id, 6),
    enabled: !!user?.id,
  });

  const { data: summary } = useQuery({
    queryKey: ['summary', user?.id],
    queryFn: () => analyticsApi.summary(user!.id),
    enabled: !!user?.id,
  });

  const greetingHour = new Date().getHours();
  const greeting = greetingHour < 12 ? 'Good morning' : greetingHour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="p-4 md:p-6 space-y-6 md:space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl md:text-3xl font-display font-bold text-white">{greeting}, <span className="gradient-text">{user?.username}</span></h1>
        <p className="text-slate-400">What are you in the mood for today?</p>
      </div>

      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Tracks', value: formatNumber(summary.totalTracks), icon: Music2, color: 'from-purple-500 to-pink-500' },
            { label: 'Total Plays', value: formatNumber(summary.totalPlays), icon: TrendingUp, color: 'from-cyan-500 to-blue-500' },
            { label: 'Listening Time', value: `${Math.round((summary.totalDuration || 0) / 60)}m`, icon: Clock, color: 'from-green-500 to-teal-500' },
            { label: 'Plays (7d)', value: formatNumber(summary.recentPlays), icon: ListMusic, color: 'from-orange-500 to-red-500' },
          ].map((stat) => (
            <motion.div key={stat.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="glass-card p-4">
              <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${stat.color} flex items-center justify-center mb-3`}>
                <stat.icon className="w-5 h-5 text-white" />
              </div>
              <p className="text-2xl font-bold text-white">{stat.value}</p>
              <p className="text-sm text-slate-400">{stat.label}</p>
            </motion.div>
          ))}
        </div>
      )}

      {recent.length > 0 && (
        <section>
          <h2 className="text-xl font-semibold text-white mb-4">Recently Played</h2>
          <div className="space-y-1">
            {recent.map((entry, idx) => {
              const track: Track | undefined = (entry as any).track;
              if (!track) return null;
              const isCurrent = currentTrack?.id === track.id && isPlaying;
              return (
                <div key={`${track.id}-${idx}`} className="track-item group" onDoubleClick={() => play(track)}>
                  <span className="w-6 text-center text-sm text-slate-500 group-hover:hidden">{idx + 1}</span>
                  <button onClick={() => isCurrent ? togglePlay() : play(track)} className="w-6 hidden group-hover:flex items-center justify-center">
                    {isCurrent ? <span className="text-pulse-400 text-xs">||</span> : <Play className="w-4 h-4 text-pulse-400" fill="currentColor" />}
                  </button>
                  <TrackThumbnail src={track.thumbnail_url} title={track.title} size="sm" isPlaying={isCurrent} />
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm font-medium truncate ${isCurrent ? 'text-pulse-300' : 'text-white'}`}>{track.title}</p>
                    <p className="text-xs text-slate-400 truncate">{track.artist || 'Unknown Artist'}</p>
                  </div>
                  <span className="text-xs text-slate-500 tabular-nums">{formatDuration(track.duration)}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {mostPlayed.length > 0 && (
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold text-white">Most Played</h2>
            <button onClick={() => playAll(mostPlayed)} className="text-sm text-pulse-400 hover:text-pulse-300">Play all</button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {mostPlayed.map((track) => (
              <motion.div key={track.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="glass-card-hover p-3 cursor-pointer group" onClick={() => play(track)}>
                <div className="aspect-square rounded-xl overflow-hidden mb-3 relative">
                  {track.thumbnail_url ? (
                    <img src={track.thumbnail_url} alt={track.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-pulse-800 to-vault-600 flex items-center justify-center">
                      <Music2 className="w-8 h-8 text-pulse-400" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-all flex items-center justify-center">
                    <Play className="w-8 h-8 text-white opacity-0 group-hover:opacity-100 transition-all fill-white" />
                  </div>
                </div>
                <p className="text-sm font-medium text-white truncate">{track.title}</p>
                <p className="text-xs text-slate-500 truncate">{track.artist || 'Unknown'}</p>
              </motion.div>
            ))}
          </div>
        </section>
      )}

      {recent.length === 0 && mostPlayed.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="w-20 h-20 rounded-full bg-pulse-500/10 flex items-center justify-center mb-4">
            <Music2 className="w-10 h-10 text-pulse-400" />
          </div>
          <h3 className="text-xl font-semibold text-white mb-2">Welcome to PulseVault</h3>
          <p className="text-slate-400">Upload some tracks to get started. Your bass-boosted player is ready.</p>
        </div>
      )}
    </div>
  );
};
