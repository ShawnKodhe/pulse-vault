import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { Track, Playlist } from '../types';
import { DEFAULT_BASS_SETTINGS, settingsForPreset } from '../audio/bassDsp';
import { DEFAULT_GRIT_SETTINGS, settingsForGritPreset } from '../audio/gritDsp';
import { DEFAULT_CHARACTER_SETTINGS, sanitizeCharacterSettings } from '../audio/characterDsp';
import {
  ATMOSPHERE_PRESETS,
  DEFAULT_ATMOSPHERE_SETTINGS,
  DEFAULT_ECHO_SETTINGS,
  DEFAULT_EFFECTS_SETTINGS,
  DEFAULT_FREQUENCY_SETTINGS,
  DEFAULT_MASTER_SETTINGS,
  DEFAULT_MOTION_SETTINGS,
  DEFAULT_SPATIAL_SETTINGS,
  DEFAULT_VINTAGE_SETTINGS,
  ECHO_PRESETS,
  FREQUENCY_PRESETS,
  MOTION_PRESETS,
  SPATIAL_PRESETS,
  VINTAGE_PRESETS,
  sanitizeAtmosphere,
  sanitizeEcho,
  sanitizeEffects,
  sanitizeFrequency,
  sanitizeMaster,
  sanitizeMotion,
  sanitizeSpatial,
  sanitizeVintage,
} from '../audio/effectsDsp';
import {
  BUILTIN_GLOBAL_PRESETS,
  builtinPresetById,
  cloneGlobalPreset,
  exportGlobalPresets as serializeGlobalPresets,
  makeUserPreset,
  parseGlobalPresetFile,
  sanitizeGlobalPreset,
  sanitizeGlobalPresetSettings,
} from '../audio/globalPresets';
import type { BassPresetId, BassSettings } from '../types/bass';
import type { GritCustomPreset, GritPresetId, GritSettings } from '../types/grit';
import type {
  CharacterBlendId,
  CharacterCustomProfile,
  CharacterSettings,
} from '../types/character';
import type {
  AtmospherePresetId,
  AtmosphereSettings,
  EchoPresetId,
  EchoSettings,
  EffectKey,
  EffectsSettings,
  FrequencyPresetId,
  FrequencySettings,
  MasterSettings,
  MotionPresetId,
  MotionSettings,
  SpatialPresetId,
  SpatialSettings,
  VintagePresetId,
  VintageSettings,
} from '../types/effects';
import type { GlobalPreset } from '../types/presets';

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
  character: CharacterSettings;
  characterCustomProfiles: CharacterCustomProfile[];
  effects: EffectsSettings;
  globalPresets: GlobalPreset[];
  activeGlobalPresetId: string | null;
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
  setCharacter: (patch: Partial<CharacterSettings>) => void;
  setCharacterBlend: (blend: CharacterBlendId) => void;
  loadCharacterProfile: (id: string) => void;
  saveCharacterProfile: (name: string) => string;
  deleteCharacterProfile: (id: string) => void;
  resetCharacter: () => void;
  restoreOriginalCharacter: () => void;
  setEffect: <K extends EffectKey>(key: K, patch: Partial<EffectsSettings[K]>) => void;
  setSpatialPreset: (preset: SpatialPresetId) => void;
  resetSpatial: () => void;
  setFrequencyPreset: (preset: FrequencyPresetId) => void;
  resetFrequency: () => void;
  setAtmospherePreset: (preset: AtmospherePresetId) => void;
  resetAtmosphere: () => void;
  setEchoPreset: (preset: EchoPresetId) => void;
  resetEcho: () => void;
  setVintagePreset: (preset: VintagePresetId) => void;
  resetVintage: () => void;
  setMotionPreset: (preset: MotionPresetId) => void;
  resetMotion: () => void;
  setMaster: (patch: Partial<MasterSettings>) => void;
  resetMaster: () => void;
  toggleGlobalBypass: () => void;
  applyModulePatch: (key: EffectKey, patch: Record<string, number | string | boolean>) => void;
  saveGlobalPreset: (name: string) => string;
  loadGlobalPreset: (id: string) => void;
  renameGlobalPreset: (id: string, name: string) => void;
  deleteGlobalPreset: (id: string) => void;
  duplicateGlobalPreset: (id: string) => string | null;
  exportGlobalPresetText: (id?: string) => string;
  importGlobalPresetText: (text: string) => number;
  restoreDefaults: () => void;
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

/** Tone parameters per module. Touching one switches the preset label to Custom. */
const EFFECT_TONE_KEYS: Record<EffectKey, string[]> = {
  spatial: ['width', 'depth', 'centre', 'balance', 'mono', 'invertSide', 'output'],
  frequency: [
    'mode', 'bands', 'lowShelf', 'midFreq', 'midGain', 'midQ', 'highShelf',
    'highPass', 'lowPass', 'dynamic', 'dynamicAmount', 'dynamicThreshold',
    'output', 'compareA', 'compareB',
  ],
  atmosphere: [
    'mode', 'type', 'size', 'decay', 'preDelay', 'damping', 'width', 'mix',
    'ducking', 'duckAmount', 'output',
  ],
  echo: [
    'mode', 'sync', 'bpm', 'division', 'timeMs', 'feedback', 'damping',
    'lowCut', 'mix', 'width', 'ducking', 'duckAmount', 'output',
  ],
  vintage: [
    'tape', 'vinyl', 'drive', 'wow', 'flutter', 'hiss', 'crackle', 'noise',
    'compression', 'bandwidth', 'softening', 'mix', 'output',
  ],
  motion: [
    'tremolo', 'autoPan', 'filterMod', 'rate', 'sync', 'bpm', 'division',
    'waveform', 'depth', 'filterFreq', 'filterQ', 'mix', 'output',
  ],
};

function sanitizeEffect<K extends EffectKey>(key: K, value: EffectsSettings[K]): EffectsSettings[K] {
  switch (key) {
    case 'spatial':
      return sanitizeSpatial(value as SpatialSettings) as EffectsSettings[K];
    case 'frequency':
      return sanitizeFrequency(value as FrequencySettings) as EffectsSettings[K];
    case 'atmosphere':
      return sanitizeAtmosphere(value as AtmosphereSettings) as EffectsSettings[K];
    case 'echo':
      return sanitizeEcho(value as EchoSettings) as EffectsSettings[K];
    case 'vintage':
      return sanitizeVintage(value as VintageSettings) as EffectsSettings[K];
    case 'motion':
      return sanitizeMotion(value as MotionSettings) as EffectsSettings[K];
    default:
      return value;
  }
}

export function spatialFromPreset(id: SpatialPresetId): SpatialSettings {
  const found = SPATIAL_PRESETS.find((preset) => preset.id === id);
  return sanitizeSpatial({
    ...DEFAULT_SPATIAL_SETTINGS,
    enabled: true,
    preset: id,
    bypass: false,
    ...(found?.settings ?? {}),
  });
}

export function frequencyFromPreset(id: FrequencyPresetId): FrequencySettings {
  const found = FREQUENCY_PRESETS.find((preset) => preset.id === id);
  return sanitizeFrequency({
    ...DEFAULT_FREQUENCY_SETTINGS,
    enabled: id !== 'flat',
    preset: id,
    bypass: false,
    ...(found?.settings ?? {}),
  });
}

export function atmosphereFromPreset(id: AtmospherePresetId): AtmosphereSettings {
  const found = ATMOSPHERE_PRESETS.find((preset) => preset.id === id);
  return sanitizeAtmosphere({
    ...DEFAULT_ATMOSPHERE_SETTINGS,
    enabled: true,
    preset: id,
    bypass: false,
    ...(found?.settings ?? {}),
  });
}

export function echoFromPreset(id: EchoPresetId): EchoSettings {
  const found = ECHO_PRESETS.find((preset) => preset.id === id);
  return sanitizeEcho({
    ...DEFAULT_ECHO_SETTINGS,
    enabled: true,
    preset: id,
    bypass: false,
    ...(found?.settings ?? {}),
  });
}

export function vintageFromPreset(id: VintagePresetId): VintageSettings {
  const found = VINTAGE_PRESETS.find((preset) => preset.id === id);
  return sanitizeVintage({
    ...DEFAULT_VINTAGE_SETTINGS,
    enabled: true,
    preset: id,
    bypass: false,
    ...(found?.settings ?? {}),
  });
}

export function motionFromPreset(id: MotionPresetId): MotionSettings {
  const found = MOTION_PRESETS.find((preset) => preset.id === id);
  return sanitizeMotion({
    ...DEFAULT_MOTION_SETTINGS,
    enabled: true,
    preset: id,
    bypass: false,
    ...(found?.settings ?? {}),
  });
}

function defaultEffects(): EffectsSettings {
  return sanitizeEffects(DEFAULT_EFFECTS_SETTINGS);
}

function presetCollection(userPresets: GlobalPreset[]): GlobalPreset[] {
  return [...BUILTIN_GLOBAL_PRESETS, ...userPresets];
}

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
      character: { ...DEFAULT_CHARACTER_SETTINGS },
      characterCustomProfiles: [],
      effects: defaultEffects(),
      globalPresets: [],
      activeGlobalPresetId: null,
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

      setCharacter: (patch) => set((state) => {
        const toneKeys: Array<keyof CharacterSettings> = [
          'morph', 'blend', 'speed', 'transitionMs', 'autoMorph', 'output',
        ];
        const touchesTone = toneKeys.some((key) => key in patch);
        return {
          character: sanitizeCharacterSettings({
            ...state.character,
            ...patch,
            profile: patch.profile ?? (touchesTone ? 'custom' : state.character.profile),
          }),
        };
      }),
      setCharacterBlend: (blend) => set((state) => ({
        character: sanitizeCharacterSettings({
          ...state.character,
          blend,
          enabled: true,
          profile: 'custom',
        }),
      })),
      loadCharacterProfile: (id) => set((state) => {
        const custom = state.characterCustomProfiles.find((item) => item.id === id);
        if (!custom) return {};
        return {
          character: sanitizeCharacterSettings({
            ...state.character,
            ...custom.settings,
            enabled: true,
            bypass: false,
            profile: custom.id,
          }),
        };
      }),
      saveCharacterProfile: (name) => {
        const state = get();
        const fallback = `Character ${state.characterCustomProfiles.length + 1}`;
        const label = name.trim() || fallback;
        const id = `character-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const entry: CharacterCustomProfile = {
          id,
          name: label.slice(0, 40),
          createdAt: Date.now(),
          settings: {
            morph: state.character.morph,
            blend: state.character.blend,
            speed: state.character.speed,
            transitionMs: state.character.transitionMs,
            autoMorph: state.character.autoMorph,
            output: state.character.output,
          },
        };
        set({
          characterCustomProfiles: [entry, ...state.characterCustomProfiles].slice(0, 24),
          character: { ...state.character, enabled: true, bypass: false, profile: id },
        });
        return id;
      },
      deleteCharacterProfile: (id) => set((state) => ({
        characterCustomProfiles: state.characterCustomProfiles.filter((item) => item.id !== id),
        character: state.character.profile === id
          ? { ...state.character, profile: 'custom' }
          : state.character,
      })),
      resetCharacter: () => set((state) => ({
        character: {
          ...DEFAULT_CHARACTER_SETTINGS,
          loudnessMatch: state.character.loudnessMatch,
        },
      })),
      restoreOriginalCharacter: () => set((state) => ({
        character: {
          ...state.character,
          morph: 0,
          autoMorph: false,
          bypass: false,
          profile: 'custom',
        },
      })),

      setEffect: (key, patch) => set((state) => {
        const module = state.effects[key] as unknown as Record<string, unknown>;
        const touchesTone = EFFECT_TONE_KEYS[key].some((toneKey) => toneKey in patch);
        const explicitPreset = (patch as { preset?: string }).preset;
        const next = {
          ...module,
          ...patch,
          preset: explicitPreset ?? (touchesTone ? 'custom' : module.preset),
        };
        return {
          effects: {
            ...state.effects,
            [key]: sanitizeEffect(key, next as unknown as EffectsSettings[typeof key]),
          },
          activeGlobalPresetId: null,
        };
      }),
      setSpatialPreset: (preset) => set((state) => ({
        effects: { ...state.effects, spatial: spatialFromPreset(preset) },
        activeGlobalPresetId: null,
      })),
      resetSpatial: () => set((state) => ({
        effects: { ...state.effects, spatial: sanitizeSpatial(DEFAULT_SPATIAL_SETTINGS) },
        activeGlobalPresetId: null,
      })),
      setFrequencyPreset: (preset) => set((state) => ({
        effects: { ...state.effects, frequency: frequencyFromPreset(preset) },
        activeGlobalPresetId: null,
      })),
      resetFrequency: () => set((state) => ({
        effects: { ...state.effects, frequency: sanitizeFrequency(DEFAULT_FREQUENCY_SETTINGS) },
        activeGlobalPresetId: null,
      })),
      setAtmospherePreset: (preset) => set((state) => ({
        effects: { ...state.effects, atmosphere: atmosphereFromPreset(preset) },
        activeGlobalPresetId: null,
      })),
      resetAtmosphere: () => set((state) => ({
        effects: { ...state.effects, atmosphere: sanitizeAtmosphere(DEFAULT_ATMOSPHERE_SETTINGS) },
        activeGlobalPresetId: null,
      })),
      setEchoPreset: (preset) => set((state) => ({
        effects: { ...state.effects, echo: echoFromPreset(preset) },
        activeGlobalPresetId: null,
      })),
      resetEcho: () => set((state) => ({
        effects: { ...state.effects, echo: sanitizeEcho(DEFAULT_ECHO_SETTINGS) },
        activeGlobalPresetId: null,
      })),
      setVintagePreset: (preset) => set((state) => ({
        effects: { ...state.effects, vintage: vintageFromPreset(preset) },
        activeGlobalPresetId: null,
      })),
      resetVintage: () => set((state) => ({
        effects: { ...state.effects, vintage: sanitizeVintage(DEFAULT_VINTAGE_SETTINGS) },
        activeGlobalPresetId: null,
      })),
      setMotionPreset: (preset) => set((state) => ({
        effects: { ...state.effects, motion: motionFromPreset(preset) },
        activeGlobalPresetId: null,
      })),
      resetMotion: () => set((state) => ({
        effects: { ...state.effects, motion: sanitizeMotion(DEFAULT_MOTION_SETTINGS) },
        activeGlobalPresetId: null,
      })),
      setMaster: (patch) => set((state) => ({
        effects: { ...state.effects, master: sanitizeMaster({ ...state.effects.master, ...patch }) },
      })),
      resetMaster: () => set((state) => ({
        effects: { ...state.effects, master: sanitizeMaster(DEFAULT_MASTER_SETTINGS) },
      })),
      toggleGlobalBypass: () => set((state) => ({
        effects: {
          ...state.effects,
          master: {
            ...state.effects.master,
            globalBypass: !state.effects.master.globalBypass,
          },
        },
      })),
      applyModulePatch: (key, patch) => set((state) => {
        const module = state.effects[key] as unknown as Record<string, unknown>;
        const touchesTone = Object.keys(patch).some((toneKey) =>
          EFFECT_TONE_KEYS[key].includes(toneKey),
        );
        const next = {
          ...module,
          ...patch,
          preset: touchesTone ? 'custom' : module.preset,
        };
        return {
          effects: {
            ...state.effects,
            [key]: sanitizeEffect(key, next as unknown as EffectsSettings[typeof key]),
          },
          activeGlobalPresetId: null,
        };
      }),

      saveGlobalPreset: (name) => {
        const state = get();
        const preset = makeUserPreset(name, {
          bass: state.bass,
          grit: state.grit,
          character: state.character,
          effects: state.effects,
        });
        set({
          globalPresets: [preset, ...state.globalPresets].slice(0, 64),
          activeGlobalPresetId: preset.id,
        });
        return preset.id;
      },
      loadGlobalPreset: (id) => {
        const state = get();
        const found = presetCollection(state.globalPresets).find((item) => item.id === id);
        if (!found) return;
        const settings = sanitizeGlobalPresetSettings(found.settings);
        set({
          bass: { ...DEFAULT_BASS_SETTINGS, ...settings.bass },
          grit: { ...DEFAULT_GRIT_SETTINGS, ...settings.grit },
          character: settings.character,
          effects: settings.effects,
          activeGlobalPresetId: found.id,
        });
      },
      renameGlobalPreset: (id, name) => set((state) => {
        const label = name.trim().slice(0, 48);
        if (!label) return {};
        return {
          globalPresets: state.globalPresets.map((item) =>
            item.id === id ? { ...item, name: label } : item,
          ),
        };
      }),
      deleteGlobalPreset: (id) => set((state) => ({
        globalPresets: state.globalPresets.filter((item) => item.id !== id),
        activeGlobalPresetId: state.activeGlobalPresetId === id
          ? null
          : state.activeGlobalPresetId,
      })),
      duplicateGlobalPreset: (id) => {
        const state = get();
        const found = presetCollection(state.globalPresets).find((item) => item.id === id);
        if (!found) return null;
        const copy = cloneGlobalPreset(found);
        set({
          globalPresets: [copy, ...state.globalPresets].slice(0, 64),
          activeGlobalPresetId: copy.id,
        });
        return copy.id;
      },
      exportGlobalPresetText: (id) => {
        const state = get();
        const list = id
          ? presetCollection(state.globalPresets).filter((item) => item.id === id)
          : state.globalPresets;
        return serializeGlobalPresets(list);
      },
      importGlobalPresetText: (text) => {
        const state = get();
        const parsed = parseGlobalPresetFile(text);
        const used = new Set(state.globalPresets.map((item) => item.id));
        const unique: GlobalPreset[] = [];
        for (const item of parsed) {
          let candidate = sanitizeGlobalPreset(item);
          if (used.has(candidate.id)) {
            candidate = {
              ...candidate,
              id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            };
          }
          if (used.has(candidate.id)) continue;
          used.add(candidate.id);
          unique.push(candidate);
        }
        if (!unique.length) return 0;
        set({ globalPresets: [...unique, ...state.globalPresets].slice(0, 64) });
        return unique.length;
      },
      restoreDefaults: () => set({
        bass: { ...DEFAULT_BASS_SETTINGS },
        grit: { ...DEFAULT_GRIT_SETTINGS },
        character: { ...DEFAULT_CHARACTER_SETTINGS },
        effects: defaultEffects(),
        activeGlobalPresetId: 'factory-reference',
      }),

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
      version: 5,
      merge: (persistedState, currentState) => {
        const stored = persistedState && typeof persistedState === 'object'
          ? (persistedState as Partial<PlayerStore>)
          : {};
        const storedEffects = (stored.effects && typeof stored.effects === 'object'
          ? stored.effects
          : {}) as Partial<EffectsSettings>;
        return {
          ...currentState,
          ...stored,
          character: sanitizeCharacterSettings({
            ...currentState.character,
            ...(stored.character ?? {}),
          }),
          characterCustomProfiles: Array.isArray(stored.characterCustomProfiles)
            ? stored.characterCustomProfiles
            : currentState.characterCustomProfiles,
          effects: sanitizeEffects({
            spatial: { ...currentState.effects.spatial, ...(storedEffects.spatial ?? {}) },
            frequency: { ...currentState.effects.frequency, ...(storedEffects.frequency ?? {}) },
            atmosphere: { ...currentState.effects.atmosphere, ...(storedEffects.atmosphere ?? {}) },
            echo: { ...currentState.effects.echo, ...(storedEffects.echo ?? {}) },
            vintage: { ...currentState.effects.vintage, ...(storedEffects.vintage ?? {}) },
            motion: { ...currentState.effects.motion, ...(storedEffects.motion ?? {}) },
            master: { ...currentState.effects.master, ...(storedEffects.master ?? {}) },
          }),
          globalPresets: Array.isArray(stored.globalPresets)
            ? stored.globalPresets
                .filter((item): item is GlobalPreset => !!item && typeof item === 'object')
                .map((item) => sanitizeGlobalPreset(item))
                .slice(0, 64)
            : currentState.globalPresets,
          activeGlobalPresetId: typeof stored.activeGlobalPresetId === 'string'
            ? stored.activeGlobalPresetId
            : null,
        };
      },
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

        if (version < 4) {
          state.character = { ...DEFAULT_CHARACTER_SETTINGS };
          state.characterCustomProfiles = [];
        }

        if (version < 5) {
          state.effects = defaultEffects();
          state.globalPresets = [];
          state.activeGlobalPresetId = null;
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
        character: s.character,
        characterCustomProfiles: s.characterCustomProfiles,
        effects: s.effects,
        globalPresets: s.globalPresets,
        activeGlobalPresetId: s.activeGlobalPresetId,
      }),
    }
  )
);
