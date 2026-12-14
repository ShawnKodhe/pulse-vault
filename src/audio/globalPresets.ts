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
  sanitizeEffects,
  sanitizeFrequency,
} from './effectsDsp.ts';
import { DEFAULT_BASS_SETTINGS, settingsForPreset } from './bassDsp.ts';
import { DEFAULT_GRIT_SETTINGS, settingsForGritPreset } from './gritDsp.ts';
import { DEFAULT_CHARACTER_SETTINGS, sanitizeCharacterSettings } from './characterDsp.ts';
import type { BassPresetId, BassSettings } from '../types/bass';
import type { GritPresetId, GritSettings } from '../types/grit';
import type { CharacterSettings } from '../types/character';
import type {
  AtmospherePresetId,
  AtmosphereSettings,
  EchoPresetId,
  EchoSettings,
  EffectsSettings,
  FrequencyPresetId,
  FrequencySettings,
  MotionPresetId,
  MotionSettings,
  SpatialPresetId,
  SpatialSettings,
  VintagePresetId,
  VintageSettings,
} from '../types/effects';
import type { GlobalPreset, GlobalPresetFile, GlobalPresetSettings } from '../types/presets';

/**
 * Global Sonic Balance presets.
 *
 * Built-in presets are derived from the immutable factory definitions every
 * time the module loads. User presets live in a separate store list, so a
 * future update to the factory list can never overwrite a user's saved sound.
 */

function spatialPreset(id: SpatialPresetId): SpatialSettings {
  const preset = SPATIAL_PRESETS.find((item) => item.id === id);
  return {
    ...DEFAULT_SPATIAL_SETTINGS,
    enabled: true,
    preset: id,
    bypass: false,
    ...(preset?.settings ?? {}),
  };
}

function frequencyPreset(id: FrequencyPresetId): FrequencySettings {
  const preset = FREQUENCY_PRESETS.find((item) => item.id === id);
  return sanitizeFrequency({
    ...DEFAULT_FREQUENCY_SETTINGS,
    enabled: id !== 'flat',
    preset: id,
    bypass: false,
    ...(preset?.settings ?? {}),
  });
}

function atmospherePreset(id: AtmospherePresetId): AtmosphereSettings {
  const preset = ATMOSPHERE_PRESETS.find((item) => item.id === id);
  return {
    ...DEFAULT_ATMOSPHERE_SETTINGS,
    enabled: true,
    preset: id,
    bypass: false,
    ...(preset?.settings ?? {}),
  };
}

function echoPreset(id: EchoPresetId): EchoSettings {
  const preset = ECHO_PRESETS.find((item) => item.id === id);
  return {
    ...DEFAULT_ECHO_SETTINGS,
    enabled: true,
    preset: id,
    bypass: false,
    ...(preset?.settings ?? {}),
  };
}

function vintagePreset(id: VintagePresetId): VintageSettings {
  const preset = VINTAGE_PRESETS.find((item) => item.id === id);
  return {
    ...DEFAULT_VINTAGE_SETTINGS,
    enabled: true,
    preset: id,
    bypass: false,
    ...(preset?.settings ?? {}),
  };
}

function motionPreset(id: MotionPresetId): MotionSettings {
  const preset = MOTION_PRESETS.find((item) => item.id === id);
  return {
    ...DEFAULT_MOTION_SETTINGS,
    enabled: true,
    preset: id,
    bypass: false,
    ...(preset?.settings ?? {}),
  };
}

function bass(id: BassPresetId): BassSettings {
  return settingsForPreset(id);
}

function grit(id: GritPresetId): GritSettings {
  return settingsForGritPreset(id);
}

function character(patch: Partial<CharacterSettings>): CharacterSettings {
  return sanitizeCharacterSettings({ ...DEFAULT_CHARACTER_SETTINGS, ...patch });
}

function effects(patch: {
  spatial?: SpatialSettings;
  frequency?: FrequencySettings;
  atmosphere?: AtmosphereSettings;
  echo?: EchoSettings;
  vintage?: VintageSettings;
  motion?: MotionSettings;
  master?: Partial<typeof DEFAULT_MASTER_SETTINGS>;
}): EffectsSettings {
  return sanitizeEffects({
    spatial: patch.spatial ?? { ...DEFAULT_EFFECTS_SETTINGS.spatial },
    frequency: patch.frequency ?? {
      ...DEFAULT_FREQUENCY_SETTINGS,
      bands: [...DEFAULT_FREQUENCY_SETTINGS.bands],
    },
    atmosphere: patch.atmosphere ?? { ...DEFAULT_EFFECTS_SETTINGS.atmosphere },
    echo: patch.echo ?? { ...DEFAULT_EFFECTS_SETTINGS.echo },
    vintage: patch.vintage ?? { ...DEFAULT_EFFECTS_SETTINGS.vintage },
    motion: patch.motion ?? { ...DEFAULT_EFFECTS_SETTINGS.motion },
    master: { ...DEFAULT_MASTER_SETTINGS, ...(patch.master ?? {}) },
  });
}

function preset(
  id: string,
  name: string,
  description: string,
  settings: GlobalPresetSettings,
): GlobalPreset {
  return {
    id,
    name,
    description,
    builtIn: true,
    createdAt: 0,
    settings: sanitizeGlobalPresetSettings(settings),
  };
}

function neutralSettings(): GlobalPresetSettings {
  return {
    bass: { ...DEFAULT_BASS_SETTINGS },
    grit: { ...DEFAULT_GRIT_SETTINGS },
    character: { ...DEFAULT_CHARACTER_SETTINGS },
    effects: effects({}),
  };
}

export const BUILTIN_GLOBAL_PRESETS: GlobalPreset[] = [
  preset(
    'factory-reference',
    'Reference Clean',
    'Every processor transparent. The neutral starting point.',
    neutralSettings(),
  ),
  preset(
    'factory-cinematic-width',
    'Cinematic Width',
    'Deep bass, a wide hall and an open top for trailers and immersive listening.',
    {
      bass: bass('cinematic'),
      grit: { ...DEFAULT_GRIT_SETTINGS },
      character: character({ enabled: true, morph: 34, blend: 'clean-cinematic', profile: 'clean-cinematic' }),
      effects: effects({
        frequency: frequencyPreset('warm'),
        spatial: spatialPreset('cinematic'),
        atmosphere: atmospherePreset('cinematic-space'),
        master: { output: -0.5, limiter: true, autoGain: true },
      }),
    },
  ),
  preset(
    'factory-vintage-warmth',
    'Vintage Warmth',
    'Tape saturation, gentle wow and a warm EQ curve. Familiar and soft.',
    {
      bass: bass('balanced'),
      grit: { ...DEFAULT_GRIT_SETTINGS },
      character: character({ enabled: true, morph: 28, blend: 'clean-warmth', profile: 'clean-warmth' }),
      effects: effects({
        frequency: frequencyPreset('warm'),
        vintage: vintagePreset('warm-tape'),
        atmosphere: atmospherePreset('tight-room'),
        master: { output: -0.3 },
      }),
    },
  ),
  preset(
    'factory-club-weight',
    'Club Weight',
    'Sub-forward low end, a focused stereo image and protected output peaks.',
    {
      bass: bass('deep-subwoofer'),
      grit: { ...DEFAULT_GRIT_SETTINGS },
      character: character({ enabled: false, morph: 0 }),
      effects: effects({
        frequency: frequencyPreset('bass-focus'),
        spatial: spatialPreset('wide'),
        master: { output: -0.5, limiter: true, ceiling: -1, autoGain: true },
      }),
    },
  ),
  preset(
    'factory-lofi-dream',
    'Lo-Fi Dream',
    'Worn cassette, drifting modulation and a long ambient cloud.',
    {
      bass: { ...DEFAULT_BASS_SETTINGS },
      grit: { ...DEFAULT_GRIT_SETTINGS },
      character: character({ enabled: true, morph: 22, blend: 'clean-cinematic', profile: 'clean-cinematic' }),
      effects: effects({
        frequency: frequencyPreset('warm'),
        spatial: spatialPreset('wide'),
        vintage: vintagePreset('worn-cassette'),
        atmosphere: atmospherePreset('ambient-cloud'),
        motion: motionPreset('slow-drift'),
        master: { output: -1 },
      }),
    },
  ),
  preset(
    'factory-industrial-space',
    'Industrial Space',
    'GRIT drive into a dotted ping-pong delay and a bright plate.',
    {
      bass: { ...DEFAULT_BASS_SETTINGS },
      grit: grit('industrial-grit'),
      character: character({ enabled: true, morph: 62, blend: 'warm-industrial', profile: 'warm-industrial' }),
      effects: effects({
        frequency: frequencyPreset('clarity'),
        spatial: spatialPreset('wide'),
        atmosphere: atmospherePreset('plate'),
        echo: echoPreset('dotted-eighth'),
        master: { output: -1, limiter: true, ceiling: -1 },
      }),
    },
  ),
  preset(
    'factory-pristine-vocal',
    'Pristine Vocal',
    'A tight, clean vocal presentation with a short plate and gentle air.',
    {
      bass: bass('clean-studio'),
      grit: { ...DEFAULT_GRIT_SETTINGS },
      character: character({ enabled: true, morph: 12, blend: 'clean-warmth', profile: 'clean-warmth' }),
      effects: effects({
        frequency: frequencyPreset('vocal'),
        spatial: spatialPreset('narrow'),
        atmosphere: atmospherePreset('plate'),
        master: { output: -0.2 },
      }),
    },
  ),
  preset(
    'factory-dub-chamber',
    'Dub Chamber',
    'Long filtered echoes into a dark hall, with tape on the repeats.',
    {
      bass: bass('balanced'),
      grit: { ...DEFAULT_GRIT_SETTINGS },
      character: character({ enabled: true, morph: 18, blend: 'clean-warmth', profile: 'clean-warmth' }),
      effects: effects({
        spatial: spatialPreset('wide'),
        vintage: vintagePreset('warm-tape'),
        atmosphere: atmospherePreset('hall'),
        echo: echoPreset('dub'),
        master: { output: -1.2, limiter: true },
      }),
    },
  ),
];

export function builtinPresetById(id: string): GlobalPreset | undefined {
  return BUILTIN_GLOBAL_PRESETS.find((item) => item.id === id);
}

export function makeUserPreset(name: string, settings: GlobalPresetSettings): GlobalPreset {
  const label = name.trim() || 'My Sonic Preset';
  return {
    id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: label.slice(0, 48),
    description: 'Saved Sonic Balance preset.',
    builtIn: false,
    createdAt: Date.now(),
    settings: sanitizeGlobalPresetSettings(settings),
  };
}

export function cloneGlobalPreset(source: GlobalPreset, name?: string): GlobalPreset {
  return {
    ...source,
    id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: (name ?? `${source.name} Copy`).slice(0, 48),
    builtIn: false,
    createdAt: Date.now(),
    settings: sanitizeGlobalPresetSettings(source.settings),
  };
}

export function sanitizeGlobalPresetSettings(
  input: Partial<GlobalPresetSettings> | null | undefined,
): GlobalPresetSettings {
  const source = input ?? {};
  return {
    bass: { ...DEFAULT_BASS_SETTINGS, ...(source.bass ?? {}) },
    grit: { ...DEFAULT_GRIT_SETTINGS, ...(source.grit ?? {}) },
    character: sanitizeCharacterSettings({
      ...DEFAULT_CHARACTER_SETTINGS,
      ...(source.character ?? {}),
    }),
    effects: sanitizeEffects(source.effects),
  };
}

export function sanitizeGlobalPreset(input: GlobalPreset): GlobalPreset {
  return {
    id: typeof input.id === 'string' && input.id ? input.id : `user-${Date.now()}`,
    name: (typeof input.name === 'string' && input.name.trim() ? input.name : 'Imported Preset').slice(0, 48),
    description: typeof input.description === 'string' ? input.description : '',
    builtIn: false,
    createdAt: Number.isFinite(input.createdAt) ? input.createdAt : Date.now(),
    settings: sanitizeGlobalPresetSettings(input.settings),
  };
}

export function exportGlobalPresets(presets: GlobalPreset[]): string {
  const file: GlobalPresetFile = {
    format: 'pulsevault-sonic-preset',
    version: 1,
    exportedAt: Date.now(),
    presets: presets.map((item) => ({ ...item, builtIn: false })),
  };
  return JSON.stringify(file, null, 2);
}

export function parseGlobalPresetFile(text: string): GlobalPreset[] {
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object') throw new Error('Not a Sonic Balance preset file');

  const record = parsed as Partial<GlobalPresetFile> & { presets?: unknown };
  if (record.format !== 'pulsevault-sonic-preset') {
    throw new Error('Unrecognised preset file format');
  }
  const list = Array.isArray(record.presets)
    ? record.presets
    : Array.isArray(parsed)
      ? (parsed as unknown[])
      : [];
  if (!list.length) throw new Error('The preset file contains no presets');

  return list
    .filter((item): item is GlobalPreset => !!item && typeof item === 'object')
    .map((item) => sanitizeGlobalPreset(item));
}

/** Count of processors that are currently audible, for the mini-player badge. */
export function activeProcessorCount(settings: {
  bass: BassSettings;
  grit: GritSettings;
  character: CharacterSettings;
  effects: EffectsSettings;
}): number {
  let count = 0;
  if (settings.bass.enabled && !settings.bass.bypass) count += 1;
  if (settings.grit.enabled && !settings.grit.bypass) count += 1;
  if (settings.character.enabled && !settings.character.bypass && settings.character.morph > 0) count += 1;
  const e = settings.effects;
  if (e.spatial.enabled && !e.spatial.bypass) count += 1;
  if (e.frequency.enabled && !e.frequency.bypass) count += 1;
  if (e.atmosphere.enabled && !e.atmosphere.bypass) count += 1;
  if (e.echo.enabled && !e.echo.bypass) count += 1;
  if (e.vintage.enabled && !e.vintage.bypass) count += 1;
  if (e.motion.enabled && !e.motion.bypass) count += 1;
  return count;
}

export type GlobalPresetSettingsInput = GlobalPresetSettings;
