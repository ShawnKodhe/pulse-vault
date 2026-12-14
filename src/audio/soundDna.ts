import type {
  DnaRecommendation,
  SoundDnaInferred,
  SoundDnaReal,
  SoundDnaSnapshot,
} from '../types/effects';
import { clamp, clamp01, defaultDnaSnapshot } from './effectsDsp.ts';

/**
 * SOUND DNA - measurement and interpretation.
 *
 * The `real` section is measured directly from analyser data: peak, RMS, crest
 * factor, spectral balance, stereo correlation and dynamic range. The
 * `inferred` section is explicitly a heuristic interpretation, and every
 * recommendation is a suggestion that the interface must apply with consent.
 */

export interface DnaMeasurementInput {
  freqData: Float32Array | null;
  sampleRate: number;
  fftSize: number;
  peakDb: number;
  rmsDb: number;
  crestDb: number;
  correlation: number;
}

const bandEnergy = (
  freqData: Float32Array,
  sampleRate: number,
  fftSize: number,
  lowHz: number,
  highHz: number,
): number => {
  const binHz = sampleRate / fftSize;
  const start = Math.max(1, Math.floor(lowHz / binHz));
  const end = Math.min(freqData.length - 1, Math.ceil(highHz / binHz));
  if (end <= start) return 0;
  let sum = 0;
  let count = 0;
  for (let index = start; index <= end; index++) {
    // Float frequency data is dBFS; convert back to linear power.
    const db = Number.isFinite(freqData[index]) ? freqData[index] : -140;
    sum += Math.pow(10, db / 20);
    count += 1;
  }
  return count ? sum / count : 0;
};

export function spectralBalance(
  freqData: Float32Array,
  sampleRate: number,
  fftSize: number,
): { low: number; mid: number; high: number; lowPct: number; midPct: number; highPct: number } {
  const low = bandEnergy(freqData, sampleRate, fftSize, 20, 250);
  const mid = bandEnergy(freqData, sampleRate, fftSize, 250, 4000);
  const high = bandEnergy(freqData, sampleRate, fftSize, 4000, 16000);
  const total = low + mid + high;
  // Anything at or below the -140 dBFS analyser floor is silence, not an
  // evenly balanced spectrum. Without this guard silence reads as 33/33/33.
  if (total <= 1e-6) {
    return { low, mid, high, lowPct: 0, midPct: 0, highPct: 0 };
  }
  return {
    low,
    mid,
    high,
    lowPct: Math.round((low / total) * 100),
    midPct: Math.round((mid / total) * 100),
    highPct: Math.round((high / total) * 100),
  };
}

export function inferSoundDna(real: SoundDnaReal): SoundDnaInferred {
  const { lowPct, midPct, highPct, crestDb, stereoCorrelation, rmsDb } = real;

  let character = 'Balanced';
  if (lowPct >= 48) character = 'Bass-forward';
  else if (highPct >= 34) character = 'Bright / open';
  else if (midPct >= 52) character = 'Mid-forward';
  if (stereoCorrelation < 0.15) character = 'Wide / phasey';
  else if (stereoCorrelation > 0.92 && crestDb > 9) character = 'Punchy centre';

  let genre = 'Pop / crossover';
  if (lowPct >= 48 && crestDb >= 10) genre = 'Hip-Hop / Electronic';
  else if (lowPct >= 44 && crestDb < 9) genre = 'Club / Dance';
  else if (midPct >= 52 && highPct < 22) genre = 'Vocal / Acoustic';
  else if (highPct >= 30 && crestDb >= 12) genre = 'Rock / Metal';
  else if (stereoCorrelation < 0.2 && crestDb < 10) genre = 'Ambient / Cinematic';
  else if (highPct >= 30) genre = 'Pop / Bright';

  const energy = rmsDb > -12 ? 'Very loud' : rmsDb > -18 ? 'Loud' : rmsDb > -28 ? 'Moderate' : 'Quiet';

  const notes: string[] = [];
  if (lowPct >= 48) notes.push('Low end dominates the measured spectrum.');
  if (highPct <= 16) notes.push('The top end is restrained; there is room for air.');
  if (highPct >= 34) notes.push('The top end is very present; watch for harshness.');
  if (crestDb >= 14) notes.push('High crest factor: transients are strong and punchy.');
  if (crestDb < 6) notes.push('Low crest factor: the signal is already heavily compressed.');
  if (stereoCorrelation < 0.1) notes.push('Very wide image; check mono compatibility.');
  if (stereoCorrelation > 0.9) notes.push('Mostly centred image; widening could add space.');
  if (!notes.length) notes.push('The measured balance is even across the spectrum.');

  return { character, genre, energy, notes };
}

export function buildRecommendations(real: SoundDnaReal): DnaRecommendation[] {
  const out: DnaRecommendation[] = [];
  const { lowPct, midPct, highPct, crestDb, stereoCorrelation, peakDb } = real;

  if (lowPct >= 48) {
    out.push({
      id: 'tighten-low',
      label: 'Tighten the low end',
      reason: `Lows measure ${lowPct}% of the spectrum. A small low-shelf cut can restore balance.`,
      module: 'frequency',
      patch: { enabled: true, mode: 'parametric', lowShelf: -3, highPass: 32, dynamic: true, dynamicAmount: 24 },
    });
  }

  if (highPct <= 16) {
    out.push({
      id: 'add-air',
      label: 'Add air and openness',
      reason: `Highs measure only ${highPct}%. A gentle high shelf can open the top.`,
      module: 'frequency',
      patch: { enabled: true, mode: 'parametric', highShelf: 2.5, lowPass: 20000 },
    });
  } else if (highPct >= 36) {
    out.push({
      id: 'soften-top',
      label: 'Soften the top end',
      reason: `Highs measure ${highPct}%. Reducing them can remove harshness.`,
      module: 'frequency',
      patch: { enabled: true, mode: 'parametric', highShelf: -2.5, lowPass: 17500 },
    });
  }

  if (stereoCorrelation > 0.9) {
    out.push({
      id: 'widen-image',
      label: 'Open the stereo image',
      reason: 'The signal is almost centred. A subtle width lift adds space without phase trouble.',
      module: 'spatial',
      patch: { enabled: true, width: 125, centre: 100, depth: 16 },
    });
  } else if (stereoCorrelation < 0.1) {
    out.push({
      id: 'protect-mono',
      label: 'Protect mono compatibility',
      reason: 'The image is very wide and may collapse in mono. Narrow the sides slightly.',
      module: 'spatial',
      patch: { enabled: true, width: 82, centre: 108, depth: 8 },
    });
  }

  if (crestDb >= 15) {
    out.push({
      id: 'glue-dynamics',
      label: 'Glue the dynamics',
      reason: `Crest factor is ${crestDb.toFixed(1)} dB. Gentle vintage compression can add cohesion.`,
      module: 'vintage',
      patch: { enabled: true, tape: true, compression: 34, mix: 26, drive: 28 },
    });
  }

  if (midPct >= 52 && highPct >= 22 && stereoCorrelation >= 0.2) {
    out.push({
      id: 'add-depth',
      label: 'Add depth',
      reason: 'A short room reverb can sit the mid-forward signal in a space.',
      module: 'atmosphere',
      patch: { enabled: true, type: 'room', mode: 'convolution', mix: 18, size: 38, decay: 28, ducking: true },
    });
  }

  if (peakDb > -1) {
    out.push({
      id: 'protect-peaks',
      label: 'Protect output peaks',
      reason: 'Peaks are close to full scale. The master limiter and auto gain can keep them safe.',
      module: 'master',
      patch: { limiter: true, autoGain: true, ceiling: -1, targetPeak: -1 },
    });
  }

  return out.slice(0, 4);
}

export function analyseSoundDna(input: DnaMeasurementInput): SoundDnaSnapshot {
  const freqData = input.freqData;
  if (!freqData || freqData.length < 8 || input.rmsDb <= -70) {
    return defaultDnaSnapshot();
  }

  const balance = spectralBalance(freqData, input.sampleRate, input.fftSize);
  const real: SoundDnaReal = {
    peakDb: clamp(Number.isFinite(input.peakDb) ? input.peakDb : -60, -60, 6),
    rmsDb: clamp(Number.isFinite(input.rmsDb) ? input.rmsDb : -60, -60, 6),
    crestDb: clamp(Number.isFinite(input.crestDb) ? input.crestDb : 0, 0, 40),
    lowPct: balance.lowPct,
    midPct: balance.midPct,
    highPct: balance.highPct,
    stereoCorrelation: clamp(Number.isFinite(input.correlation) ? input.correlation : 0, -1, 1),
    dynamicRangeDb: clamp(
      (Number.isFinite(input.peakDb) ? input.peakDb : -60) -
        (Number.isFinite(input.rmsDb) ? input.rmsDb : -60),
      0,
      60,
    ),
  };

  return {
    real,
    inferred: inferSoundDna(real),
    recommendations: buildRecommendations(real),
    capturedAt: Date.now(),
    source: 'live',
  };
}

/** 0-1 confidence used by the interface to show how settled a reading is. */
export function dnaConfidence(snapshot: SoundDnaSnapshot): number {
  if (snapshot.source !== 'live') return 0;
  const { rmsDb, peakDb } = snapshot.real;
  return clamp01((rmsDb + 60) / 40) * clamp01((peakDb + 60) / 50);
}
