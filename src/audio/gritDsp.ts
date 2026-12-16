import type {
  GritCurveMode,
  GritPresetDefinition,
  GritPresetId,
  GritSaturationType,
  GritSettings,
} from '../types/grit';

/**
 * Pure DSP helpers for the independent GRIT engine.
 *
 * This module owns the parameter mapping, the nonlinear transfer curves and the
 * dynamic-preservation maths. The AudioEngine / gritEngine turn these numbers
 * into native Web Audio nodes, which keeps the whole mapping unit-testable.
 */

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

const clamp01 = (value: number) => clamp(value, 0, 1);

const dbToGain = (db: number) => Math.pow(10, db / 20);

export const GRIT_LOW_SPLIT_HZ = 180;
export const GRIT_HIGH_SPLIT_HZ = 5200;
export const GRIT_LOW_POST_LP_HZ = 320;
export const GRIT_MID_DIST_LP_HZ = 11000;
export const GRIT_HARMONIC_BAND: readonly [number, number] = [700, 3600];
export const GRIT_CURVE_SIZE = 4096;

const preset = (
  id: GritPresetId,
  name: string,
  description: string,
  settings: GritPresetDefinition['settings'],
): GritPresetDefinition => ({ id, name, description, settings });

export const GRIT_PRESETS: GritPresetDefinition[] = [
  preset(
    'analog-warmth',
    'Analog Warmth',
    'Tape-style harmonic bloom with a soft, musical top end.',
    {
      grit: 42,
      distortion: 18,
      saturation: 72,
      bassDrive: 36,
      texture: 18,
      crunch: 10,
      tone: 46,
      mix: 66,
      output: 0,
      curve: 'soft',
      saturationType: 'tape',
      textureNoise: false,
      lofi: false,
      oversample: 4,
    },
  ),
  preset(
    'industrial-grit',
    'Industrial Grit',
    'Hard-edged midrange bite, metallic texture and crushed transients.',
    {
      grit: 82,
      distortion: 74,
      saturation: 48,
      bassDrive: 56,
      texture: 56,
      crunch: 68,
      tone: 58,
      mix: 85,
      output: -1,
      curve: 'hard',
      saturationType: 'tube',
      textureNoise: true,
      lofi: false,
      oversample: 4,
    },
  ),
  preset(
    'dirty-bass',
    'Dirty Bass',
    'Low-end saturation with asymmetric harmonics that stay defined.',
    {
      grit: 76,
      distortion: 38,
      saturation: 55,
      bassDrive: 86,
      texture: 30,
      crunch: 45,
      tone: 38,
      mix: 90,
      output: -1,
      curve: 'asymmetric',
      saturationType: 'tube',
      textureNoise: false,
      lofi: false,
      oversample: 4,
    },
  ),
  preset(
    'tape-degradation',
    'Tape Degradation',
    'Worn tape wow, soft compression and a narrow, dusty bandwidth.',
    {
      grit: 58,
      distortion: 22,
      saturation: 82,
      bassDrive: 42,
      texture: 68,
      crunch: 28,
      tone: 34,
      mix: 80,
      output: 0,
      curve: 'soft',
      saturationType: 'tape',
      textureNoise: true,
      lofi: true,
      oversample: 2,
    },
  ),
  preset(
    'fuzz-texture',
    'Fuzz Texture',
    'Folded fuzz harmonics and a rough, noisy high-frequency layer.',
    {
      grit: 90,
      distortion: 88,
      saturation: 62,
      bassDrive: 48,
      texture: 78,
      crunch: 72,
      tone: 60,
      mix: 88,
      output: -2,
      curve: 'fold',
      saturationType: 'tube',
      textureNoise: true,
      lofi: false,
      oversample: 4,
    },
  ),
  preset(
    'cinematic-dark',
    'Cinematic Dark',
    'Dark tube saturation with controlled harmonics and a deep, slow tone.',
    {
      grit: 64,
      distortion: 30,
      saturation: 68,
      bassDrive: 72,
      texture: 24,
      crunch: 35,
      tone: 24,
      mix: 76,
      output: 0,
      curve: 'soft',
      saturationType: 'tube',
      textureNoise: false,
      lofi: true,
      oversample: 4,
    },
  ),
  preset(
    '808-crunch',
    '808 Crunch',
    'Aggressive low-end drive and hard clipping for modern 808 basses.',
    {
      grit: 84,
      distortion: 42,
      saturation: 70,
      bassDrive: 94,
      texture: 25,
      crunch: 82,
      tone: 42,
      mix: 92,
      output: -2,
      curve: 'hard',
      saturationType: 'tube',
      textureNoise: false,
      lofi: false,
      oversample: 4,
    },
  ),
  preset(
    'controlled-lofi',
    'Controlled Lo-Fi',
    'A polite lo-fi treatment that preserves vocals, punch and dynamics.',
    {
      grit: 46,
      distortion: 28,
      saturation: 44,
      bassDrive: 30,
      texture: 52,
      crunch: 34,
      tone: 36,
      mix: 62,
      output: 0,
      curve: 'asymmetric',
      saturationType: 'tape',
      textureNoise: false,
      lofi: true,
      oversample: 2,
    },
  ),
];

export const GRIT_PRESET_MAP = GRIT_PRESETS.reduce(
  (map, item) => {
    map[item.id] = item;
    return map;
  },
  {} as Record<GritPresetId, GritPresetDefinition>,
);

export const DEFAULT_GRIT_SETTINGS: GritSettings = {
  enabled: false,
  preset: 'analog-warmth',
  bypass: false,
  loudnessMatch: true,
  ...GRIT_PRESET_MAP['analog-warmth'].settings,
};

export function settingsForGritPreset(id: GritPresetId): GritSettings {
  const definition = GRIT_PRESET_MAP[id] ?? GRIT_PRESET_MAP['analog-warmth'];
  return {
    enabled: true,
    preset: definition.id,
    bypass: false,
    loudnessMatch: true,
    ...definition.settings,
  };
}

export function gritPresetName(id: GritSettings['preset']): string {
  if (id === 'custom' || !id) return 'Custom';
  return GRIT_PRESET_MAP[id as GritPresetId]?.name ?? 'Custom';
}

export function isGritPresetId(id: string): id is GritPresetId {
  return Object.prototype.hasOwnProperty.call(GRIT_PRESET_MAP, id);
}

export function isGritProcessing(settings: GritSettings): boolean {
  return (
    settings.enabled &&
    !settings.bypass &&
    settings.mix > 0 &&
    settings.grit + settings.distortion + settings.saturation + settings.bassDrive + settings.texture + settings.crunch > 0
  );
}

export interface GritGraphParams {
  /** AudioParams for the native graph. */
  lowSplitHz: number;
  highSplitHz: number;

  lowCurveAmount: number;
  lowCleanGain: number;
  lowWetGain: number;
  lowWetScale: number;
  lowMakeup: number;
  lowPostLP: number;
  lowCompThreshold: number;
  lowCompRatio: number;
  lowCompAttack: number;
  lowCompRelease: number;

  saturationCurveAmount: number;
  saturationType: GritSaturationType;
  satCleanGain: number;
  satWetGain: number;
  midBodyGain: number;

  distortionCurveAmount: number;
  distortionCurve: GritCurveMode;
  distCleanGain: number;
  distWetGain: number;
  distPostLP: number;

  crunchCurveAmount: number;
  crunchCleanGain: number;
  crunchWetGain: number;
  crunchPostLP: number;

  toneLowDb: number;
  toneHighDb: number;

  midMakeup: number;
  midCompThreshold: number;
  midCompRatio: number;
  midCompAttack: number;
  midCompRelease: number;

  harmonicGain: number;
  harmonicCurveAmount: number;

  textureCurveAmount: number;
  textureCleanGain: number;
  textureWetGain: number;
  texturePostHP: number;
  lofiCutoffHz: number;
  noiseGain: number;
  highBodyGain: number;
  highMakeup: number;
  highCompThreshold: number;
  highCompRatio: number;
  highCompAttack: number;
  highCompRelease: number;

  /** Full-band dry/wet blend after frequency recombination. */
  dryGain: number;
  wetGain: number;
  outputGain: number;
  limiterThreshold: number;
  limiterRelease: number;

  oversample: '2x' | '4x';
  processing: boolean;
}

/** All processes neutral, so the wet path is effectively the original signal. */
export function neutralGritParams(): GritGraphParams {
  return {
    lowSplitHz: GRIT_LOW_SPLIT_HZ,
    highSplitHz: GRIT_HIGH_SPLIT_HZ,

    lowCurveAmount: 0,
    lowCleanGain: 1,
    lowWetGain: 0,
    lowWetScale: 1,
    lowMakeup: 1,
    lowPostLP: GRIT_LOW_POST_LP_HZ,
    lowCompThreshold: -10,
    lowCompRatio: 1.1,
    lowCompAttack: 0.008,
    lowCompRelease: 0.16,

    saturationCurveAmount: 0,
    saturationType: 'tape',
    satCleanGain: 1,
    satWetGain: 0,
    midBodyGain: 1,

    distortionCurveAmount: 0,
    distortionCurve: 'soft',
    distCleanGain: 1,
    distWetGain: 0,
    distPostLP: GRIT_MID_DIST_LP_HZ,

    crunchCurveAmount: 0,
    crunchCleanGain: 1,
    crunchWetGain: 0,
    crunchPostLP: 20000,

    toneLowDb: 0,
    toneHighDb: 0,

    midMakeup: 1,
    midCompThreshold: -4,
    midCompRatio: 1,
    midCompAttack: 0.02,
    midCompRelease: 0.2,

    harmonicGain: 0,
    harmonicCurveAmount: 0,

    textureCurveAmount: 0,
    textureCleanGain: 1,
    textureWetGain: 0,
    texturePostHP: 2600,
    lofiCutoffHz: 20000,
    noiseGain: 0,
    highBodyGain: 1,
    highMakeup: 1,
    highCompThreshold: -4,
    highCompRatio: 1,
    highCompAttack: 0.005,
    highCompRelease: 0.12,

    dryGain: 1,
    wetGain: 0,
    outputGain: 1,
    limiterThreshold: -1.5,
    limiterRelease: 0.08,

    // 4x oversampling is heavy on mobile CPUs (causes crackling/underruns).
    // 2x keeps the harmonics clean while remaining stable on phones.
    oversample: '2x',
    processing: false,
  };
}

/**
 * Maps the nine user controls onto the native-node graph.
 *
 * Grit is a macro that scales the amount of every nonlinear stage. Distortion,
 * saturation, bass drive, texture and crunch each own their stage; tone is a
 * tilt filter around the drive stages; mix is the post-recombination dry/wet
 * blend; output is a dB trim inside the protected wet path.
 */
export function computeGritParams(settings: GritSettings): GritGraphParams {
  if (!isGritProcessing(settings)) return neutralGritParams();

  const g = clamp01(settings.grit / 100);
  const d = clamp01(settings.distortion / 100);
  const s = clamp01(settings.saturation / 100);
  const b = clamp01(settings.bassDrive / 100);
  const tx = clamp01(settings.texture / 100);
  const cr = clamp01(settings.crunch / 100);
  const tone = clamp01(settings.tone / 100);
  const mix = clamp01(settings.mix / 100);
  const outputDb = clamp(settings.output, -12, 6);

  const excitation = 0.4 + 0.6 * g;

  const lowAmount = clamp01(b * excitation);
  const satAmount = clamp01(s * excitation);
  const distAmount = clamp01(d * excitation);
  const crunchAmount = clamp01(cr * (0.45 + 0.55 * g));
  const textureAmount = clamp01(tx * (0.45 + 0.55 * g));
  const gritAmount = clamp01((0.55 * g + 0.25 * s + 0.2 * d) * 0.9);

  // Tilt: 50 is neutral. Darker settings add body and soften the top; brighter
  // settings lean out the low mids and add upper-mid bite before the shapers.
  const tilt = (tone - 0.5) * 2;
  const toneLowDb = -3.5 * tilt;
  const toneHighDb = 4.5 * tilt;

  const lofiCutoff = settings.lofi
    ? 16000 - 11500 * textureAmount
    : 20000;

  return {
    lowSplitHz: GRIT_LOW_SPLIT_HZ,
    highSplitHz: GRIT_HIGH_SPLIT_HZ,

    lowCurveAmount: lowAmount,
    lowCleanGain: 1 - 0.7 * lowAmount,
    lowWetGain: 0.7 * lowAmount,
    lowWetScale: 1,
    lowMakeup: 1 + 0.3 * lowAmount,
    lowPostLP: GRIT_LOW_POST_LP_HZ + 80 * lowAmount,
    lowCompThreshold: -10 - 8 * lowAmount,
    lowCompRatio: 1.1 + 1.9 * lowAmount,
    lowCompAttack: 0.008,
    lowCompRelease: 0.13 + 0.06 * (1 - lowAmount),

    saturationCurveAmount: satAmount,
    saturationType: settings.saturationType,
    satCleanGain: 1 - 0.9 * satAmount,
    satWetGain: 0.9 * satAmount,
    midBodyGain: 0.2 + 0.06 * (1 - distAmount),

    distortionCurveAmount: distAmount,
    distortionCurve: settings.curve,
    distCleanGain: 1 - 0.9 * distAmount,
    distWetGain: 0.9 * distAmount,
    distPostLP: GRIT_MID_DIST_LP_HZ - 2800 * distAmount - 2200 * crunchAmount,

    crunchCurveAmount: crunchAmount,
    crunchCleanGain: 1 - 0.85 * crunchAmount,
    crunchWetGain: 0.85 * crunchAmount,
    crunchPostLP: 18000 - 6500 * crunchAmount - 2500 * distAmount,

    toneLowDb,
    toneHighDb,

    midMakeup: 0.88,
    midCompThreshold: -16 - 6 * distAmount,
    midCompRatio: 1.15 + 1.35 * distAmount,
    midCompAttack: 0.018,
    midCompRelease: 0.18 + 0.1 * (1 - distAmount),

    harmonicGain: 0.34 * gritAmount,
    harmonicCurveAmount: clamp01(0.4 * satAmount + 0.45 * distAmount + 0.35 * gritAmount),

    textureCurveAmount: textureAmount,
    textureCleanGain: 1 - 0.8 * textureAmount,
    textureWetGain: 0.8 * textureAmount,
    texturePostHP: 1900 + 1500 * textureAmount,
    lofiCutoffHz: lofiCutoff,
    noiseGain: settings.textureNoise ? 0.042 * textureAmount : 0,
    highBodyGain: 0.24,
    highMakeup: 0.92,
    highCompThreshold: -20 - 4 * textureAmount,
    highCompRatio: 1.1 + 1.2 * textureAmount,
    highCompAttack: 0.005,
    highCompRelease: 0.12,

    dryGain: 1 - mix,
    wetGain: mix,
    outputGain: dbToGain(outputDb),
    limiterThreshold: -1.2 - 1.6 * clamp01((g + cr) / 2),
    limiterRelease: 0.06 + 0.05 * textureAmount,

    // Clamp to 2x max for mobile stability; 4x is intentionally avoided.
    oversample: settings.oversample === 2 ? '2x' : '2x',
    processing: true,
  };
}

/**
 * Soft-knee output protection. Signals below the knee pass untouched; only
 * unexpected peaks above it are rounded down. This sits after the limiter as a
 * final safety net so a preset swap cannot produce hard digital clipping.
 */
export function createSafetyCurve(knee = 0.86): Float32Array<ArrayBuffer> {
  const size = GRIT_CURVE_SIZE;
  const curve = new Float32Array(size);
  const limit = clamp(knee, 0.5, 0.98);
  const room = 1 - limit;
  for (let index = 0; index < size; index++) {
    const x = (index / (size - 1)) * 2 - 1;
    const magnitude = Math.abs(x);
    if (magnitude <= limit) {
      curve[index] = x;
    } else {
      const sign = x < 0 ? -1 : 1;
      curve[index] = sign * (limit + room * Math.tanh((magnitude - limit) / room));
    }
  }
  return curve;
}

export function createDistortionCurve(
  mode: GritCurveMode,
  amount: number,
  size = GRIT_CURVE_SIZE,
): Float32Array<ArrayBuffer> {
  const t = clamp01(amount);
  const curve = new Float32Array(size);
  const k = 0.05 + 11 * t;

  for (let index = 0; index < size; index++) {
    const x = (index / (size - 1)) * 2 - 1;
    let shaped: number;

    switch (mode) {
      case 'hard':
        shaped = clamp(k * x, -1, 1);
        break;
      case 'asymmetric': {
        const negativeK = 0.55 * k;
        shaped =
          x >= 0
            ? Math.tanh(k * x) / Math.tanh(k)
            : (Math.tanh(negativeK * x) / Math.tanh(negativeK)) * 0.88;
        break;
      }
      case 'diode': {
        const positive = 1 - Math.exp(-k * Math.max(0, x));
        const negative = -(1 - Math.exp(-0.62 * k * Math.max(0, -x))) * 0.9;
        const norm = 1 - Math.exp(-k);
        shaped = x >= 0 ? positive / norm : (negative / norm) * 0.9;
        break;
      }
      case 'fold': {
        const foldedInput = clamp(x * (1 + 3 * t), -1, 1);
        shaped = Math.sin(foldedInput * (1 + 2 * t) * Math.PI * 0.5);
        break;
      }
      case 'soft':
      default:
        shaped = Math.tanh(k * x) / Math.tanh(k);
        break;
    }

    curve[index] = clamp((1 - t) * x + t * shaped, -1, 1);
  }

  return curve;
}

export function createSaturationCurve(
  type: GritSaturationType,
  amount: number,
  size = GRIT_CURVE_SIZE,
): Float32Array<ArrayBuffer> {
  const t = clamp01(amount);
  const curve = new Float32Array(size);
  const k = 1 + 9 * t;

  for (let index = 0; index < size; index++) {
    const x = (index / (size - 1)) * 2 - 1;
    let shaped: number;

    if (type === 'tube') {
      const negativeK = 0.62 * k;
      const positiveNorm = 1 - Math.exp(-k);
      const negativeNorm = 1 - Math.exp(-negativeK);
      shaped =
        x >= 0
          ? (1 - Math.exp(-k * x)) / positiveNorm
          : -(1 - Math.exp(negativeK * x)) / negativeNorm;
    } else {
      shaped = Math.tanh(k * x) / Math.tanh(k);
      // A small third-order term adds the gentle harmonic shimmer of tape.
      shaped += 0.035 * t * (4 * x * x * x - 3 * x);
    }

    curve[index] = clamp((1 - 0.72 * t) * x + 0.72 * t * shaped, -1, 1);
  }

  return curve;
}

/**
 * Hard-clip plus bit-depth reduction. Quantisation is intentional here: it is
 * the lo-fi "crunch" character, band-limited afterwards to tame aliasing.
 */
export function createCrunchCurve(amount: number, size = GRIT_CURVE_SIZE): Float32Array<ArrayBuffer> {
  const t = clamp01(amount);
  const steps = 2 + Math.round((1 - t) * 62);
  const curve = new Float32Array(size);

  for (let index = 0; index < size; index++) {
    const x = (index / (size - 1)) * 2 - 1;
    const quantised = Math.round(x * steps) / steps;
    const clipped = clamp(x * (1 + 5 * t), -1, 1);
    const shaped = clamp(quantised * (1 + 2 * t) + clipped * 0.25 * t, -1, 1);
    curve[index] = clamp((1 - t) * x + t * shaped, -1, 1);
  }

  return curve;
}

/** High-harmonic transfer for the texture / roughness stage. */
export function createTextureCurve(amount: number, size = GRIT_CURVE_SIZE): Float32Array<ArrayBuffer> {
  const t = clamp01(amount);
  const k = 1 + 13 * t;
  const curve = new Float32Array(size);

  for (let index = 0; index < size; index++) {
    const x = (index / (size - 1)) * 2 - 1;
    const shaped =
      Math.tanh(k * x) / Math.tanh(k) + 0.06 * t * Math.sin(Math.PI * 6 * x);
    curve[index] = clamp((1 - t) * x + t * shaped, -1, 1);
  }

  return curve;
}

/** Numeric slope of a transfer curve through its centre point. */
export function curveSlope(curve: ArrayLike<number>): number {
  const size = curve.length;
  if (size < 3) return 1;
  const middle = Math.floor(size / 2);
  const step = 2 / (size - 1);
  const slope = (curve[middle + 1] - curve[middle - 1]) / (2 * step);
  return Number.isFinite(slope) && Math.abs(slope) > 1e-4 ? slope : 1;
}

/**
 * Gain that makes a normalised shaper unity at small signal levels. Prevents a
 * hot drive setting from also acting as a huge volume boost.
 */
export function curveMakeupGain(curve: ArrayLike<number>): number {
  return clamp(1 / curveSlope(curve), 0.02, 4);
}

export interface GritDynamicsInput {
  lowRmsDb: number;
  inputRmsDb: number;
  lowAmount: number;
  midRmsDb?: number;
}

export interface GritDynamics {
  /** Multiplies the low saturation wet gain. */
  lowWetScale: number;
  /** Adjusts the low-band compressor threshold. */
  lowCompThreshold: number;
  /** Adjusts the low-band compressor ratio. */
  lowCompRatio: number;
  /** Multiplies the mid distortion wet gain to protect vocals. */
  midWetScale: number;
}

export const neutralGritDynamics = (): GritDynamics => ({
  lowWetScale: 1,
  lowCompThreshold: -10,
  lowCompRatio: 1.1,
  midWetScale: 1,
});

/**
 * Real-time multiband preservation. Only corrective moves are made: when the
 * low band dominates the input the saturation wet gain is reduced and the
 * low-band compressor tightens, while the mid band backs off distortion just
 * enough to protect vocal intelligibility. Balanced material is untouched.
 */
export function computeGritDynamics(input: GritDynamicsInput): GritDynamics {
  const lowAmount = clamp01(input.lowAmount);
  const lowExcess = clamp01((input.lowRmsDb - input.inputRmsDb - 4) / 12) * lowAmount;
  const midMasking =
    lowAmount > 0 && typeof input.midRmsDb === 'number'
      ? clamp01((input.midRmsDb - input.lowRmsDb + 6) / 18) * 0.3 * lowAmount
      : 0;

  return {
    lowWetScale: 1 - 0.42 * lowExcess,
    lowCompThreshold: -10 - 8 * lowAmount - 8 * lowExcess,
    lowCompRatio: 1.1 + 1.9 * lowAmount + 1.8 * lowExcess,
    midWetScale: 1 - 0.16 * midMasking,
  };
}

/** Gain needed to make the bypass path as loud as the processed path. */
export function gritLoudnessMatchGain(wetRmsDb: number, dryRmsDb: number): number {
  if (wetRmsDb <= -70 || dryRmsDb <= -70) return 1;
  return clamp(dbToGain(wetRmsDb - dryRmsDb), 0.35, 2.2);
}

export function smoothGrit(current: number, target: number, coefficient: number): number {
  return current + (target - current) * clamp01(coefficient);
}
