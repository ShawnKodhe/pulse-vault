import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BUILTIN_GLOBAL_PRESETS,
  activeProcessorCount,
  builtinPresetById,
  cloneGlobalPreset,
  exportGlobalPresets,
  makeUserPreset,
  parseGlobalPresetFile,
  sanitizeGlobalPreset,
  sanitizeGlobalPresetSettings,
} from './globalPresets.ts';
import { DEFAULT_EFFECTS_SETTINGS, sanitizeEffects } from './effectsDsp.ts';
import { DEFAULT_BASS_SETTINGS } from './bassDsp.ts';
import { DEFAULT_GRIT_SETTINGS } from './gritDsp.ts';
import { DEFAULT_CHARACTER_SETTINGS } from './characterDsp.ts';

/**
 * Global presets combine every engine. Built-ins are immutable factory sounds;
 * user presets live separately and can be cloned, exported and re-imported
 * without ever overwriting anything already stored.
 */

const neutral = () => ({
  bass: { ...DEFAULT_BASS_SETTINGS },
  grit: { ...DEFAULT_GRIT_SETTINGS },
  character: { ...DEFAULT_CHARACTER_SETTINGS },
  effects: sanitizeEffects(DEFAULT_EFFECTS_SETTINGS),
});

test('factory presets are complete, unique and genuinely multi-engine', () => {
  assert.ok(BUILTIN_GLOBAL_PRESETS.length >= 8);
  assert.equal(
    new Set(BUILTIN_GLOBAL_PRESETS.map((preset) => preset.id)).size,
    BUILTIN_GLOBAL_PRESETS.length,
  );
  assert.equal(
    new Set(BUILTIN_GLOBAL_PRESETS.map((preset) => preset.name)).size,
    BUILTIN_GLOBAL_PRESETS.length,
  );

  for (const preset of BUILTIN_GLOBAL_PRESETS) {
    assert.equal(preset.builtIn, true);
    assert.ok(preset.description.length > 0);
    assert.ok(preset.settings.bass);
    assert.ok(preset.settings.grit);
    assert.ok(preset.settings.character);
    assert.ok(preset.settings.effects.spatial);
    for (const module of Object.values(preset.settings.effects)) {
      for (const [key, value] of Object.entries(module)) {
        if (typeof value === 'number') {
          assert.ok(Number.isFinite(value), `${preset.id}/${key}`);
        }
      }
    }
  }

  const reference = builtinPresetById('factory-reference');
  assert.ok(reference);
  assert.equal(reference.settings.character.morph, 0);
  for (const module of Object.values(reference.settings.effects)) {
    assert.ok(!('enabled' in module) || module.enabled === false);
  }

  const cinematic = builtinPresetById('factory-cinematic-width');
  assert.equal(cinematic.settings.effects.spatial.enabled, true);
  assert.equal(cinematic.settings.effects.atmosphere.enabled, true);
  assert.equal(cinematic.settings.effects.master.limiter, true);

  const dub = builtinPresetById('factory-dub-chamber');
  assert.equal(dub.settings.effects.echo.enabled, true);
  assert.equal(dub.settings.effects.vintage.enabled, true);
  assert.equal(dub.settings.effects.atmosphere.enabled, true);

  assert.equal(builtinPresetById('missing'), undefined);
});

test('user presets are independent copies with a safe default name', () => {
  const settings = neutral();
  settings.effects.motion.enabled = true;
  settings.effects.motion.tremolo = 42;

  const preset = makeUserPreset('  My Sound  ', settings);
  assert.equal(preset.name, 'My Sound');
  assert.equal(preset.builtIn, false);
  assert.ok(preset.id.startsWith('user-'));
  assert.ok(preset.createdAt > 0);
  assert.equal(preset.settings.effects.motion.tremolo, 42);
  assert.equal(preset.settings.effects.motion.enabled, true);

  // Mutating the source after saving must not change the saved preset.
  settings.effects.motion.tremolo = 90;
  assert.equal(preset.settings.effects.motion.tremolo, 42);

  const unnamed = makeUserPreset('   ', neutral());
  assert.equal(unnamed.name, 'My Sonic Preset');
  assert.equal(makeUserPreset('x'.repeat(80), neutral()).name.length, 48);
});

test('cloning a factory preset produces an editable user preset', () => {
  const source = BUILTIN_GLOBAL_PRESETS[1];
  const clone = cloneGlobalPreset(source);

  assert.notEqual(clone.id, source.id);
  assert.equal(clone.builtIn, false);
  assert.equal(clone.name, `${source.name} Copy`);
  assert.deepEqual(clone.settings, source.settings);
  assert.notEqual(clone.settings, source.settings);
  assert.notEqual(clone.settings.effects.spatial, source.settings.effects.spatial);

  const renamed = cloneGlobalPreset(source, 'My Variant');
  assert.equal(renamed.name, 'My Variant');
});

test('imported presets are sanitised and can never claim to be factory', () => {
  const dirty = sanitizeGlobalPreset({
    id: '',
    name: '   ',
    description: 42,
    builtIn: true,
    createdAt: Number.NaN,
    settings: {
      character: { morph: 500, blend: 'nope' },
      effects: { echo: { feedback: 400, enabled: true } },
    },
  });

  assert.ok(dirty.id.length > 0);
  assert.equal(dirty.name, 'Imported Preset');
  assert.equal(dirty.description, '');
  assert.equal(dirty.builtIn, false);
  assert.ok(Number.isFinite(dirty.createdAt));
  assert.equal(dirty.settings.character.morph, 100);
  assert.equal(dirty.settings.character.blend, DEFAULT_CHARACTER_SETTINGS.blend);
  assert.equal(dirty.settings.effects.echo.feedback, 95);
  assert.equal(dirty.settings.effects.echo.enabled, true);

  const defaults = sanitizeGlobalPresetSettings(undefined);
  assert.equal(defaults.character.morph, DEFAULT_CHARACTER_SETTINGS.morph);
  assert.equal(defaults.effects.echo.enabled, false);
  assert.equal(defaults.bass.enabled, DEFAULT_BASS_SETTINGS.enabled);
});

test('export and import round-trip preserves settings and never leaks factory flags', () => {
  const user = makeUserPreset('Round Trip', neutral());
  user.settings.effects.spatial.enabled = true;
  user.settings.effects.spatial.width = 144;

  const json = exportGlobalPresets([user]);
  const file = JSON.parse(json);
  assert.equal(file.format, 'pulsevault-sonic-preset');
  assert.equal(file.version, 1);
  assert.equal(file.presets[0].builtIn, false);

  const parsed = parseGlobalPresetFile(json);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].id, user.id);
  assert.equal(parsed[0].name, 'Round Trip');
  assert.equal(parsed[0].settings.effects.spatial.width, 144);
  assert.equal(parsed[0].settings.effects.spatial.enabled, true);
  assert.notEqual(parsed[0].settings, user.settings);

  const builtinExport = exportGlobalPresets([BUILTIN_GLOBAL_PRESETS[0]]);
  const restored = parseGlobalPresetFile(builtinExport);
  assert.equal(restored[0].builtIn, false);
  assert.equal(restored[0].id, BUILTIN_GLOBAL_PRESETS[0].id);

  assert.throws(() => parseGlobalPresetFile('null'), /Not a Sonic Balance preset file/);
  assert.throws(
    () => parseGlobalPresetFile('{"format":"other","presets":[]}'),
    /Unrecognised preset file format/,
  );
  assert.throws(
    () => parseGlobalPresetFile('{"format":"pulsevault-sonic-preset","presets":[]}'),
    /no presets/,
  );
});

test('active processor count reflects real chain state', () => {
  const off = neutral();
  assert.equal(activeProcessorCount(off), 0);

  const on = neutral();
  on.bass.enabled = true;
  on.grit.enabled = true;
  on.character.enabled = true;
  on.character.morph = 25;
  on.effects.spatial.enabled = true;
  on.effects.frequency.enabled = true;
  on.effects.atmosphere.enabled = true;
  on.effects.echo.enabled = true;
  on.effects.vintage.enabled = true;
  on.effects.motion.enabled = true;
  assert.equal(activeProcessorCount(on), 9);

  on.bass.bypass = true;
  on.effects.echo.bypass = true;
  on.character.morph = 0;
  assert.equal(activeProcessorCount(on), 6);
});
