import type {
  CharacterBlendDefinition,
  CharacterBlendId,
  CharacterCustomProfile,
  CharacterMacro,
  CharacterRegionDefinition,
  CharacterRegionId,
  CharacterSettings,
} from '../types/character';

/**
 * Pure DSP helpers for the CHARACTER MORPHING engine.
 *
 * The whole mapping is side-effect free so it can be unit tested without a
 * browser AudioContext. The engine turns these numbers into native Web Audio
 * nodes (plus an optional AudioWorklet saturator).
 *
 * Design notes
 * ------------
 * - The five regions are *labels*, not presets. The sound is interpolated
 *   between anchor profiles placed at the centre of each region, so crossing a
 *   boundary never switches anything.
 * - Every macro has its own response exponent, which is what makes the morph
 *   feel musical instead of a linear "turn everything up" slider. Distortion,
 *   for example, stays restrained through PURE/WARM and accelerates through
 *   GRIT/RAW.
 * - `smoothstep` is applied inside each segment so the value and its slope are
 *   continuous at every anchor.
 */

export const CHARACTER_LOW_SPLIT_HZ = 180;
export const CHARACTER_HIGH_SPLIT_HZ = 5200;
export const CHARACTER_CURVE_SIZE = 4096;

export const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

export const clamp01 = (value: number) => clamp(value, 0, 1);

/** Finite, in-range master morph value. Corrupt persisted state cannot poison the graph. */
export const normalizeMorph = (morph: number) =>
  clamp(Number.isFinite(morph) ? morph : 0, 0, 100);

export const smoothstep = (t: number) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};

export const dbToGain = (db: number) => Math.pow(10, db / 20);

export const gainToDb = (gain: number) =>
  gain > 0 ? 20 * Math.log10(gain) : -140;

export const CHARACTER_REGIONS: CharacterRegionDefinition[] = [
  {
    id: 'pure',
    name: 'PURE',
    start: 0,
    end: 20,
    description: 'Clean original audio. Minimal processing, original dynamics preserved.',
    accent: '#67e8f9',
  },
  {
    id: 'warm',
    name: 'WARM',
    start: 20,
    end: 40,
    description: 'Gentle analog saturation, fuller bass and a softened top end.',
    accent: '#fbbf24',
  },
  {
    id: 'analog',
    name: 'ANALOG',
    start: 40,
    end: 60,
    description: 'Tape-inspired harmonic colour with controlled compression.',
    accent: '#fb923c',
  },
  {
    id: 'grit',
    name: 'GRIT',
    start: 60,
    end: 80,
    description: 'Bass drive, midrange texture and controlled transient aggression.',
    accent: '#f87171',
  },
  {
    id: 'raw',
    name: 'RAW',
    start: 80,
    end: 100,
    description: 'Aggressive harmonics and saturation with preserved definition.',
    accent: '#e879f9',
  },
];

export const CHARACTER_REGION_MAP: Record<CharacterRegionId, CharacterRegionDefinition> =
  CHARACTER_REGIONS.reduce((map, region) => {
    map[region.id] = region;
    return map;
  }, {} as Record<CharacterRegionId, CharacterRegionDefinition>);

export const CHARACTER_BLENDS: CharacterBlendDefinition[] = [
  {
    id: 'clean-warmth',
    name: 'Clean + Warmth',
    description: 'Keeps the low end clean while adding analog harmonic glow.',
    offsets: {
      bass: 0.14,
      grit: -0.08,
      saturation: 0.08,
      distortion: -0.05,
      harmonic: 0.04,
      compression: 0.02,
      texture: -0.06,
      coloration: -0.16,
      transient: 0.05,
      mix: -0.04,
    },
  },
  {
    id: 'bass-grit',
    name: 'Bass + Grit',
    description: 'Pushes low-frequency drive and hard midrange edge together.',
    offsets: {
      bass: 0.18,
      grit: 0.14,
      saturation: 0.02,
      distortion: 0.06,
      harmonic: 0.03,
      compression: 0.04,
      texture: 0.06,
      coloration: 0.03,
      transient: -0.04,
      mix: 0.02,
    },
  },
  {
    id: 'analog-distortion',
    name: 'Analog + Distortion',
    description: 'Tape saturation feeding a focused distortion stage.',
    offsets: {
      bass: 0.02,
      grit: 0.08,
      saturation: 0.12,
      distortion: 0.18,
      harmonic: 0.1,
      compression: 0.06,
      texture: 0.04,
      coloration: 0.02,
      transient: -0.06,
      mix: 0.02,
    },
  },
  {
    id: 'clean-cinematic',
    name: 'Clean + Cinematic',
    description: 'Deep, compressed low end with an open, unhurried top.',
    offsets: {
      bass: 0.16,
      grit: -0.12,
      saturation: 0.04,
      distortion: -0.08,
      harmonic: 0.02,
      compression: 0.14,
      texture: -0.12,
      coloration: -0.2,
      transient: 0.1,
      mix: -0.06,
    },
  },
  {
    id: 'warm-industrial',
    name: 'Warm + Industrial',
    description: 'Warm saturation with metallic texture and machine-like grit.',
    offsets: {
      bass: 0.04,
      grit: 0.18,
      saturation: 0.06,
      distortion: 0.12,
      harmonic: 0.08,
      compression: 0.08,
      texture: 0.22,
      coloration: 0.1,
      transient: -0.08,
      mix: 0.02,
    },
  },
];

export const CHARACTER_BLEND_MAP: Record<CharacterBlendId, CharacterBlendDefinition> =
  CHARACTER_BLENDS.reduce((map, blend) => {
    map[blend.id] = blend;
    return map;
  }, {} as Record<CharacterBlendId, CharacterBlendDefinition>);

export const DEFAULT_CHARACTER_SETTINGS: CharacterSettings = {
  enabled: true,
  morph: 0,
  blend: 'clean-warmth',
  speed: 24,
  transitionMs: 180,
  autoMorph: false,
  bypass: false,
  loudnessMatch: true,
  output: 0,
  profile: 'custom',
};

const EMPTY_MACRO: CharacterMacro = {
  bass: 0,
  grit: 0,
  saturation: 0,
  distortion: 0,
  harmonic: 0,
  compression: 0,
  texture: 0,
  coloration: 0,
  transient: 1,
  mix: 0,
};

/**
 * Anchor profiles. Positions sit at the centre of each region (10/30/50/70/90)
 * with clean endpoints, so region boundaries fall exactly halfway between two
 * characters. The value curve is therefore always blending, never switching.
 */
interface MorphAnchor {
  at: number;
  macro: CharacterMacro;
}

const MORPH_ANCHORS: MorphAnchor[] = [
  { at: 0, macro: { ...EMPTY_MACRO } },
  {
    at: 10,
    macro: {
      bass: 0.08,
      grit: 0.02,
      saturation: 0.06,
      distortion: 0,
      harmonic: 0.02,
      compression: 0.05,
      texture: 0,
      coloration: -0.05,
      transient: 1,
      mix: 0.08,
    },
  },
  {
    at: 30,
    macro: {
      bass: 0.34,
      grit: 0.12,
      saturation: 0.36,
      distortion: 0.02,
      harmonic: 0.14,
      compression: 0.22,
      texture: 0.05,
      coloration: -0.45,
      transient: 0.96,
      mix: 0.6,
    },
  },
  {
    at: 50,
    macro: {
      bass: 0.52,
      grit: 0.34,
      saturation: 0.62,
      distortion: 0.14,
      harmonic: 0.31,
      compression: 0.44,
      texture: 0.15,
      coloration: -0.24,
      transient: 0.86,
      mix: 0.8,
    },
  },
  {
    at: 70,
    macro: {
      bass: 0.64,
      grit: 0.66,
      saturation: 0.74,
      distortion: 0.46,
      harmonic: 0.54,
      compression: 0.6,
      texture: 0.4,
      coloration: 0.06,
      transient: 0.7,
      mix: 0.92,
    },
  },
  {
    at: 90,
    macro: {
      bass: 0.74,
      grit: 0.94,
      saturation: 0.86,
      distortion: 0.8,
      harmonic: 0.76,
      compression: 0.76,
      texture: 0.62,
      coloration: 0.26,
      transient: 0.55,
      mix: 1,
    },
  },
  {
    at: 100,
    macro: {
      bass: 0.8,
      grit: 1,
      saturation: 0.9,
      distortion: 0.88,
      harmonic: 0.82,
      compression: 0.8,
      texture: 0.68,
      coloration: 0.32,
      transient: 0.5,
      mix: 1,
    },
  },
];

/**
 * Per-parameter response curves. Applied to the local segment progress before
 * interpolation. Saturation opens early, distortion and texture arrive later,
 * and the dry/wet blend opens slightly ahead of the drive stages so the morph
 * never sounds like an on/off switch.
 */
const MACRO_RESPONSE: Record<keyof CharacterMacro, number> = {
  bass: 0.9,
  grit: 1.15,
  saturation: 0.8,
  distortion: 1.5,
  harmonic: 1.25,
  compression: 1.05,
  texture: 1.45,
  coloration: 1.1,
  transient: 0.9,
  mix: 0.7,
};

export function regionForMorph(morph: number): CharacterRegionId {
  const value = normalizeMorph(morph);
  if (value < 20) return 'pure';
  if (value < 40) return 'warm';
  if (value < 60) return 'analog';
  if (value < 80) return 'grit';
  return 'raw';
}

export function regionDefinition(id: CharacterRegionId): CharacterRegionDefinition {
  return CHARACTER_REGION_MAP[id] ?? CHARACTER_REGION_MAP.pure;
}

export function regionName(id: CharacterRegionId): string {
  return regionDefinition(id).name;
}

/** Raw, unblended interpolation of the master morph position. */
export function interpolateCharacter(morph: number): CharacterMacro {
  const value = normalizeMorph(morph);

  let lower = MORPH_ANCHORS[0];
  let upper = MORPH_ANCHORS[MORPH_ANCHORS.length - 1];

  for (let index = 0; index < MORPH_ANCHORS.length - 1; index++) {
    const a = MORPH_ANCHORS[index];
    const b = MORPH_ANCHORS[index + 1];
    if (value >= a.at && value <= b.at) {
      lower = a;
      upper = b;
      break;
    }
  }

  const span = Math.max(1e-6, upper.at - lower.at);
  const local = smoothstep((value - lower.at) / span);
  const result = { ...EMPTY_MACRO };

  (Object.keys(MACRO_RESPONSE) as Array<keyof CharacterMacro>).forEach((key) => {
    const exponent = MACRO_RESPONSE[key];
    const eased = Math.pow(local, exponent);
    const a = lower.macro[key];
    const b = upper.macro[key];
    const blended = a + (b - a) * eased;
    result[key] = key === 'coloration'
      ? clamp(blended, -1, 1)
      : key === 'transient'
        ? clamp01(blended)
        : key === 'mix'
          ? clamp01(blended)
          : clamp01(blended);
  });

  return result;
}

export function isCharacterBlendId(id: string): id is CharacterBlendId {
  return Object.prototype.hasOwnProperty.call(CHARACTER_BLEND_MAP, id);
}

export function blendDefinition(id: CharacterBlendId): CharacterBlendDefinition {
  return CHARACTER_BLEND_MAP[id] ?? CHARACTER_BLEND_MAP['clean-warmth'];
}

/**
 * Blend offsets describe how a character personality differs from the neutral
 * master curve. They fade in across the PURE region, so morph 0 is the exact
 * original signal for every blend instead of inheriting an offset.
 */
export function blendIntensity(morph: number): number {
  return smoothstep(clamp01(normalizeMorph(morph) / 20));
}

/** Applies the selected character blend on top of the interpolated macro. */
export function applyCharacterBlend(
  macro: CharacterMacro,
  blend: CharacterBlendId,
  weight = 1,
): CharacterMacro {
  const offsets = blendDefinition(blend).offsets;
  const amount = clamp01(weight);
  const result = { ...macro };

  (Object.keys(offsets) as Array<keyof CharacterMacro>).forEach((key) => {
    const next = macro[key] + offsets[key] * amount;
    result[key] = key === 'coloration' ? clamp(next, -1, 1) : clamp01(next);
  });

  return result;
}

/** Final macro for a morph position plus blend. */
export function characterMacro(
  settings: Pick<CharacterSettings, 'morph' | 'blend'>,
): CharacterMacro {
  return applyCharacterBlend(
    interpolateCharacter(settings.morph),
    settings.blend,
    blendIntensity(settings.morph),
  );
}

export interface CharacterDisplay {
  morph: number;
  region: CharacterRegionId;
  regionName: string;
  regionDescription: string;
  accent: string;
  bass: number;
  grit: number;
  saturation: number;
  distortion: number;
  texture: number;
  compression: number;
  transient: number;
  mix: number;
  macro: CharacterMacro;
}

/** Percentages and region labels for the interface. */
export function characterDisplay(
  settings: Pick<CharacterSettings, 'morph' | 'blend'>,
): CharacterDisplay {
  const macro = characterMacro(settings);
  const region = regionForMorph(settings.morph);
  const definition = regionDefinition(region);

  return {
    morph: normalizeMorph(settings.morph),
    region,
    regionName: definition.name,
    regionDescription: definition.description,
    accent: definition.accent,
    bass: Math.round(macro.bass * 100),
    grit: Math.round(macro.grit * 100),
    saturation: Math.round(macro.saturation * 100),
    distortion: Math.round(macro.distortion * 100),
    texture: Math.round(macro.texture * 100),
    compression: Math.round(macro.compression * 100),
    transient: Math.round(macro.transient * 100),
    mix: Math.round(macro.mix * 100),
    macro,
  };
}

export function isCharacterProcessing(settings: CharacterSettings): boolean {
  if (!settings.enabled || settings.bypass) return false;
  const macro = characterMacro(settings);
  return (
    macro.bass + macro.grit + macro.saturation + macro.distortion +
    macro.harmonic + macro.texture + macro.compression > 0.015
  );
}

export interface MorphGraphParams {
  lowSplitHz: number;
  highSplitHz: number;

  lowDrive: number;
  lowCleanGain: number;
  lowWetGain: number;
  lowPostGain: number;
  lowPostLP: number;
  lowBodyDb: number;
  lowCompThreshold: number;
  lowCompRatio: number;
  lowCompAttack: number;
  lowCompRelease: number;
  lowMakeup: number;

  toneLowDb: number;
  toneHighDb: number;
  presenceDb: number;

  satDrive: number;
  satCleanGain: number;
  satWetGain: number;
  satPostGain: number;

  distDrive: number;
  distCleanGain: number;
  distWetGain: number;
  distPostLP: number;
  distPostGain: number;

  harmonicDrive: number;
  harmonicGain: number;
  harmonicPostGain: number;

  midCompThreshold: number;
  midCompRatio: number;
  midCompAttack: number;
  midCompRelease: number;
  midMakeup: number;

  textureDrive: number;
  textureCleanGain: number;
  textureWetGain: number;
  texturePostGain: number;
  texturePostHP: number;
  lofiCutoffHz: number;

  highCompThreshold: number;
  highCompRatio: number;
  highCompAttack: number;
  highCompRelease: number;
  highMakeup: number;

  dryGain: number;
  wetGain: number;
  outputGain: number;
  limiterThreshold: number;
  limiterRelease: number;

  /** 0-1, used by the live analysis to protect transients. */
  transientPreservation: number;
  /** Raw macro values exposed for the worklet and diagnostics. */
  distortionAmount: number;
  saturationAmount: number;
  textureAmount: number;
  processing: boolean;
}

/** Everything neutral: the wet path is effectively the original signal. */
export function neutralMorphParams(): MorphGraphParams {
  return {
    lowSplitHz: CHARACTER_LOW_SPLIT_HZ,
    highSplitHz: CHARACTER_HIGH_SPLIT_HZ,

    lowDrive: 1,
    lowCleanGain: 1,
    lowWetGain: 0,
    lowPostGain: 1,
    lowPostLP: 340,
    lowBodyDb: 0,
    lowCompThreshold: -10,
    lowCompRatio: 1,
    lowCompAttack: 0.008,
    lowCompRelease: 0.16,
    lowMakeup: 1,

    toneLowDb: 0,
    toneHighDb: 0,
    presenceDb: 0,

    satDrive: 1,
    satCleanGain: 1,
    satWetGain: 0,
    satPostGain: 1,

    distDrive: 1,
    distCleanGain: 1,
    distWetGain: 0,
    distPostLP: 16000,
    distPostGain: 1,

    harmonicDrive: 1,
    harmonicGain: 0,
    harmonicPostGain: 1,

    midCompThreshold: -10,
    midCompRatio: 1,
    midCompAttack: 0.02,
    midCompRelease: 0.2,
    midMakeup: 1,

    textureDrive: 1,
    textureCleanGain: 1,
    textureWetGain: 0,
    texturePostGain: 1,
    texturePostHP: 2400,
    lofiCutoffHz: 20000,

    highCompThreshold: -16,
    highCompRatio: 1,
    highCompAttack: 0.006,
    highCompRelease: 0.12,
    highMakeup: 1,

    dryGain: 1,
    wetGain: 0,
    outputGain: 1,
    limiterThreshold: -1.5,
    limiterRelease: 0.08,

    transientPreservation: 1,
    distortionAmount: 0,
    saturationAmount: 0,
    textureAmount: 0,
    processing: false,
  };
}

const driveMakeup = (drive: number, exponent: number) =>
  clamp(0.92 / Math.pow(Math.max(1, drive), exponent), 0.07, 1.4);

/**
 * Maps the morph macro onto the native Web Audio graph.
 *
 * Bass, saturation, distortion and texture each own a stage. Coloration is a
 * tilt around the drive stages, compression follows the macro amount, and the
 * dry/wet blend uses an equal-power curve so a smooth morph does not create a
 * loudness dip in the middle of the travel.
 */
export function computeMorphParams(settings: CharacterSettings): MorphGraphParams {
  if (!isCharacterProcessing(settings)) return neutralMorphParams();

  const macro = characterMacro(settings);
  const { bass, grit, saturation, distortion, harmonic, compression, texture } = macro;
  const tone = macro.coloration;
  const transient = macro.transient;
  const mix = macro.mix;

  const lowDrive = 1 + 13 * Math.pow(bass, 1.15) * (0.45 + 0.55 * grit);
  const satDrive = 1 + 11 * Math.pow(saturation, 1.05) * (0.5 + 0.5 * grit);
  const distDrive = 1 + 16 * Math.pow(distortion, 1.3);
  const textureDrive = 1 + 9 * Math.pow(texture, 1.2);
  const harmonicDrive = 1 + 7 * harmonic;

  const lowWetGain = 0.7 * bass;
  const satWetGain = 0.75 * saturation;
  const distWetGain = 0.75 * distortion;
  const textureWetGain = 0.6 * texture;

  // Equal-power crossfade keeps perceived level stable across the travel.
  const angle = (mix * Math.PI) / 2;

  return {
    lowSplitHz: CHARACTER_LOW_SPLIT_HZ,
    highSplitHz: CHARACTER_HIGH_SPLIT_HZ,

    lowDrive,
    lowCleanGain: 1 - 0.62 * lowWetGain,
    lowWetGain,
    lowPostGain: driveMakeup(lowDrive, 0.5),
    lowPostLP: 300 + 90 * (1 - bass),
    lowBodyDb: 2.4 * bass + 1.4 * Math.max(0, -tone),
    lowCompThreshold: -11 - 15 * bass,
    lowCompRatio: 1.1 + 1.9 * bass,
    lowCompAttack: 0.006 + 0.022 * transient,
    lowCompRelease: 0.12 + 0.1 * bass,
    lowMakeup: 1 + 0.08 * bass,

    toneLowDb: -3.2 * tone,
    toneHighDb: 4.2 * tone,
    presenceDb: 2.1 * Math.max(0, tone),

    satDrive,
    satCleanGain: 1 - 0.55 * satWetGain,
    satWetGain,
    satPostGain: driveMakeup(satDrive, 0.45),

    distDrive,
    distCleanGain: 1 - 0.62 * distWetGain,
    distWetGain,
    distPostLP: 16000 - 5200 * distortion - 2400 * texture,
    distPostGain: driveMakeup(distDrive, 0.4),

    harmonicDrive,
    harmonicGain: 0.36 * harmonic,
    harmonicPostGain: 0.8,

    midCompThreshold: -10 - 14 * compression,
    midCompRatio: 1.1 + 1.9 * compression,
    midCompAttack: 0.008 + 0.032 * transient,
    midCompRelease: 0.14 + 0.1 * compression,
    midMakeup: 0.94,

    textureDrive,
    textureCleanGain: 1 - 0.55 * textureWetGain,
    textureWetGain,
    texturePostGain: driveMakeup(textureDrive, 0.45),
    texturePostHP: 2200 + 1500 * texture,
    lofiCutoffHz: 20000 - 10500 * Math.pow(texture, 1.1),

    highCompThreshold: -18 - 10 * compression,
    highCompRatio: 1.05 + 1.25 * compression,
    highCompAttack: 0.004 + 0.012 * transient,
    highCompRelease: 0.12,
    highMakeup: 0.94,

    dryGain: Math.cos(angle),
    wetGain: Math.sin(angle),
    outputGain: dbToGain(clamp(settings.output, -12, 6)),
    limiterThreshold: -2 - 2.4 * Math.max(distortion, grit),
    limiterRelease: 0.06 + 0.08 * transient,

    transientPreservation: transient,
    distortionAmount: distortion,
    saturationAmount: saturation,
    textureAmount: texture,
    processing: true,
  };
}

/** Tape-flavoured saturation with a gentle third-order shimmer. */
export function createMorphSaturationCurve(
  size = CHARACTER_CURVE_SIZE,
): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(size);
  const k = 2.4;
  const norm = Math.tanh(k) || 1;
  for (let index = 0; index < size; index++) {
    const x = (index / (size - 1)) * 2 - 1;
    const shaped = Math.tanh(k * x) / norm + 0.04 * (4 * x * x * x - 3 * x);
    curve[index] = clamp(shaped, -1, 1);
  }
  return curve;
}

/** Asymmetric analog distortion, musical at low drive and thick at high drive. */
export function createMorphDistortionCurve(
  size = CHARACTER_CURVE_SIZE,
): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(size);
  const k = 3.6;
  const negativeK = 2.1;
  const positiveNorm = Math.tanh(k) || 1;
  const negativeNorm = Math.tanh(negativeK) || 1;
  for (let index = 0; index < size; index++) {
    const x = (index / (size - 1)) * 2 - 1;
    const shaped =
      x >= 0
        ? Math.tanh(k * x) / positiveNorm
        : (Math.tanh(negativeK * x) / negativeNorm) * 0.9;
    curve[index] = clamp(shaped, -1, 1);
  }
  return curve;
}

/** High-frequency roughness with a controlled harmonic edge. */
export function createMorphTextureCurve(
  size = CHARACTER_CURVE_SIZE,
): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(size);
  const k = 4.5;
  const norm = Math.tanh(k) || 1;
  for (let index = 0; index < size; index++) {
    const x = (index / (size - 1)) * 2 - 1;
    const shaped = Math.tanh(k * x) / norm + 0.05 * Math.sin(Math.PI * 4 * x);
    curve[index] = clamp(shaped, -1, 1);
  }
  return curve;
}

/**
 * Soft-knee safety curve after the limiter. Signals below the knee pass
 * untouched; only unexpected peaks are rounded down, so preset changes can
 * never produce hard digital clipping.
 */
export function createMorphSafetyCurve(
  knee = 0.88,
  size = CHARACTER_CURVE_SIZE,
): Float32Array<ArrayBuffer> {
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

export interface SignalStats {
  rms: number;
  rmsDb: number;
  peak: number;
  peakDb: number;
  crestDb: number;
}

/** RMS, peak and crest factor from a time-domain frame. */
export function measureSignal(samples: ArrayLike<number>): SignalStats {
  const length = samples.length;
  if (!length) {
    return { rms: 0, rmsDb: -140, peak: 0, peakDb: -140, crestDb: 0 };
  }

  let sum = 0;
  let peak = 0;
  for (let index = 0; index < length; index++) {
    const sample = samples[index];
    const magnitude = Math.abs(sample);
    sum += sample * sample;
    if (magnitude > peak) peak = magnitude;
  }

  const rms = Math.sqrt(sum / length);
  const rmsDb = gainToDb(rms);
  const peakDb = gainToDb(peak);
  return {
    rms,
    rmsDb,
    peak,
    peakDb,
    crestDb: Math.max(0, peakDb - rmsDb),
  };
}

/**
 * Live transient protector. High-crest material (drums, plucks, vocals) backs
 * the nonlinear wet stages off, while dense material can be driven harder. The
 * amount scales with the morph's own transient-preservation macro, so RAW can
 * be aggressive without destroying punch.
 */
export function computeTransientProtection(input: {
  crestDb: number;
  transient: number;
  distortion: number;
}): number {
  const crest = clamp01((input.crestDb - 7) / 12);
  const weight = clamp01(input.transient);
  const drive = clamp01(input.distortion);
  return clamp01(crest * weight * (0.55 + 0.45 * drive));
}

/** Gain needed to make the bypass path as loud as the processed path. */
export function loudnessMatchGain(wetRmsDb: number, dryRmsDb: number): number {
  if (wetRmsDb <= -70 || dryRmsDb <= -70) return 1;
  return clamp(dbToGain(wetRmsDb - dryRmsDb), 0.35, 2.2);
}

export function smooth(current: number, target: number, coefficient: number): number {
  return current + (target - current) * clamp01(coefficient);
}

export function characterProfileName(
  profile: string,
  custom: CharacterCustomProfile[],
): string {
  if (!profile || profile === 'custom') return 'Custom';
  if (isCharacterBlendId(profile)) return blendDefinition(profile).name;
  return custom.find((item) => item.id === profile)?.name ?? 'Custom';
}

const finiteOr = (value: unknown, fallback: number) => {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : fallback;
};

/**
 * Coerces a possibly stale or corrupt persisted character setting into a valid,
 * finite one. Without this a single NaN in localStorage would poison every
 * AudioParam and silence the stage.
 */
export function sanitizeCharacterSettings(
  input: Partial<CharacterSettings> | null | undefined,
): CharacterSettings {
  const source = input ?? {};
  const defaults = DEFAULT_CHARACTER_SETTINGS;
  return {
    enabled: source.enabled !== false,
    morph: normalizeMorph(finiteOr(source.morph, defaults.morph)),
    blend: typeof source.blend === 'string' && isCharacterBlendId(source.blend)
      ? source.blend
      : defaults.blend,
    speed: clamp(finiteOr(source.speed, defaults.speed), 0, 100),
    transitionMs: clamp(finiteOr(source.transitionMs, defaults.transitionMs), 20, 900),
    autoMorph: source.autoMorph === true,
    bypass: source.bypass === true,
    loudnessMatch: source.loudnessMatch !== false,
    output: clamp(finiteOr(source.output, defaults.output), -12, 6),
    profile: typeof source.profile === 'string' && source.profile ? source.profile : 'custom',
  };
}

/** Default snapshot used before the audio graph exists. */
export function defaultCharacterSnapshot(settings: CharacterSettings): {
  morph: number;
  region: CharacterRegionId;
  regionName: string;
  bass: number;
  grit: number;
  saturation: number;
  distortion: number;
  texture: number;
  compression: number;
  transient: number;
  mix: number;
  peakDb: number;
  rmsDb: number;
  active: boolean;
  autoMorph: boolean;
} {
  const display = characterDisplay(settings);
  return {
    morph: display.morph,
    region: display.region,
    regionName: display.regionName,
    bass: display.bass,
    grit: display.grit,
    saturation: display.saturation,
    distortion: display.distortion,
    texture: display.texture,
    compression: display.compression,
    transient: display.transient,
    mix: display.mix,
    peakDb: -60,
    rmsDb: -60,
    active: false,
    autoMorph: settings.autoMorph,
  };
}
