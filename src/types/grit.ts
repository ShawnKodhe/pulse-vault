export type GritPresetId =
  | 'analog-warmth'
  | 'industrial-grit'
  | 'dirty-bass'
  | 'tape-degradation'
  | 'fuzz-texture'
  | 'cinematic-dark'
  | '808-crunch'
  | 'controlled-lofi';

/** Shape of the main midrange distortion transfer curve. */
export type GritCurveMode = 'soft' | 'hard' | 'asymmetric' | 'diode' | 'fold';

/** Analog saturation flavour. */
export type GritSaturationType = 'tape' | 'tube';

export interface GritSettings {
  /** Independent master switch for the GRIT engine. */
  enabled: boolean;
  /** Last applied factory preset, a saved user preset id, or custom. */
  preset: GritPresetId | 'custom' | string;

  /** 0-100 master amount of harmonic excitation across the engine. */
  grit: number;
  /** 0-100 midrange distortion drive. */
  distortion: number;
  /** 0-100 analog saturation amount (tape / tube). */
  saturation: number;
  /** 0-100 low-frequency saturation drive. */
  bassDrive: number;
  /** 0-100 texture / roughness / noise / lo-fi amount. */
  texture: number;
  /** 0-100 hard clipping and bit-crush character. */
  crunch: number;
  /** 0-100 tone tilt. 50 is neutral, lower is dark, higher is bright. */
  tone: number;
  /** 0-100 dry/wet blend. */
  mix: number;
  /** Output trim in dB, -12 to +6. */
  output: number;

  /** Transfer curve used by the distortion stage. */
  curve: GritCurveMode;
  /** Voicing of the analog saturation stage. */
  saturationType: GritSaturationType;
  /** Adds subtle band-limited noise coloration. */
  textureNoise: boolean;
  /** Enables the lo-fi bandwidth limitation in the texture stage. */
  lofi: boolean;
  /** Oversampling used by the nonlinear stages. */
  oversample: 2 | 4;

  /** A/B compare: routes the unprocessed signal with loudness matching. */
  bypass: boolean;
  /** Match the perceived loudness of the bypassed signal to the processed one. */
  loudnessMatch: boolean;
}

export interface GritPresetDefinition {
  id: GritPresetId;
  name: string;
  description: string;
  settings: Omit<GritSettings, 'enabled' | 'preset' | 'bypass' | 'loudnessMatch'>;
}

/** A user-saved snapshot of the GRIT tone controls. */
export interface GritCustomPreset {
  id: string;
  name: string;
  createdAt: number;
  settings: Omit<GritSettings, 'enabled' | 'preset' | 'bypass' | 'loudnessMatch'>;
}
