import React from 'react';
import { motion } from 'framer-motion';
import { X, GripVertical, Trash2 } from 'lucide-react';
import { usePlayerStore } from '../../store/playerStore';
import { useUIStore } from '../../store/uiStore';
import { TrackThumbnail } from '../ui/TrackThumbnail';
import { formatDuration } from '../../utils/helpers';

export const QueuePanel: React.FC = () => {
  const { queue, currentTrack, removeFromQueue, clearQueue } = usePlayerStore();
  const { toggleQueue } = useUIStore();

  return (
    <>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={toggleQueue} className="md:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-sm" />
      <motion.div initial={{ x: 320, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 320, opacity: 0 }} transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
        className="fixed inset-y-0 right-0 z-40 w-full max-w-sm md:static md:z-auto md:w-80 md:max-w-none flex flex-col border-l border-white/[0.06] overflow-hidden"
        style={{ background: 'rgba(12,12,18,0.98)', backdropFilter: 'blur(20px)' }}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
          <h3 className="font-semibold text-white">Queue</h3>
          <div className="flex items-center gap-2">
            {queue.length > 0 && <button onClick={clearQueue} className="text-xs text-slate-400 hover:text-red-400 transition-colors">Clear all</button>}
            <button onClick={toggleQueue} className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-2 no-scrollbar">
          {currentTrack && (
            <div className="px-3 mb-3">
              <p className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-2">Now Playing</p>
              <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-pulse-500/10 border border-pulse-500/20">
                <TrackThumbnail src={currentTrack.thumbnail_url} title={currentTrack.title} size="sm" isPlaying />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">{currentTrack.title}</p>
                  <p className="text-xs text-slate-400 truncate">{currentTrack.artist}</p>
                </div>
              </div>
            </div>
          )}

          {queue.length > 0 ? (
            <div className="px-3 space-y-1">
              <p className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-2">Up Next</p>
              {queue.map((track, index) => (
                <div key={`${track.id}-${index}`} className="group flex items-center gap-2 px-2 py-2 rounded-lg hover:bg-white/[0.04] transition-all">
                  <GripVertical className="w-3 h-3 text-slate-600 opacity-0 group-hover:opacity-100 flex-shrink-0" />
                  <TrackThumbnail src={track.thumbnail_url} title={track.title} size="xs" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-200 truncate">{track.title}</p>
                    <p className="text-xs text-slate-500 truncate">{track.artist}</p>
                  </div>
                  <span className="text-xs text-slate-600 tabular-nums">{formatDuration(track.duration)}</span>
                  <button onClick={() => removeFromQueue(index)} className="opacity-0 group-hover:opacity-100 p-1 rounded hover:text-red-400 text-slate-500 transition-all">
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-40 text-slate-500">
              <p className="text-sm">Queue is empty</p>
              <p className="text-xs mt-1">Add tracks to get started</p>
            </div>
          )}
        </div>
      </motion.div>
    </>
  );
};
