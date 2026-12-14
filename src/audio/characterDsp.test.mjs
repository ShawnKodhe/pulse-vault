import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CHARACTER_BLENDS,
  CHARACTER_REGIONS,
  DEFAULT_CHARACTER_SETTINGS,
  applyCharacterBlend,
  blendIntensity,
  characterDisplay,
  characterMacro,
  characterProfileName,
  clamp,
  computeMorphParams,
  computeTransientProtection,
  createMorphDistortionCurve,
  createMorphSafetyCurve,
  createMorphSaturationCurve,
  createMorphTextureCurve,
  defaultCharacterSnapshot,
  gainToDb,
  interpolateCharacter,
  isCharacterProcessing,
  loudnessMatchGain,
  measureSignal,
  neutralMorphParams,
  regionForMorph,
  sanitizeCharacterSettings,
  smoothstep,
} from './characterDsp.ts';

/**
 * The morph has to behave like one continuous instrument, not five presets.
 * These tests focus on the pure mapping: region coverage, value continuity,
 * musical monotonicity, neutral transparency and output safety.
 */

const macroKeys = [
  'bass',
  'grit',
  'saturation',
  'distortion',
  'harmonic',
  'compression',
  'texture',
  'coloration',
  'transient',
  'mix',
];

test('the five regions tile 0-100 without gaps or overlaps', () => {
  assert.deepEqual(
    CHARACTER_REGIONS.map((region) => region.id),
    ['pure', 'warm', 'analog', 'grit', 'raw'],
  );
  assert.equal(CHARACTER_REGIONS[0].start, 0);
  assert.equal(CHARACTER_REGIONS.at(-1).end, 100);

  for (let index = 0; index < CHARACTER_REGIONS.length; index++) {
    const region = CHARACTER_REGIONS[index];
    assert.ok(region.end > region.start);
    assert.ok(region.description.length > 0);
    assert.match(region.accent, /^#[0-9a-f]{6}$/i);
    if (index > 0) {
      assert.equal(region.start, CHARACTER_REGIONS[index - 1].end);
    }
  }
});

test('region lookup switches exactly at the documented boundaries', () => {
  assert.equal(regionForMorph(0), 'pure');
  assert.equal(regionForMorph(19.99), 'pure');
  assert.equal(regionForMorph(20), 'warm');
  assert.equal(regionForMorph(39.99), 'warm');
  assert.equal(regionForMorph(40), 'analog');
  assert.equal(regionForMorph(59.99), 'analog');
  assert.equal(regionForMorph(60), 'grit');
  assert.equal(regionForMorph(79.99), 'grit');
  assert.equal(regionForMorph(80), 'raw');
  assert.equal(regionForMorph(100), 'raw');
  assert.equal(regionForMorph(-10), 'pure');
  assert.equal(regionForMorph(140), 'raw');
});

test('the master morph is continuous across every region boundary', () => {
  let previous = interpolateCharacter(0);
  let maxStep = 0;

  for (let position = 0.1; position <= 100; position += 0.1) {
    const current = interpolateCharacter(position);
    for (const key of macroKeys) {
      maxStep = Math.max(maxStep, Math.abs(current[key] - previous[key]));
      assert.ok(Number.isFinite(current[key]), `${key} at ${position}`);
    }
    previous = current;
  }

  // A 0.1% travel may never create an audible jump; no macro may move more
  // than 1% of its range between adjacent steps.
  assert.ok(maxStep < 0.01, `discontinuity detected: ${maxStep}`);
});

test('nonlinear macros rise musically and transients fall as the morph grows', () => {
  const rising = ['bass', 'grit', 'saturation', 'distortion', 'harmonic', 'compression', 'texture', 'mix'];
  const falling = ['transient'];

  let previous = interpolateCharacter(0);
  for (let position = 1; position <= 100; position += 1) {
    const current = interpolateCharacter(position);
    for (const key of rising) {
      assert.ok(current[key] >= previous[key] - 1e-9, `${key} regressed at ${position}`);
    }
    for (const key of falling) {
      assert.ok(current[key] <= previous[key] + 1e-9, `${key} increased at ${position}`);
    }
    for (const key of rising) {
      assert.ok(current[key] >= 0 && current[key] <= 1);
    }
    assert.ok(current.coloration >= -1 && current.coloration <= 1);
    previous = current;
  }
});

test('saturation and warmth open before distortion and texture', () => {
  const warm = interpolateCharacter(30);
  const grit = interpolateCharacter(70);

  assert.ok(warm.saturation > warm.distortion * 4);
  assert.ok(warm.saturation > warm.texture * 4);
  assert.ok(grit.distortion > 0.3);
  assert.ok(grit.texture > 0.3);
  assert.ok(grit.distortion / Math.max(warm.distortion, 1e-6) > 4);
});

test('morph 0 is the untouched original and bypass/disable are transparent', () => {
  assert.equal(isCharacterProcessing(DEFAULT_CHARACTER_SETTINGS), false);
  assert.deepEqual(computeMorphParams(DEFAULT_CHARACTER_SETTINGS), neutralMorphParams());

  const driven = { ...DEFAULT_CHARACTER_SETTINGS, morph: 85, blend: 'analog-distortion' };
  assert.equal(isCharacterProcessing(driven), true);

  assert.deepEqual(
    computeMorphParams({ ...driven, enabled: false }),
    neutralMorphParams(),
  );
  assert.deepEqual(
    computeMorphParams({ ...driven, bypass: true }),
    neutralMorphParams(),
  );
  assert.deepEqual(
    computeMorphParams({ ...driven, morph: 0 }),
    neutralMorphParams(),
  );
});

test('every requested character blend is present and changes the macro', () => {
  assert.deepEqual(
    CHARACTER_BLENDS.map((blend) => blend.id),
    ['clean-warmth', 'bass-grit', 'analog-distortion', 'clean-cinematic', 'warm-industrial'],
  );
  assert.equal(new Set(CHARACTER_BLENDS.map((blend) => blend.name)).size, CHARACTER_BLENDS.length);

  const base = interpolateCharacter(62);
  for (const blend of CHARACTER_BLENDS) {
    const shaped = applyCharacterBlend(base, blend.id);
    assert.notDeepEqual(shaped, base);
    for (const key of macroKeys) {
      assert.ok(Number.isFinite(shaped[key]));
    }
  }

  const warmth = characterMacro({ morph: 62, blend: 'clean-warmth' });
  const industrial = characterMacro({ morph: 62, blend: 'warm-industrial' });
  assert.ok(industrial.grit > warmth.grit);
  assert.ok(industrial.texture > warmth.texture);
});

test('the graph mapping scales drive, wet levels and equal-power mix', () => {
  const low = computeMorphParams({
    ...DEFAULT_CHARACTER_SETTINGS,
    morph: 6,
    blend: 'clean-warmth',
  });
  const high = computeMorphParams({
    ...DEFAULT_CHARACTER_SETTINGS,
    morph: 92,
    blend: 'bass-grit',
  });

  assert.equal(low.processing, true);
  assert.equal(high.processing, true);

  for (const key of ['lowDrive', 'satDrive', 'distDrive', 'textureDrive', 'harmonicDrive']) {
    assert.ok(high[key] > low[key], `${key} did not scale`);
  }
  for (const key of ['lowWetGain', 'satWetGain', 'distWetGain', 'textureWetGain', 'harmonicGain']) {
    assert.ok(high[key] > low[key], `${key} did not scale`);
  }

  for (const params of [low, high]) {
    assert.ok(params.dryGain >= 0 && params.dryGain <= 1);
    assert.ok(params.wetGain >= 0 && params.wetGain <= 1);
    assert.ok(Math.abs(params.dryGain ** 2 + params.wetGain ** 2 - 1) < 1e-9);
    assert.ok(params.lowPostGain > 0 && params.satPostGain > 0 && params.distPostGain > 0);
    assert.ok(params.outputGain > 0);
    assert.ok(params.limiterThreshold < 0);
  }
});

test('output trim only affects the processed path in decibels', () => {
  const base = { ...DEFAULT_CHARACTER_SETTINGS, morph: 60, blend: 'clean-cinematic', output: 0 };
  const boosted = computeMorphParams({ ...base, output: 6 });
  const cut = computeMorphParams({ ...base, output: -9 });

  assert.ok(boosted.outputGain > 1);
  assert.ok(cut.outputGain < 0.5);
  assert.ok(Math.abs(20 * Math.log10(boosted.outputGain) - 6) < 1e-6);
  assert.ok(Math.abs(20 * Math.log10(cut.outputGain) + 9) < 1e-6);
});

test('shaper curves are finite, bounded and shaped', () => {
  const curves = [
    createMorphSaturationCurve(1024),
    createMorphDistortionCurve(1024),
    createMorphTextureCurve(1024),
    createMorphSafetyCurve(0.88, 1024),
  ];

  for (const curve of curves) {
    assert.equal(curve.length, 1024);
    for (let index = 0; index < curve.length; index++) {
      assert.ok(Number.isFinite(curve[index]));
      assert.ok(curve[index] >= -1 && curve[index] <= 1);
    }
    assert.ok(curve[0] < 0 && curve.at(-1) > 0);
  }

  // The saturation and safety stages are strictly monotonic; the texture curve
  // is deliberately rough, so it only has to stay bounded and centred.
  for (const curve of [createMorphSaturationCurve(1024), createMorphSafetyCurve(0.88, 1024)]) {
    for (let index = 1; index < curve.length; index++) {
      assert.ok(curve[index] >= curve[index - 1] - 1e-9);
    }
  }
});

test('the safety curve is linear below the knee and rounds peaks above it', () => {
  const size = 2049;
  const knee = 0.88;
  const curve = createMorphSafetyCurve(knee, size);

  for (let index = 0; index < size; index++) {
    const x = (index / (size - 1)) * 2 - 1;
    if (Math.abs(x) <= knee) {
      assert.ok(Math.abs(curve[index] - x) < 1e-6);
    } else {
      assert.ok(Math.abs(curve[index]) <= Math.abs(x) + 1e-9);
      assert.ok(Math.abs(curve[index]) <= 1);
    }
  }
});

test('signal analysis reports rms, peak and crest factor', () => {
  const silence = measureSignal(new Float32Array(64));
  assert.equal(silence.rmsDb, -140);
  assert.equal(silence.peakDb, -140);

  const impulse = new Float32Array(64);
  impulse[0] = 1;
  const stats = measureSignal(impulse);
  assert.ok(Math.abs(stats.peak - 1) < 1e-9);
  assert.ok(Math.abs(stats.rms - 0.125) < 1e-9);
  assert.ok(Math.abs(stats.crestDb - gainToDb(8)) < 1e-6);
});

test('transient protection backs off only dense high-crest material', () => {
  const quiet = computeTransientProtection({ crestDb: 6, transient: 1, distortion: 1 });
  const loud = computeTransientProtection({ crestDb: 19, transient: 1, distortion: 1 });
  const noTransient = computeTransientProtection({ crestDb: 19, transient: 0, distortion: 1 });
  const lowDrive = computeTransientProtection({ crestDb: 19, transient: 1, distortion: 0 });

  assert.equal(quiet, 0);
  assert.equal(noTransient, 0);
  assert.ok(loud > 0.95);
  assert.ok(loud > lowDrive);
  assert.ok(lowDrive > 0);
});

test('loudness matching is bounded and ignores silence', () => {
  assert.equal(loudnessMatchGain(-80, -30), 1);
  assert.equal(loudnessMatchGain(-30, -80), 1);
  assert.ok(loudnessMatchGain(-6, -12) > 1.9);
  assert.ok(loudnessMatchGain(-12, -6) < 0.55);
  assert.ok(loudnessMatchGain(-1, -40) <= 2.2);
  assert.ok(loudnessMatchGain(-40, -1) >= 0.35);
});

test('display values stay in percent range and follow the region', () => {
  const display = characterDisplay({ morph: 34, blend: 'clean-cinematic' });
  assert.equal(display.region, 'warm');
  assert.equal(display.regionName, 'WARM');
  assert.equal(display.morph, 34);
  for (const key of ['bass', 'grit', 'saturation', 'distortion', 'texture', 'compression', 'transient', 'mix']) {
    assert.ok(Number.isInteger(display[key]));
    assert.ok(display[key] >= 0 && display[key] <= 100);
  }
});

test('profile names resolve blends, custom profiles and fallbacks', () => {
  assert.equal(characterProfileName('custom', []), 'Custom');
  assert.equal(characterProfileName('', []), 'Custom');
  assert.equal(characterProfileName('bass-grit', []), 'Bass + Grit');
  assert.equal(
    characterProfileName('character-1', [
      { id: 'character-1', name: 'Dusty Tape', createdAt: 0, settings: {} },
    ]),
    'Dusty Tape',
  );
  assert.equal(characterProfileName('missing', []), 'Custom');
});

test('default snapshot exposes stable pre-audio readouts', () => {
  const snapshot = defaultCharacterSnapshot(DEFAULT_CHARACTER_SETTINGS);
  assert.equal(snapshot.morph, 0);
  assert.equal(snapshot.region, 'pure');
  assert.equal(snapshot.regionName, 'PURE');
  assert.equal(snapshot.active, false);
  assert.equal(snapshot.peakDb, -60);
  assert.ok(snapshot.bass >= 0 && snapshot.bass <= 100);
});

test('helpers clamp, ease and stay numerically safe', () => {
  assert.equal(clamp(12, 0, 10), 10);
  assert.equal(clamp(-2, 0, 10), 0);
  assert.equal(smoothstep(0), 0);
  assert.equal(smoothstep(1), 1);
  assert.ok(Math.abs(smoothstep(0.5) - 0.5) < 1e-9);
  let previous = 0;
  for (let t = 0; t <= 1.0001; t += 0.01) {
    const value = smoothstep(t);
    assert.ok(value >= previous - 1e-9);
    previous = value;
  }
});

test('every blend is exactly neutral at morph 0 and fully applied by warm', () => {
  for (const blend of CHARACTER_BLENDS) {
    const settings = { ...DEFAULT_CHARACTER_SETTINGS, morph: 0, blend: blend.id };
    assert.equal(isCharacterProcessing(settings), false, blend.id);
    assert.deepEqual(computeMorphParams(settings), neutralMorphParams(), blend.id);
    assert.equal(blendIntensity(0), 0, blend.id);
  }
  assert.equal(blendIntensity(10), 0.5);
  assert.equal(blendIntensity(20), 1);
  assert.equal(blendIntensity(100), 1);
});

test('entering processing from pure is inaudibly close to the original', () => {
  let first = null;
  for (let morph = 0; morph <= 100; morph += 0.25) {
    const settings = { ...DEFAULT_CHARACTER_SETTINGS, morph, blend: 'analog-distortion' };
    if (isCharacterProcessing(settings)) {
      first = { morph, settings };
      break;
    }
  }

  assert.ok(first, 'the morph never started processing');
  assert.ok(first.morph < 5, `processing started too late at ${first.morph}`);
  const params = computeMorphParams(first.settings);
  assert.ok(params.wetGain < 0.05, `wet gain ${params.wetGain} would jump`);
  assert.ok(params.dryGain > 0.99);
  const macro = characterMacro(first.settings);
  const amount = macro.bass + macro.grit + macro.saturation + macro.distortion
    + macro.harmonic + macro.texture + macro.compression;
  assert.ok(amount < 0.06, `macro amount ${amount} is not near-neutral`);
});

test('the macro is continuous across every region boundary', () => {
  const step = 0.1;
  let previous = characterMacro({ morph: 0, blend: 'warm-industrial' });
  for (let morph = step; morph <= 100.0001; morph += step) {
    const next = characterMacro({ morph, blend: 'warm-industrial' });
    for (const key of macroKeys) {
      assert.ok(Number.isFinite(next[key]), `${key} is not finite at ${morph}`);
      assert.ok(
        Math.abs(next[key] - previous[key]) < 0.02,
        `${key} jumped at ${morph.toFixed(1)}: ${previous[key]} -> ${next[key]}`,
      );
    }
    previous = next;
  }

  for (const boundary of [0, 19.9, 20, 39.9, 40, 59.9, 60, 79.9, 80, 99.9, 100]) {
    const params = computeMorphParams({ ...DEFAULT_CHARACTER_SETTINGS, morph: boundary });
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === 'number') {
        assert.ok(Number.isFinite(value), `${key} is not finite at ${boundary}`);
      }
    }
  }
});

test('corrupt persisted character settings are sanitized', () => {
  const fallback = sanitizeCharacterSettings(undefined);
  assert.deepEqual(fallback, DEFAULT_CHARACTER_SETTINGS);

  const corrupted = sanitizeCharacterSettings({
    morph: Number.NaN,
    blend: 'nope',
    speed: -50,
    transitionMs: Number.POSITIVE_INFINITY,
    output: 900,
    profile: '',
  });

  assert.equal(corrupted.morph, 0);
  assert.equal(corrupted.blend, DEFAULT_CHARACTER_SETTINGS.blend);
  assert.equal(corrupted.speed, 0);
  assert.equal(corrupted.transitionMs, DEFAULT_CHARACTER_SETTINGS.transitionMs);
  assert.equal(corrupted.output, 6);
  assert.equal(corrupted.profile, 'custom');
  for (const [key, value] of Object.entries(corrupted)) {
    if (typeof value === 'number') assert.ok(Number.isFinite(value), key);
  }

  assert.equal(sanitizeCharacterSettings({ morph: 250 }).morph, 100);
  assert.equal(sanitizeCharacterSettings({ morph: -12 }).morph, 0);
  assert.equal(sanitizeCharacterSettings({ enabled: false }).enabled, false);
  assert.equal(sanitizeCharacterSettings({ loudnessMatch: false }).loudnessMatch, false);
});
