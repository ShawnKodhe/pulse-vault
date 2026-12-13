export type BassPresetId =
  | 'deep-subwoofer'
  | 'clean-studio'
  | 'punchy-hiphop'
  | 'afrobeat'
  | 'amapiano'
  | 'edm'
  | 'cinematic'
  | 'balanced';

export interface BassSettings {
  /** Master switch for the whole bass engine. */
  enabled: boolean;
  /** Last applied preset, or custom once any tone control is moved. */
  preset: BassPresetId | 'custom';

  /** 0-100 overall amount of enhancement. */
  intensity: number;
  /** 0-100 sub-bass weight (20-60 Hz). */
  depth: number;
  /** 0-100 kick/transient emphasis (60-120 Hz). */
  punch: number;
  /** 0-100 low-mid warmth (150-350 Hz). */
  warmth: number;
  /** 0-100 control/definition, tightens punch and reduces bloated low-mids. */
  tightness: number;

  /** Automatic analysis that controls excessive sub/buildup and masking. */
  intelligent: boolean;
  /** Frequency-dependent kick-to-bass sidechain. */
  sidechain: boolean;
  sidechainAttack: number; // ms, 1-80
  sidechainRelease: number; // ms, 40-600
  sidechainThreshold: number; // dBFS, -60 to -6
  sidechainAmount: number; // 0-100 reduction

  /** Adds octave-up sub harmonics so deep bass survives small speakers. */
  subHarmonics: boolean;

  /** A/B compare: routes the unprocessed signal with loudness matching. */
  bypass: boolean;
  /** Match the perceived loudness of the bypassed signal to the processed one. */
  loudnessMatch: boolean;
}

export interface BassPresetDefinition {
  id: BassPresetId;
  name: string;
  description: string;
  settings: Omit<BassSettings, 'enabled' | 'preset' | 'bypass' | 'loudnessMatch'>;
}
