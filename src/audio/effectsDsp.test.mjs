import test from 'node:test';
import assert from 'node:assert/strict';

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
  GRAPHIC_BAND_FREQUENCIES,
  MOTION_PRESETS,
  SPATIAL_PRESETS,
  TEMPO_DIVISION_BEATS,
  VINTAGE_PRESETS,
  atmospherePresetName,
  clamp,
  computeAtmosphereParams,
  computeEchoParams,
  computeFrequencyParams,
  computeMasterParams,
  computeMotionParams,
  computeSpatialParams,
  computeVintageParams,
  dbToGain,
  defaultDnaSnapshot,
  echoDelaySeconds,
  echoPresetName,
  frequencyPresetName,
  isAtmosphereProcessing,
  isEchoProcessing,
  isFrequencyProcessing,
  isMotionProcessing,
  isSpatialProcessing,
  isVintageProcessing,
  motionPresetName,
  motionRateHz,
  sanitizeAtmosphere,
  sanitizeEcho,
  sanitizeEffects,
  sanitizeFrequency,
  sanitizeMaster,
  sanitizeMotion,
  sanitizeSpatial,
  sanitizeVintage,
  spatialPresetName,
  vintagePresetName,
} from './effectsDsp.ts';

/**
 * Sonic Balance DSP contract tests.
 *
 * These cover the pure settings layer: every module starts transparent, every
 * factory preset survives sanitising, every parameter is clamped, tempo maths
 * is musically correct and the processing predicates only report real work.
 */

test('every new module starts disabled and transparent', () => {
  assert.equal(DEFAULT_SPATIAL_SETTINGS.enabled, false);
  assert.equal(DEFAULT_FREQUENCY_SETTINGS.enabled, false);
  assert.equal(DEFAULT_ATMOSPHERE_SETTINGS.enabled, false);
  assert.equal(DEFAULT_ECHO_SETTINGS.enabled, false);
  assert.equal(DEFAULT_VINTAGE_SETTINGS.enabled, false);
  assert.equal(DEFAULT_MOTION_SETTINGS.enabled, false);

  for (const key of ['spatial', 'frequency', 'atmosphere', 'echo', 'vintage', 'motion']) {
    assert.equal(DEFAULT_EFFECTS_SETTINGS[key].bypass, false, key);
  }
  assert.equal(DEFAULT_VINTAGE_SETTINGS.noise, false, 'noise must be opt-in');
  assert.equal(DEFAULT_VINTAGE_SETTINGS.hiss, 0);
  assert.equal(DEFAULT_VINTAGE_SETTINGS.crackle, 0);

  assert.equal(isSpatialProcessing(DEFAULT_SPATIAL_SETTINGS), false);
  assert.equal(isFrequencyProcessing(DEFAULT_FREQUENCY_SETTINGS), false);
  assert.equal(isAtmosphereProcessing(DEFAULT_ATMOSPHERE_SETTINGS), false);
  assert.equal(isEchoProcessing(DEFAULT_ECHO_SETTINGS), false);
  assert.equal(isVintageProcessing(DEFAULT_VINTAGE_SETTINGS), false);
  assert.equal(isMotionProcessing(DEFAULT_MOTION_SETTINGS), false);
});

test('factory presets are unique, named and sanitise to valid values', () => {
  const groups = [
    ['spatial', SPATIAL_PRESETS, sanitizeSpatial, DEFAULT_SPATIAL_SETTINGS],
    ['frequency', FREQUENCY_PRESETS, sanitizeFrequency, DEFAULT_FREQUENCY_SETTINGS],
    ['atmosphere', ATMOSPHERE_PRESETS, sanitizeAtmosphere, DEFAULT_ATMOSPHERE_SETTINGS],
    ['echo', ECHO_PRESETS, sanitizeEcho, DEFAULT_ECHO_SETTINGS],
    ['vintage', VINTAGE_PRESETS, sanitizeVintage, DEFAULT_VINTAGE_SETTINGS],
    ['motion', MOTION_PRESETS, sanitizeMotion, DEFAULT_MOTION_SETTINGS],
  ];

  for (const [label, presets, sanitize, defaults] of groups) {
    assert.ok(presets.length >= 5, `${label} needs a useful preset list`);
    assert.equal(new Set(presets.map((preset) => preset.id)).size, presets.length, label);
    assert.equal(new Set(presets.map((preset) => preset.name)).size, presets.length, label);

    for (const preset of presets) {
      assert.ok(preset.description.length > 0, `${label}/${preset.id}`);
      const merged = sanitize({ ...defaults, ...preset.settings });
      for (const [key, value] of Object.entries(merged)) {
        if (typeof value === 'number') {
          assert.ok(Number.isFinite(value), `${label}/${preset.id}/${key}`);
        }
      }
      assert.notEqual(merged.preset, undefined);
    }
  }

  assert.equal(spatialPresetName('wide'), 'Wide');
  assert.equal(frequencyPresetName('vocal'), 'Vocal');
  assert.equal(atmospherePresetName('plate'), 'Plate');
  assert.equal(echoPresetName('dub'), 'Dub');
  assert.equal(vintagePresetName('worn-cassette'), 'Worn Cassette');
  assert.equal(motionPresetName('wide-pan'), 'Wide Pan');
  assert.equal(spatialPresetName('nope'), 'Custom');
  assert.equal(frequencyPresetName('flat'), 'Flat');
});

test('corrupt or out-of-range settings are clamped, never NaN', () => {
  const spatial = sanitizeSpatial({
    width: Number.NaN,
    depth: 900,
    centre: -50,
    balance: 500,
    output: 99,
  });
  assert.equal(spatial.width, DEFAULT_SPATIAL_SETTINGS.width);
  assert.equal(spatial.depth, 100);
  assert.equal(spatial.centre, 0);
  assert.equal(spatial.balance, 100);
  assert.equal(spatial.output, 9);

  const frequency = sanitizeFrequency({
    mode: 'bogus',
    bands: [1, 2],
    midFreq: Infinity,
    midQ: 0,
    highPass: 1,
    lowPass: 40000,
    compareA: [1, 2, 3],
  });
  assert.equal(frequency.mode, 'graphic');
  assert.equal(frequency.bands.length, GRAPHIC_BAND_FREQUENCIES.length);
  assert.equal(frequency.midFreq, DEFAULT_FREQUENCY_SETTINGS.midFreq);
  assert.equal(frequency.midQ, 0.1);
  assert.equal(frequency.highPass, 20);
  assert.equal(frequency.lowPass, 20000);
  assert.deepEqual(frequency.compareA, [1, 2, 3, 0, 0, 0, 0]);

  const echo = sanitizeEcho({ division: '1/3', feedback: 400, bpm: -1 });
  assert.equal(echo.division, DEFAULT_ECHO_SETTINGS.division);
  assert.equal(echo.feedback, 95);
  assert.equal(echo.bpm, 30);

  const vintage = sanitizeVintage({ noise: 'yes', drive: NaN, mix: 400 });
  assert.equal(vintage.noise, DEFAULT_VINTAGE_SETTINGS.noise);
  assert.equal(vintage.drive, DEFAULT_VINTAGE_SETTINGS.drive);
  assert.equal(vintage.mix, 100);

  const motion = sanitizeMotion({ waveform: 'noise', rate: 99, bpm: 999, depth: -4 });
  assert.equal(motion.waveform, DEFAULT_MOTION_SETTINGS.waveform);
  assert.equal(motion.rate, 20);
  assert.equal(motion.bpm, 300);
  assert.equal(motion.depth, 0);

  const atmosphere = sanitizeAtmosphere({ mode: 'spring', type: 'cave', mix: -20, decay: 500 });
  assert.equal(atmosphere.mode, DEFAULT_ATMOSPHERE_SETTINGS.mode);
  assert.equal(atmosphere.type, DEFAULT_ATMOSPHERE_SETTINGS.type);
  assert.equal(atmosphere.mix, 0);
  assert.equal(atmosphere.decay, 100);

  const master = sanitizeMaster({ output: -100, ceiling: 3, targetPeak: -30, globalBypass: true });
  assert.equal(master.output, -24);
  assert.equal(master.ceiling, 0);
  assert.equal(master.targetPeak, -12);
  assert.equal(master.globalBypass, true);

  assert.deepEqual(sanitizeEffects(undefined), DEFAULT_EFFECTS_SETTINGS);
});

test('processing predicates only report audible work', () => {
  assert.equal(isSpatialProcessing({ ...DEFAULT_SPATIAL_SETTINGS, enabled: true, width: 100, depth: 0 }), false);
  assert.equal(isSpatialProcessing({ ...DEFAULT_SPATIAL_SETTINGS, enabled: true, width: 120 }), true);
  assert.equal(
    isSpatialProcessing({ ...DEFAULT_SPATIAL_SETTINGS, enabled: true, width: 120, bypass: true }),
    false,
  );

  assert.equal(
    isFrequencyProcessing({ ...DEFAULT_FREQUENCY_SETTINGS, enabled: true }),
    false,
    'a flat graphic curve is not processing',
  );
  assert.equal(
    isFrequencyProcessing({
      ...DEFAULT_FREQUENCY_SETTINGS,
      enabled: true,
      bands: [0, 0, 3, 0, 0, 0, 0],
    }),
    true,
  );
  assert.equal(
    isFrequencyProcessing({
      ...DEFAULT_FREQUENCY_SETTINGS,
      enabled: true,
      highPass: 80,
    }),
    true,
  );
  assert.equal(
    isFrequencyProcessing({
      ...DEFAULT_FREQUENCY_SETTINGS,
      enabled: true,
      mode: 'parametric',
      midGain: -4,
    }),
    true,
  );

  assert.equal(
    isAtmosphereProcessing({ ...DEFAULT_ATMOSPHERE_SETTINGS, enabled: true, mix: 0 }),
    false,
  );
  assert.equal(
    isAtmosphereProcessing({ ...DEFAULT_ATMOSPHERE_SETTINGS, enabled: true, mix: 20 }),
    true,
  );
  assert.equal(
    isEchoProcessing({ ...DEFAULT_ECHO_SETTINGS, enabled: true, mix: 0 }),
    false,
  );
  assert.equal(
    isVintageProcessing({ ...DEFAULT_VINTAGE_SETTINGS, enabled: true, mix: 0 }),
    false,
  );
  assert.equal(
    isMotionProcessing({ ...DEFAULT_MOTION_SETTINGS, enabled: true, mix: 50 }),
    true,
  );
  assert.equal(
    isMotionProcessing({
      ...DEFAULT_MOTION_SETTINGS,
      enabled: true,
      mix: 50,
      tremolo: 0,
      autoPan: 0,
      filterMod: 0,
    }),
    false,
  );
});

test('tempo divisions cover straight, dotted and triplet values', () => {
  assert.equal(TEMPO_DIVISION_BEATS['1/4'], 1);
  assert.equal(TEMPO_DIVISION_BEATS['1/8'], 0.5);
  assert.equal(TEMPO_DIVISION_BEATS['1/4D'], 1.5);
  assert.ok(Math.abs(TEMPO_DIVISION_BEATS['1/4T'] - 2 / 3) < 1e-12);
  assert.ok(Math.abs(TEMPO_DIVISION_BEATS['1/8T'] - 1 / 3) < 1e-12);

  const at120 = { ...DEFAULT_ECHO_SETTINGS, sync: true, bpm: 120 };
  assert.ok(Math.abs(echoDelaySeconds({ ...at120, division: '1/4' }) - 0.5) < 1e-9);
  assert.ok(Math.abs(echoDelaySeconds({ ...at120, division: '1/4D' }) - 0.75) < 1e-9);
  assert.ok(Math.abs(echoDelaySeconds({ ...at120, division: '1/8T' }) - 1 / 6) < 1e-9);
  assert.equal(echoDelaySeconds({ ...at120, sync: false, timeMs: 400 }), 0.4);
  assert.equal(echoDelaySeconds({ ...at120, sync: false, timeMs: 9000 }), 2);
  assert.equal(echoDelaySeconds({ ...at120, bpm: 10 }), echoDelaySeconds({ ...at120, bpm: 30 }));

  const doubler = computeEchoParams({ ...at120, mode: 'doubler', feedback: 90, mix: 50 });
  assert.equal(doubler.feedback, 0);
  assert.ok(doubler.delaySeconds >= 0.012 && doubler.delaySeconds <= 0.045);

  assert.ok(Math.abs(motionRateHz({ ...DEFAULT_MOTION_SETTINGS, sync: true, bpm: 120, division: '1/4' }) - 2) < 1e-9);
  assert.ok(Math.abs(motionRateHz({ ...DEFAULT_MOTION_SETTINGS, sync: true, bpm: 120, division: '1/2' }) - 1) < 1e-9);
  assert.ok(Math.abs(motionRateHz({ ...DEFAULT_MOTION_SETTINGS, sync: true, bpm: 120, division: '1/4D' }) - 4 / 3) < 1e-9);
  assert.equal(motionRateHz({ ...DEFAULT_MOTION_SETTINGS, sync: false, rate: 0.1 }), 0.1);
  assert.equal(motionRateHz({ ...DEFAULT_MOTION_SETTINGS, sync: false, rate: 100 }), 20);
});

test('graph mapping stays bounded, phase-safe and transparent by default', () => {
  const spatial = computeSpatialParams({ ...DEFAULT_SPATIAL_SETTINGS, enabled: true, width: 100, depth: 0 });
  assert.equal(spatial.widthGain, 1);
  assert.equal(spatial.centreGain, 1);
  assert.equal(spatial.pan, 0);
  assert.equal(spatial.processing, false);

  const inverted = computeSpatialParams({ ...DEFAULT_SPATIAL_SETTINGS, invertSide: true, width: 150 });
  assert.ok(inverted.widthGain < 0);
  assert.equal(inverted.sidePolarity, -1);

  const mono = computeSpatialParams({ ...DEFAULT_SPATIAL_SETTINGS, mono: true, width: 150, balance: 50 });
  assert.equal(mono.widthGain, 0);
  assert.equal(mono.pan, 0);

  const graphic = computeFrequencyParams({
    ...DEFAULT_FREQUENCY_SETTINGS,
    mode: 'graphic',
    bands: [3, 0, 0, 0, 0, 0, 0],
    lowShelf: 4,
    midGain: 5,
  });
  assert.equal(graphic.bands[0], 3);
  assert.equal(graphic.lowShelf, 0, 'graphic mode must not leak the parametric shelf');
  assert.equal(graphic.midGain, 0);

  const parametric = computeFrequencyParams({
    ...DEFAULT_FREQUENCY_SETTINGS,
    mode: 'parametric',
    bands: [3, 0, 0, 0, 0, 0, 0],
    lowShelf: 4,
  });
  assert.equal(parametric.bands[0], 0);
  assert.equal(parametric.lowShelf, 4);

  const dynamicOff = computeFrequencyParams({
    ...DEFAULT_FREQUENCY_SETTINGS,
    mode: 'dynamic',
    dynamic: false,
  });
  assert.equal(dynamicOff.dynamic, false);
  assert.equal(
    computeFrequencyParams({ ...DEFAULT_FREQUENCY_SETTINGS, mode: 'dynamic', dynamic: true }).dynamic,
    true,
  );

  const atmosphere = computeAtmosphereParams({ ...DEFAULT_ATMOSPHERE_SETTINGS, preDelay: 999, damping: 50 });
  assert.equal(atmosphere.preDelaySeconds, 0.2);
  assert.ok(atmosphere.decaySeconds >= 0.2 && atmosphere.decaySeconds <= 8);
  assert.ok(atmosphere.dampingHz >= 1800 && atmosphere.dampingHz <= 17800);
  assert.match(atmosphere.impulseKey, /^convolution:room:/);

  const vintage = computeVintageParams({
    ...DEFAULT_VINTAGE_SETTINGS,
    noise: false,
    hiss: 100,
    crackle: 100,
  });
  assert.equal(vintage.hissGain, 0);
  assert.equal(vintage.crackleGain, 0);
  assert.equal(vintage.noiseOn, false);
  assert.equal(
    computeVintageParams({ ...DEFAULT_VINTAGE_SETTINGS, noise: true, hiss: 100 }).noiseOn,
    true,
  );

  const motion = computeMotionParams({
    ...DEFAULT_MOTION_SETTINGS,
    enabled: true,
    tremolo: 50,
    autoPan: 25,
    filterMod: 10,
    depth: 50,
    mix: 100,
  });
  assert.equal(motion.tremoloDepth, 0.25);
  assert.equal(motion.panDepth, 0.125);
  assert.equal(motion.filterDepth, 0.05);
  assert.ok(motion.filterFreq >= 80 && motion.filterFreq <= 18000);

  const master = computeMasterParams({ ...DEFAULT_MASTER_SETTINGS, output: 6, ceiling: -3 });
  assert.ok(Math.abs(master.outputGain - dbToGain(6)) < 1e-9);
  assert.equal(master.ceilingDb, -3);
  assert.ok(Math.abs(master.ceilingGain - dbToGain(-3)) < 1e-9);
  assert.equal(master.globalBypass, false);
});

test('helpers and pre-audio snapshots stay finite', () => {
  assert.equal(clamp(2, 0, 1), 1);
  assert.equal(clamp(Number.NaN, 0, 1), 0);

  const dna = defaultDnaSnapshot();
  assert.equal(dna.source, 'idle');
  assert.equal(dna.real.rmsDb, -60);
  assert.equal(dna.inferred.genre, 'Unknown');
  assert.deepEqual(dna.recommendations, []);
  assert.equal(dna.capturedAt, 0);
});
