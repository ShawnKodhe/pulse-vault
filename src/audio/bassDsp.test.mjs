import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BASS_PRESETS,
  DEFAULT_BASS_SETTINGS,
  analyzeBassSignal,
  analyzeTimeDomain,
  computeBassParams,
  computeIntelligentAdjustments,
  computeKickEnvelope,
  computeKickTrigger,
  computeSpectralBands,
  createSaturationCurve,
  createSubHarmonicCurve,
  isBassProcessing,
  loudnessMatchGain,
  neutralBassParams,
  neutralIntelligentAdjustments,
  settingsForPreset,
} from './bassDsp.ts';

const baseBands = {
  subDb: -30,
  bassDb: -34,
  upperBassDb: -40,
  warmthDb: -42,
  lowMidDb: -50,
  midDb: -48,
  presenceDb: -44,
};

const baseTime = {
  rms: 0.08,
  rmsDb: -22,
  peak: 0.4,
  peakDb: -8,
  clipping: 0,
  crestDb: 14,
};

test('ships exactly the eight requested presets with unique ids', () => {
  assert.equal(BASS_PRESETS.length, 8);
  assert.equal(new Set(BASS_PRESETS.map((preset) => preset.id)).size, 8);
  for (const preset of BASS_PRESETS) {
    assert.ok(preset.name.length > 0);
    assert.ok(preset.description.length > 0);
    assert.ok(preset.settings.intensity >= 0 && preset.settings.intensity <= 100);
    assert.ok(preset.settings.depth >= 0 && preset.settings.depth <= 100);
    assert.ok(preset.settings.punch >= 0 && preset.settings.punch <= 100);
    assert.ok(preset.settings.warmth >= 0 && preset.settings.warmth <= 100);
    assert.ok(preset.settings.tightness >= 0 && preset.settings.tightness <= 100);
  }
});

test('disabled and bypassed settings are bit-for-bit neutral', () => {
  const neutral = neutralBassParams();
  assert.equal(isBassProcessing(DEFAULT_BASS_SETTINGS), false);
  assert.deepEqual(computeBassParams(DEFAULT_BASS_SETTINGS), neutral);

  const enabled = settingsForPreset('edm');
  assert.equal(isBassProcessing(enabled), true);
  const bypassed = { ...enabled, bypass: true };
  assert.equal(isBassProcessing(bypassed), false);
  assert.deepEqual(computeBassParams(bypassed), neutral);
});

test('intensity scales the enhancement and 0 is effectively neutral', () => {
  const preset = settingsForPreset('punchy-hiphop');
  const zero = computeBassParams({ ...preset, intensity: 0 });
  const half = computeBassParams({ ...preset, intensity: 50 });
  const full = computeBassParams({ ...preset, intensity: 100 });

  assert.equal(zero.subShelfGain, 0);
  assert.equal(zero.punchGain, 0);
  assert.equal(zero.saturationWet, 0);
  assert.equal(zero.sidechainDepth, 0);
  assert.ok(half.subShelfGain < full.subShelfGain);
  assert.ok(half.punchGain < full.punchGain);
  assert.ok(full.subShelfGain > 0);
  assert.ok(full.saturationWet > 0);
  assert.ok(full.bassMakeup > 1);
});

test('depth, punch, warmth and tightness each target their own band', () => {
  const preset = settingsForPreset('balanced');

  const shallow = computeBassParams({ ...preset, depth: 10 });
  const deep = computeBassParams({ ...preset, depth: 100 });
  assert.ok(deep.subShelfGain > shallow.subShelfGain);
  assert.ok(deep.subDepthGain > shallow.subDepthGain);

  const soft = computeBassParams({ ...preset, punch: 10 });
  const hard = computeBassParams({ ...preset, punch: 100 });
  assert.ok(hard.punchGain > soft.punchGain);
  assert.ok(hard.saturationDrive > soft.saturationDrive);

  const cold = computeBassParams({ ...preset, warmth: 10 });
  const warm = computeBassParams({ ...preset, warmth: 100 });
  assert.ok(warm.warmthGain > cold.warmthGain);

  const loose = computeBassParams({ ...preset, tightness: 10 });
  const tight = computeBassParams({ ...preset, tightness: 100 });
  assert.ok(tight.punchQ > loose.punchQ);
  assert.ok(tight.tightGain < loose.tightGain);
  assert.ok(tight.warmthGain < loose.warmthGain);
});

test('sub harmonics can be disabled independently', () => {
  const preset = settingsForPreset('deep-subwoofer');
  assert.ok(computeBassParams({ ...preset, subHarmonics: true }).subHarmonicGain > 0);
  assert.equal(computeBassParams({ ...preset, subHarmonics: false }).subHarmonicGain, 0);
});

test('sidechain follows its switch and amount', () => {
  const preset = settingsForPreset('edm');
  const off = computeBassParams({ ...preset, sidechain: false });
  const soft = computeBassParams({ ...preset, sidechain: true, sidechainAmount: 10 });
  const hard = computeBassParams({ ...preset, sidechain: true, sidechainAmount: 100 });

  assert.equal(off.sidechainDepth, 0);
  assert.ok(soft.sidechainDepth > 0);
  assert.ok(hard.sidechainDepth > soft.sidechainDepth);
});

test('all presets map to finite, in-range node parameters', () => {
  for (const preset of BASS_PRESETS) {
    const params = computeBassParams(settingsForPreset(preset.id));
    for (const [key, value] of Object.entries(params)) {
      assert.equal(Number.isFinite(value), true, `${preset.id}.${key} is not finite`);
    }
    assert.ok(params.sidechainAttack >= 0.001 && params.sidechainAttack <= 0.08);
    assert.ok(params.sidechainRelease >= 0.04 && params.sidechainRelease <= 0.6);
    assert.ok(params.limiterThreshold < 0);
  }
});

test('spectrum band extraction separates sub-bass from presence', () => {
  const fftSize = 2048;
  const sampleRate = 48000;
  const data = new Float32Array(fftSize / 2).fill(-120);
  // 23.4 Hz - 70 Hz bins are hot.
  data[1] = 0;
  data[2] = 0;
  data[3] = 0;

  const bands = computeSpectralBands(data, sampleRate, fftSize);
  assert.ok(bands.subDb > -20);
  assert.ok(bands.bassDb > -20);
  assert.ok(bands.subDb > bands.presenceDb + 60);
  assert.ok(bands.midDb < -100);
});

test('time-domain analysis detects RMS, peak and clipping', () => {
  const clean = analyzeTimeDomain(new Float32Array(64).fill(0.5));
  assert.ok(Math.abs(clean.rms - 0.5) < 1e-6);
  assert.ok(Math.abs(clean.peak - 0.5) < 1e-6);
  assert.equal(clean.clipping, 0);
  assert.ok(clean.crestDb < 0.001);

  const clipped = analyzeTimeDomain(new Float32Array([1, -1, 1, -1, 0, 0]));
  assert.equal(clipped.clipping, 4 / 6);
  assert.ok(clipped.peak === 1);
});

test('analysis detects excessive sub energy and kick overlap', () => {
  const analysis = analyzeBassSignal({
    bands: baseBands,
    time: baseTime,
    previousBassDb: -30,
    sidechainThreshold: -38,
  });

  assert.ok(analysis.subExcess > 0);
  assert.ok(analysis.bassSustain > 0);
  assert.ok(analysis.kick > 0);
  assert.ok(analysis.kickOverlap > 0);
  assert.ok(analysis.buildup >= 0);
  assert.ok(analysis.masking >= 0);
  assert.ok(analysis.distortion >= 0);
});

test('intelligent mode only applies corrective moves when enabled', () => {
  const settings = settingsForPreset('balanced');
  const noisy = analyzeBassSignal({
    bands: { ...baseBands, subDb: -8 },
    time: { ...baseTime, clipping: 0.03, peak: 1 },
    previousBassDb: -30,
    sidechainThreshold: -38,
  });

  const off = computeIntelligentAdjustments({ ...settings, intelligent: false }, noisy);
  assert.deepEqual(off, neutralIntelligentAdjustments());

  const on = computeIntelligentAdjustments({ ...settings, intelligent: true }, noisy);
  assert.equal(on.active, true);
  assert.ok(on.subCut < 0);
  assert.ok(on.maskingCut <= 0);
  assert.ok(on.saturationScale < 1);
  assert.ok(on.outputScale < 1);
});

test('kick trigger requires both level and a fast rise', () => {
  const slam = computeKickTrigger(-20, -30, -38);
  const steady = computeKickTrigger(-20, -20, -38);
  const quiet = computeKickTrigger(-55, -60, -38);

  assert.equal(slam, 1);
  assert.ok(slam > steady);
  assert.equal(quiet, 0);
});

test('sidechain envelope attacks fast and releases slowly', () => {
  const attacked = computeKickEnvelope(0, 1, 0.03, 2, 300);
  const released = computeKickEnvelope(1, 0, 0.03, 2, 300);

  assert.ok(attacked > 0.9);
  assert.ok(1 - released < 0.2);
});

test('loudness matching is bounded and silent-safe', () => {
  assert.equal(loudnessMatchGain(-12, -12), 1);
  assert.equal(loudnessMatchGain(-120, -20), 1);
  assert.equal(loudnessMatchGain(-6, -18), 2.2);
  assert.ok(loudnessMatchGain(-18, -6) < 1);
});

test('saturation curves are bounded; the main curve is symmetric', () => {
  const curve = createSaturationCurve(6);
  const size = curve.length;
  for (let index = 0; index < size; index++) {
    assert.ok(Math.abs(curve[index]) <= 1.0001);
    assert.ok(Math.abs(curve[index] + curve[size - 1 - index]) < 1e-6);
  }
  assert.ok(Math.abs(curve[size / 2 - 1] + curve[size / 2]) < 1e-6);

  const harmonics = createSubHarmonicCurve(5);
  for (const value of harmonics) {
    assert.ok(value >= 0 && value <= 1.0001);
  }
});
