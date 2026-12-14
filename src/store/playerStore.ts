import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { Track, Playlist } from '../types';
import { DEFAULT_BASS_SETTINGS, settingsForPreset } from '../audio/bassDsp';
import { DEFAULT_GRIT_SETTINGS, settingsForGritPreset } from '../audio/gritDsp';
import type { BassPresetId, BassSettings } from '../types/bass';
import type { GritCustomPreset, GritPresetId, GritSettings } from '../types/grit';

interface PlayerStore {
  currentTrack: Track | null;
  queue: Track[];
  originalQueue: Track[];
  queueIndex: number;
  isPlaying: boolean;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: 'none' | 'all' | 'one';
  currentTime: number;
  duration: number;
  playbackRate: number;
  bass: BassSettings;
  grit: GritSettings;
  gritCustomPresets: GritCustomPreset[];
  sleepTimerEnd: number | null;
  currentPlaylist: Playlist | null;
  play: (track: Track, queue?: Track[]) => void;
  playAll: (tracks: Track[], startIndex?: number, playlist?: Playlist) => void;
  pause: () => void;
  resume: () => void;
  togglePlay: () => void;
  next: () => void;
  prev: () => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  setRepeat: (r: 'none' | 'all' | 'one') => void;
  toggleShuffle: () => void;
  seek: (time: number) => void;
  setCurrentTime: (t: number) => void;
  setDuration: (d: number) => void;
  setPlaybackRate: (r: number) => void;
  setBass: (patch: Partial<BassSettings>) => void;
  setBassPreset: (preset: BassPresetId) => void;
  resetBass: () => void;
  setGrit: (patch: Partial<GritSettings>) => void;
  setGritPreset: (preset: GritPresetId) => void;
  loadGritPreset: (id: string) => void;
  saveGritPreset: (name: string) => string;
  deleteGritPreset: (id: string) => void;
  resetGrit: () => void;
  addToQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  reorderQueue: (from: number, to: number) => void;
  clearQueue: () => void;
  setSleepTimer: (minutes: number) => void;
  clearSleepTimer: () => void;
}

const shuffleArray = <T,>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export const usePlayerStore = create<PlayerStore>()(
  persist(
    (set, get) => ({
      currentTrack: null,
      queue: [],
      originalQueue: [],
      queueIndex: -1,
      isPlaying: false,
      volume: 0.8,
      muted: false,
      shuffle: false,
      repeat: 'none',
      currentTime: 0,
      duration: 0,
      playbackRate: 1,
      bass: { ...DEFAULT_BASS_SETTINGS },
      grit: { ...DEFAULT_GRIT_SETTINGS },
      gritCustomPresets: [],
      sleepTimerEnd: null,
      currentPlaylist: null,

      play: (track, queue) => {
        const state = get();
        const q = queue || (state.queue.length ? state.queue : [track]);
        const idx = q.findIndex((t) => t.id === track.id);
        const finalQueue = state.shuffle ? shuffleArray(q) : q;
        const finalIdx = state.shuffle ? finalQueue.findIndex((t) => t.id === track.id) : idx;
        set({
          currentTrack: track,
          queue: finalQueue,
          originalQueue: q,
          queueIndex: finalIdx >= 0 ? finalIdx : 0,
          isPlaying: true,
          currentTime: 0,
        });
      },

      playAll: (tracks, startIndex = 0, playlist) => {
        if (!tracks.length) return;
        const state = get();
        const finalQueue = state.shuffle ? shuffleArray(tracks) : tracks;
        const finalIdx = state.shuffle
          ? finalQueue.findIndex((t) => t.id === tracks[startIndex]?.id)
          : startIndex;
        set({
          currentTrack: finalQueue[finalIdx >= 0 ? finalIdx : 0],
          queue: finalQueue,
          originalQueue: tracks,
          queueIndex: finalIdx >= 0 ? finalIdx : 0,
          isPlaying: true,
          currentTime: 0,
          currentPlaylist: playlist || null,
        });
      },

      pause: () => set({ isPlaying: false }),
      resume: () => set({ isPlaying: true }),
      togglePlay: () => set((s) => ({ isPlaying: !s.isPlaying })),

      next: () => {
        const { queue, queueIndex, repeat } = get();
        if (!queue.length) return;
        let nextIdx = queueIndex + 1;
        if (nextIdx >= queue.length) {
          if (repeat === 'all') nextIdx = 0;
          else { set({ isPlaying: false, currentTime: 0 }); return; }
        }
        set({ queueIndex: nextIdx, currentTrack: queue[nextIdx], currentTime: 0, isPlaying: true });
      },

      prev: () => {
        const { queue, queueIndex, currentTime } = get();
        if (currentTime > 3) { set({ currentTime: 0 }); return; }
        const prevIdx = Math.max(0, queueIndex - 1);
        set({ queueIndex: prevIdx, currentTrack: queue[prevIdx], currentTime: 0, isPlaying: true });
      },

      setVolume: (volume) => set({ volume, muted: volume === 0 }),
      toggleMute: () => set((s) => ({ muted: !s.muted })),
      setRepeat: (repeat) => set({ repeat }),
      toggleShuffle: () => {
        const { shuffle, queue, originalQueue, currentTrack } = get();
        if (!shuffle) {
          const shuffled = shuffleArray(queue);
          const idx = shuffled.findIndex((t) => t.id === currentTrack?.id);
          set({ shuffle: true, queue: shuffled, queueIndex: idx >= 0 ? idx : 0 });
        } else {
          const idx = originalQueue.findIndex((t) => t.id === currentTrack?.id);
          set({ shuffle: false, queue: originalQueue, queueIndex: idx >= 0 ? idx : 0 });
        }
      },
      seek: (time) => set({ currentTime: time }),
      setCurrentTime: (currentTime) => set({ currentTime }),
      setDuration: (duration) => set({ duration }),
      setPlaybackRate: (playbackRate) => set({ playbackRate }),
      setBass: (patch) => set((state) => {
        const toneKeys: Array<keyof BassSettings> = [
          'intensity', 'depth', 'punch', 'warmth', 'tightness',
          'intelligent', 'sidechain', 'sidechainAttack', 'sidechainRelease',
          'sidechainThreshold', 'sidechainAmount', 'subHarmonics',
        ];
        const touchesTone = toneKeys.some((key) => key in patch);
        return {
          bass: {
            ...state.bass,
            ...patch,
            preset: patch.preset ?? (touchesTone ? 'custom' : state.bass.preset),
          },
        };
      }),
      setBassPreset: (preset) => set((state) => ({
        bass: { ...settingsForPreset(preset), loudnessMatch: state.bass.loudnessMatch },
      })),
      resetBass: () => set((state) => ({
        bass: { ...settingsForPreset('balanced'), loudnessMatch: state.bass.loudnessMatch },
      })),

      setGrit: (patch) => set((state) => {
        const toneKeys: Array<keyof GritSettings> = [
          'grit', 'distortion', 'saturation', 'bassDrive', 'texture', 'crunch',
          'tone', 'mix', 'output', 'curve', 'saturationType', 'textureNoise',
          'lofi', 'oversample',
        ];
        const touchesTone = toneKeys.some((key) => key in patch);
        return {
          grit: {
            ...state.grit,
            ...patch,
            preset: patch.preset ?? (touchesTone ? 'custom' : state.grit.preset),
          },
        };
      }),
      setGritPreset: (preset) => set((state) => ({
        grit: { ...settingsForGritPreset(preset), loudnessMatch: state.grit.loudnessMatch },
      })),
      loadGritPreset: (id) => set((state) => {
        const custom = state.gritCustomPresets.find((item) => item.id === id);
        if (!custom) return {};
        return {
          grit: {
            enabled: true,
            preset: custom.id,
            bypass: false,
            loudnessMatch: state.grit.loudnessMatch,
            ...custom.settings,
          },
        };
      }),
      saveGritPreset: (name) => {
        const state = get();
        const fallback = `My Grit ${state.gritCustomPresets.length + 1}`;
        const label = name.trim() || fallback;
        const id = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const { enabled, preset, bypass, loudnessMatch, ...tone } = state.grit;
        void enabled;
        void preset;
        void bypass;
        void loudnessMatch;
        const entry: GritCustomPreset = {
          id,
          name: label.slice(0, 40),
          createdAt: Date.now(),
          settings: tone,
        };
        set({
          gritCustomPresets: [entry, ...state.gritCustomPresets].slice(0, 24),
          grit: { ...state.grit, preset: id, enabled: true, bypass: false },
        });
        return id;
      },
      deleteGritPreset: (id) => set((state) => ({
        gritCustomPresets: state.gritCustomPresets.filter((item) => item.id !== id),
        grit: state.grit.preset === id ? { ...state.grit, preset: 'custom' } : state.grit,
      })),
      resetGrit: () => set((state) => ({
        grit: { ...settingsForGritPreset('analog-warmth'), loudnessMatch: state.grit.loudnessMatch },
      })),

      addToQueue: (track) => set((s) => ({ queue: [...s.queue, track] })),
      removeFromQueue: (index) => set((s) => {
        const q = s.queue.filter((_, i) => i !== index);
        const newIdx = index < s.queueIndex ? s.queueIndex - 1 : s.queueIndex;
        return { queue: q, queueIndex: Math.min(newIdx, q.length - 1) };
      }),
      reorderQueue: (from, to) => set((s) => {
        const q = [...s.queue];
        const [item] = q.splice(from, 1);
        q.splice(to, 0, item);
        return { queue: q };
      }),
      clearQueue: () => set({ queue: [], queueIndex: -1, currentTrack: null, isPlaying: false }),
      setSleepTimer: (minutes) => {
        const end = Date.now() + minutes * 60 * 1000;
        set({ sleepTimerEnd: end });
      },
      clearSleepTimer: () => set({ sleepTimerEnd: null }),
    }),
    {
      name: 'pulsevault-player',
      version: 3,
      migrate: (persistedState, version) => {
        const state = persistedState && typeof persistedState === 'object'
          ? { ...(persistedState as Record<string, unknown>) }
          : {};

        if (version < 2) {
          const legacy = Number(state.bassBoost ?? 0);
          const hadBass = Number.isFinite(legacy) && legacy > 0;
          state.bass = {
            ...DEFAULT_BASS_SETTINGS,
            enabled: hadBass,
            preset: hadBass ? 'custom' : 'balanced',
            intensity: hadBass ? Math.max(1, Math.min(100, Math.round((legacy / 15) * 100))) : DEFAULT_BASS_SETTINGS.intensity,
          };
          delete state.bassBoost;
        }

        if (version < 3) {
          state.grit = { ...DEFAULT_GRIT_SETTINGS };
          state.gritCustomPresets = [];
        }

        return state as unknown as PlayerStore;
      },
      partialize: (s) => ({
        volume: s.volume,
        muted: s.muted,
        shuffle: s.shuffle,
        repeat: s.repeat,
        playbackRate: s.playbackRate,
        bass: s.bass,
        grit: s.grit,
        gritCustomPresets: s.gritCustomPresets,
      }),
    }
  )
);
