import test from 'node:test';
import assert from 'node:assert/strict';

import {
  analyseSoundDna,
  buildRecommendations,
  dnaConfidence,
  inferSoundDna,
  spectralBalance,
} from './soundDna.ts';
import { defaultDnaSnapshot } from './effectsDsp.ts';

/**
 * Sound DNA must never blur measurement and interpretation. `real` comes only
 * from analyser data, `inferred` is a heuristic, and recommendations are
 * suggestions that include the exact module patch they would apply.
 */

const SAMPLE_RATE = 48000;
const FFT_SIZE = 1024;

const spectrum = (levels) => {
  const bins = FFT_SIZE / 2;
  const binHz = SAMPLE_RATE / FFT_SIZE;
  const data = new Float32Array(bins).fill(-120);
  for (let index = 0; index < bins; index++) {
    const hz = index * binHz;
    if (hz >= 20 && hz <= 250) data[index] = levels.low ?? -120;
    else if (hz > 250 && hz <= 4000) data[index] = levels.mid ?? -120;
    else if (hz > 4000 && hz <= 16000) data[index] = levels.high ?? -120;
  }
  return data;
};

const measure = (levels, overrides = {}) =>
  analyseSoundDna({
    freqData: spectrum(levels),
    sampleRate: SAMPLE_RATE,
    fftSize: FFT_SIZE,
    peakDb: -3,
    rmsDb: -16,
    crestDb: 10,
    correlation: 0.5,
    ...overrides,
  });

test('spectral balance measures the three bands without inference', () => {
  const low = spectralBalance(spectrum({ low: -20 }), SAMPLE_RATE, FFT_SIZE);
  assert.ok(low.lowPct > 90, `low ${low.lowPct}`);
  assert.ok(low.midPct < 10);
  assert.ok(low.highPct < 10);

  const mid = spectralBalance(spectrum({ mid: -20 }), SAMPLE_RATE, FFT_SIZE);
  assert.ok(mid.midPct > 80, `mid ${mid.midPct}`);

  const high = spectralBalance(spectrum({ high: -20 }), SAMPLE_RATE, FFT_SIZE);
  assert.ok(high.highPct > 60, `high ${high.highPct}`);

  const silent = spectralBalance(new Float32Array(FFT_SIZE / 2).fill(-140), SAMPLE_RATE, FFT_SIZE);
  assert.equal(silent.lowPct, 0);
  assert.equal(silent.midPct, 0);
  assert.equal(silent.highPct, 0);
});

test('live measurements clamp analyser values and keep real fields separate', () => {
  const snapshot = measure({ low: -20 }, {
    peakDb: 20,
    rmsDb: 10,
    crestDb: 100,
    correlation: 4,
  });

  assert.equal(snapshot.source, 'live');
  assert.ok(snapshot.capturedAt > 0);
  assert.equal(snapshot.real.peakDb, 6);
  assert.equal(snapshot.real.rmsDb, 6);
  assert.equal(snapshot.real.crestDb, 40);
  assert.equal(snapshot.real.stereoCorrelation, 1);
  assert.ok(snapshot.real.lowPct > snapshot.real.highPct);
  assert.equal(snapshot.real.dynamicRangeDb, 10);

  // Interpretation must never masquerade as a measurement.
  assert.equal(typeof snapshot.inferred.character, 'string');
  assert.equal(typeof snapshot.inferred.genre, 'string');
  assert.ok(Array.isArray(snapshot.inferred.notes));
});

test('quiet input stays idle and never produces stale recommendations', () => {
  const idle = measure({ low: -20 }, { rmsDb: -90 });
  assert.equal(idle.source, 'idle');
  assert.deepEqual(idle.recommendations, []);
  assert.equal(idle.capturedAt, 0);
  assert.deepEqual(idle, defaultDnaSnapshot());

  const noSpectrum = analyseSoundDna({
    freqData: null,
    sampleRate: SAMPLE_RATE,
    fftSize: FFT_SIZE,
    peakDb: 0,
    rmsDb: -10,
    crestDb: 8,
    correlation: 0.5,
  });
  assert.equal(noSpectrum.source, 'idle');
});

test('interpretation follows spectral balance and crest factor', () => {
  const bass = inferSoundDna({
    peakDb: -1,
    rmsDb: -12,
    crestDb: 12,
    lowPct: 55,
    midPct: 30,
    highPct: 15,
    stereoCorrelation: 0.8,
    dynamicRangeDb: 11,
  });
  assert.equal(bass.character, 'Bass-forward');
  assert.equal(bass.genre, 'Hip-Hop / Electronic');
  assert.equal(bass.energy, 'Loud');
  assert.ok(bass.notes.some((note) => note.includes('Low end dominates')));

  const wide = inferSoundDna({
    peakDb: -6,
    rmsDb: -24,
    crestDb: 18,
    lowPct: 30,
    midPct: 40,
    highPct: 30,
    stereoCorrelation: 0.02,
    dynamicRangeDb: 18,
  });
  assert.equal(wide.character, 'Wide / phasey');
  assert.equal(wide.energy, 'Moderate');
  assert.ok(wide.notes.some((note) => note.includes('mono compatibility')));

  const compressed = inferSoundDna({
    peakDb: -1,
    rmsDb: -6,
    crestDb: 3,
    lowPct: 30,
    midPct: 45,
    highPct: 25,
    stereoCorrelation: 0.95,
    dynamicRangeDb: 5,
  });
  assert.equal(compressed.energy, 'Very loud');
  assert.ok(compressed.notes.some((note) => note.includes('heavily compressed')));
});

test('recommendations name the module and a real, non-empty patch', () => {
  const hot = buildRecommendations({
    peakDb: 0,
    rmsDb: -10,
    crestDb: 11,
    lowPct: 60,
    midPct: 28,
    highPct: 12,
    stereoCorrelation: 0.95,
    dynamicRangeDb: 10,
  });
  const ids = hot.map((item) => item.id);
  assert.ok(ids.includes('tighten-low'));
  assert.ok(ids.includes('add-air'));
  assert.ok(ids.includes('widen-image'));
  assert.ok(ids.includes('protect-peaks'));
  assert.ok(hot.length <= 4, 'recommendation list must stay short');

  for (const recommendation of hot) {
    assert.ok(recommendation.label.length > 0);
    assert.ok(recommendation.reason.length > 0);
    assert.ok(
      ['frequency', 'spatial', 'vintage', 'atmosphere', 'motion', 'master'].includes(
        recommendation.module,
      ),
    );
    assert.ok(Object.keys(recommendation.patch).length > 0);
  }

  const peak = hot.find((item) => item.id === 'protect-peaks');
  assert.equal(peak.module, 'master');
  assert.equal(peak.patch.limiter, true);
  assert.equal(peak.patch.autoGain, true);

  const wide = buildRecommendations({
    peakDb: -8,
    rmsDb: -20,
    crestDb: 16,
    lowPct: 25,
    midPct: 35,
    highPct: 40,
    stereoCorrelation: 0.02,
    dynamicRangeDb: 12,
  });
  const wideIds = wide.map((item) => item.id);
  assert.ok(wideIds.includes('soften-top'));
  assert.ok(wideIds.includes('protect-mono'));
  assert.ok(wideIds.includes('glue-dynamics'));
});

test('analysis is stable, bounded and confidence aware', () => {
  const snapshot = measure({ low: -30, mid: -25, high: -35 }, {
    peakDb: -1,
    rmsDb: -12,
    crestDb: 11,
    correlation: 0.7,
  });
  assert.equal(snapshot.source, 'live');
  assert.ok(dnaConfidence(snapshot) > 0);
  assert.ok(dnaConfidence(snapshot) <= 1);
  assert.equal(dnaConfidence(defaultDnaSnapshot()), 0);

  for (const value of Object.values(snapshot.real)) {
    assert.ok(Number.isFinite(value));
  }
  const total = snapshot.real.lowPct + snapshot.real.midPct + snapshot.real.highPct;
  assert.ok(total >= 99 && total <= 101, `spectral percentages should sum to ~100: ${total}`);
});
