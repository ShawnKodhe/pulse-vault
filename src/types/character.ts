/**
 * Character Morphing Engine types.
 *
 * The morph control is a single 0-100 macro position that continuously
 * interpolates a set of DSP macros (bass weight, grit, saturation, distortion,
 * harmonics, compression, texture, coloration, transient preservation and
 * dry/wet) between five sonic regions.
 */

export type CharacterRegionId = 'pure' | 'warm' | 'analog' | 'grit' | 'raw';

/** The five user-selectable character blends requested by the feature. */
export type CharacterBlendId =
  | 'clean-warmth'
  | 'bass-grit'
  | 'analog-distortion'
  | 'clean-cinematic'
  | 'warm-industrial';

export interface CharacterRegionDefinition {
  id: CharacterRegionId;
  name: string;
  /** Inclusive start percentage of the region. */
  start: number;
  /** Exclusive end percentage of the region (100 for RAW). */
  end: number;
  description: string;
  /** Accent used by the interface for this region. */
  accent: string;
}

export interface CharacterBlendOffsets {
  bass: number;
  grit: number;
  saturation: number;
  distortion: number;
  harmonic: number;
  compression: number;
  texture: number;
  coloration: number;
  transient: number;
  mix: number;
}

export interface CharacterBlendDefinition {
  id: CharacterBlendId;
  name: string;
  description: string;
  offsets: CharacterBlendOffsets;
}

/** Continuous 0-1 (coloration -1..1) DSP macros derived from the morph. */
export interface CharacterMacro {
  bass: number;
  grit: number;
  saturation: number;
  distortion: number;
  harmonic: number;
  compression: number;
  texture: number;
  /** -1 = warm/dark, 0 = neutral, +1 = bright/aggressive. */
  coloration: number;
  /** 1 = fully preserved transients, 0 = heavily compressed. */
  transient: number;
  /** 0 = fully clean, 1 = fully processed. */
  mix: number;
}

export interface CharacterSettings {
  /** Master switch for the morphing stage. */
  enabled: boolean;
  /** 0-100 master morph position. */
  morph: number;
  /** Active character blend. */
  blend: CharacterBlendId;
  /** 0-100 automatic morph rate. */
  speed: number;
  /** 20-900 ms AudioParam transition time. */
  transitionMs: number;
  /** Slow automatic morph around the current position. */
  autoMorph: boolean;
  /** A/B compare against the unprocessed character-engine input. */
  bypass: boolean;
  /** Keep the processed path at the stage-input loudness so morphs and A/B never jump in volume. */
  loudnessMatch: boolean;
  /** Output trim in dB, -12 to +6. */
  output: number;
  /** Saved profile id, a blend id, or 'custom'. */
  profile: string;
}

export interface CharacterCustomProfile {
  id: string;
  name: string;
  createdAt: number;
  settings: Pick<
    CharacterSettings,
    'morph' | 'blend' | 'speed' | 'transitionMs' | 'autoMorph' | 'output'
  >;
}

/** Live readout used by the instrument-style interface. */
export interface CharacterSnapshot {
  /** Effective morph after automatic morphing. */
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
}
