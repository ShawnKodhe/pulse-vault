/**
 * Sonic Balance processing modules.
 *
 * These settings describe real Web Audio stages that sit after the existing
 * bass, GRIT and Character engines. Every value is a plain number so the whole
 * state can be persisted, exported and unit tested without a browser.
 */

export type SpatialPresetId =
  | 'mono'
  | 'narrow'
  | 'natural'
  | 'wide'
  | 'ultra-wide'
  | 'cinematic'
  | 'live';

export interface SpatialSettings {
  enabled: boolean;
  preset: SpatialPresetId | 'custom';
  /** 0-200 % side width. 100 is the untouched stereo image. */
  width: number;
  /** 0-100 short side reflection depth. */
  depth: number;
  /** 0-200 % mid/centre level. 100 neutral. */
  centre: number;
  /** -100 (left) .. +100 (right) output balance. */
  balance: number;
  /** Sums the output to mono for mono-compatibility checks. */
  mono: boolean;
  /** Flips side polarity (useful to audition phase problems). */
  invertSide: boolean;
  /** Output trim in dB. */
  output: number;
  /** A/B compare against the module input. */
  bypass: boolean;
}

export type FrequencyPresetId =
  | 'flat'
  | 'warm'
  | 'clarity'
  | 'bass-focus'
  | 'vocal'
  | 'air'
  | 'telephone'
  | 'smile';

export type FrequencyMode = 'graphic' | 'parametric' | 'dynamic';

export interface FrequencySettings {
  enabled: boolean;
  preset: FrequencyPresetId | 'custom';
  /** Which control bank is audible. All three are real processing paths. */
  mode: FrequencyMode;
  /** Seven graphic bands: 60, 150, 400, 1k, 2.4k, 6k, 12k Hz. In dB. */
  bands: number[];
  /** Low shelf gain in dB. */
  lowShelf: number;
  /** Mid parametric frequency in Hz. */
  midFreq: number;
  /** Mid parametric gain in dB. */
  midGain: number;
  /** Mid parametric Q. */
  midQ: number;
  /** High shelf gain in dB. */
  highShelf: number;
  /** High-pass filter frequency in Hz (20 = transparent). */
  highPass: number;
  /** Low-pass filter frequency in Hz (20000 = transparent). */
  lowPass: number;
  /** Enables the live low-frequency dynamic band. */
  dynamic: boolean;
  /** 0-100 maximum dynamic cut. */
  dynamicAmount: number;
  /** dBFS threshold that starts the dynamic cut. */
  dynamicThreshold: number;
  /** Output trim in dB. */
  output: number;
  /** Saved comparison curve (seven band gains). */
  compareA: number[] | null;
  /** Second saved comparison curve. */
  compareB: number[] | null;
  bypass: boolean;
}

export type AtmosphereMode = 'convolution' | 'algorithmic';
export type AtmosphereType = 'room' | 'hall' | 'plate' | 'chamber' | 'ambient';

export type AtmospherePresetId =
  | 'tight-room'
  | 'studio'
  | 'hall'
  | 'plate'
  | 'chamber'
  | 'ambient-cloud'
  | 'cinematic-space';

export interface AtmosphereSettings {
  enabled: boolean;
  preset: AtmospherePresetId | 'custom';
  mode: AtmosphereMode;
  type: AtmosphereType;
  /** 0-100 room size. */
  size: number;
  /** 0-100 decay length. */
  decay: number;
  /** Pre-delay in milliseconds, 0-200. */
  preDelay: number;
  /** 0-100 high-frequency damping. */
  damping: number;
  /** 0-200 % stereo width of the wet signal. */
  width: number;
  /** 0-100 dry/wet mix. */
  mix: number;
  /** Reduces the reverb under loud dry passages. */
  ducking: boolean;
  /** 0-100 ducking strength. */
  duckAmount: number;
  /** Output trim in dB. */
  output: number;
  bypass: boolean;
}

export type EchoMode = 'stereo' | 'ping-pong' | 'multitap' | 'doubler';
export type EchoDivision =
  | '1/1'
  | '1/2'
  | '1/4'
  | '1/8'
  | '1/16'
  | '1/4D'
  | '1/8D'
  | '1/4T'
  | '1/8T';

export type EchoPresetId =
  | 'slapback'
  | 'ping-pong'
  | 'stereo-quarter'
  | 'dotted-eighth'
  | 'triplet'
  | 'dub'
  | 'doubler';

export interface EchoSettings {
  enabled: boolean;
  preset: EchoPresetId | 'custom';
  mode: EchoMode;
  /** Tempo sync uses the manual BPM because tracks carry no reliable BPM. */
  sync: boolean;
  bpm: number;
  division: EchoDivision;
  /** Free delay time in milliseconds (used when sync is off). */
  timeMs: number;
  /** 0-95 % feedback. */
  feedback: number;
  /** 0-100 damping in the feedback loop. */
  damping: number;
  /** 0-100 low cut in the feedback loop. */
  lowCut: number;
  /** 0-100 dry/wet mix. */
  mix: number;
  /** 0-200 % stereo width of the wet signal. */
  width: number;
  /** Reduces the delay under loud dry passages. */
  ducking: boolean;
  duckAmount: number;
  output: number;
  bypass: boolean;
}

export type VintagePresetId =
  | 'clean-tape'
  | 'warm-tape'
  | 'worn-cassette'
  | 'vinyl-classic'
  | 'dusty-78'
  | 'lofi-radio';

export interface VintageSettings {
  enabled: boolean;
  preset: VintagePresetId | 'custom';
  /** Tape saturation path. */
  tape: boolean;
  /** Vinyl tone/crackle path. */
  vinyl: boolean;
  /** 0-100 tape drive. */
  drive: number;
  /** 0-100 slow wow modulation. */
  wow: number;
  /** 0-100 fast flutter modulation. */
  flutter: number;
  /** 0-100 hiss amount. */
  hiss: number;
  /** 0-100 crackle amount. */
  crackle: number;
  /** Master noise switch. Noise is off by default. */
  noise: boolean;
  /** 0-100 gentle bus compression. */
  compression: number;
  /** 0-100 bandwidth limitation. */
  bandwidth: number;
  /** 0-100 high-frequency softening. */
  softening: number;
  /** 0-100 dry/wet mix. */
  mix: number;
  output: number;
  bypass: boolean;
}

export type LfoWaveform = 'sine' | 'triangle' | 'square' | 'sawtooth' | 'random';
export type MotionDivision = '1/1' | '1/2' | '1/4' | '1/8' | '1/16' | '1/4D' | '1/8T';

export type MotionPresetId =
  | 'subtle-tremolo'
  | 'deep-tremolo'
  | 'wide-pan'
  | 'slow-drift'
  | 'filter-sweep'
  | 'rhythmic-pulse';

export interface MotionSettings {
  enabled: boolean;
  preset: MotionPresetId | 'custom';
  /** 0-100 tremolo amount. */
  tremolo: number;
  /** 0-100 auto-pan amount. */
  autoPan: number;
  /** 0-100 filter modulation amount. */
  filterMod: number;
  /** Free-running LFO rate in Hz (0.05-20). */
  rate: number;
  /** Tempo sync uses the manual BPM. */
  sync: boolean;
  bpm: number;
  division: MotionDivision;
  waveform: LfoWaveform;
  /** 0-100 master depth. */
  depth: number;
  /** Filter centre frequency in Hz. */
  filterFreq: number;
  /** Filter resonance. */
  filterQ: number;
  /** 0-100 dry/wet mix. */
  mix: number;
  output: number;
  bypass: boolean;
}

export interface MasterSettings {
  /** Master output trim in dB, -24..+12. */
  output: number;
  /** Peak limiter stage. */
  limiter: boolean;
  /** Ceiling in dBFS, -6..0. */
  ceiling: number;
  /** Gently pulls the output down when peaks approach the ceiling. */
  autoGain: boolean;
  /** Target peak used by auto gain, in dBFS. */
  targetPeak: number;
  /** Globally bypasses every Sonic Balance processor, including the older engines. */
  globalBypass: boolean;
}

export interface EffectsSettings {
  spatial: SpatialSettings;
  frequency: FrequencySettings;
  atmosphere: AtmosphereSettings;
  echo: EchoSettings;
  vintage: VintageSettings;
  motion: MotionSettings;
  master: MasterSettings;
}

export type EffectKey = 'spatial' | 'frequency' | 'atmosphere' | 'echo' | 'vintage' | 'motion';

export interface SpatialSnapshot {
  correlation: number;
  monoCompatible: boolean;
  widthPct: number;
  peakDb: number;
  active: boolean;
}

export interface FrequencySnapshot {
  lowDb: number;
  midDb: number;
  highDb: number;
  dynamicCutDb: number;
  active: boolean;
}

export interface AtmosphereSnapshot {
  wetDb: number;
  duckDb: number;
  active: boolean;
}

export interface EchoSnapshot {
  delayMs: number;
  feedbackPct: number;
  wetDb: number;
  active: boolean;
}

export interface VintageSnapshot {
  wowHz: number;
  flutterHz: number;
  noise: boolean;
  active: boolean;
}

export interface MotionSnapshot {
  rateHz: number;
  waveform: LfoWaveform;
  active: boolean;
}

export interface MasterSnapshot {
  peakDb: number;
  rmsDb: number;
  clipping: boolean;
  gainReductionDb: number;
  outputDb: number;
  globalBypass: boolean;
}

export interface SoundDnaReal {
  peakDb: number;
  rmsDb: number;
  crestDb: number;
  lowPct: number;
  midPct: number;
  highPct: number;
  stereoCorrelation: number;
  dynamicRangeDb: number;
}

export interface SoundDnaInferred {
  character: string;
  genre: string;
  energy: string;
  notes: string[];
}

export interface DnaRecommendation {
  id: string;
  label: string;
  reason: string;
  module: EffectKey | 'master';
  patch: Record<string, number | string | boolean>;
}

export interface SoundDnaSnapshot {
  real: SoundDnaReal;
  inferred: SoundDnaInferred;
  recommendations: DnaRecommendation[];
  capturedAt: number;
  source: 'live' | 'idle';
}

export interface EffectsSnapshots {
  spatial: SpatialSnapshot;
  frequency: FrequencySnapshot;
  atmosphere: AtmosphereSnapshot;
  echo: EchoSnapshot;
  vintage: VintageSnapshot;
  motion: MotionSnapshot;
  master: MasterSnapshot;
  dna: SoundDnaSnapshot;
}

export interface ReactorAnalysers {
  input: AnalyserNode | null;
  output: AnalyserNode | null;
  left: AnalyserNode | null;
  right: AnalyserNode | null;
}
