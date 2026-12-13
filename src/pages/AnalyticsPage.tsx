import React from 'react';
import { motion } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import { Clock, Music2, TrendingUp, ListMusic } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { analyticsApi, trackApi } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { formatDuration, formatNumber } from '../utils/helpers';
import { PageLoader } from '../components/ui/Spinner';

export const AnalyticsPage: React.FC = () => {
  const { user } = useAuthStore();
  const { data: summary, isLoading } = useQuery({
    queryKey: ['summary', user?.id],
    queryFn: () => analyticsApi.summary(user!.id),
    enabled: !!user?.id,
  });
  const { data: topTracks = [] } = useQuery({
    queryKey: ['mostPlayed', user?.id, 'analytics'],
    queryFn: () => trackApi.mostPlayed(user!.id, 10),
    enabled: !!user?.id,
  });

  if (isLoading) return <div className="h-96 flex items-center justify-center"><PageLoader /></div>;
  if (!summary) return null;

  const chartData = topTracks.map((t) => ({ name: t.title.length > 14 ? t.title.slice(0, 14) + '…' : t.title, plays: t.play_count }));

  return (
    <div className="p-4 md:p-6 space-y-6 md:space-y-8">
      <div>
        <h1 className="text-3xl font-display font-bold text-white">Analytics</h1>
        <p className="text-slate-400 text-sm mt-1">Your listening insights</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Tracks', value: formatNumber(summary.totalTracks), icon: Music2, color: 'text-purple-400', bg: 'bg-purple-500/10' },
          { label: 'Total Plays', value: formatNumber(summary.totalPlays), icon: TrendingUp, color: 'text-cyan-400', bg: 'bg-cyan-500/10' },
          { label: 'Library Duration', value: formatDuration(summary.totalDuration), icon: Clock, color: 'text-green-400', bg: 'bg-green-500/10' },
          { label: 'Plays (7 days)', value: formatNumber(summary.recentPlays), icon: ListMusic, color: 'text-orange-400', bg: 'bg-orange-500/10' },
        ].map((stat) => (
          <motion.div key={stat.label} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="glass-card p-5">
            <div className={`w-10 h-10 rounded-xl ${stat.bg} flex items-center justify-center mb-3`}>
              <stat.icon className={`w-5 h-5 ${stat.color}`} />
            </div>
            <p className="text-2xl font-bold text-white">{stat.value}</p>
            <p className="text-sm text-slate-400">{stat.label}</p>
          </motion.div>
        ))}
      </div>

      {chartData.length > 0 && (
        <div className="glass-card p-5">
          <h3 className="font-semibold text-white mb-4">Most Played Tracks</h3>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
              <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} tickLine={false} axisLine={false} interval={0} angle={-20} textAnchor="end" height={60} />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={{ background: '#0f0f1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px' }} labelStyle={{ color: '#94a3b8' }} itemStyle={{ color: '#a855f7' }} />
              <Bar dataKey="plays" fill="#a855f7" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {topTracks.length > 0 && (
        <div className="glass-card p-5">
          <h3 className="font-semibold text-white mb-4">Top Tracks</h3>
          <div className="space-y-3">
            {topTracks.map((t, idx) => (
              <div key={t.id} className="flex items-center gap-4">
                <span className="text-lg font-bold text-slate-600 w-7 text-right">{idx + 1}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-white truncate">{t.title}</p>
                  <p className="text-xs text-slate-400 truncate">{t.artist || 'Unknown'}</p>
                </div>
                <span className="text-xs text-slate-400 w-20 text-right">{t.play_count} plays</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
