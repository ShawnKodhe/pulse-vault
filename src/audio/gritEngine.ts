import {
  computeGritDynamics,
  computeGritParams,
  createCrunchCurve,
  createDistortionCurve,
  createSafetyCurve,
  createSaturationCurve,
  createTextureCurve,
  curveMakeupGain,
  DEFAULT_GRIT_SETTINGS,
  GRIT_HIGH_SPLIT_HZ,
  GRIT_LOW_SPLIT_HZ,
  gritLoudnessMatchGain,
  isGritProcessing,
  smoothGrit,
} from './gritDsp.ts';
import type { GritGraphParams } from './gritDsp';
import type { GritSettings } from '../types/grit';

/**
 * GRIT ENGINE - a fully independent parallel distortion/saturation module.
 *
 * The engine receives the output of the clean bass engine (or the untouched
 * source when the bass engine is off) and owns its own dry/wet buses, output
 * limiter and bypass. It never creates an AudioContext or a media element
 * source; both are supplied by AudioEngine so the page keeps exactly one of
 * each.
 *
 * Signal flow:
 *
 * input -> DC block -> LR4 frequency split
 *   low  (20-180 Hz)    -> bass saturation -> multiband compressor
 *   mid  (180-5.2 kHz)  -> analog saturation -> distortion -> crunch -> harmonics
 *   high (5.2 kHz+)     -> texture / noise / lo-fi bandwidth
 * -> dry bus + wet bus -> full-band dry/wet -> output trim -> limiter -> safety
 * -> independent bypass crossfade -> output
 */

export interface GritEngineHandle {
  input: AudioNode;
  output: AudioNode;
  update(settings: GritSettings): void;
  dispose(): void;
}

const ANALYSIS_INTERVAL_MS = 40;

function dbFromRms(samples: Float32Array): number {
  let sum = 0;
  for (let index = 0; index < samples.length; index++) {
    const sample = samples[index];
    sum += sample * sample;
  }
  const rms = Math.sqrt(sum / Math.max(1, samples.length));
  return rms > 0 ? 20 * Math.log10(rms) : -140;
}

function makeGain(ctx: AudioContext, value = 1): GainNode {
  const node = ctx.createGain();
  node.gain.value = value;
  return node;
}

function makeFilter(
  ctx: AudioContext,
  type: BiquadFilterType,
  frequency: number,
  q = 0.707,
): BiquadFilterNode {
  const node = ctx.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  node.Q.value = q;
  return node;
}

function makeCompressor(
  ctx: AudioContext,
  threshold: number,
  ratio: number,
  attack: number,
  release: number,
  knee = 6,
): DynamicsCompressorNode {
  const node = ctx.createDynamicsCompressor();
  node.threshold.value = threshold;
  node.ratio.value = ratio;
  node.attack.value = attack;
  node.release.value = release;
  node.knee.value = knee;
  return node;
}

function makeShaper(ctx: AudioContext, oversample: OverSampleType): WaveShaperNode {
  const node = ctx.createWaveShaper();
  node.oversample = oversample;
  return node;
}

function setParam(
  param: AudioParam | null,
  value: number,
  ctx: AudioContext,
  smoothing = 0.02,
) {
  if (!param) return;
  const safe = Number.isFinite(value) ? value : 0;
  try {
    param.setTargetAtTime(safe, ctx.currentTime, smoothing);
  } catch {
    param.value = safe;
  }
}

function setCurve(node: WaveShaperNode, curve: Float32Array<ArrayBuffer>) {
  try {
    node.curve = curve;
  } catch {
    // Some browsers reject very fast curve swaps; the previous curve is kept.
  }
}

/** Deterministic stereo noise bed for the texture stage. */
function createNoiseSource(ctx: AudioContext): AudioBufferSourceNode {
  const seconds = 3;
  const sampleRate = ctx.sampleRate;
  const buffer = ctx.createBuffer(2, Math.floor(sampleRate * seconds), sampleRate);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel);
    let seed = 0x9e3779b9 ^ (channel * 0x85ebca6b);
    for (let index = 0; index < data.length; index++) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      const value = (seed >>> 0) / 0xffffffff;
      data[index] = (value * 2 - 1) * 0.5;
    }
  }

  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.start();
  return source;
}

export function createGritEngine(ctx: AudioContext, initial: GritSettings): GritEngineHandle {
  let current: GritSettings = { ...DEFAULT_GRIT_SETTINGS, ...initial };
  let params: GritGraphParams = computeGritParams(current);

  const nodes: AudioNode[] = [];
  const track = <T extends AudioNode>(node: T): T => {
    nodes.push(node);
    return node;
  };

  // ---- Input / routing -----------------------------------------------------
  const input = track(makeGain(ctx));
  const dcBlock = track(makeFilter(ctx, 'highpass', 20, 0.707));

  // Linkwitz-Riley 4th-order splits. Both dry and wet paths are reconstructed
  // from the same split, so parallel recombination stays phase-coherent.
  const lowLp1 = track(makeFilter(ctx, 'lowpass', GRIT_LOW_SPLIT_HZ));
  const lowLp2 = track(makeFilter(ctx, 'lowpass', GRIT_LOW_SPLIT_HZ));

  const midHp1 = track(makeFilter(ctx, 'highpass', GRIT_LOW_SPLIT_HZ));
  const midHp2 = track(makeFilter(ctx, 'highpass', GRIT_LOW_SPLIT_HZ));
  const midLp1 = track(makeFilter(ctx, 'lowpass', GRIT_HIGH_SPLIT_HZ));
  const midLp2 = track(makeFilter(ctx, 'lowpass', GRIT_HIGH_SPLIT_HZ));

  const highHp1 = track(makeFilter(ctx, 'highpass', GRIT_HIGH_SPLIT_HZ));
  const highHp2 = track(makeFilter(ctx, 'highpass', GRIT_HIGH_SPLIT_HZ));

  const dryBus = track(makeGain(ctx, 1));
  const wetBus = track(makeGain(ctx, 1));

  input.connect(dcBlock);
  dcBlock.connect(lowLp1);
  lowLp1.connect(lowLp2);

  dcBlock.connect(midHp1);
  midHp1.connect(midHp2);
  midHp2.connect(midLp1);
  midLp1.connect(midLp2);

  dcBlock.connect(highHp1);
  highHp1.connect(highHp2);

  lowLp2.connect(dryBus);
  midLp2.connect(dryBus);
  highHp2.connect(dryBus);

  // ---- Low band: bass drive + dynamic control ------------------------------
  const lowClean = track(makeGain(ctx, 1));
  const lowSum = track(makeGain(ctx, 1));
  // 2x oversampling: stable on mobile CPUs (4x caused crackling/underruns).
  const lowShaper = track(makeShaper(ctx, '2x'));
  const lowDcBlock = track(makeFilter(ctx, 'highpass', 24, 0.707));
  const lowPostLp = track(makeFilter(ctx, 'lowpass', 320, 0.707));
  const lowPostGain = track(makeGain(ctx, 1));
  const lowWet = track(makeGain(ctx, 0));
  const lowComp = track(makeCompressor(ctx, -16, 1.5, 0.008, 0.14, 6));
  const lowMakeup = track(makeGain(ctx, 1));

  lowLp2.connect(lowClean);
  lowClean.connect(lowSum);
  lowLp2.connect(lowShaper);
  lowShaper.connect(lowDcBlock);
  lowDcBlock.connect(lowPostLp);
  lowPostLp.connect(lowPostGain);
  lowPostGain.connect(lowWet);
  lowWet.connect(lowSum);
  lowSum.connect(lowComp);
  lowComp.connect(lowMakeup);
  lowMakeup.connect(wetBus);

  // ---- Mid band: tone -> saturation -> distortion -> crunch -> harmonics ---
  const midToneLow = track(makeFilter(ctx, 'lowshelf', 320, 0.707));
  const midToneHigh = track(makeFilter(ctx, 'highshelf', 3200, 0.707));

  const satClean = track(makeGain(ctx, 1));
  const satSum = track(makeGain(ctx, 1));
  const satShaper = track(makeShaper(ctx, '2x'));
  const satDcBlock = track(makeFilter(ctx, 'highpass', 30, 0.707));
  const satPostGain = track(makeGain(ctx, 1));
  const satWet = track(makeGain(ctx, 0));

  const distClean = track(makeGain(ctx, 1));
  const distSum = track(makeGain(ctx, 1));
  const distShaper = track(makeShaper(ctx, '2x'));
  const distPostLp = track(makeFilter(ctx, 'lowpass', 11000, 0.707));
  const distPostGain = track(makeGain(ctx, 1));
  const distWet = track(makeGain(ctx, 0));

  const crunchClean = track(makeGain(ctx, 1));
  const crunchSum = track(makeGain(ctx, 1));
  const crunchShaper = track(makeShaper(ctx, '2x'));
  const crunchPostLp = track(makeFilter(ctx, 'lowpass', 18000, 0.707));
  const crunchPostGain = track(makeGain(ctx, 1));
  const crunchWet = track(makeGain(ctx, 0));

  const midBody = track(makeGain(ctx, 0.3));
  const midPreComp = track(makeGain(ctx, 1));
  const midComp = track(makeCompressor(ctx, -20, 1.5, 0.018, 0.2, 8));
  const midMakeup = track(makeGain(ctx, 0.9));

  midLp2.connect(midToneLow);
  midToneLow.connect(midToneHigh);

  midToneHigh.connect(satClean);
  satClean.connect(satSum);
  midToneHigh.connect(satShaper);
  satShaper.connect(satDcBlock);
  satDcBlock.connect(satPostGain);
  satPostGain.connect(satWet);
  satWet.connect(satSum);

  satSum.connect(distClean);
  distClean.connect(distSum);
  satSum.connect(distShaper);
  distShaper.connect(distPostLp);
  distPostLp.connect(distPostGain);
  distPostGain.connect(distWet);
  distWet.connect(distSum);

  distSum.connect(crunchClean);
  crunchClean.connect(crunchSum);
  distSum.connect(crunchShaper);
  crunchShaper.connect(crunchPostLp);
  crunchPostLp.connect(crunchPostGain);
  crunchPostGain.connect(crunchWet);
  crunchWet.connect(crunchSum);

  crunchSum.connect(midPreComp);
  midToneHigh.connect(midBody);
  midBody.connect(midPreComp);

  // Harmonic enhancement: a band-limited asymmetric path keeps the original
  // midrange intact while adding generated upper harmonics.
  const harmPreHp = track(makeFilter(ctx, 'highpass', 700, 0.707));
  const harmPreLp = track(makeFilter(ctx, 'lowpass', 3600, 0.707));
  const harmShaper = track(makeShaper(ctx, '2x'));
  const harmPostHp = track(makeFilter(ctx, 'highpass', 1200, 0.707));
  const harmPostGain = track(makeGain(ctx, 1));
  const harmGain = track(makeGain(ctx, 0));

  midToneHigh.connect(harmPreHp);
  harmPreHp.connect(harmPreLp);
  harmPreLp.connect(harmShaper);
  harmShaper.connect(harmPostHp);
  harmPostHp.connect(harmPostGain);
  harmPostGain.connect(harmGain);
  harmGain.connect(midPreComp);

  midPreComp.connect(midComp);
  midComp.connect(midMakeup);
  midMakeup.connect(wetBus);

  // ---- High band: texture, noise, lo-fi bandwidth --------------------------
  const highClean = track(makeGain(ctx, 1));
  const highSum = track(makeGain(ctx, 1));
  const highShaper = track(makeShaper(ctx, '2x'));
  const highPostHp = track(makeFilter(ctx, 'highpass', 2600, 0.707));
  const lofiLp = track(makeFilter(ctx, 'lowpass', 20000, 0.707));
  const highPostGain = track(makeGain(ctx, 1));
  const highWet = track(makeGain(ctx, 0));
  const highBody = track(makeGain(ctx, 0.3));
  const highComp = track(makeCompressor(ctx, -23, 1.3, 0.005, 0.12, 8));
  const highMakeup = track(makeGain(ctx, 0.92));

  highHp2.connect(highClean);
  highClean.connect(highSum);
  highHp2.connect(highShaper);
  highShaper.connect(highPostHp);
  highPostHp.connect(lofiLp);
  lofiLp.connect(highPostGain);
  highPostGain.connect(highWet);
  highWet.connect(highSum);
  highHp2.connect(highBody);
  highBody.connect(highSum);
  highSum.connect(highComp);
  highComp.connect(highMakeup);
  highMakeup.connect(wetBus);

  // Subtle band-limited noise bed for texture coloration.
  const noiseSource = createNoiseSource(ctx);
  const noiseHp = track(makeFilter(ctx, 'highpass', 2400, 0.707));
  const noiseLp = track(makeFilter(ctx, 'lowpass', 9000, 0.707));
  const noiseGain = track(makeGain(ctx, 0));
  noiseSource.connect(noiseHp);
  noiseHp.connect(noiseLp);
  noiseLp.connect(noiseGain);
  noiseGain.connect(highSum);

  // ---- Recombination, dry/wet, output protection ---------------------------
  const mixDry = track(makeGain(ctx, 0));
  const mixWet = track(makeGain(ctx, 1));
  const mixSum = track(makeGain(ctx, 1));
  dryBus.connect(mixDry);
  mixDry.connect(mixSum);
  wetBus.connect(mixWet);
  mixWet.connect(mixSum);

  const outputGain = track(makeGain(ctx, 1));
  const limiter = track(makeCompressor(ctx, -2.8, 20, 0.001, 0.09, 0));
  const safety = track(makeShaper(ctx, '2x'));
  setCurve(safety, createSafetyCurve());

  mixSum.connect(outputGain);
  outputGain.connect(limiter);
  limiter.connect(safety);

  // Independent bypass: disabled or A/B bypass routes the original input
  // directly, so the clean engine stays bit-transparent when GRIT is off.
  const wetFade = track(makeGain(ctx, 0));
  const bypassDry = track(makeGain(ctx, 1));
  const outSum = track(makeGain(ctx, 1));
  safety.connect(wetFade);
  wetFade.connect(outSum);
  input.connect(bypassDry);
  bypassDry.connect(outSum);

  // ---- Silent analysis taps ------------------------------------------------
  const inputAnalyser = track(ctx.createAnalyser());
  inputAnalyser.fftSize = 1024;
  inputAnalyser.smoothingTimeConstant = 0.2;

  const lowAnalyser = track(ctx.createAnalyser());
  lowAnalyser.fftSize = 1024;
  lowAnalyser.smoothingTimeConstant = 0.2;

  const midAnalyser = track(ctx.createAnalyser());
  midAnalyser.fftSize = 1024;
  midAnalyser.smoothingTimeConstant = 0.2;

  const wetAnalyser = track(ctx.createAnalyser());
  wetAnalyser.fftSize = 1024;

  const analysisSink = track(makeGain(ctx, 0));
  input.connect(inputAnalyser);
  lowLp2.connect(lowAnalyser);
  midLp2.connect(midAnalyser);
  safety.connect(wetAnalyser);
  inputAnalyser.connect(analysisSink);
  lowAnalyser.connect(analysisSink);
  midAnalyser.connect(analysisSink);
  wetAnalyser.connect(analysisSink);
  analysisSink.connect(ctx.destination);

  // ---- Parameter application ----------------------------------------------
  const curveKeys = {
    low: '',
    sat: '',
    dist: '',
    crunch: '',
    texture: '',
    harm: '',
  };

  const curveValue = (value: number) => Math.round(value * 1000) / 1000;

  function applyCurve(
    node: WaveShaperNode,
    gainNode: GainNode,
    key: 'low' | 'sat' | 'dist' | 'crunch' | 'texture' | 'harm',
    curve: Float32Array<ArrayBuffer>,
    signature: string,
    smoothing = 0.03,
  ) {
    if (curveKeys[key] !== signature) {
      setCurve(node, curve);
      curveKeys[key] = signature;
    }
    setParam(gainNode.gain, curveMakeupGain(curve), ctx, smoothing);
  }

  let smoothedLowWet = 1;
  let smoothedMidWet = 1;
  let smoothedDryMatch = 1;

  function applyParams() {
    // While A/B bypassed with loudness matching enabled, keep the wet chain
    // configured for the current tone so the analysis taps can compare the real
    // processed level against the input. Bypass only changes the output fade.
    const matchBypass = current.enabled && current.bypass && current.loudnessMatch;
    params = computeGritParams(matchBypass ? { ...current, bypass: false } : current);
    const p = params;

    lowShaper.oversample = p.oversample;
    satShaper.oversample = p.oversample;
    distShaper.oversample = p.oversample;
    crunchShaper.oversample = '2x';
    highShaper.oversample = '2x';
    harmShaper.oversample = '2x';

    applyCurve(
      lowShaper,
      lowPostGain,
      'low',
      createSaturationCurve(current.saturationType, p.lowCurveAmount),
      `${current.saturationType}:${curveValue(p.lowCurveAmount)}`,
    );
    applyCurve(
      satShaper,
      satPostGain,
      'sat',
      createSaturationCurve(current.saturationType, p.saturationCurveAmount),
      `${current.saturationType}:${curveValue(p.saturationCurveAmount)}`,
    );
    applyCurve(
      distShaper,
      distPostGain,
      'dist',
      createDistortionCurve(p.distortionCurve, p.distortionCurveAmount),
      `${p.distortionCurve}:${curveValue(p.distortionCurveAmount)}`,
    );
    applyCurve(
      crunchShaper,
      crunchPostGain,
      'crunch',
      createCrunchCurve(p.crunchCurveAmount),
      `${curveValue(p.crunchCurveAmount)}`,
    );
    applyCurve(
      highShaper,
      highPostGain,
      'texture',
      createTextureCurve(p.textureCurveAmount),
      `${curveValue(p.textureCurveAmount)}`,
    );
    applyCurve(
      harmShaper,
      harmPostGain,
      'harm',
      createDistortionCurve('asymmetric', p.harmonicCurveAmount),
      `${curveValue(p.harmonicCurveAmount)}`,
    );

    setParam(lowClean.gain, p.lowCleanGain, ctx);
    setParam(lowWet.gain, p.lowWetGain * smoothedLowWet, ctx);
    setParam(lowMakeup.gain, p.lowMakeup, ctx);
    setParam(lowPostLp.frequency, p.lowPostLP, ctx, 0.04);
    setParam(lowComp.threshold, p.lowCompThreshold, ctx, 0.05);
    setParam(lowComp.ratio, p.lowCompRatio, ctx, 0.05);
    setParam(lowComp.attack, p.lowCompAttack, ctx, 0.05);
    setParam(lowComp.release, p.lowCompRelease, ctx, 0.05);
    setParam(lowComp.knee, 6, ctx, 0.05);

    setParam(midToneLow.gain, p.toneLowDb, ctx);
    setParam(midToneHigh.gain, p.toneHighDb, ctx);

    setParam(satClean.gain, p.satCleanGain, ctx);
    setParam(satWet.gain, p.satWetGain, ctx);
    setParam(distClean.gain, p.distCleanGain, ctx);
    setParam(distWet.gain, p.distWetGain * smoothedMidWet, ctx);
    setParam(distPostLp.frequency, p.distPostLP, ctx, 0.04);
    setParam(crunchClean.gain, p.crunchCleanGain, ctx);
    setParam(crunchWet.gain, p.crunchWetGain, ctx);
    setParam(crunchPostLp.frequency, p.crunchPostLP, ctx, 0.04);

    setParam(midBody.gain, p.midBodyGain, ctx);
    setParam(midComp.threshold, p.midCompThreshold, ctx, 0.05);
    setParam(midComp.ratio, p.midCompRatio, ctx, 0.05);
    setParam(midComp.attack, p.midCompAttack, ctx, 0.05);
    setParam(midComp.release, p.midCompRelease, ctx, 0.05);
    setParam(midComp.knee, 8, ctx, 0.05);
    setParam(midMakeup.gain, p.midMakeup, ctx);

    setParam(harmGain.gain, p.harmonicGain, ctx);

    setParam(highClean.gain, p.textureCleanGain, ctx);
    setParam(highWet.gain, p.textureWetGain, ctx);
    setParam(highPostHp.frequency, p.texturePostHP, ctx, 0.05);
    setParam(lofiLp.frequency, p.lofiCutoffHz, ctx, 0.06);
    setParam(noiseGain.gain, p.noiseGain, ctx, 0.08);
    setParam(highBody.gain, p.highBodyGain, ctx);
    setParam(highComp.threshold, p.highCompThreshold, ctx, 0.05);
    setParam(highComp.ratio, p.highCompRatio, ctx, 0.05);
    setParam(highComp.attack, p.highCompAttack, ctx, 0.05);
    setParam(highComp.release, p.highCompRelease, ctx, 0.05);
    setParam(highComp.knee, 8, ctx, 0.05);
    setParam(highMakeup.gain, p.highMakeup, ctx);

    setParam(mixDry.gain, p.dryGain, ctx, 0.035);
    setParam(mixWet.gain, p.wetGain, ctx, 0.035);
    setParam(outputGain.gain, p.outputGain, ctx, 0.04);
    setParam(limiter.threshold, p.limiterThreshold, ctx, 0.04);
    setParam(limiter.ratio, 20, ctx, 0.04);
    setParam(limiter.attack, 0.001, ctx, 0.04);
    setParam(limiter.release, p.limiterRelease, ctx, 0.04);
    setParam(limiter.knee, 0, ctx, 0.04);

    const processing = isGritProcessing(current);
    setParam(wetFade.gain, processing ? 1 : 0, ctx, 0.035);
    setParam(
      bypassDry.gain,
      processing ? 0 : matchBypass ? smoothedDryMatch : 1,
      ctx,
      0.035,
    );
  }

  // ---- Real-time dynamic preservation -------------------------------------
  const inputTime = new Float32Array(inputAnalyser.fftSize);
  const lowTime = new Float32Array(lowAnalyser.fftSize);
  const midTime = new Float32Array(midAnalyser.fftSize);
  const wetTime = new Float32Array(wetAnalyser.fftSize);

  function analyse() {
    const matchBypass = current.enabled && current.bypass && current.loudnessMatch;
    if (!isGritProcessing(current) && !matchBypass) return;

    inputAnalyser.getFloatTimeDomainData(inputTime);
    lowAnalyser.getFloatTimeDomainData(lowTime);
    midAnalyser.getFloatTimeDomainData(midTime);
    wetAnalyser.getFloatTimeDomainData(wetTime);

    const inputRmsDb = dbFromRms(inputTime);
    const lowRmsDb = dbFromRms(lowTime);
    const midRmsDb = dbFromRms(midTime);
    const dynamics = computeGritDynamics({
      lowRmsDb,
      inputRmsDb,
      midRmsDb,
      lowAmount: params.lowCurveAmount,
    });

    smoothedLowWet = smoothGrit(smoothedLowWet, dynamics.lowWetScale, 0.18);
    smoothedMidWet = smoothGrit(smoothedMidWet, dynamics.midWetScale, 0.14);

    setParam(lowWet.gain, params.lowWetGain * smoothedLowWet, ctx, 0.06);
    setParam(lowComp.threshold, dynamics.lowCompThreshold, ctx, 0.08);
    setParam(lowComp.ratio, dynamics.lowCompRatio, ctx, 0.08);
    setParam(distWet.gain, params.distWetGain * smoothedMidWet, ctx, 0.06);

    const dryRmsDb = inputRmsDb;
    const wetRmsDb = dbFromRms(wetTime);
    smoothedDryMatch = smoothGrit(
      smoothedDryMatch,
      gritLoudnessMatchGain(wetRmsDb, dryRmsDb),
      0.14,
    );

    if (matchBypass) {
      setParam(bypassDry.gain, smoothedDryMatch, ctx, 0.08);
    }
  }

  applyParams();
  const monitor = window.setInterval(analyse, ANALYSIS_INTERVAL_MS);

  return {
    input,
    output: outSum,
    update(next: GritSettings) {
      current = { ...DEFAULT_GRIT_SETTINGS, ...next };
      applyParams();
    },
    dispose() {
      window.clearInterval(monitor);
      lowComp.disconnect();
      lowMakeup.disconnect();
      midComp.disconnect();
      highComp.disconnect();
      limiter.disconnect();
      safety.disconnect();
      outputGain.disconnect();
      outSum.disconnect();
      input.disconnect();
      try {
        noiseSource.stop();
      } catch {
        // already stopped
      }
      noiseSource.disconnect();
      for (const node of nodes) {
        try {
          node.disconnect();
        } catch {
          // ignore
        }
      }
    },
  };
}
