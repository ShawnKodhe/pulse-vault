import type {
  BassPresetDefinition,
  BassPresetId,
  BassSettings,
} from '../types/bass';

/**
 * Pure DSP helpers for the bass engine.
 *
 * Everything in this file is side-effect free so the parameter mapping and the
 * analysis logic can be unit tested without a browser AudioContext. The
 * AudioEngine turns these numbers into native Web Audio nodes.
 */

export const CROSSOVER_HZ = 360;
export const KICK_SPLIT_HZ = 110;
export const COMP_SPLIT_HZ = 120;
export const SUB_HARMONIC_CENTER_HZ = 95;

export const SUB_BAND: readonly [number, number] = [20, 60];
export const BASS_BAND: readonly [number, number] = [60, 120];
export const UPPER_BASS_BAND: readonly [number, number] = [120, 250];
export const WARMTH_BAND: readonly [number, number] = [150, 350];
export const LOW_MID_BAND: readonly [number, number] = [250, 500];
export const MID_BAND: readonly [number, number] = [500, 2000];
export const PRESENCE_BAND: readonly [number, number] = [2000, 8000];

export const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

export const clamp01 = (value: number) => clamp(value, 0, 1);

export const dbToGain = (db: number) => Math.pow(10, db / 20);
export const gainToDb = (gain: number) => 20 * Math.log10(Math.max(gain, 1e-7));

const preset = (
  id: BassPresetId,
  name: string,
  description: string,
  settings: BassPresetDefinition['settings'],
): BassPresetDefinition => ({ id, name, description, settings });

export const BASS_PRESETS: BassPresetDefinition[] = [
  preset('deep-subwoofer', 'Deep Subwoofer', 'Maximum sub weight and depth for large speakers and subwoofers.', {
    intensity: 85,
    depth: 96,
    punch: 35,
    warmth: 30,
    tightness: 60,
    intelligent: true,
    sidechain: true,
    sidechainAttack: 6,
    sidechainRelease: 240,
    sidechainThreshold: -40,
    sidechainAmount: 40,
    subHarmonics: true,
  }),
  preset('clean-studio', 'Clean Studio Bass', 'Transparent, controlled low end that keeps the mix intact.', {
    intensity: 45,
    depth: 45,
    punch: 40,
    warmth: 55,
    tightness: 82,
    intelligent: true,
    sidechain: false,
    sidechainAttack: 8,
    sidechainRelease: 160,
    sidechainThreshold: -36,
    sidechainAmount: 25,
    subHarmonics: false,
  }),
  preset('punchy-hiphop', 'Punchy Hip-Hop', 'Fast kick sidechain, strong punch and a tight low-mid.', {
    intensity: 72,
    depth: 56,
    punch: 92,
    warmth: 45,
    tightness: 78,
    intelligent: true,
    sidechain: true,
    sidechainAttack: 2,
    sidechainRelease: 120,
    sidechainThreshold: -38,
    sidechainAmount: 58,
    subHarmonics: true,
  }),
  preset('afrobeat', 'Afrobeat Groove', 'Warm, round bass that grooves without smothering the percussion.', {
    intensity: 62,
    depth: 52,
    punch: 68,
    warmth: 70,
    tightness: 70,
    intelligent: true,
    sidechain: true,
    sidechainAttack: 4,
    sidechainRelease: 180,
    sidechainThreshold: -37,
    sidechainAmount: 45,
    subHarmonics: false,
  }),
  preset('amapiano', 'Amapiano Log Drum', 'Deep log-drum body with a slow, musical sidechain recovery.', {
    intensity: 80,
    depth: 82,
    punch: 76,
    warmth: 62,
    tightness: 54,
    intelligent: true,
    sidechain: true,
    sidechainAttack: 3,
    sidechainRelease: 280,
    sidechainThreshold: -42,
    sidechainAmount: 34,
    subHarmonics: true,
  }),
  preset('edm', 'EDM Bass', 'Loud club low end with fast ducking and saturated harmonics.', {
    intensity: 92,
    depth: 72,
    punch: 88,
    warmth: 32,
    tightness: 88,
    intelligent: true,
    sidechain: true,
    sidechainAttack: 1.5,
    sidechainRelease: 140,
    sidechainThreshold: -32,
    sidechainAmount: 62,
    subHarmonics: true,
  }),
  preset('cinematic', 'Cinematic Deep Bass', 'Very deep, slow bass for trailers and atmospheric tracks.', {
    intensity: 82,
    depth: 100,
    punch: 24,
    warmth: 55,
    tightness: 34,
    intelligent: true,
    sidechain: false,
    sidechainAttack: 12,
    sidechainRelease: 420,
    sidechainThreshold: -46,
    sidechainAmount: 20,
    subHarmonics: true,
  }),
  preset('balanced', 'Balanced Everyday', 'A natural lift for headphones, laptops and everyday listening.', {
    intensity: 55,
    depth: 50,
    punch: 45,
    warmth: 55,
    tightness: 66,
    intelligent: true,
    sidechain: true,
    sidechainAttack: 6,
    sidechainRelease: 200,
    sidechainThreshold: -38,
    sidechainAmount: 34,
    subHarmonics: false,
  }),
];

export const BASS_PRESET_MAP: Record<BassPresetId, BassPresetDefinition> =
  BASS_PRESETS.reduce((map, item) => {
    map[item.id] = item;
    return map;
  }, {} as Record<BassPresetId, BassPresetDefinition>);

export const DEFAULT_BASS_SETTINGS: BassSettings = {
  enabled: false,
  preset: 'balanced',
  bypass: false,
  loudnessMatch: true,
  ...BASS_PRESET_MAP.balanced.settings,
};

export function settingsForPreset(id: BassPresetId): BassSettings {
  const definition = BASS_PRESET_MAP[id] ?? BASS_PRESET_MAP.balanced;
  return {
    enabled: true,
    preset: definition.id,
    bypass: false,
    loudnessMatch: true,
    ...definition.settings,
  };
}

export function presetName(id: BassPresetId | 'custom'): string {
  if (id === 'custom') return 'Custom';
  return BASS_PRESET_MAP[id]?.name ?? 'Custom';
}

export function isBassProcessing(settings: BassSettings): boolean {
  return settings.enabled && !settings.bypass && settings.intensity > 0;
}

export interface BassGraphParams {
  inputTrim: number;

  subShelfGain: number;
  subDepthGain: number;
  bassShelfGain: number;
  punchGain: number;
  punchQ: number;
  upperBassGain: number;
  warmthGain: number;
  tightGain: number;

  saturationDrive: number;
  saturationWet: number;
  subHarmonicGain: number;
  subHarmonicDrive: number;

  lowCompThreshold: number;
  lowCompRatio: number;
  lowCompMakeup: number;
  highCompThreshold: number;
  highCompRatio: number;
  highCompMakeup: number;
  bassMakeup: number;

  presenceGain: number;
  airGain: number;
  mudGain: number;
  vocalDuck: number;

  sidechainDepth: number;
  sidechainThreshold: number;
  sidechainAttack: number; // seconds
  sidechainRelease: number; // seconds

  glueThreshold: number;
  glueRatio: number;
  glueAttack: number;
  glueRelease: number;
  limiterThreshold: number;

  outputGain: number;
  wetGain: number;
}

/** All processing neutral, so the wet path is effectively the original signal. */
export function neutralBassParams(): BassGraphParams {
  return {
    inputTrim: 1,
    subShelfGain: 0,
    subDepthGain: 0,
    bassShelfGain: 0,
    punchGain: 0,
    punchQ: 0.7,
    upperBassGain: 0,
    warmthGain: 0,
    tightGain: 0,
    saturationDrive: 1,
    saturationWet: 0,
    subHarmonicGain: 0,
    subHarmonicDrive: 1,
    lowCompThreshold: -10,
    lowCompRatio: 1,
    lowCompMakeup: 1,
    highCompThreshold: -10,
    highCompRatio: 1,
    highCompMakeup: 1,
    bassMakeup: 1,
    presenceGain: 0,
    airGain: 0,
    mudGain: 0,
    vocalDuck: 0,
    sidechainDepth: 0,
    sidechainThreshold: -38,
    sidechainAttack: 0.005,
    sidechainRelease: 0.18,
    glueThreshold: -8,
    glueRatio: 1,
    glueAttack: 0.004,
    glueRelease: 0.18,
    limiterThreshold: -1.2,
    outputGain: 1,
    wetGain: 1,
  };
}

/**
 * Maps user controls onto native-node parameters.
 *
 * intensity scales everything, depth weights the sub path, punch weights the
 * 60-120 Hz transient band, warmth weights 150-350 Hz and tightness raises the
 * punch Q while trimming bloated low-mids.
 */
export function computeBassParams(settings: BassSettings): BassGraphParams {
  if (!isBassProcessing(settings)) return neutralBassParams();

  const i = clamp01(settings.intensity / 100);
  const depth = clamp01(settings.depth / 100);
  const punch = clamp01(settings.punch / 100);
  const warmth = clamp01(settings.warmth / 100);
  const tight = clamp01(settings.tightness / 100);

  const subWeight = i * (0.35 + 0.65 * depth);
  const punchWeight = i * (0.4 + 0.6 * punch);
  const warmthWeight = i * warmth * (1 - 0.3 * tight);

  return {
    inputTrim: 1 - 0.1 * i,

    subShelfGain: 11 * subWeight,
    subDepthGain: 7 * i * depth,
    bassShelfGain: 6 * i * (0.4 + 0.6 * i),
    punchGain: 8 * punchWeight,
    punchQ: 0.6 + 1.7 * tight,
    upperBassGain: 4.5 * i * (0.35 + 0.65 * i),
    warmthGain: 5.5 * warmthWeight,
    tightGain: -3.5 * i * tight,

    saturationDrive: 1 + 8 * punchWeight,
    saturationWet: 0.55 * i * (0.5 + 0.5 * punch),
    subHarmonicGain: settings.subHarmonics ? 0.34 * subWeight : 0,
    subHarmonicDrive: 1 + 7 * i,

    lowCompThreshold: -18 - 12 * i,
    lowCompRatio: 1 + 3 * i,
    lowCompMakeup: 1 + 0.12 * i,
    highCompThreshold: -16 - 10 * i,
    highCompRatio: 1 + 2 * i,
    highCompMakeup: 1 + 0.06 * i,
    bassMakeup: 1 + 0.18 * i,

    presenceGain: 2 * i,
    airGain: 1.5 * i,
    mudGain: -2.5 * i,
    vocalDuck: 0.14 * i * i,

    sidechainDepth: settings.sidechain
      ? (clamp01(settings.sidechainAmount / 100) * 0.9) * i
      : 0,
    sidechainThreshold: clamp(settings.sidechainThreshold, -60, -6),
    sidechainAttack: clamp(settings.sidechainAttack, 1, 80) / 1000,
    sidechainRelease: clamp(settings.sidechainRelease, 40, 600) / 1000,

    glueThreshold: -8 + 3 * i,
    glueRatio: 1 + 1.8 * i,
    glueAttack: 0.004,
    glueRelease: 0.18,
    limiterThreshold: -1.2 - 0.6 * i,

    outputGain: 1 + 0.22 * i,
    wetGain: 1,
  };
}

/** Soft tanh saturation curve. drive = 1 is almost clean, higher adds grit. */
export function createSaturationCurve(drive: number): Float32Array<ArrayBuffer> {
  const size = 2048;
  const curve = new Float32Array(size);
  const k = Math.max(0.001, drive);
  const norm = Math.tanh(k) || 1;
  for (let index = 0; index < size; index++) {
    const x = (index / (size - 1)) * 2 - 1;
    curve[index] = Math.tanh(k * x) / norm;
  }
  return curve;
}

/**
 * Full-wave rectifier curve for octave-up sub harmonics. The DC offset it
 * creates is removed by the band-pass filter that follows the shaper.
 */
export function createSubHarmonicCurve(drive: number): Float32Array<ArrayBuffer> {
  const size = 2048;
  const curve = new Float32Array(size);
  const k = Math.max(0.001, drive);
  const norm = Math.tanh(k) || 1;
  for (let index = 0; index < size; index++) {
    const x = (index / (size - 1)) * 2 - 1;
    curve[index] = Math.abs(Math.tanh(k * x)) / norm;
  }
  return curve;
}

export interface BandLevels {
  subDb: number;
  bassDb: number;
  upperBassDb: number;
  warmthDb: number;
  lowMidDb: number;
  midDb: number;
  presenceDb: number;
}

export interface TimeDomainStats {
  rms: number;
  rmsDb: number;
  peak: number;
  peakDb: number;
  clipping: number;
  crestDb: number;
}

const SILENCE_DB = -140;

function bandPower(
  data: ArrayLike<number>,
  sampleRate: number,
  fftSize: number,
  lowHz: number,
  highHz: number,
): number {
  const binHz = sampleRate / fftSize;
  const start = Math.max(1, Math.floor(lowHz / binHz));
  const end = Math.min(data.length - 1, Math.ceil(highHz / binHz));
  if (end < start) return 0;
  let power = 0;
  let count = 0;
  for (let bin = start; bin <= end; bin++) {
    const value = data[bin];
    const db = Number.isFinite(value) ? value : SILENCE_DB;
    power += Math.pow(10, db / 10);
    count++;
  }
  return count ? power / count : 0;
}

const powerToDb = (power: number) =>
  power > 0 ? 10 * Math.log10(power + 1e-12) : SILENCE_DB;

/** Converts an FFT magnitude array (`getFloatFrequencyData`) into band levels. */
export function computeSpectralBands(
  data: ArrayLike<number>,
  sampleRate: number,
  fftSize: number,
): BandLevels {
  const band = (range: readonly [number, number]) =>
    powerToDb(bandPower(data, sampleRate, fftSize, range[0], range[1]));

  return {
    subDb: band(SUB_BAND),
    bassDb: band(BASS_BAND),
    upperBassDb: band(UPPER_BASS_BAND),
    warmthDb: band(WARMTH_BAND),
    lowMidDb: band(LOW_MID_BAND),
    midDb: band(MID_BAND),
    presenceDb: band(PRESENCE_BAND),
  };
}

/** RMS, peak, clipping density and crest factor from a time-domain frame. */
export function analyzeTimeDomain(samples: ArrayLike<number>): TimeDomainStats {
  const length = samples.length;
  if (!length) {
    return { rms: 0, rmsDb: SILENCE_DB, peak: 0, peakDb: SILENCE_DB, clipping: 0, crestDb: 0 };
  }

  let sum = 0;
  let peak = 0;
  let clipped = 0;
  for (let index = 0; index < length; index++) {
    const sample = samples[index];
    const magnitude = Math.abs(sample);
    sum += sample * sample;
    if (magnitude > peak) peak = magnitude;
    if (magnitude >= 0.995) clipped++;
  }

  const rms = Math.sqrt(sum / length);
  const rmsDb = gainToDb(rms);
  const peakDb = gainToDb(peak);
  return {
    rms,
    rmsDb,
    peak,
    peakDb,
    clipping: clipped / length,
    crestDb: Math.max(0, peakDb - rmsDb),
  };
}

export interface BassAnalysis extends BandLevels, TimeDomainStats {
  /** 0-1 excessive sub energy relative to the bass band. */
  subExcess: number;
  /** 0-1 low-mid / upper-bass buildup. */
  buildup: number;
  /** 0-1 how strongly the low end masks the presence range. */
  masking: number;
  /** 0-1 kick onset strength. */
  kick: number;
  /** 0-1 sustained bass energy. */
  bassSustain: number;
  /** 0-1 kick and sustained bass happening together. */
  kickOverlap: number;
  /** 0-1 clipping / hard-limit activity. */
  distortion: number;
}

export interface BassAnalysisInput {
  bands: BandLevels;
  time: TimeDomainStats;
  previousBassDb: number | null;
  sidechainThreshold: number;
}

/**
 * Real-time musical analysis. The output drives only corrective moves
 * (cuts, gentle lifts and sidechain depth), so the original dynamics survive
 * when the material is already balanced.
 */
export function analyzeBassSignal(input: BassAnalysisInput): BassAnalysis {
  const { bands, time } = input;

  const signalGate = clamp01((time.rmsDb + 48) / 24);
  const subExcess =
    clamp01((bands.subDb - bands.bassDb - 2) / 10) *
    clamp01((bands.subDb + 45) / 20);
  const buildup =
    clamp01(((bands.upperBassDb + bands.warmthDb) / 2 - bands.bassDb + 2) / 10) *
    signalGate;
  const masking =
    clamp01((Math.max(bands.subDb, bands.bassDb) - bands.presenceDb - 12) / 18) *
    signalGate;

  const kick =
    input.previousBassDb === null
      ? 0
      : computeKickTrigger(bands.bassDb, input.previousBassDb, input.sidechainThreshold);
  const bassSustain = clamp01((bands.bassDb + 40) / 25);
  const kickOverlap = kick * bassSustain;

  const distortion = clamp01((time.clipping - 0.004) / 0.04);

  return {
    ...bands,
    ...time,
    subExcess,
    buildup,
    masking,
    kick,
    bassSustain,
    kickOverlap,
    distortion,
  };
}

export interface IntelligentAdjustments {
  active: boolean;
  /** dB cut applied with a dynamic peaking EQ around 38 Hz. */
  subCut: number;
  /** dB cut applied with a dynamic peaking EQ around 170 Hz. */
  buildupCut: number;
  /** Extra dB cut on the low-mid/presence masking area. */
  maskingCut: number;
  /** dB lift on vocal presence when the low end is masking it. */
  presenceLift: number;
  saturationScale: number;
  outputScale: number;
  sidechainScale: number;
}

export function neutralIntelligentAdjustments(): IntelligentAdjustments {
  return {
    active: false,
    subCut: 0,
    buildupCut: 0,
    maskingCut: 0,
    presenceLift: 0,
    saturationScale: 1,
    outputScale: 1,
    sidechainScale: 1,
  };
}

/** Corrective moves for Intelligent Bass mode. */
export function computeIntelligentAdjustments(
  settings: BassSettings,
  analysis: BassAnalysis,
): IntelligentAdjustments {
  if (!settings.intelligent || !isBassProcessing(settings)) {
    return neutralIntelligentAdjustments();
  }

  return {
    active: true,
    subCut: -6.5 * analysis.subExcess,
    buildupCut: -5.5 * analysis.buildup,
    maskingCut: -4.5 * analysis.masking,
    presenceLift: 2.5 * analysis.masking,
    saturationScale: 1 - 0.45 * analysis.distortion,
    outputScale: 1 - 0.4 * analysis.distortion,
    sidechainScale: 1 + 0.3 * analysis.kickOverlap,
  };
}

/**
 * Kick onset detector: needs both level above threshold and a fast rise, so a
 * sustained bass note does not constantly trigger the sidechain.
 */
export function computeKickTrigger(
  lowBassDb: number,
  previousLowBassDb: number,
  thresholdDb: number,
): number {
  const level = clamp01((lowBassDb - thresholdDb) / 12);
  const rise = clamp01((lowBassDb - previousLowBassDb) / 4);
  return clamp01(level * (0.35 + 0.65 * rise));
}

/** One-pole envelope follower with independent attack and release times. */
export function computeKickEnvelope(
  current: number,
  target: number,
  deltaSeconds: number,
  attackMs: number,
  releaseMs: number,
): number {
  const attack = Math.max(0.5, attackMs) / 1000;
  const release = Math.max(1, releaseMs) / 1000;
  const time = target > current ? attack : release;
  const coefficient = 1 - Math.exp(-Math.max(0, deltaSeconds) / time);
  return current + (target - current) * clamp01(coefficient);
}

/** Gain needed to make the dry path as loud as the processed path. */
export function loudnessMatchGain(wetRmsDb: number, dryRmsDb: number): number {
  if (wetRmsDb <= -70 || dryRmsDb <= -70) return 1;
  return clamp(dbToGain(wetRmsDb - dryRmsDb), 0.35, 2.2);
}

export function smooth(current: number, target: number, coefficient: number): number {
  return current + (target - current) * clamp01(coefficient);
}
