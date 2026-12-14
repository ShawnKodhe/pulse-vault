import React, { useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, Repeat, Shuffle, ListMusic, Repeat1, ChevronUp, ChevronDown, Waves, Flame } from 'lucide-react';
import { usePlayerStore } from '../../store/playerStore';
import { useUIStore } from '../../store/uiStore';
import { TrackThumbnail } from '../ui/TrackThumbnail';
import { formatDuration } from '../../utils/helpers';
import { AudioEngine } from './AudioEngine';
import { BassControls } from './BassControls';
import { GritControls } from './GritControls';
import { presetName } from '../../audio/bassDsp';
import { gritPresetName } from '../../audio/gritDsp';

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export const MusicPlayer: React.FC = () => {
  const { currentTrack, isPlaying, volume, muted, repeat, shuffle, currentTime, duration, playbackRate, queue, bass, grit,
    togglePlay, next, prev, setVolume, toggleMute, setRepeat, toggleShuffle, seek, setPlaybackRate, setBass, setGrit } = usePlayerStore();
  const toggleBass = () => setBass({ enabled: !bass.enabled, bypass: false });
  const toggleGrit = () => setGrit({ enabled: !grit.enabled, bypass: false });
  const { playerExpanded, togglePlayerExpanded, toggleQueue } = useUIStore();
  const progressRef = useRef<HTMLDivElement>(null);

  const handleSeek = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressRef.current || !duration) return;
    const rect = progressRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seek(ratio * duration);
  }, [duration, seek]);

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => { setVolume(Number(e.target.value) / 100); };
  const cycleRepeat = () => { const cycle: Array<'none' | 'all' | 'one'> = ['none', 'all', 'one']; setRepeat(cycle[(cycle.indexOf(repeat) + 1) % cycle.length]); };
  const cyclePlaybackRate = () => { const idx = PLAYBACK_RATES.indexOf(playbackRate); setPlaybackRate(PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length]); };
  const progress = duration ? (currentTime / duration) * 100 : 0;

  if (!currentTrack) return (
    <>
      <AudioEngine />
      <div className="hidden md:flex h-20 glass-card border-t border-white/[0.06] items-center justify-center">
        <p className="text-slate-500 text-sm">Select a track to start playing</p>
      </div>
    </>
  );

  return (
    <>
      <AudioEngine />
      <AnimatePresence>
        {playerExpanded && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50"
            style={{ background: `radial-gradient(ellipse at 50% 100%, rgba(168,85,247,0.15) 0%, rgba(10,10,15,0.98) 70%)` }}>
            <ExpandedPlayer onClose={togglePlayerExpanded} />
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div initial={{ y: 100 }} animate={{ y: 0 }}
        className={`relative h-16 md:h-20 flex items-center px-3 md:px-4 gap-3 md:gap-4 border-t border-white/[0.06] ${playerExpanded ? 'opacity-0 pointer-events-none' : ''}`}
        style={{ background: 'rgba(10,10,15,0.9)', backdropFilter: 'blur(20px)' }}>
        <div ref={progressRef} onClick={handleSeek} className="absolute top-0 left-0 right-0 h-1 cursor-pointer group">
          <div className="w-full h-full bg-white/10 rounded-full overflow-hidden">
            <div className="h-full bg-gradient-to-r from-pulse-500 to-cyan-500 rounded-full transition-all" style={{ width: `${progress}%` }} />
          </div>
          <div className="absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white shadow-neon-purple opacity-0 group-hover:opacity-100 transition-opacity"
            style={{ left: `${progress}%`, transform: 'translateX(-50%) translateY(-50%)' }} />
        </div>

        <button onClick={togglePlayerExpanded} className="flex md:hidden items-center gap-3 min-w-0 flex-1 text-left">
          <TrackThumbnail src={currentTrack.thumbnail_url} title={currentTrack.title} size="md" isPlaying={isPlaying} />
          <div className="min-w-0">
            <p className="text-sm font-medium text-white truncate">{currentTrack.title}</p>
            <p className="text-xs text-slate-400 truncate">{currentTrack.artist || 'Unknown Artist'}</p>
          </div>
        </button>
        <div className="flex md:hidden items-center gap-1 flex-shrink-0">
          <motion.button whileTap={{ scale: 0.92 }} onClick={togglePlay} className="w-10 h-10 rounded-full bg-gradient-to-br from-pulse-500 to-cyan-500 flex items-center justify-center shadow-neon-purple">
            {isPlaying ? <Pause className="w-4 h-4 text-white" fill="white" /> : <Play className="w-4 h-4 text-white ml-0.5" fill="white" />}
          </motion.button>
          <button onClick={next} className="p-2 text-slate-300 hover:text-white transition-colors"><SkipForward className="w-5 h-5" /></button>
        </div>

        <div className="hidden md:flex items-center gap-3 min-w-0 w-64">
          <TrackThumbnail src={currentTrack.thumbnail_url} title={currentTrack.title} size="md" isPlaying={isPlaying} />
          <div className="min-w-0">
            <p className="text-sm font-medium text-white truncate">{currentTrack.title}</p>
            <p className="text-xs text-slate-400 truncate">{currentTrack.artist || 'Unknown Artist'}</p>
          </div>
          <button onClick={togglePlayerExpanded} className="ml-auto text-slate-400 hover:text-white transition-colors flex-shrink-0"><ChevronUp className="w-4 h-4" /></button>
        </div>

        <div className="hidden md:flex items-center gap-2 mx-auto">
          <button onClick={toggleShuffle} className={`p-2 rounded-lg transition-all ${shuffle ? 'text-pulse-400' : 'text-slate-500 hover:text-white'}`}><Shuffle className="w-4 h-4" /></button>
          <button onClick={prev} className="p-2 text-slate-300 hover:text-white transition-colors"><SkipBack className="w-5 h-5" /></button>
          <motion.button whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.95 }} onClick={togglePlay} className="w-10 h-10 rounded-full bg-gradient-to-br from-pulse-500 to-cyan-500 flex items-center justify-center shadow-neon-purple">
            {isPlaying ? <Pause className="w-4 h-4 text-white" fill="white" /> : <Play className="w-4 h-4 text-white ml-0.5" fill="white" />}
          </motion.button>
          <button onClick={next} className="p-2 text-slate-300 hover:text-white transition-colors"><SkipForward className="w-5 h-5" /></button>
          <button onClick={cycleRepeat} className={`p-2 rounded-lg transition-all ${repeat !== 'none' ? 'text-pulse-400' : 'text-slate-500 hover:text-white'}`}>
            {repeat === 'one' ? <Repeat1 className="w-4 h-4" /> : <Repeat className="w-4 h-4" />}
          </button>
        </div>

        <div className="hidden md:flex items-center gap-3 ml-auto min-w-0 w-64 justify-end">
          <span className="text-xs text-slate-400 tabular-nums flex-shrink-0">{formatDuration(currentTime)} / {formatDuration(duration)}</span>
          <button onClick={cyclePlaybackRate} className={`text-xs font-mono px-2 py-1 rounded-lg transition-all ${playbackRate !== 1 ? 'text-pulse-400 bg-pulse-500/10' : 'text-slate-500 hover:text-white'}`}>{playbackRate}x</button>
          <button onClick={toggleMute} className="p-2 text-slate-400 hover:text-white transition-colors">{muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}</button>
          <input type="range" min={0} max={100} value={muted ? 0 : Math.round(volume * 100)} onChange={handleVolumeChange} className="w-20" />
          <button onClick={toggleBass} title={`${presetName(bass.preset)} — ${bass.enabled ? 'On' : 'Off'}`} className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-mono transition-all ${bass.enabled ? 'text-cyan-400 bg-cyan-500/10' : 'text-slate-500 hover:text-white'}`}>
            <Waves className="w-3.5 h-3.5" />{bass.enabled && <span className="text-[10px] tracking-wide">ON</span>}
          </button>
          <button onClick={toggleGrit} title={`${gritPresetName(grit.preset)} — ${grit.enabled ? 'On' : 'Off'}`} className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-mono transition-all ${grit.enabled ? 'text-amber-400 bg-amber-500/10' : 'text-slate-500 hover:text-white'}`}>
            <Flame className="w-3.5 h-3.5" />{grit.enabled && <span className="text-[10px] tracking-wide">ON</span>}
          </button>
          <button onClick={toggleQueue} className={`p-2 rounded-lg transition-all ${queue.length > 0 ? 'text-pulse-400' : 'text-slate-500 hover:text-white'}`}><ListMusic className="w-4 h-4" /></button>
        </div>
      </motion.div>
    </>
  );
};

const ExpandedPlayer: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { currentTrack, isPlaying, volume, muted, repeat, shuffle, currentTime, duration, togglePlay, next, prev, setVolume, toggleMute, setRepeat, toggleShuffle, seek } = usePlayerStore();
  const [engineTab, setEngineTab] = React.useState<'bass' | 'grit'>('bass');
  const progressRef = useRef<HTMLDivElement>(null);
  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressRef.current || !duration) return;
    const rect = progressRef.current.getBoundingClientRect();
    seek(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * duration);
  };
  const progress = duration ? (currentTime / duration) * 100 : 0;
  if (!currentTrack) return null;
  return (
    <div className="flex flex-col items-center justify-center min-h-full h-full overflow-y-auto no-scrollbar px-6 sm:px-8 py-16 gap-6 sm:gap-8 animate-fade-in">
      <button onClick={onClose} className="absolute top-5 left-4 sm:top-6 sm:left-6 btn-ghost z-10"><ChevronDown className="w-5 h-5" /></button>
      <motion.div animate={{ scale: isPlaying ? [1, 1.02, 1] : 1 }} transition={{ duration: 3, repeat: Infinity }} className="relative w-full flex justify-center">
        <div className="relative w-56 h-56 sm:w-72 sm:h-72 max-w-[80vw] aspect-square rounded-3xl overflow-hidden shadow-2xl shadow-pulse-500/20">
          {currentTrack.thumbnail_url ? (
            <img src={currentTrack.thumbnail_url} alt={currentTrack.title} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-pulse-800 to-vault-600 flex items-center justify-center"><div className="text-8xl">🎵</div></div>
          )}
          {isPlaying && <div className="absolute inset-0 rounded-3xl animate-glow opacity-30 pointer-events-none" />}
        </div>
      </motion.div>
      <div className="text-center space-y-1">
        <h2 className="text-2xl font-bold text-white">{currentTrack.title}</h2>
        <p className="text-slate-400">{currentTrack.artist || 'Unknown Artist'}</p>
        {currentTrack.album && <p className="text-slate-500 text-sm">{currentTrack.album}</p>}
      </div>
      <div className="w-full max-w-lg space-y-2">
        <div ref={progressRef} onClick={handleSeek} className="w-full h-2 bg-white/10 rounded-full cursor-pointer group relative">
          <div className="h-full bg-gradient-to-r from-pulse-500 to-cyan-500 rounded-full" style={{ width: `${progress}%` }} />
          <div className="absolute top-1/2 w-4 h-4 rounded-full bg-white -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity shadow-neon-purple" style={{ left: `${progress}%`, transform: 'translateX(-50%) translateY(-50%)' }} />
        </div>
        <div className="flex justify-between text-xs text-slate-500 tabular-nums"><span>{formatDuration(currentTime)}</span><span>{formatDuration(duration)}</span></div>
      </div>
      <div className="flex items-center gap-6">
        <button onClick={toggleShuffle} className={shuffle ? 'text-pulse-400' : 'text-slate-500 hover:text-slate-300'}><Shuffle className="w-5 h-5" /></button>
        <button onClick={prev} className="text-slate-300 hover:text-white transition-colors"><SkipBack className="w-7 h-7" /></button>
        <motion.button whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.95 }} onClick={togglePlay} className="w-16 h-16 rounded-full bg-gradient-to-br from-pulse-500 to-cyan-500 flex items-center justify-center shadow-neon-purple">
          {isPlaying ? <Pause className="w-7 h-7 text-white" fill="white" /> : <Play className="w-7 h-7 text-white ml-1" fill="white" />}
        </motion.button>
        <button onClick={next} className="text-slate-300 hover:text-white transition-colors"><SkipForward className="w-7 h-7" /></button>
        <button onClick={() => setRepeat(repeat === 'none' ? 'all' : repeat === 'all' ? 'one' : 'none')} className={repeat !== 'none' ? 'text-pulse-400' : 'text-slate-500 hover:text-slate-300'}>
          {repeat === 'one' ? <Repeat1 className="w-5 h-5" /> : <Repeat className="w-5 h-5" />}
        </button>
      </div>
      <div className="flex items-center gap-3 w-full max-w-xs">
        <button onClick={toggleMute} className="text-slate-400 hover:text-white">{muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}</button>
        <input type="range" min={0} max={100} value={muted ? 0 : Math.round(volume * 100)} onChange={(e) => setVolume(Number(e.target.value) / 100)} className="flex-1" />
      </div>
      <div className="w-full max-w-2xl glass-card p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-white/[0.03] border border-white/[0.06]">
          <button
            type="button"
            onClick={() => setEngineTab('bass')}
            className={`flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-all ${engineTab === 'bass' ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-400/25' : 'text-slate-400 hover:text-white border border-transparent'}`}
          >
            <Waves className="w-3.5 h-3.5" /> Clean Bass
          </button>
          <button
            type="button"
            onClick={() => setEngineTab('grit')}
            className={`flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-all ${engineTab === 'grit' ? 'bg-amber-500/15 text-amber-200 border border-amber-400/25' : 'text-slate-400 hover:text-white border border-transparent'}`}
          >
            <Flame className="w-3.5 h-3.5" /> Grit
          </button>
        </div>
        {engineTab === 'bass' ? <BassControls compact /> : <GritControls compact />}
      </div>
    </div>
  );
};
