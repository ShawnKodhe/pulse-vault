import type { BassSettings } from './bass';
import type { GritSettings } from './grit';
import type { CharacterSettings } from './character';
import type { EffectsSettings } from './effects';

/**
 * A Sonic Balance global preset captures the entire signal chain. Factory
 * presets are immutable; user presets are stored separately so updating the
 * factory list can never overwrite someone's saved sound.
 */
export interface GlobalPresetSettings {
  bass: BassSettings;
  grit: GritSettings;
  character: CharacterSettings;
  effects: EffectsSettings;
}

export interface GlobalPreset {
  id: string;
  name: string;
  description: string;
  builtIn: boolean;
  createdAt: number;
  settings: GlobalPresetSettings;
}

export interface GlobalPresetFile {
  format: 'pulsevault-sonic-preset';
  version: 1;
  exportedAt: number;
  presets: GlobalPreset[];
}
