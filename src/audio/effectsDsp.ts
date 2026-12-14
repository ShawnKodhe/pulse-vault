import type {
  AtmospherePresetId,
  AtmosphereSettings,
  EchoDivision,
  EchoPresetId,
  EchoSettings,
  EffectsSettings,
  FrequencyPresetId,
  FrequencySettings,
  LfoWaveform,
  MasterSettings,
  MotionPresetId,
  MotionSettings,
  SoundDnaSnapshot,
  SpatialPresetId,
  SpatialSettings,
  VintagePresetId,
  VintageSettings,
} from '../types/effects';

/* ------------------------------------------------------------------------- */
/* Shared math                                                               */
/* ------------------------------------------------------------------------- */

export const clamp = (value: number, min: number, max: number) =>
  Number.isNaN(value) ? min : Math.max(min, Math.min(max, value));

export const clamp01 = (value: number) => clamp(value, 0, 1);

export const dbToGain = (db: number) => Math.pow(10, db / 20);

export const gainToDb = (gain: number) =>
  gain > 0 ? 20 * Math.log10(gain) : -140;

export const smooth = (current: number, target: number, coefficient: number) =>
  current + (target - current) * clamp01(coefficient);

export const finiteOr = (value: unknown, fallback: number) => {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : fallback;
};

const finiteOrZero = (value: unknown) => finiteOr(value, 0);

const stringOr = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;

const boolOr = (value: unknown, fallback: boolean) =>
  typeof value === 'boolean' ? value : fallback;

export const GRAPHIC_BAND_FREQUENCIES = [60, 150, 400, 1000, 2400, 6000, 12000];
export const GRAPHIC_BAND_COUNT = GRAPHIC_BAND_FREQUENCIES.length;

export interface EffectPreset<S> {
  id: string;
  name: string;
  description: string;
  settings: Partial<S>;
}

/* ------------------------------------------------------------------------- */
/* Defaults                                                                  */
/* ------------------------------------------------------------------------- */

export const DEFAULT_SPATIAL_SETTINGS: SpatialSettings = {
  enabled: false,
  preset: 'natural',
  width: 115,
  depth: 18,
  centre: 100,
  balance: 0,
  mono: false,
  invertSide: false,
  output: 0,
  bypass: false,
};

export const DEFAULT_FREQUENCY_SETTINGS: FrequencySettings = {
  enabled: false,
  preset: 'flat',
  mode: 'graphic',
  bands: [0, 0, 0, 0, 0, 0, 0],
  lowShelf: 0,
  midFreq: 1000,
  midGain: 0,
  midQ: 1,
  highShelf: 0,
  highPass: 22,
  lowPass: 20000,
  dynamic: false,
  dynamicAmount: 24,
  dynamicThreshold: -26,
  output: 0,
  compareA: null,
  compareB: null,
  bypass: false,
};

export const DEFAULT_ATMOSPHERE_SETTINGS: AtmosphereSettings = {
  enabled: false,
  preset: 'studio',
  mode: 'convolution',
  type: 'room',
  size: 45,
  decay: 45,
  preDelay: 18,
  damping: 55,
  width: 120,
  mix: 28,
  ducking: true,
  duckAmount: 35,
  output: 0,
  bypass: false,
};

export const DEFAULT_ECHO_SETTINGS: EchoSettings = {
  enabled: false,
  preset: 'ping-pong',
  mode: 'ping-pong',
  sync: true,
  bpm: 120,
  division: '1/4D',
  timeMs: 375,
  feedback: 34,
  damping: 45,
  lowCut: 24,
  mix: 26,
  width: 130,
  ducking: true,
  duckAmount: 30,
  output: 0,
  bypass: false,
};

export const DEFAULT_VINTAGE_SETTINGS: VintageSettings = {
  enabled: false,
  preset: 'warm-tape',
  tape: true,
  vinyl: false,
  drive: 32,
  wow: 16,
  flutter: 10,
  hiss: 0,
  crackle: 0,
  noise: false,
  compression: 24,
  bandwidth: 28,
  softening: 26,
  mix: 32,
  output: 0,
  bypass: false,
};

export const DEFAULT_MOTION_SETTINGS: MotionSettings = {
  enabled: false,
  preset: 'subtle-tremolo',
  tremolo: 22,
  autoPan: 0,
  filterMod: 0,
  rate: 0.8,
  sync: false,
  bpm: 120,
  division: '1/4',
  waveform: 'sine',
  depth: 50,
  filterFreq: 1400,
  filterQ: 1.1,
  mix: 100,
  output: 0,
  bypass: false,
};

export const DEFAULT_MASTER_SETTINGS: MasterSettings = {
  output: 0,
  limiter: true,
  ceiling: -1,
  autoGain: true,
  targetPeak: -1,
  globalBypass: false,
};

export const DEFAULT_EFFECTS_SETTINGS: EffectsSettings = {
  spatial: { ...DEFAULT_SPATIAL_SETTINGS },
  frequency: { ...DEFAULT_FREQUENCY_SETTINGS, bands: [...DEFAULT_FREQUENCY_SETTINGS.bands] },
  atmosphere: { ...DEFAULT_ATMOSPHERE_SETTINGS },
  echo: { ...DEFAULT_ECHO_SETTINGS },
  vintage: { ...DEFAULT_VINTAGE_SETTINGS },
  motion: { ...DEFAULT_MOTION_SETTINGS },
  master: { ...DEFAULT_MASTER_SETTINGS },
};

/* ------------------------------------------------------------------------- */
/* Factory presets                                                           */
/* ------------------------------------------------------------------------- */

export const SPATIAL_PRESETS: Array<EffectPreset<SpatialSettings> & { id: SpatialPresetId }> = [
  {
    id: 'mono',
    name: 'Mono',
    description: 'Summed centre image for club/mono compatibility checks.',
    settings: { width: 0, centre: 200, depth: 0, balance: 0, mono: true },
  },
  {
    id: 'narrow',
    name: 'Narrow',
    description: 'Focused, forward image with a small centre lift.',
    settings: { width: 70, centre: 112, depth: 6, balance: 0, mono: false },
  },
  {
    id: 'natural',
    name: 'Natural',
    description: 'A subtle lift without changing the original balance.',
    settings: { width: 115, centre: 100, depth: 18, balance: 0, mono: false },
  },
  {
    id: 'wide',
    name: 'Wide',
    description: 'Open stereo field with a short side reflection.',
    settings: { width: 148, centre: 98, depth: 32, balance: 0, mono: false },
  },
  {
    id: 'ultra-wide',
    name: 'Ultra Wide',
    description: 'Very large image. Check the phase correlation meter.',
    settings: { width: 182, centre: 92, depth: 52, balance: 0, mono: false },
  },
  {
    id: 'cinematic',
    name: 'Cinematic',
    description: 'Deep, slow side reflections with a restrained centre.',
    settings: { width: 158, centre: 88, depth: 68, balance: 0, mono: false },
  },
  {
    id: 'live',
    name: 'Live Stage',
    description: 'Slightly right-leaning stage with an open side image.',
    settings: { width: 138, centre: 96, depth: 44, balance: 12, mono: false },
  },
];

export const FREQUENCY_PRESETS: Array<EffectPreset<FrequencySettings> & { id: FrequencyPresetId }> = [
  {
    id: 'flat',
    name: 'Flat',
    description: 'Every band at unity. The reference curve.',
    settings: {
      mode: 'graphic',
      bands: [0, 0, 0, 0, 0, 0, 0],
      lowShelf: 0,
      midGain: 0,
      highShelf: 0,
      highPass: 22,
      lowPass: 20000,
      dynamic: false,
    },
  },
  {
    id: 'warm',
    name: 'Warm',
    description: 'Soft top, fuller low mids, gentle low shelf.',
    settings: {
      mode: 'graphic',
      bands: [2, 1.5, 1, 0, -0.5, -1.5, -2],
      lowShelf: 2.5,
      midGain: 0,
      highShelf: -1.5,
      highPass: 20,
      lowPass: 18000,
      dynamic: false,
    },
  },
  {
    id: 'clarity',
    name: 'Clarity',
    description: 'Tight low end and an open presence lift.',
    settings: {
      mode: 'graphic',
      bands: [-1, -0.5, 0, 0.5, 1.5, 2, 1],
      lowShelf: -1,
      midGain: 0,
      highShelf: 1,
      highPass: 32,
      lowPass: 20000,
      dynamic: false,
    },
  },
  {
    id: 'bass-focus',
    name: 'Bass Focus',
    description: 'Weighted low end with controlled sub rumble.',
    settings: {
      mode: 'graphic',
      bands: [4, 3, 1.5, 0, -0.5, -1, -1.5],
      lowShelf: 3,
      midGain: 0,
      highShelf: -1,
      highPass: 18,
      lowPass: 17000,
      dynamic: false,
    },
  },
  {
    id: 'vocal',
    name: 'Vocal',
    description: 'Presence and air around the voice, reduced mud.',
    settings: {
      mode: 'graphic',
      bands: [-2, -1.5, -1, 1, 2.5, 2, 1],
      lowShelf: -1,
      midGain: 0,
      highShelf: 1.5,
      highPass: 55,
      lowPass: 20000,
      dynamic: false,
    },
  },
  {
    id: 'air',
    name: 'Air',
    description: 'Shelved top-end lift with a clean low end.',
    settings: {
      mode: 'graphic',
      bands: [0, 0, 0, 0, 1, 2.5, 4],
      lowShelf: 0,
      midGain: 0,
      highShelf: 3.5,
      highPass: 24,
      lowPass: 20000,
      dynamic: false,
    },
  },
  {
    id: 'telephone',
    name: 'Telephone',
    description: 'Band-limited midrange character.',
    settings: {
      mode: 'parametric',
      bands: [0, 0, 0, 0, 0, 0, 0],
      lowShelf: -6,
      midFreq: 1600,
      midGain: 4,
      midQ: 1.4,
      highShelf: -8,
      highPass: 320,
      lowPass: 3600,
      dynamic: false,
    },
  },
  {
    id: 'smile',
    name: 'Smile',
    description: 'Classic boosted lows and highs with a scooped middle.',
    settings: {
      mode: 'graphic',
      bands: [4, 2.5, 0, -1.5, -1, 1.5, 3.5],
      lowShelf: 2,
      midGain: -1.5,
      highShelf: 2.5,
      highPass: 22,
      lowPass: 20000,
      dynamic: false,
    },
  },
];

export const ATMOSPHERE_PRESETS: Array<EffectPreset<AtmosphereSettings> & { id: AtmospherePresetId }> = [
  {
    id: 'tight-room',
    name: 'Tight Room',
    description: 'Short early reflections that glue a mix together.',
    settings: { mode: 'convolution', type: 'room', size: 28, decay: 18, preDelay: 6, damping: 62, width: 108, mix: 16, ducking: true, duckAmount: 45 },
  },
  {
    id: 'studio',
    name: 'Studio',
    description: 'A balanced, natural room with a controlled tail.',
    settings: { mode: 'convolution', type: 'room', size: 44, decay: 34, preDelay: 16, damping: 55, width: 120, mix: 24, ducking: true, duckAmount: 35 },
  },
  {
    id: 'hall',
    name: 'Hall',
    description: 'Long, wide decay for depth without washing out the centre.',
    settings: { mode: 'convolution', type: 'hall', size: 72, decay: 68, preDelay: 34, damping: 46, width: 142, mix: 30, ducking: false, duckAmount: 30 },
  },
  {
    id: 'plate',
    name: 'Plate',
    description: 'Bright, dense plate response common on vocals and drums.',
    settings: { mode: 'convolution', type: 'plate', size: 52, decay: 44, preDelay: 10, damping: 30, width: 136, mix: 28, ducking: true, duckAmount: 28 },
  },
  {
    id: 'chamber',
    name: 'Chamber',
    description: 'Dark chamber with a slow build and soft damping.',
    settings: { mode: 'algorithmic', type: 'chamber', size: 60, decay: 56, preDelay: 22, damping: 66, width: 128, mix: 32, ducking: true, duckAmount: 32 },
  },
  {
    id: 'ambient-cloud',
    name: 'Ambient Cloud',
    description: 'Very long, dark diffusion for pads and cinematic beds.',
    settings: { mode: 'algorithmic', type: 'ambient', size: 88, decay: 88, preDelay: 60, damping: 72, width: 168, mix: 46, ducking: false, duckAmount: 20 },
  },
  {
    id: 'cinematic-space',
    name: 'Cinematic Space',
    description: 'Huge convolution space with gentle dry ducking.',
    settings: { mode: 'convolution', type: 'hall', size: 82, decay: 78, preDelay: 48, damping: 52, width: 160, mix: 38, ducking: true, duckAmount: 48 },
  },
];

export const ECHO_PRESETS: Array<EffectPreset<EchoSettings> & { id: EchoPresetId }> = [
  {
    id: 'slapback',
    name: 'Slapback',
    description: 'Short, tight mono-friendly slap.',
    settings: { mode: 'stereo', sync: false, timeMs: 92, feedback: 8, damping: 45, lowCut: 28, mix: 20, width: 80, ducking: true, duckAmount: 25 },
  },
  {
    id: 'ping-pong',
    name: 'Ping-Pong',
    description: 'Bouncing dotted-eighth repeats across the stereo field.',
    settings: { mode: 'ping-pong', sync: true, bpm: 120, division: '1/4D', timeMs: 375, feedback: 36, damping: 45, lowCut: 24, mix: 28, width: 142, ducking: true, duckAmount: 32 },
  },
  {
    id: 'stereo-quarter',
    name: 'Stereo Quarter',
    description: 'Wide quarter-note repeats with a natural tail.',
    settings: { mode: 'stereo', sync: true, bpm: 120, division: '1/4', timeMs: 500, feedback: 30, damping: 52, lowCut: 26, mix: 24, width: 128, ducking: true, duckAmount: 30 },
  },
  {
    id: 'dotted-eighth',
    name: 'Dotted Eighth',
    description: 'The classic dotted-eighth lead delay.',
    settings: { mode: 'ping-pong', sync: true, bpm: 120, division: '1/8D', timeMs: 375, feedback: 42, damping: 42, lowCut: 30, mix: 30, width: 150, ducking: true, duckAmount: 36 },
  },
  {
    id: 'triplet',
    name: 'Triplet',
    description: 'Triplet repeats for swung, rolling movement.',
    settings: { mode: 'stereo', sync: true, bpm: 120, division: '1/4T', timeMs: 333, feedback: 34, damping: 48, lowCut: 24, mix: 26, width: 130, ducking: true, duckAmount: 28 },
  },
  {
    id: 'dub',
    name: 'Dub',
    description: 'Dark filtered feedback that blooms into the room.',
    settings: { mode: 'ping-pong', sync: true, bpm: 120, division: '1/4', timeMs: 500, feedback: 62, damping: 74, lowCut: 34, mix: 34, width: 158, ducking: true, duckAmount: 42 },
  },
  {
    id: 'doubler',
    name: 'Doubler',
    description: 'Very short double-tracking effect for width.',
    settings: { mode: 'doubler', sync: false, timeMs: 28, feedback: 0, damping: 30, lowCut: 20, mix: 22, width: 150, ducking: false, duckAmount: 0 },
  },
];

export const VINTAGE_PRESETS: Array<EffectPreset<VintageSettings> & { id: VintagePresetId }> = [
  {
    id: 'clean-tape',
    name: 'Clean Tape',
    description: 'Barely-there tape warmth and a touch of compression.',
    settings: { tape: true, vinyl: false, drive: 16, wow: 6, flutter: 4, hiss: 0, crackle: 0, noise: false, compression: 12, bandwidth: 14, softening: 12, mix: 22 },
  },
  {
    id: 'warm-tape',
    name: 'Warm Tape',
    description: 'Full tape saturation, gentle wow and softened top.',
    settings: { tape: true, vinyl: false, drive: 38, wow: 18, flutter: 12, hiss: 0, crackle: 0, noise: false, compression: 28, bandwidth: 30, softening: 28, mix: 36 },
  },
  {
    id: 'worn-cassette',
    name: 'Worn Cassette',
    description: 'Audible wow/flutter, narrow bandwidth and light hiss.',
    settings: { tape: true, vinyl: false, drive: 48, wow: 46, flutter: 36, hiss: 18, crackle: 0, noise: true, compression: 38, bandwidth: 58, softening: 44, mix: 48 },
  },
  {
    id: 'vinyl-classic',
    name: 'Vinyl Classic',
    description: 'Warm vinyl tone with surface crackle and gentle roll-off.',
    settings: { tape: false, vinyl: true, drive: 28, wow: 20, flutter: 8, hiss: 14, crackle: 22, noise: true, compression: 26, bandwidth: 46, softening: 36, mix: 42 },
  },
  {
    id: 'dusty-78',
    name: 'Dusty 78',
    description: 'Heavy crackle, very narrow bandwidth and soft transients.',
    settings: { tape: false, vinyl: true, drive: 44, wow: 38, flutter: 22, hiss: 32, crackle: 48, noise: true, compression: 52, bandwidth: 78, softening: 62, mix: 56 },
  },
  {
    id: 'lofi-radio',
    name: 'Lo-Fi Radio',
    description: 'Telephone bandwidth with drive and bus compression.',
    settings: { tape: true, vinyl: false, drive: 56, wow: 10, flutter: 8, hiss: 8, crackle: 0, noise: true, compression: 48, bandwidth: 82, softening: 54, mix: 52 },
  },
];

export const MOTION_PRESETS: Array<EffectPreset<MotionSettings> & { id: MotionPresetId }> = [
  {
    id: 'subtle-tremolo',
    name: 'Subtle Tremolo',
    description: 'Slow, gentle amplitude movement.',
    settings: { tremolo: 24, autoPan: 0, filterMod: 0, rate: 0.8, sync: false, waveform: 'sine', depth: 45, filterFreq: 1400, filterQ: 1, mix: 100 },
  },
  {
    id: 'deep-tremolo',
    name: 'Deep Tremolo',
    description: 'Obvious pulsing tremolo with a smooth sine LFO.',
    settings: { tremolo: 68, autoPan: 0, filterMod: 0, rate: 4.2, sync: false, waveform: 'sine', depth: 85, filterFreq: 1400, filterQ: 1, mix: 100 },
  },
  {
    id: 'wide-pan',
    name: 'Wide Pan',
    description: 'Slow auto-pan across a wide stereo field.',
    settings: { tremolo: 0, autoPan: 72, filterMod: 0, rate: 0.35, sync: false, waveform: 'triangle', depth: 75, filterFreq: 1400, filterQ: 1, mix: 100 },
  },
  {
    id: 'slow-drift',
    name: 'Slow Drift',
    description: 'Very slow random movement for ambient textures.',
    settings: { tremolo: 18, autoPan: 46, filterMod: 18, rate: 0.12, sync: false, waveform: 'random', depth: 60, filterFreq: 900, filterQ: 0.9, mix: 100 },
  },
  {
    id: 'filter-sweep',
    name: 'Filter Sweep',
    description: 'LFO-driven low-pass sweep for movement in the top end.',
    settings: { tremolo: 0, autoPan: 0, filterMod: 64, rate: 0.5, sync: false, waveform: 'sine', depth: 70, filterFreq: 1200, filterQ: 1.6, mix: 100 },
  },
  {
    id: 'rhythmic-pulse',
    name: 'Rhythmic Pulse',
    description: 'Tempo-synced square tremolo on eighth notes.',
    settings: { tremolo: 58, autoPan: 16, filterMod: 0, rate: 2, sync: true, bpm: 120, division: '1/8', waveform: 'square', depth: 80, filterFreq: 1400, filterQ: 1, mix: 100 },
  },
];

/* ------------------------------------------------------------------------- */
/* Sanitizers                                                               */
/* ------------------------------------------------------------------------- */

const bandArray = (value: unknown, fallback: number[]): number[] => {
  if (!Array.isArray(value)) return [...fallback];
  const result = fallback.map((_, index) => clamp(finiteOrZero(value[index]), -18, 18));
  return result;
};

const compareArray = (value: unknown): number[] | null => {
  if (!Array.isArray(value)) return null;
  return GRAPHIC_BAND_FREQUENCIES.map((_, index) => clamp(finiteOrZero(value[index]), -18, 18));
};

export function sanitizeSpatial(input: Partial<SpatialSettings> | null | undefined): SpatialSettings {
  const source = input ?? {};
  const d = DEFAULT_SPATIAL_SETTINGS;
  return {
    enabled: boolOr(source.enabled, d.enabled),
    preset: typeof source.preset === 'string' && source.preset ? source.preset : d.preset,
    width: clamp(finiteOr(source.width, d.width), 0, 200),
    depth: clamp(finiteOr(source.depth, d.depth), 0, 100),
    centre: clamp(finiteOr(source.centre, d.centre), 0, 200),
    balance: clamp(finiteOr(source.balance, d.balance), -100, 100),
    mono: boolOr(source.mono, d.mono),
    invertSide: boolOr(source.invertSide, d.invertSide),
    output: clamp(finiteOr(source.output, d.output), -18, 9),
    bypass: boolOr(source.bypass, d.bypass),
  };
}

export function sanitizeFrequency(input: Partial<FrequencySettings> | null | undefined): FrequencySettings {
  const source = input ?? {};
  const d = DEFAULT_FREQUENCY_SETTINGS;
  return {
    enabled: boolOr(source.enabled, d.enabled),
    preset: typeof source.preset === 'string' && source.preset ? source.preset : d.preset,
    mode: stringOr(source.mode, ['graphic', 'parametric', 'dynamic'] as const, d.mode),
    bands: bandArray(source.bands, d.bands),
    lowShelf: clamp(finiteOr(source.lowShelf, d.lowShelf), -18, 18),
    midFreq: clamp(finiteOr(source.midFreq, d.midFreq), 20, 20000),
    midGain: clamp(finiteOr(source.midGain, d.midGain), -18, 18),
    midQ: clamp(finiteOr(source.midQ, d.midQ), 0.1, 12),
    highShelf: clamp(finiteOr(source.highShelf, d.highShelf), -18, 18),
    highPass: clamp(finiteOr(source.highPass, d.highPass), 20, 20000),
    lowPass: clamp(finiteOr(source.lowPass, d.lowPass), 20, 20000),
    dynamic: boolOr(source.dynamic, d.dynamic),
    dynamicAmount: clamp(finiteOr(source.dynamicAmount, d.dynamicAmount), 0, 24),
    dynamicThreshold: clamp(finiteOr(source.dynamicThreshold, d.dynamicThreshold), -60, 0),
    output: clamp(finiteOr(source.output, d.output), -18, 9),
    compareA: compareArray(source.compareA),
    compareB: compareArray(source.compareB),
    bypass: boolOr(source.bypass, d.bypass),
  };
}

export function sanitizeAtmosphere(input: Partial<AtmosphereSettings> | null | undefined): AtmosphereSettings {
  const source = input ?? {};
  const d = DEFAULT_ATMOSPHERE_SETTINGS;
  return {
    enabled: boolOr(source.enabled, d.enabled),
    preset: typeof source.preset === 'string' && source.preset ? source.preset : d.preset,
    mode: stringOr(source.mode, ['convolution', 'algorithmic'] as const, d.mode),
    type: stringOr(source.type, ['room', 'hall', 'plate', 'chamber', 'ambient'] as const, d.type),
    size: clamp(finiteOr(source.size, d.size), 0, 100),
    decay: clamp(finiteOr(source.decay, d.decay), 0, 100),
    preDelay: clamp(finiteOr(source.preDelay, d.preDelay), 0, 200),
    damping: clamp(finiteOr(source.damping, d.damping), 0, 100),
    width: clamp(finiteOr(source.width, d.width), 0, 200),
    mix: clamp(finiteOr(source.mix, d.mix), 0, 100),
    ducking: boolOr(source.ducking, d.ducking),
    duckAmount: clamp(finiteOr(source.duckAmount, d.duckAmount), 0, 100),
    output: clamp(finiteOr(source.output, d.output), -18, 9),
    bypass: boolOr(source.bypass, d.bypass),
  };
}

export function sanitizeEcho(input: Partial<EchoSettings> | null | undefined): EchoSettings {
  const source = input ?? {};
  const d = DEFAULT_ECHO_SETTINGS;
  return {
    enabled: boolOr(source.enabled, d.enabled),
    preset: typeof source.preset === 'string' && source.preset ? source.preset : d.preset,
    mode: stringOr(source.mode, ['stereo', 'ping-pong', 'multitap', 'doubler'] as const, d.mode),
    sync: boolOr(source.sync, d.sync),
    bpm: clamp(finiteOr(source.bpm, d.bpm), 30, 300),
    division: stringOr(
      source.division,
      ['1/1', '1/2', '1/4', '1/8', '1/16', '1/4D', '1/8D', '1/4T', '1/8T'] as const,
      d.division,
    ),
    timeMs: clamp(finiteOr(source.timeMs, d.timeMs), 5, 2000),
    feedback: clamp(finiteOr(source.feedback, d.feedback), 0, 95),
    damping: clamp(finiteOr(source.damping, d.damping), 0, 100),
    lowCut: clamp(finiteOr(source.lowCut, d.lowCut), 0, 100),
    mix: clamp(finiteOr(source.mix, d.mix), 0, 100),
    width: clamp(finiteOr(source.width, d.width), 0, 200),
    ducking: boolOr(source.ducking, d.ducking),
    duckAmount: clamp(finiteOr(source.duckAmount, d.duckAmount), 0, 100),
    output: clamp(finiteOr(source.output, d.output), -18, 9),
    bypass: boolOr(source.bypass, d.bypass),
  };
}

export function sanitizeVintage(input: Partial<VintageSettings> | null | undefined): VintageSettings {
  const source = input ?? {};
  const d = DEFAULT_VINTAGE_SETTINGS;
  return {
    enabled: boolOr(source.enabled, d.enabled),
    preset: typeof source.preset === 'string' && source.preset ? source.preset : d.preset,
    tape: boolOr(source.tape, d.tape),
    vinyl: boolOr(source.vinyl, d.vinyl),
    drive: clamp(finiteOr(source.drive, d.drive), 0, 100),
    wow: clamp(finiteOr(source.wow, d.wow), 0, 100),
    flutter: clamp(finiteOr(source.flutter, d.flutter), 0, 100),
    hiss: clamp(finiteOr(source.hiss, d.hiss), 0, 100),
    crackle: clamp(finiteOr(source.crackle, d.crackle), 0, 100),
    noise: boolOr(source.noise, d.noise),
    compression: clamp(finiteOr(source.compression, d.compression), 0, 100),
    bandwidth: clamp(finiteOr(source.bandwidth, d.bandwidth), 0, 100),
    softening: clamp(finiteOr(source.softening, d.softening), 0, 100),
    mix: clamp(finiteOr(source.mix, d.mix), 0, 100),
    output: clamp(finiteOr(source.output, d.output), -18, 9),
    bypass: boolOr(source.bypass, d.bypass),
  };
}

export function sanitizeMotion(input: Partial<MotionSettings> | null | undefined): MotionSettings {
  const source = input ?? {};
  const d = DEFAULT_MOTION_SETTINGS;
  return {
    enabled: boolOr(source.enabled, d.enabled),
    preset: typeof source.preset === 'string' && source.preset ? source.preset : d.preset,
    tremolo: clamp(finiteOr(source.tremolo, d.tremolo), 0, 100),
    autoPan: clamp(finiteOr(source.autoPan, d.autoPan), 0, 100),
    filterMod: clamp(finiteOr(source.filterMod, d.filterMod), 0, 100),
    rate: clamp(finiteOr(source.rate, d.rate), 0.05, 20),
    sync: boolOr(source.sync, d.sync),
    bpm: clamp(finiteOr(source.bpm, d.bpm), 30, 300),
    division: stringOr(
      source.division,
      ['1/1', '1/2', '1/4', '1/8', '1/16', '1/4D', '1/8T'] as const,
      d.division,
    ),
    waveform: stringOr(
      source.waveform,
      ['sine', 'triangle', 'square', 'sawtooth', 'random'] as const,
      d.waveform,
    ),
    depth: clamp(finiteOr(source.depth, d.depth), 0, 100),
    filterFreq: clamp(finiteOr(source.filterFreq, d.filterFreq), 80, 18000),
    filterQ: clamp(finiteOr(source.filterQ, d.filterQ), 0.1, 12),
    mix: clamp(finiteOr(source.mix, d.mix), 0, 100),
    output: clamp(finiteOr(source.output, d.output), -18, 9),
    bypass: boolOr(source.bypass, d.bypass),
  };
}

export function sanitizeMaster(input: Partial<MasterSettings> | null | undefined): MasterSettings {
  const source = input ?? {};
  const d = DEFAULT_MASTER_SETTINGS;
  return {
    output: clamp(finiteOr(source.output, d.output), -24, 12),
    limiter: boolOr(source.limiter, d.limiter),
    ceiling: clamp(finiteOr(source.ceiling, d.ceiling), -6, 0),
    autoGain: boolOr(source.autoGain, d.autoGain),
    targetPeak: clamp(finiteOr(source.targetPeak, d.targetPeak), -12, 0),
    globalBypass: boolOr(source.globalBypass, d.globalBypass),
  };
}

export function sanitizeEffects(
  input: Partial<EffectsSettings> | null | undefined,
): EffectsSettings {
  const source = input ?? {};
  return {
    spatial: sanitizeSpatial(source.spatial),
    frequency: sanitizeFrequency(source.frequency),
    atmosphere: sanitizeAtmosphere(source.atmosphere),
    echo: sanitizeEcho(source.echo),
    vintage: sanitizeVintage(source.vintage),
    motion: sanitizeMotion(source.motion),
    master: sanitizeMaster(source.master),
  };
}

/* ------------------------------------------------------------------------- */
/* Processing checks                                                        */
/* ------------------------------------------------------------------------- */

export function isSpatialProcessing(s: SpatialSettings): boolean {
  if (!s.enabled || s.bypass) return false;
  return s.mono || s.width !== 100 || s.centre !== 100 || s.depth > 0 || s.balance !== 0;
}

export function isFrequencyProcessing(s: FrequencySettings): boolean {
  if (!s.enabled || s.bypass) return false;
  const bandActive = s.bands.some((gain) => Math.abs(gain) > 0.05);
  const parametric = s.mode === 'graphic'
    ? false
    : Math.abs(s.midGain) > 0.05;
  const shelves = Math.abs(s.lowShelf) > 0.05 || Math.abs(s.highShelf) > 0.05;
  const filters = s.highPass > 22 || s.lowPass < 19900;
  return bandActive || parametric || shelves || filters || (s.mode === 'dynamic' && s.dynamic);
}

export function isAtmosphereProcessing(s: AtmosphereSettings): boolean {
  return s.enabled && !s.bypass && s.mix > 0;
}

export function isEchoProcessing(s: EchoSettings): boolean {
  return s.enabled && !s.bypass && s.mix > 0;
}

export function isVintageProcessing(s: VintageSettings): boolean {
  if (!s.enabled || s.bypass || s.mix <= 0) return false;
  return (
    s.tape || s.vinyl || s.noise || s.compression > 0 || s.bandwidth > 0 ||
    s.softening > 0 || s.wow > 0 || s.flutter > 0 || s.drive > 0
  );
}

export function isMotionProcessing(s: MotionSettings): boolean {
  return s.enabled && !s.bypass && s.mix > 0 &&
    (s.tremolo > 0 || s.autoPan > 0 || s.filterMod > 0);
}

/* ------------------------------------------------------------------------- */
/* Parameter mapping                                                        */
/* ------------------------------------------------------------------------- */

export const TEMPO_DIVISION_BEATS: Record<EchoDivision, number> = {
  '1/1': 4,
  '1/2': 2,
  '1/4': 1,
  '1/8': 0.5,
  '1/16': 0.25,
  '1/4D': 1.5,
  '1/8D': 0.75,
  '1/4T': 2 / 3,
  '1/8T': 1 / 3,
};

export function echoDelaySeconds(s: EchoSettings): number {
  if (!s.sync) return clamp(s.timeMs, 5, 2000) / 1000;
  const beats = TEMPO_DIVISION_BEATS[s.division] ?? 1;
  const seconds = (60 / clamp(s.bpm, 30, 300)) * beats;
  return clamp(seconds, 0.02, 2);
}

export function motionRateHz(s: MotionSettings): number {
  if (!s.sync) return clamp(s.rate, 0.05, 20);
  const beats: Record<string, number> = {
    '1/1': 4,
    '1/2': 2,
    '1/4': 1,
    '1/8': 0.5,
    '1/16': 0.25,
    '1/4D': 1.5,
    '1/8T': 1 / 3,
  };
  const cycleBeats = beats[s.division] ?? 1;
  return clamp((clamp(s.bpm, 30, 300) / 60) / cycleBeats, 0.05, 20);
}

export interface SpatialGraphParams {
  widthGain: number;
  centreGain: number;
  pan: number;
  depth: number;
  sidePolarity: number;
  outputGain: number;
  processing: boolean;
}

export function computeSpatialParams(s: SpatialSettings): SpatialGraphParams {
  const width = s.mono ? 0 : clamp(s.width, 0, 200) / 100;
  const centre = s.mono ? clamp(s.centre, 0, 200) / 100 : clamp(s.centre, 0, 200) / 100;
  return {
    widthGain: width * (s.invertSide ? -1 : 1),
    centreGain: centre,
    pan: s.mono ? 0 : clamp(s.balance, -100, 100) / 100,
    depth: clamp01(s.depth / 100),
    sidePolarity: s.invertSide ? -1 : 1,
    outputGain: dbToGain(clamp(s.output, -18, 9)),
    processing: isSpatialProcessing(s),
  };
}

export interface FrequencyGraphParams {
  bands: number[];
  lowShelf: number;
  midFreq: number;
  midGain: number;
  midQ: number;
  highShelf: number;
  highPass: number;
  lowPass: number;
  dynamic: boolean;
  dynamicAmount: number;
  dynamicThreshold: number;
  outputGain: number;
  processing: boolean;
}

export function computeFrequencyParams(s: FrequencySettings): FrequencyGraphParams {
  const graphic = s.mode === 'graphic';
  const parametric = s.mode === 'parametric';
  const dynamic = s.mode === 'dynamic';
  return {
    // Only the selected control bank is audible. Switching modes is a real,
    // smoothed change instead of a cosmetic tab.
    bands: s.bands.map((gain) => (graphic ? gain : 0)),
    lowShelf: parametric || dynamic ? s.lowShelf : 0,
    midFreq: s.midFreq,
    midGain: parametric || dynamic ? s.midGain : 0,
    midQ: s.midQ,
    highShelf: parametric || dynamic ? s.highShelf : 0,
    highPass: s.highPass,
    lowPass: s.lowPass,
    dynamic: dynamic && s.dynamic,
    dynamicAmount: s.dynamicAmount,
    dynamicThreshold: s.dynamicThreshold,
    outputGain: dbToGain(clamp(s.output, -18, 9)),
    processing: isFrequencyProcessing(s),
  };
}

export interface AtmosphereGraphParams {
  mode: 'convolution' | 'algorithmic';
  type: AtmosphereSettings['type'];
  size: number;
  decaySeconds: number;
  preDelaySeconds: number;
  dampingHz: number;
  widthGain: number;
  mix: number;
  outputGain: number;
  ducking: boolean;
  duckAmount: number;
  processing: boolean;
  /** Identifies a convolution response so the engine only regenerates it when needed. */
  impulseKey: string;
}

export function computeAtmosphereParams(s: AtmosphereSettings): AtmosphereGraphParams {
  const typeScale: Record<AtmosphereSettings['type'], number> = {
    room: 0.6,
    hall: 1.35,
    plate: 0.85,
    chamber: 1.1,
    ambient: 1.7,
  };
  const decaySeconds = clamp(
    0.25 + (s.decay / 100) * 4.5 * typeScale[s.type] + (s.size / 100) * 0.8,
    0.2,
    8,
  );
  return {
    mode: s.mode,
    type: s.type,
    size: clamp(s.size, 0, 100),
    decaySeconds,
    preDelaySeconds: clamp(s.preDelay, 0, 200) / 1000,
    dampingHz: 1800 + (1 - clamp01(s.damping / 100)) * 16000,
    widthGain: clamp(s.width, 0, 200) / 100,
    mix: clamp01(s.mix / 100),
    outputGain: dbToGain(clamp(s.output, -18, 9)),
    ducking: s.ducking,
    duckAmount: clamp01(s.duckAmount / 100),
    processing: isAtmosphereProcessing(s),
    impulseKey: `${s.mode}:${s.type}:${Math.round(s.size)}:${Math.round(s.decay)}`,
  };
}

export interface EchoGraphParams {
  mode: EchoSettings['mode'];
  delaySeconds: number;
  feedback: number;
  dampingHz: number;
  lowCutHz: number;
  mix: number;
  widthGain: number;
  outputGain: number;
  ducking: boolean;
  duckAmount: number;
  processing: boolean;
}

export function computeEchoParams(s: EchoSettings): EchoGraphParams {
  const delay = echoDelaySeconds(s);
  const mode = s.mode;
  const doublers = mode === 'doubler';
  return {
    mode,
    delaySeconds: doublers ? clamp(delay, 0.012, 0.045) : delay,
    // Feedback never reaches unity, so the loop cannot run away.
    feedback: doublers ? 0 : clamp(s.feedback, 0, 95) / 100,
    dampingHz: 1200 + (1 - clamp01(s.damping / 100)) * 15000,
    lowCutHz: 20 + (clamp01(s.lowCut / 100) * 600),
    mix: clamp01(s.mix / 100),
    widthGain: clamp(s.width, 0, 200) / 100,
    outputGain: dbToGain(clamp(s.output, -18, 9)),
    ducking: s.ducking,
    duckAmount: clamp01(s.duckAmount / 100),
    processing: isEchoProcessing(s),
  };
}

export interface VintageGraphParams {
  tape: boolean;
  vinyl: boolean;
  driveGain: number;
  wowRate: number;
  wowDepth: number;
  flutterRate: number;
  flutterDepth: number;
  hissGain: number;
  crackleGain: number;
  noiseOn: boolean;
  compThreshold: number;
  compRatio: number;
  bandwidthHz: number;
  softeningDb: number;
  mix: number;
  outputGain: number;
  processing: boolean;
}

export function computeVintageParams(s: VintageSettings): VintageGraphParams {
  const tone = clamp01(s.drive / 100);
  return {
    tape: s.tape,
    vinyl: s.vinyl,
    driveGain: 1 + 3.4 * tone,
    wowRate: 0.45 + 0.35 * clamp01(s.wow / 100),
    wowDepth: 0.0045 * clamp01(s.wow / 100),
    flutterRate: 5.2 + 2.5 * clamp01(s.flutter / 100),
    flutterDepth: 0.0016 * clamp01(s.flutter / 100),
    hissGain: s.noise ? 0.05 * clamp01(s.hiss / 100) : 0,
    crackleGain: s.noise ? 0.16 * clamp01(s.crackle / 100) : 0,
    noiseOn: s.noise && (s.hiss > 0 || s.crackle > 0),
    compThreshold: -6 - 18 * clamp01(s.compression / 100),
    compRatio: 1 + 2.4 * clamp01(s.compression / 100),
    bandwidthHz: 20000 - 17500 * clamp01(s.bandwidth / 100),
    softeningDb: -5.5 * clamp01(s.softening / 100),
    mix: clamp01(s.mix / 100),
    outputGain: dbToGain(clamp(s.output, -18, 9)),
    processing: isVintageProcessing(s),
  };
}

export interface MotionGraphParams {
  rateHz: number;
  waveform: LfoWaveform;
  tremoloDepth: number;
  panDepth: number;
  filterDepth: number;
  filterFreq: number;
  filterQ: number;
  mix: number;
  outputGain: number;
  processing: boolean;
}

export function computeMotionParams(s: MotionSettings): MotionGraphParams {
  const globalDepth = clamp01(s.depth / 100);
  return {
    rateHz: motionRateHz(s),
    waveform: s.waveform,
    tremoloDepth: clamp01(s.tremolo / 100) * globalDepth,
    panDepth: clamp01(s.autoPan / 100) * globalDepth,
    filterDepth: clamp01(s.filterMod / 100) * globalDepth,
    filterFreq: clamp(s.filterFreq, 80, 18000),
    filterQ: clamp(s.filterQ, 0.1, 12),
    mix: clamp01(s.mix / 100),
    outputGain: dbToGain(clamp(s.output, -18, 9)),
    processing: isMotionProcessing(s),
  };
}

export interface MasterGraphParams {
  outputGain: number;
  limiter: boolean;
  ceilingDb: number;
  ceilingGain: number;
  autoGain: boolean;
  targetPeakDb: number;
  globalBypass: boolean;
}

export function computeMasterParams(s: MasterSettings): MasterGraphParams {
  return {
    outputGain: dbToGain(clamp(s.output, -24, 12)),
    limiter: s.limiter,
    ceilingDb: clamp(s.ceiling, -6, 0),
    ceilingGain: clamp(dbToGain(clamp(s.ceiling, -6, 0)), 0.5, 1),
    autoGain: s.autoGain,
    targetPeakDb: clamp(s.targetPeak, -12, 0),
    globalBypass: s.globalBypass,
  };
}

/* ------------------------------------------------------------------------- */
/* Display helpers                                                          */
/* ------------------------------------------------------------------------- */

export function spatialPresetName(id: string): string {
  return SPATIAL_PRESETS.find((preset) => preset.id === id)?.name ?? 'Custom';
}

export function frequencyPresetName(id: string): string {
  return FREQUENCY_PRESETS.find((preset) => preset.id === id)?.name ?? 'Custom';
}

export function atmospherePresetName(id: string): string {
  return ATMOSPHERE_PRESETS.find((preset) => preset.id === id)?.name ?? 'Custom';
}

export function echoPresetName(id: string): string {
  return ECHO_PRESETS.find((preset) => preset.id === id)?.name ?? 'Custom';
}

export function vintagePresetName(id: string): string {
  return VINTAGE_PRESETS.find((preset) => preset.id === id)?.name ?? 'Custom';
}

export function motionPresetName(id: string): string {
  return MOTION_PRESETS.find((preset) => preset.id === id)?.name ?? 'Custom';
}

/** The default Sound DNA reading before any audio has been analysed. */
export function defaultDnaSnapshot(): SoundDnaSnapshot {
  return {
    real: {
      peakDb: -60,
      rmsDb: -60,
      crestDb: 0,
      lowPct: 0,
      midPct: 0,
      highPct: 0,
      stereoCorrelation: 0,
      dynamicRangeDb: 0,
    },
    inferred: {
      character: 'Waiting for audio',
      genre: 'Unknown',
      energy: 'Idle',
      notes: ['Play a track to measure the live signal.'],
    },
    recommendations: [],
    capturedAt: 0,
    source: 'idle',
  };
}
