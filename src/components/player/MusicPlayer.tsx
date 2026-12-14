import React, { useCallback, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Activity,
  AudioLines,
  Boxes,
  ChevronDown,
  CloudRain,
  Disc3,
  Dna,
  Flame,
  Layers,
  ListMusic,
  Pause,
  Play,
  Power,
  Radio,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Timer,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import { usePlayerStore } from '../../store/playerStore';
import { useUIStore } from '../../store/uiStore';
import { TrackThumbnail } from '../ui/TrackThumbnail';
import { formatDuration, cn } from '../../utils/helpers';
import { AudioEngine } from './AudioEngine';
import { BassControls } from './BassControls';
import { GritControls } from './GritControls';
import { CharacterMorph } from './CharacterMorph';
import { presetName } from '../../audio/bassDsp';
import { gritPresetName } from '../../audio/gritDsp';
import { CHARACTER_REGION_MAP, regionForMorph } from '../../audio/characterDsp';
import {
  isAtmosphereProcessing,
  isEchoProcessing,
  isFrequencyProcessing,
  isMotionProcessing,
  isSpatialProcessing,
  isVintageProcessing,
} from '../../audio/effectsDsp';
import { FrequencySculptor } from './effects/FrequencySculptor';
import { SpatialDimension } from './effects/SpatialDimension';
import { AtmosphereEngine } from './effects/AtmosphereEngine';
import { EchoChamber } from './effects/EchoChamber';
import { VintageDecay } from './effects/VintageDecay';
import { MotionEngine } from './effects/MotionEngine';
import { SonicReactor } from './effects/SonicReactor';
import { SoundDna } from './effects/SoundDna';
import { GlobalPresets } from './effects/GlobalPresets';
import { MasterMeter } from './effects/MasterMeter';

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

type EngineTab =
  | 'bass'
  | 'grit'
  | 'character'
  | 'frequency'
  | 'spatial'
  | 'vintage'
  | 'atmosphere'
  | 'echo'
  | 'motion'
  | 'reactor'
  | 'dna'
  | 'presets';

interface NavItem {
  id: EngineTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Tailwind text colour used when the page is selected. */
  accent: string;
  kind: 'engine' | 'fx' | 'tool';
}

const NAV_GROUPS: Array<{ label: string; items: NavItem[] }> = [
  {
    label: 'Existing engines',
    items: [
      { id: 'bass', label: 'Clean Bass', icon: Waves, accent: 'text-cyan-300', kind: 'engine' },
      { id: 'grit', label: 'Grit', icon: Flame, accent: 'text-amber-300', kind: 'engine' },
      {
        id: 'character',
        label: 'Character Morph',
        icon: Sparkles,
        accent: 'text-pulse-300',
        kind: 'engine',
      },
    ],
  },
  {
    label: 'Tone & space',
    items: [
      {
        id: 'frequency',
        label: 'Frequency Sculptor',
        icon: AudioLines,
        accent: 'text-cyan-300',
        kind: 'fx',
      },
      {
        id: 'spatial',
        label: 'Spatial Dimension',
        icon: Boxes,
        accent: 'text-violet-300',
        kind: 'fx',
      },
      { id: 'vintage', label: 'Vintage Decay', icon: Disc3, accent: 'text-amber-300', kind: 'fx' },
      {
        id: 'atmosphere',
        label: 'Atmosphere Engine',
        icon: CloudRain,
        accent: 'text-sky-300',
        kind: 'fx',
      },
      { id: 'echo', label: 'Echo Chamber', icon: Timer, accent: 'text-emerald-300', kind: 'fx' },
      { id: 'motion', label: 'Motion Engine', icon: Activity, accent: 'text-fuchsia-300', kind: 'fx' },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { id: 'reactor', label: 'Sonic Reactor', icon: Radio, accent: 'text-lime-300', kind: 'tool' },
      { id: 'dna', label: 'Sound DNA', icon: Dna, accent: 'text-emerald-300', kind: 'tool' },
    ],
  },
  {
    label: 'Library',
    items: [
      { id: 'presets', label: 'Global Presets', icon: Layers, accent: 'text-indigo-300', kind: 'tool' },
    ],
  },
];

const ALL_NAV = NAV_GROUPS.flatMap((group) => group.items);

const TAB_TITLE: Record<EngineTab, string> = ALL_NAV.reduce(
  (acc, item) => ({ ...acc, [item.id]: item.label }),
  {} as Record<EngineTab, string>,
);

const MINI_TABS = ['bass', 'grit', 'character'] as const;

export const MusicPlayer: React.FC = () => {
  const { currentTrack, isPlaying, volume, muted, repeat, shuffle, currentTime, duration, playbackRate, queue, bass, grit, character,
    togglePlay, next, prev, setVolume, toggleMute, setRepeat, toggleShuffle, seek, setPlaybackRate, setBass, setGrit, setCharacter, effects } = usePlayerStore();
  const toggleBass = () => setBass({ enabled: !bass.enabled, bypass: false });
  const toggleGrit = () => setGrit({ enabled: !grit.enabled, bypass: false });
  const toggleCharacter = () => setCharacter({ enabled: !character.enabled, bypass: false });
  const characterRegion = CHARACTER_REGION_MAP[regionForMorph(character.morph)];
  const characterActive = character.enabled && !character.bypass && character.morph >= 0.5;
  const { playerExpanded, togglePlayerExpanded, toggleQueue } = useUIStore();
  const [engineTab, setEngineTab] = useState<EngineTab>('bass');
  const progressRef = useRef<HTMLDivElement>(null);

  const openEngine = useCallback(
    (tab: EngineTab) => {
      setEngineTab(tab);
      if (!playerExpanded) togglePlayerExpanded();
    },
    [playerExpanded, togglePlayerExpanded],
  );

  const activeModules = [
    isFrequencyProcessing(effects.frequency),
    isSpatialProcessing(effects.spatial),
    isVintageProcessing(effects.vintage),
    isAtmosphereProcessing(effects.atmosphere),
    isEchoProcessing(effects.echo),
    isMotionProcessing(effects.motion),
  ].filter(Boolean).length;

  const miniState: Record<(typeof MINI_TABS)[number], boolean> = {
    bass: bass.enabled && !bass.bypass,
    grit: grit.enabled && !grit.bypass,
    character: characterActive,
  };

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
            style={{ background: 'radial-gradient(ellipse at 50% 100%, rgba(168,85,247,0.15) 0%, rgba(10,10,15,0.98) 70%)' }}>
            <ExpandedPlayer
              onClose={togglePlayerExpanded}
              tab={engineTab}
              onTabChange={setEngineTab}
              activeModules={activeModules}
            />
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
          <button
            onClick={() => openEngine('frequency')}
            title={`${activeModules} Sonic Balance module${activeModules === 1 ? '' : 's'} active`}
            className={cn(
              'relative p-2 rounded-lg transition-colors',
              activeModules > 0 ? 'text-pulse-300' : 'text-slate-500',
            )}
          >
            <Layers className="w-5 h-5" />
            {activeModules > 0 && (
              <span className="absolute top-1 right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-cyan-400 text-[9px] font-bold text-vault-950 flex items-center justify-center">
                {activeModules}
              </span>
            )}
          </button>
          <motion.button whileTap={{ scale: 0.92 }} onClick={togglePlay} className="w-10 h-10 rounded-full bg-gradient-to-br from-pulse-500 to-cyan-500 flex items-center justify-center shadow-neon-purple">
            {isPlaying ? <Pause className="w-4 h-4 text-white" fill="white" /> : <Play className="w-4 h-4 text-white ml-0.5" fill="white" />}
          </motion.button>
          <button onClick={next} className="p-2 text-slate-300 hover:text-white transition-colors"><SkipForward className="w-5 h-5" /></button>
        </div>

        <div className="hidden md:flex items-center gap-3 min-w-0 lg:w-64 flex-shrink-0">
          <TrackThumbnail src={currentTrack.thumbnail_url} title={currentTrack.title} size="md" isPlaying={isPlaying} />
          <div className="min-w-0">
            <p className="text-sm font-medium text-white truncate">{currentTrack.title}</p>
            <p className="text-xs text-slate-400 truncate">{currentTrack.artist || 'Unknown Artist'}</p>
          </div>
          <button onClick={togglePlayerExpanded} className="ml-auto text-slate-400 hover:text-white transition-colors flex-shrink-0"><ChevronUpIcon /></button>
        </div>

        <div className="hidden md:flex items-center gap-1.5 mx-auto flex-shrink-0">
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

        <div className="hidden md:flex items-center gap-1.5 ml-auto flex-shrink-0 justify-end">
          <span className="hidden xl:inline text-xs text-slate-400 tabular-nums flex-shrink-0 mr-1">{formatDuration(currentTime)} / {formatDuration(duration)}</span>
          <button onClick={cyclePlaybackRate} className={`hidden lg:inline text-xs font-mono px-2 py-1 rounded-lg transition-all ${playbackRate !== 1 ? 'text-pulse-400 bg-pulse-500/10' : 'text-slate-500 hover:text-white'}`}>{playbackRate}x</button>
          <button onClick={toggleMute} className="p-2 text-slate-400 hover:text-white transition-colors">{muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}</button>
          <input type="range" min={0} max={100} value={muted ? 0 : Math.round(volume * 100)} onChange={handleVolumeChange} className="w-16 lg:w-20" />
          <span className="hidden 2xl:flex mr-1"><MasterMeter variant="strip" /></span>
          {MINI_TABS.map((tab) => {
            const meta = ALL_NAV.find((item) => item.id === tab)!;
            const Icon = meta.icon;
            const on = miniState[tab as (typeof MINI_TABS)[number]];
            const title =
              tab === 'bass'
                ? `${presetName(bass.preset)} — ${bass.enabled ? 'On' : 'Off'}`
                : tab === 'grit'
                  ? `${gritPresetName(grit.preset)} — ${grit.enabled ? 'On' : 'Off'}`
                  : `Character ${characterRegion.name} ${Math.round(character.morph)}% — ${character.enabled ? 'On' : 'Off'}`;
            return (
              <button
                key={tab}
                onClick={() => {
                  if (tab === 'bass') toggleBass();
                  else if (tab === 'grit') toggleGrit();
                  else toggleCharacter();
                }}
                onDoubleClick={() => openEngine(tab)}
                title={`${title} · double-click for controls`}
                className={cn(
                  'relative flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-mono transition-all',
                  on ? cn(meta.accent, 'bg-white/[0.06]') : 'text-slate-500 hover:text-white',
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                {on && <span className="w-1 h-1 rounded-full bg-current" />}
              </button>
            );
          })}
          <button
            onClick={() => openEngine('frequency')}
            title={`Sonic Balance · ${activeModules} active module${activeModules === 1 ? '' : 's'}`}
            className={cn(
              'flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium transition-all',
              activeModules > 0
                ? 'text-cyan-200 bg-cyan-500/10'
                : 'text-slate-500 hover:text-white',
            )}
          >
            <Layers className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">FX</span>
            {activeModules > 0 && <span className="text-[10px] font-mono tabular-nums">{activeModules}</span>}
          </button>
          <button onClick={toggleQueue} className={`p-2 rounded-lg transition-all ${queue.length > 0 ? 'text-pulse-400' : 'text-slate-500 hover:text-white'}`}><ListMusic className="w-4 h-4" /></button>
        </div>
      </motion.div>
    </>
  );
};

const ChevronUpIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4" aria-hidden>
    <path d="m18 15-6-6-6 6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const NavButton: React.FC<{
  item: NavItem;
  active: boolean;
  on: boolean;
  onClick: () => void;
}> = ({ item, active, on, onClick }) => {
  const Icon = item.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      title={item.label}
      className={cn(
        'flex-shrink-0 flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium transition-all whitespace-nowrap',
        active
          ? 'bg-white/[0.08] border-white/[0.14] text-white'
          : 'bg-transparent border-transparent text-slate-400 hover:text-white hover:bg-white/[0.04]',
      )}
    >
      <Icon className={cn('w-4 h-4', active ? item.accent : 'text-slate-500')} />
      <span>{item.label}</span>
      {item.kind !== 'tool' && (
        <span
          className={cn(
            'w-1.5 h-1.5 rounded-full ml-auto lg:ml-1',
            on ? 'bg-emerald-400' : 'bg-slate-600/70',
          )}
        />
      )}
    </button>
  );
};

const ExpandedPlayer: React.FC<{
  onClose: () => void;
  tab: EngineTab;
  onTabChange: (tab: EngineTab) => void;
  activeModules: number;
}> = ({ onClose, tab, onTabChange, activeModules }) => {
  const { currentTrack, isPlaying, volume, muted, repeat, shuffle, currentTime, duration, togglePlay, next, prev, setVolume, toggleMute, setRepeat, toggleShuffle, seek, bass, grit, character, effects, toggleGlobalBypass } = usePlayerStore();
  const progressRef = useRef<HTMLDivElement>(null);
  const characterActive = character.enabled && !character.bypass && character.morph >= 0.5;

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressRef.current || !duration) return;
    const rect = progressRef.current.getBoundingClientRect();
    seek(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * duration);
  };
  const progress = duration ? (currentTime / duration) * 100 : 0;

  const stateFor = (item: NavItem): boolean => {
    switch (item.id) {
      case 'bass':
        return bass.enabled && !bass.bypass;
      case 'grit':
        return grit.enabled && !grit.bypass;
      case 'character':
        return characterActive;
      case 'frequency':
        return isFrequencyProcessing(effects.frequency);
      case 'spatial':
        return isSpatialProcessing(effects.spatial);
      case 'vintage':
        return isVintageProcessing(effects.vintage);
      case 'atmosphere':
        return isAtmosphereProcessing(effects.atmosphere);
      case 'echo':
        return isEchoProcessing(effects.echo);
      case 'motion':
        return isMotionProcessing(effects.motion);
      default:
        return false;
    }
  };

  if (!currentTrack) return null;

  return (
    <div className="h-full overflow-y-auto no-scrollbar">
      <div className="mx-auto w-full max-w-6xl px-3 sm:px-6 lg:px-8 py-3 sm:py-5">
        {/* Header ------------------------------------------------------- */}
        <div className="flex items-center justify-between gap-2 mb-3 sm:mb-5">
          <button onClick={onClose} className="btn-ghost flex-shrink-0" aria-label="Close player">
            <ChevronDown className="w-5 h-5" />
          </button>
          <div className="text-center min-w-0">
            <p className="text-[10px] sm:text-xs uppercase tracking-[0.35em] text-slate-500">Sonic Balance</p>
            <p className="text-sm sm:text-base font-semibold text-white truncate">Vault DSP Suite</p>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-white/[0.08] bg-white/[0.03] text-[10px] font-mono text-slate-400">
              <span className={cn('w-1.5 h-1.5 rounded-full', activeModules > 0 ? 'bg-emerald-400' : 'bg-slate-600')} />
              {activeModules} ACTIVE
            </span>
            <button
              type="button"
              onClick={toggleGlobalBypass}
              title="Global bypass: crossfade the whole chain out"
              className={cn(
                'p-2 rounded-lg border transition-all',
                effects.master.globalBypass
                  ? 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                  : 'bg-white/[0.03] border-white/[0.06] text-slate-400 hover:text-white',
              )}
            >
              <Power className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid gap-4 sm:gap-6 lg:grid-cols-[290px_minmax(0,1fr)] lg:items-start">
          {/* Left column: artwork, transport, master --------------------- */}
          <div className="space-y-4 lg:sticky lg:top-2">
            <motion.div
              animate={{ scale: isPlaying ? [1, 1.015, 1] : 1 }}
              transition={{ duration: 3.5, repeat: Infinity }}
              className="w-full flex justify-center"
            >
              <div className="relative w-40 h-40 sm:w-56 sm:h-56 lg:w-full lg:h-auto aspect-square rounded-3xl overflow-hidden shadow-2xl shadow-pulse-500/20">
                {currentTrack.thumbnail_url ? (
                  <img src={currentTrack.thumbnail_url} alt={currentTrack.title} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-pulse-800 to-vault-600 flex items-center justify-center"><div className="text-7xl">🎵</div></div>
                )}
                {isPlaying && <div className="absolute inset-0 rounded-3xl animate-glow opacity-30 pointer-events-none" />}
              </div>
            </motion.div>

            <div className="text-center space-y-0.5">
              <h2 className="text-lg sm:text-xl font-bold text-white truncate">{currentTrack.title}</h2>
              <p className="text-slate-400 text-sm truncate">{currentTrack.artist || 'Unknown Artist'}</p>
              {currentTrack.album && <p className="text-slate-500 text-xs truncate">{currentTrack.album}</p>}
            </div>

            <div className="space-y-1.5">
              <div ref={progressRef} onClick={handleSeek} className="w-full h-2 bg-white/10 rounded-full cursor-pointer group relative">
                <div className="h-full bg-gradient-to-r from-pulse-500 to-cyan-500 rounded-full" style={{ width: `${progress}%` }} />
                <div className="absolute top-1/2 w-4 h-4 rounded-full bg-white -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity shadow-neon-purple" style={{ left: `${progress}%`, transform: 'translateX(-50%) translateY(-50%)' }} />
              </div>
              <div className="flex justify-between text-[11px] text-slate-500 tabular-nums"><span>{formatDuration(currentTime)}</span><span>{formatDuration(duration)}</span></div>
            </div>

            <div className="flex items-center justify-center gap-4 sm:gap-6">
              <button onClick={toggleShuffle} className={shuffle ? 'text-pulse-400' : 'text-slate-500 hover:text-slate-300'}><Shuffle className="w-5 h-5" /></button>
              <button onClick={prev} className="text-slate-300 hover:text-white transition-colors"><SkipBack className="w-6 h-6" /></button>
              <motion.button whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.95 }} onClick={togglePlay} className="w-14 h-14 rounded-full bg-gradient-to-br from-pulse-500 to-cyan-500 flex items-center justify-center shadow-neon-purple">
                {isPlaying ? <Pause className="w-6 h-6 text-white" fill="white" /> : <Play className="w-6 h-6 text-white ml-1" fill="white" />}
              </motion.button>
              <button onClick={next} className="text-slate-300 hover:text-white transition-colors"><SkipForward className="w-6 h-6" /></button>
              <button onClick={() => setRepeat(repeat === 'none' ? 'all' : repeat === 'all' ? 'one' : 'none')} className={repeat !== 'none' ? 'text-pulse-400' : 'text-slate-500 hover:text-slate-300'}>
                {repeat === 'one' ? <Repeat1 className="w-5 h-5" /> : <Repeat className="w-5 h-5" />}
              </button>
            </div>

            <div className="flex items-center gap-3 w-full max-w-xs mx-auto">
              <button onClick={toggleMute} className="text-slate-400 hover:text-white">{muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}</button>
              <input type="range" min={0} max={100} value={muted ? 0 : Math.round(volume * 100)} onChange={(e) => setVolume(Number(e.target.value) / 100)} className="flex-1" />
            </div>

            <MasterMeter variant="panel" className="hidden sm:block" />
          </div>

          {/* Right column: navigation + page ----------------------------- */}
          <div className="min-w-0 space-y-3 sm:space-y-4">
            <nav className="flex gap-1 overflow-x-auto no-scrollbar rounded-2xl border border-white/[0.06] bg-white/[0.02] p-1.5 lg:flex-col lg:gap-0.5">
              {NAV_GROUPS.map((group) => (
                <React.Fragment key={group.label}>
                  <div className="contents lg:block">
                    <p className="hidden lg:block px-3 pt-2 pb-1 text-[10px] uppercase tracking-[0.18em] text-slate-600">
                      {group.label}
                    </p>
                    <div className="contents lg:flex lg:flex-col lg:gap-0.5">
                      {group.items.map((item) => (
                        <NavButton
                          key={item.id}
                          item={item}
                          active={tab === item.id}
                          on={stateFor(item)}
                          onClick={() => onTabChange(item.id)}
                        />
                      ))}
                    </div>
                  </div>
                </React.Fragment>
              ))}
            </nav>

            <div className="glass-card p-3 sm:p-5">
              <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
                <p className="text-[10px] uppercase tracking-[0.22em] text-slate-500">
                  {TAB_TITLE[tab]}
                </p>
                <span className="text-[10px] font-mono text-slate-600">
                  {effects.master.globalBypass ? 'GLOBAL BYPASS' : 'ENGINE PAGE'}
                </span>
              </div>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={tab}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.16 }}
                >
                  {tab === 'bass' && <BassControls compact />}
                  {tab === 'grit' && <GritControls compact />}
                  {tab === 'character' && <CharacterMorph compact />}
                  {tab === 'frequency' && <FrequencySculptor />}
                  {tab === 'spatial' && <SpatialDimension />}
                  {tab === 'vintage' && <VintageDecay />}
                  {tab === 'atmosphere' && <AtmosphereEngine />}
                  {tab === 'echo' && <EchoChamber />}
                  {tab === 'motion' && <MotionEngine />}
                  {tab === 'reactor' && <SonicReactor />}
                  {tab === 'dna' && <SoundDna />}
                  {tab === 'presets' && <GlobalPresets />}
                </motion.div>
              </AnimatePresence>
            </div>

            <MasterMeter variant="panel" className="sm:hidden" />
          </div>
        </div>
      </div>
    </div>
  );
};
