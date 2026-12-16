import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_GRIT_SETTINGS,
  GRIT_PRESETS,
  computeGritDynamics,
  computeGritParams,
  createCrunchCurve,
  createDistortionCurve,
  createSafetyCurve,
  createSaturationCurve,
  createTextureCurve,
  curveMakeupGain,
  curveSlope,
  gritLoudnessMatchGain,
  isGritProcessing,
  neutralGritDynamics,
  neutralGritParams,
  settingsForGritPreset,
} from './gritDsp.ts';

const modes = ['soft', 'hard', 'asymmetric', 'diode', 'fold'];

test('ships exactly the eight requested grit profiles with unique ids', () => {
  assert.equal(GRIT_PRESETS.length, 8);
  assert.equal(new Set(GRIT_PRESETS.map((preset) => preset.id)).size, 8);
  for (const preset of GRIT_PRESETS) {
    assert.ok(preset.name.length > 0);
    assert.ok(preset.description.length > 0);
    for (const key of ['grit', 'distortion', 'saturation', 'bassDrive', 'texture', 'crunch', 'tone', 'mix']) {
      const value = preset.settings[key];
      assert.ok(value >= 0 && value <= 100, `${preset.id}.${key} out of range`);
    }
    assert.ok(preset.settings.output >= -12 && preset.settings.output <= 6);
    assert.ok(modes.includes(preset.settings.curve));
    assert.ok(['tape', 'tube'].includes(preset.settings.saturationType));
    assert.ok([2, 4].includes(preset.settings.oversample));
  }

  const signatures = new Set(GRIT_PRESETS.map((preset) => JSON.stringify(preset.settings)));
  assert.equal(signatures.size, 8);
});

test('disabled, bypassed and fully dry settings are bit-for-bit neutral', () => {
  const neutral = neutralGritParams();
  assert.equal(isGritProcessing(DEFAULT_GRIT_SETTINGS), false);
  assert.deepEqual(computeGritParams(DEFAULT_GRIT_SETTINGS), neutral);

  const enabled = settingsForGritPreset('dirty-bass');
  assert.equal(isGritProcessing(enabled), true);

  const bypassed = { ...enabled, bypass: true };
  assert.equal(isGritProcessing(bypassed), false);
  assert.deepEqual(computeGritParams(bypassed), neutral);

  const dry = { ...enabled, mix: 0 };
  assert.equal(isGritProcessing(dry), false);
  assert.deepEqual(computeGritParams(dry), neutral);
});

test('grit is a real macro that scales every nonlinear stage', () => {
  const preset = settingsForGritPreset('industrial-grit');
  const soft = computeGritParams({ ...preset, grit: 5 });
  const hard = computeGritParams({ ...preset, grit: 100 });

  assert.ok(hard.lowCurveAmount > soft.lowCurveAmount);
  assert.ok(hard.saturationCurveAmount > soft.saturationCurveAmount);
  assert.ok(hard.distortionCurveAmount > soft.distortionCurveAmount);
  assert.ok(hard.crunchCurveAmount > soft.crunchCurveAmount);
  assert.ok(hard.textureCurveAmount > soft.textureCurveAmount);
  assert.ok(hard.harmonicGain > soft.harmonicGain);
  assert.ok(hard.lowWetGain > soft.lowWetGain);
});

test('distortion, saturation, bass drive, texture and crunch own their stages', () => {
  const preset = settingsForGritPreset('analog-warmth');
  const base = { ...preset, textureNoise: true, lofi: true };

  const noDist = computeGritParams({ ...base, distortion: 0 });
  const fullDist = computeGritParams({ ...base, distortion: 100 });
  assert.ok(fullDist.distortionCurveAmount > noDist.distortionCurveAmount);
  assert.ok(fullDist.distWetGain > noDist.distWetGain);
  assert.ok(fullDist.midCompRatio > noDist.midCompRatio);

  const noSat = computeGritParams({ ...base, saturation: 0 });
  const fullSat = computeGritParams({ ...base, saturation: 100 });
  assert.ok(fullSat.saturationCurveAmount > noSat.saturationCurveAmount);
  assert.ok(fullSat.satWetGain > noSat.satWetGain);

  const noBass = computeGritParams({ ...base, bassDrive: 0 });
  const fullBass = computeGritParams({ ...base, bassDrive: 100 });
  assert.ok(fullBass.lowCurveAmount > noBass.lowCurveAmount);
  assert.ok(fullBass.lowWetGain > noBass.lowWetGain);
  assert.ok(fullBass.lowCompRatio > noBass.lowCompRatio);

  const noTexture = computeGritParams({ ...base, texture: 0 });
  const fullTexture = computeGritParams({ ...base, texture: 100 });
  assert.ok(fullTexture.textureCurveAmount > noTexture.textureCurveAmount);
  assert.ok(fullTexture.textureWetGain > noTexture.textureWetGain);
  assert.ok(fullTexture.noiseGain > noTexture.noiseGain);
  assert.ok(fullTexture.lofiCutoffHz < noTexture.lofiCutoffHz);

  const noCrunch = computeGritParams({ ...base, crunch: 0 });
  const fullCrunch = computeGritParams({ ...base, crunch: 100 });
  assert.ok(fullCrunch.crunchCurveAmount > noCrunch.crunchCurveAmount);
  assert.ok(fullCrunch.crunchWetGain > noCrunch.crunchWetGain);
  assert.ok(fullCrunch.crunchPostLP < noCrunch.crunchPostLP);
});

test('texture switches expose noise and lo-fi only when enabled', () => {
  const preset = settingsForGritPreset('tape-degradation');
  assert.equal(computeGritParams({ ...preset, textureNoise: false }).noiseGain, 0);
  assert.ok(computeGritParams({ ...preset, textureNoise: true }).noiseGain > 0);

  assert.equal(computeGritParams({ ...preset, lofi: false }).lofiCutoffHz, 20000);
  assert.ok(computeGritParams({ ...preset, lofi: true }).lofiCutoffHz < 20000);
});

test('tone, dry/wet, output and character controls map to real parameters', () => {
  const preset = settingsForGritPreset('analog-warmth');

  const dark = computeGritParams({ ...preset, tone: 10 });
  const bright = computeGritParams({ ...preset, tone: 90 });
  assert.ok(bright.toneLowDb < dark.toneLowDb);
  assert.ok(bright.toneHighDb > dark.toneHighDb);

  const dry = computeGritParams({ ...preset, mix: 20 });
  const wet = computeGritParams({ ...preset, mix: 90 });
  assert.ok(dry.dryGain > wet.dryGain);
  assert.ok(dry.wetGain < wet.wetGain);
  assert.ok(Math.abs(dry.dryGain + dry.wetGain - 1) < 1e-9);

  const quiet = computeGritParams({ ...preset, output: -9 });
  const loud = computeGritParams({ ...preset, output: 3 });
  assert.ok(loud.outputGain > quiet.outputGain);

  const tape = computeGritParams({ ...preset, saturationType: 'tape' });
  const tube = computeGritParams({ ...preset, saturationType: 'tube' });
  assert.equal(tape.saturationType, 'tape');
  assert.equal(tube.saturationType, 'tube');

  const curve = computeGritParams({ ...preset, curve: 'fold' });
  assert.equal(curve.distortionCurve, 'fold');

  // Oversampling is capped at 2x to keep mobile/PC playback stable.
  assert.equal(computeGritParams({ ...preset, oversample: 2 }).oversample, '2x');
  assert.equal(computeGritParams({ ...preset, oversample: 4 }).oversample, '2x');
});

test('all profiles map to finite, in-range node parameters', () => {
  for (const preset of GRIT_PRESETS) {
    const params = computeGritParams(settingsForGritPreset(preset.id));
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === 'number') {
        assert.equal(Number.isFinite(value), true, `${preset.id}.${key} is not finite`);
      }
    }
    assert.ok(params.dryGain >= 0 && params.dryGain <= 1);
    assert.ok(params.wetGain >= 0 && params.wetGain <= 1);
    assert.ok(params.limiterThreshold < 0);
    assert.ok(params.outputGain > 0);
    assert.ok(params.lowCompRatio >= 1);
    assert.ok(params.midCompRatio >= 1);
    assert.ok(params.highCompRatio >= 1);
    assert.ok(params.lowPostLP >= 300 && params.lowPostLP <= 500);
    assert.ok(params.lofiCutoffHz >= 2000 && params.lofiCutoffHz <= 20000);
  }
});

test('distortion curves are bounded, neutral at zero and transition smoothly', () => {
  for (const mode of modes) {
    const zero = createDistortionCurve(mode, 0, 1024);
    const half = createDistortionCurve(mode, 0.5, 1024);
    const full = createDistortionCurve(mode, 1, 1024);
    assert.equal(zero.length, 1024);

    for (let index = 0; index < zero.length; index++) {
      const x = (index / (zero.length - 1)) * 2 - 1;
      assert.ok(Math.abs(zero[index] - x) < 0.02, `${mode} zero amount is not identity`);
      for (const curve of [half, full]) {
        assert.ok(Number.isFinite(curve[index]));
        assert.ok(Math.abs(curve[index]) <= 1.0001);
      }
    }
    assert.ok(curveMakeupGain(zero) > 0.9 && curveMakeupGain(zero) < 1.1);
    assert.ok(Number.isFinite(curveSlope(full)));
  }
});

test('tape/tube, crunch, texture and safety curves stay bounded', () => {
  for (const type of ['tape', 'tube']) {
    for (const amount of [0, 0.25, 0.5, 1]) {
      const curve = createSaturationCurve(type, amount);
      for (const value of curve) {
        assert.ok(Number.isFinite(value));
        assert.ok(Math.abs(value) <= 1.0001);
      }
      assert.ok(curveMakeupGain(curve) > 0);
    }
  }

  for (const amount of [0, 0.5, 1]) {
    for (const curve of [createCrunchCurve(amount), createTextureCurve(amount)]) {
      for (const value of curve) {
        assert.ok(Number.isFinite(value));
        assert.ok(Math.abs(value) <= 1.0001);
      }
      assert.ok(curveMakeupGain(curve) > 0);
    }
  }

  const safety = createSafetyCurve();
  for (let index = 0; index < safety.length; index++) {
    assert.ok(Number.isFinite(safety[index]));
    assert.ok(Math.abs(safety[index]) <= 1.0001);
  }
  assert.ok(Math.abs(safety[0]) < 1);
  assert.ok(Math.abs(safety[safety.length - 1]) < 1);
});

test('dynamic preservation backs off excessive low end and protects vocals', () => {
  const neutral = computeGritDynamics({
    lowRmsDb: -30,
    inputRmsDb: -30,
    midRmsDb: -30,
    lowAmount: 0,
  });
  assert.deepEqual(neutral, neutralGritDynamics());

  const excessive = computeGritDynamics({
    lowRmsDb: -8,
    inputRmsDb: -28,
    midRmsDb: -24,
    lowAmount: 1,
  });
  assert.ok(excessive.lowWetScale < 0.7);
  assert.ok(excessive.lowCompThreshold < -16);
  assert.ok(excessive.lowCompRatio > 1.5);
  assert.ok(excessive.midWetScale <= 1);

  for (const value of Object.values(excessive)) {
    assert.ok(Number.isFinite(value));
  }
  assert.ok(excessive.lowWetScale >= 0 && excessive.lowWetScale <= 1);
  assert.ok(excessive.midWetScale >= 0 && excessive.midWetScale <= 1);
  assert.ok(excessive.lowCompThreshold >= -60 && excessive.lowCompThreshold <= 0);
  assert.ok(excessive.lowCompRatio >= 1 && excessive.lowCompRatio <= 20);
});

test('bypass loudness matching is bounded and silence-safe', () => {
  assert.equal(gritLoudnessMatchGain(-12, -12), 1);
  assert.equal(gritLoudnessMatchGain(-120, -20), 1);
  assert.equal(gritLoudnessMatchGain(-6, -18), 2.2);
  assert.ok(gritLoudnessMatchGain(-18, -6) < 1);
});
