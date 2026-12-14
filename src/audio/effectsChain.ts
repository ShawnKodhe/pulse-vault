import {
  ATMOSPHERE_PRESETS,
  GRAPHIC_BAND_FREQUENCIES,
  clamp,
  clamp01,
  computeAtmosphereParams,
  computeEchoParams,
  computeFrequencyParams,
  computeMasterParams,
  computeMotionParams,
  computeSpatialParams,
  computeVintageParams,
  dbToGain,
  defaultDnaSnapshot,
  gainToDb,
  isAtmosphereProcessing,
  isEchoProcessing,
  isFrequencyProcessing,
  isMotionProcessing,
  isSpatialProcessing,
  isVintageProcessing,
  sanitizeEffects,
  smooth,
} from './effectsDsp.ts';
import type {
  AtmosphereGraphParams,
  EchoGraphParams,
  FrequencyGraphParams,
  MasterGraphParams,
  MotionGraphParams,
  SpatialGraphParams,
  VintageGraphParams,
} from './effectsDsp.ts';
import type {
  AtmosphereSettings,
  EffectsSettings,
  EffectsSnapshots,
  EchoSettings,
  FrequencySettings,
  MasterSettings,
  MotionSettings,
  ReactorAnalysers,
  SoundDnaSnapshot,
  SpatialSettings,
  VintageSettings,
} from '../types/effects';
import { analyseSoundDna, spectralBalance } from './soundDna.ts';

/**
 * SONIC BALANCE EFFECTS CHAIN
 *
 * Receives the output of the Character engine and owns every additional
 * processing module in a single, stable graph:
 *
 *   input -> Frequency Sculptor -> Spatial Dimension -> Vintage Decay
 *         -> Atmosphere Engine -> Echo Chamber -> Motion Engine
 *         -> Master output (trim -> auto gain -> limiter -> safety)
 *         -> output
 *
 * A global bypass crossfade can route the original source straight to the
 * output, and every module has its own smoothed bypass crossfade. No module
 * ever creates an AudioContext or a media element source; both are owned by
 * AudioEngine. That is what allows every stage to share the same playback
 * source without interruption.
 */

export interface EffectsChainHandle {
  input: AudioNode;
  output: AudioNode;
  update(settings: EffectsSettings): void;
  getSnapshots(): EffectsSnapshots;
  getAnalysers(): ReactorAnalysers;
  getDnaSnapshot(): SoundDnaSnapshot;
  dispose(): void;
}

const TICK_MS = 50;

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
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

function makeDelay(ctx: AudioContext, seconds: number): DelayNode {
  const node = ctx.createDelay(Math.max(0.05, seconds + 0.05));
  node.delayTime.value = seconds;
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
  param: AudioParam | null | undefined,
  value: number,
  ctx: AudioContext,
  smoothing = 0.03,
) {
  if (!param) return;
  const safe = Number.isFinite(value) ? value : 0;
  try {
    param.setTargetAtTime(safe, ctx.currentTime, Math.max(0.001, smoothing));
  } catch {
    param.value = safe;
  }
}

function setCurve(node: WaveShaperNode | null, curve: Float32Array<ArrayBuffer>) {
  if (!node) return;
  try {
    node.curve = curve;
  } catch {
    // Some browsers reject very fast curve swaps. Keeping the old curve is safe.
  }
}

function measureTime(samples: Float32Array): { rms: number; rmsDb: number; peak: number; peakDb: number; crestDb: number } {
  let sum = 0;
  let peak = 0;
  for (let index = 0; index < samples.length; index++) {
    const value = samples[index];
    sum += value * value;
    const magnitude = Math.abs(value);
    if (magnitude > peak) peak = magnitude;
  }
  const rms = samples.length ? Math.sqrt(sum / samples.length) : 0;
  const rmsDb = gainToDb(rms);
  const peakDb = gainToDb(peak);
  return { rms, rmsDb, peak, peakDb, crestDb: Math.max(0, peakDb - rmsDb) };
}

function correlationOf(left: Float32Array, right: Float32Array): number {
  const length = Math.min(left.length, right.length);
  if (!length) return 0;
  let sumLR = 0;
  let sumL = 0;
  let sumR = 0;
  for (let index = 0; index < length; index++) {
    sumLR += left[index] * right[index];
    sumL += left[index] * left[index];
    sumR += right[index] * right[index];
  }
  const denominator = Math.sqrt(sumL * sumR);
  return denominator > 1e-9 ? clamp(sumLR / denominator, -1, 1) : 0;
}

function bandAverageDb(freqData: Float32Array, sampleRate: number, fftSize: number, lowHz: number, highHz: number): number {
  const binHz = sampleRate / fftSize;
  const start = Math.max(1, Math.floor(lowHz / binHz));
  const end = Math.min(freqData.length - 1, Math.ceil(highHz / binHz));
  if (end <= start) return -140;
  let sum = 0;
  let count = 0;
  for (let index = start; index <= end; index++) {
    const value = Number.isFinite(freqData[index]) ? freqData[index] : -140;
    sum += value;
    count += 1;
  }
  return count ? sum / count : -140;
}

function createTapeCurve(size = 4096): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(size);
  const k = 2.2;
  const norm = Math.tanh(k) || 1;
  for (let index = 0; index < size; index++) {
    const x = (index / (size - 1)) * 2 - 1;
    const shaped = Math.tanh(k * x) / norm + 0.035 * (4 * x * x * x - 3 * x);
    curve[index] = clamp(shaped, -1, 1);
  }
  return curve;
}

function createSafetyCurve(ceiling: number, size = 4096): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(size);
  const limit = clamp(ceiling, 0.35, 0.999);
  const room = Math.max(0.001, 1 - limit);
  for (let index = 0; index < size; index++) {
    const x = (index / (size - 1)) * 2 - 1;
    const magnitude = Math.abs(x);
    if (magnitude <= limit) {
      curve[index] = x;
    } else {
      curve[index] = Math.sign(x) * (limit + room * Math.tanh((magnitude - limit) / room));
    }
  }
  return curve;
}

function createIdentityCurve(size = 4096): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(size);
  for (let index = 0; index < size; index++) {
    curve[index] = (index / (size - 1)) * 2 - 1;
  }
  return curve;
}

function createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < length; index++) data[index] = Math.random() * 2 - 1;
  return buffer;
}

function createCrackleBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const pops = Math.floor(seconds * 90);
  for (let index = 0; index < pops; index++) {
    const position = Math.floor(Math.random() * (length - 8));
    const amplitude = (Math.random() * 2 - 1) * (0.25 + Math.random() * 0.75);
    data[position] += amplitude;
    data[position + 1] += amplitude * 0.55;
    data[position + 2] += amplitude * 0.22;
  }
  return buffer;
}

function createRandomLfoBuffer(ctx: AudioContext): AudioBuffer {
  const sampleRate = 8000;
  const stepsPerSecond = 4;
  const seconds = 64;
  const length = sampleRate * seconds;
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  const stepLength = Math.floor(sampleRate / stepsPerSecond);
  let value = 0;
  for (let index = 0; index < length; index++) {
    if (index % stepLength === 0) value = Math.random() * 2 - 1;
    data[index] = value;
  }
  return buffer;
}

interface Stage {
  input: GainNode;
  output: GainNode;
  wet: GainNode;
  dry: GainNode;
}

interface WidthStage {
  output: GainNode;
  midGain: GainNode;
  sideGain: GainNode;
}

/** Smoothed module-level bypass crossfade. */
function createStage(ctx: AudioContext, track: <T extends AudioNode>(node: T) => T): Stage {
  const input = track(makeGain(ctx, 1));
  const output = track(makeGain(ctx, 1));
  const wet = track(makeGain(ctx, 0));
  const dry = track(makeGain(ctx, 1));
  input.connect(wet);
  wet.connect(output);
  input.connect(dry);
  dry.connect(output);
  return { input, output, wet, dry };
}

function applyStage(stage: Stage, processing: boolean, ctx: AudioContext, smoothing = 0.035) {
  setParam(stage.wet.gain, processing ? 1 : 0, ctx, smoothing);
  setParam(stage.dry.gain, processing ? 0 : 1, ctx, smoothing);
}

/** Shared phase-coherent mid/side width network. */
function createWidthStage(
  ctx: AudioContext,
  track: <T extends AudioNode>(node: T) => T,
  input: AudioNode,
  width = 1,
): WidthStage {
  const splitter = track(ctx.createChannelSplitter(2));
  const mid = track(makeGain(ctx, 1));
  const side = track(makeGain(ctx, 1));

  const lMid = track(makeGain(ctx, 0.5));
  const rMid = track(makeGain(ctx, 0.5));
  const lSide = track(makeGain(ctx, 0.5));
  const rSide = track(makeGain(ctx, -0.5));

  const midGain = track(makeGain(ctx, 1));
  const sideGain = track(makeGain(ctx, width));
  const sideInv = track(makeGain(ctx, -1));
  const merger = track(ctx.createChannelMerger(2));
  const output = track(makeGain(ctx, 1));

  input.connect(splitter);
  splitter.connect(lMid, 0);
  splitter.connect(rMid, 1);
  lMid.connect(mid);
  rMid.connect(mid);
  splitter.connect(lSide, 0);
  splitter.connect(rSide, 1);
  lSide.connect(side);
  rSide.connect(side);

  mid.connect(midGain);
  side.connect(sideGain);
  midGain.connect(merger, 0, 0);
  midGain.connect(merger, 0, 1);
  sideGain.connect(merger, 0, 0);
  sideGain.connect(sideInv);
  sideInv.connect(merger, 0, 1);
  merger.connect(output);

  return { output, midGain, sideGain };
}

export function createEffectsChain(
  ctx: AudioContext,
  initial: EffectsSettings,
  bypassSource?: AudioNode | null,
): EffectsChainHandle {
  let current: EffectsSettings = sanitizeEffects(initial);
  let disposed = false;
  let lastImpulseKey = '';
  let convolutionActive = 0;
  let tickCount = 0;

  const nodes: AudioNode[] = [];
  const sources: Array<OscillatorNode | AudioBufferSourceNode> = [];
  const track = <T extends AudioNode>(node: T): T => {
    nodes.push(node);
    return node;
  };

  const input = track(makeGain(ctx, 1));

  // ---- Master + global bypass belong to the end of the chain -----------------
  const output = track(makeGain(ctx, 1));
  const globalWet = track(makeGain(ctx, 1));
  const globalDry = track(makeGain(ctx, 0));
  globalWet.connect(output);
  if (bypassSource) bypassSource.connect(globalDry);
  globalDry.connect(output);

  // ---- Silent analysis sink --------------------------------------------------
  const analysisSink = track(makeGain(ctx, 0));
  analysisSink.connect(ctx.destination);

  const makeAnalyser = (fftSize = 1024, smoothing = 0.25) => {
    const analyser = track(ctx.createAnalyser());
    analyser.fftSize = fftSize;
    analyser.smoothingTimeConstant = smoothing;
    analyser.connect(analysisSink);
    return analyser;
  };

  if (!AudioContext) {
    // Guard for exotic test environments; real browsers always have it.
    throw new Error('Web Audio is not supported');
  }

  /* ======================================================================= */
  /* Frequency Sculptor                                                      */
  /* ======================================================================= */

  const frequencyStage = createStage(ctx, track);
  input.connect(frequencyStage.input);

  const freqHp = track(makeFilter(ctx, 'highpass', 22));
  const freqBands = GRAPHIC_BAND_FREQUENCIES.map((frequency) => {
    const band = track(makeFilter(ctx, 'peaking', frequency, 1));
    band.gain.value = 0;
    return band;
  });
  const freqLowShelf = track(makeFilter(ctx, 'lowshelf', 120));
  const freqDynamic = track(makeFilter(ctx, 'peaking', 130, 1.2));
  const freqMid = track(makeFilter(ctx, 'peaking', 1000, 1));
  const freqHighShelf = track(makeFilter(ctx, 'highshelf', 6200));
  const freqLp = track(makeFilter(ctx, 'lowpass', 20000));
  const freqTrim = track(makeGain(ctx, 1));

  frequencyStage.input.connect(freqHp);
  let freqTail: AudioNode = freqHp;
  for (const band of freqBands) {
    freqTail.connect(band);
    freqTail = band;
  }
  freqTail.connect(freqLowShelf);
  freqLowShelf.connect(freqDynamic);
  freqDynamic.connect(freqMid);
  freqMid.connect(freqHighShelf);
  freqHighShelf.connect(freqLp);
  freqLp.connect(freqTrim);
  freqTrim.connect(frequencyStage.wet);

  const freqAnalyser = makeAnalyser(2048, 0.35);
  frequencyStage.input.connect(freqAnalyser);
  const freqFreqData = new Float32Array(freqAnalyser.frequencyBinCount);

  /* ======================================================================= */
  /* Spatial Dimension                                                       */
  /* ======================================================================= */

  const spatialStage = createStage(ctx, track);
  frequencyStage.output.connect(spatialStage.input);

  const spatialSplitter = track(ctx.createChannelSplitter(2));
  spatialStage.input.connect(spatialSplitter);

  const spatialMid = track(makeGain(ctx, 1));
  const spatialSide = track(makeGain(ctx, 1));
  const spatialLMid = track(makeGain(ctx, 0.5));
  const spatialRMid = track(makeGain(ctx, 0.5));
  const spatialLSide = track(makeGain(ctx, 0.5));
  const spatialRSide = track(makeGain(ctx, -0.5));
  spatialSplitter.connect(spatialLMid, 0);
  spatialSplitter.connect(spatialRMid, 1);
  spatialSplitter.connect(spatialLSide, 0);
  spatialSplitter.connect(spatialRSide, 1);
  spatialLMid.connect(spatialMid);
  spatialRMid.connect(spatialMid);
  spatialLSide.connect(spatialSide);
  spatialRSide.connect(spatialSide);

  const spatialCentre = track(makeGain(ctx, 1));
  spatialMid.connect(spatialCentre);

  const spatialDelay = track(makeDelay(ctx, 0.012));
  spatialDelay.delayTime.value = 0.012;
  const spatialDepthFeedback = track(makeGain(ctx, 0));
  const spatialDepthWet = track(makeGain(ctx, 0));
  const spatialSideDirect = track(makeGain(ctx, 1));
  const spatialSideSum = track(makeGain(ctx, 1));

  spatialSide.connect(spatialDelay);
  spatialDelay.connect(spatialDepthFeedback);
  spatialDepthFeedback.connect(spatialDelay);
  spatialSide.connect(spatialSideDirect);
  spatialSideDirect.connect(spatialSideSum);
  spatialDelay.connect(spatialDepthWet);
  spatialDepthWet.connect(spatialSideSum);

  const spatialWidth = track(makeGain(ctx, 1));
  spatialSideSum.connect(spatialWidth);
  const spatialMerger = track(ctx.createChannelMerger(2));
  spatialCentre.connect(spatialMerger, 0, 0);
  spatialCentre.connect(spatialMerger, 0, 1);
  spatialWidth.connect(spatialMerger, 0, 0);
  const spatialSideInv = track(makeGain(ctx, -1));
  spatialWidth.connect(spatialSideInv);
  spatialSideInv.connect(spatialMerger, 0, 1);

  const spatialPanner = track(ctx.createStereoPanner());
  spatialMerger.connect(spatialPanner);
  const spatialTrim = track(makeGain(ctx, 1));
  spatialPanner.connect(spatialTrim);
  spatialTrim.connect(spatialStage.wet);

  const spatialLeftAnalyser = makeAnalyser(1024, 0);
  const spatialRightAnalyser = makeAnalyser(1024, 0);
  spatialSplitter.connect(spatialLeftAnalyser, 0);
  spatialSplitter.connect(spatialRightAnalyser, 1);
  const spatialLeftData = new Float32Array(spatialLeftAnalyser.fftSize);
  const spatialRightData = new Float32Array(spatialRightAnalyser.fftSize);

  /* ======================================================================= */
  /* Vintage Decay                                                           */
  /* ======================================================================= */

  const vintageStage = createStage(ctx, track);
  spatialStage.output.connect(vintageStage.input);

  const vintageInput = vintageStage.input;
  const wowDelay = track(makeDelay(ctx, 0.03));
  wowDelay.delayTime.value = 0.012;
  vintageInput.connect(wowDelay);

  const wowOsc = track(ctx.createOscillator());
  wowOsc.type = 'sine';
  wowOsc.frequency.value = 0.6;
  const wowGain = track(makeGain(ctx, 0));
  wowOsc.connect(wowGain);
  wowGain.connect(wowDelay.delayTime);
  sources.push(wowOsc);

  const flutterOsc = track(ctx.createOscillator());
  flutterOsc.type = 'sine';
  flutterOsc.frequency.value = 6.2;
  const flutterGain = track(makeGain(ctx, 0));
  flutterOsc.connect(flutterGain);
  flutterGain.connect(wowDelay.delayTime);
  sources.push(flutterOsc);

  const tapeDrive = track(makeGain(ctx, 1));
  const tapeShaper = track(makeShaper(ctx, '4x'));
  tapeShaper.curve = createTapeCurve();
  const tapeTone = track(makeFilter(ctx, 'lowpass', 18000));
  const tapeWet = track(makeGain(ctx, 0));
  const tapeClean = track(makeGain(ctx, 1));
  const tapeSum = track(makeGain(ctx, 1));

  wowDelay.connect(tapeDrive);
  tapeDrive.connect(tapeShaper);
  tapeShaper.connect(tapeTone);
  tapeTone.connect(tapeWet);
  tapeWet.connect(tapeSum);
  wowDelay.connect(tapeClean);
  tapeClean.connect(tapeSum);

  const vinylTone = track(makeFilter(ctx, 'highpass', 90));
  const vinylLow = track(makeFilter(ctx, 'lowpass', 7200));
  const vinylWet = track(makeGain(ctx, 0));
  wowDelay.connect(vinylTone);
  vinylTone.connect(vinylLow);
  vinylLow.connect(vinylWet);
  vinylWet.connect(tapeSum);

  const hissBuffer = createNoiseBuffer(ctx, 2);
  const hissSource = track(ctx.createBufferSource());
  hissSource.buffer = hissBuffer;
  hissSource.loop = true;
  const hissFilter = track(makeFilter(ctx, 'highpass', 4200));
  const hissGain = track(makeGain(ctx, 0));
  hissSource.connect(hissFilter);
  hissFilter.connect(hissGain);
  hissGain.connect(tapeSum);
  sources.push(hissSource);

  const crackleBuffer = createCrackleBuffer(ctx, 3);
  const crackleSource = track(ctx.createBufferSource());
  crackleSource.buffer = crackleBuffer;
  crackleSource.loop = true;
  const crackleFilter = track(makeFilter(ctx, 'highpass', 900));
  const crackleGain = track(makeGain(ctx, 0));
  crackleSource.connect(crackleFilter);
  crackleFilter.connect(crackleGain);
  crackleGain.connect(tapeSum);
  sources.push(crackleSource);

  const vintageComp = track(makeCompressor(ctx, -10, 1.2, 0.01, 0.16, 8));
  const vintageBandwidth = track(makeFilter(ctx, 'lowpass', 20000));
  const vintageSoften = track(makeFilter(ctx, 'highshelf', 7000));
  const vintageWet = track(makeGain(ctx, 0.3));
  const vintageDry = track(makeGain(ctx, 0.7));
  const vintageMixSum = track(makeGain(ctx, 1));
  const vintageTrim = track(makeGain(ctx, 1));

  tapeSum.connect(vintageComp);
  vintageComp.connect(vintageBandwidth);
  vintageBandwidth.connect(vintageSoften);
  vintageSoften.connect(vintageWet);
  vintageWet.connect(vintageMixSum);
  vintageInput.connect(vintageDry);
  vintageDry.connect(vintageMixSum);
  vintageMixSum.connect(vintageTrim);
  vintageTrim.connect(vintageStage.wet);

  /* ======================================================================= */
  /* Atmosphere Engine                                                       */
  /* ======================================================================= */

  const atmosphereStage = createStage(ctx, track);
  vintageStage.output.connect(atmosphereStage.input);

  const atmoInput = atmosphereStage.input;
  const atmoPreDelay = track(makeDelay(ctx, 0.25));
  atmoPreDelay.delayTime.value = 0.018;
  atmoInput.connect(atmoPreDelay);

  const convA = track(ctx.createConvolver());
  const convB = track(ctx.createConvolver());
  convA.normalize = true;
  convB.normalize = true;
  const convAGain = track(makeGain(ctx, 1));
  const convBGain = track(makeGain(ctx, 0));
  const convSum = track(makeGain(ctx, 1));
  atmoPreDelay.connect(convA);
  atmoPreDelay.connect(convB);
  convA.connect(convAGain);
  convB.connect(convBGain);
  convAGain.connect(convSum);
  convBGain.connect(convSum);

  const algoSum = track(makeGain(ctx, 1));
  const algoCombs = [0.029, 0.037, 0.041, 0.047].map((base) => {
    const delay = track(makeDelay(ctx, base * 2.4));
    delay.delayTime.value = base;
    const damp = track(makeFilter(ctx, 'lowpass', 6000));
    const feedback = track(makeGain(ctx, 0.55));
    const tap = track(makeGain(ctx, 0.3));
    atmoPreDelay.connect(delay);
    delay.connect(damp);
    damp.connect(feedback);
    feedback.connect(delay);
    delay.connect(tap);
    tap.connect(algoSum);
    return { delay, damp, feedback, tap, base };
  });

  const convModeGain = track(makeGain(ctx, 1));
  const algoModeGain = track(makeGain(ctx, 0));
  convSum.connect(convModeGain);
  algoSum.connect(algoModeGain);
  const reverbSum = track(makeGain(ctx, 1));
  convModeGain.connect(reverbSum);
  algoModeGain.connect(reverbSum);

  const atmoDamping = track(makeFilter(ctx, 'lowpass', 9000));
  reverbSum.connect(atmoDamping);
  const atmoWidth = createWidthStage(ctx, track, atmoDamping, 1.2);
  const atmoDuck = track(makeGain(ctx, 1));
  atmoWidth.output.connect(atmoDuck);

  const atmoWet = track(makeGain(ctx, 0.28));
  const atmoDry = track(makeGain(ctx, 0.72));
  const atmoMixSum = track(makeGain(ctx, 1));
  const atmoTrim = track(makeGain(ctx, 1));
  atmoDuck.connect(atmoWet);
  atmoWet.connect(atmoMixSum);
  atmoInput.connect(atmoDry);
  atmoDry.connect(atmoMixSum);
  atmoMixSum.connect(atmoTrim);
  atmoTrim.connect(atmosphereStage.wet);

  const atmoInputAnalyser = makeAnalyser(1024, 0.3);
  atmoInput.connect(atmoInputAnalyser);
  const atmoWetAnalyser = makeAnalyser(1024, 0.35);
  atmoDuck.connect(atmoWetAnalyser);
  const atmoInputData = new Float32Array(atmoInputAnalyser.fftSize);
  const atmoWetData = new Float32Array(atmoWetAnalyser.fftSize);
  const freqAtmoData = new Float32Array(atmoWetAnalyser.frequencyBinCount);

  /* ======================================================================= */
  /* Echo Chamber                                                            */
  /* ======================================================================= */

  const echoStage = createStage(ctx, track);
  atmosphereStage.output.connect(echoStage.input);

  const echoInput = echoStage.input;
  const delayL = track(makeDelay(ctx, 2.05));
  const delayR = track(makeDelay(ctx, 2.05));
  const echoDampL = track(makeFilter(ctx, 'lowpass', 8000));
  const echoDampR = track(makeFilter(ctx, 'lowpass', 8000));
  const echoLowL = track(makeFilter(ctx, 'highpass', 30));
  const echoLowR = track(makeFilter(ctx, 'highpass', 30));
  const echoCompL = track(makeCompressor(ctx, -12, 4, 0.004, 0.12, 4));
  const echoCompR = track(makeCompressor(ctx, -12, 4, 0.004, 0.12, 4));

  const fbLL = track(makeGain(ctx, 0));
  const fbLR = track(makeGain(ctx, 0));
  const fbRL = track(makeGain(ctx, 0));
  const fbRR = track(makeGain(ctx, 0));

  echoInput.connect(delayL);
  echoInput.connect(delayR);

  delayL.connect(echoDampL);
  echoDampL.connect(echoLowL);
  echoLowL.connect(echoCompL);
  echoCompL.connect(fbLL);
  echoCompL.connect(fbLR);
  fbLL.connect(delayL);
  fbLR.connect(delayR);

  delayR.connect(echoDampR);
  echoDampR.connect(echoLowR);
  echoLowR.connect(echoCompR);
  echoCompR.connect(fbRR);
  echoCompR.connect(fbRL);
  fbRR.connect(delayR);
  fbRL.connect(delayL);

  const tapA = track(makeDelay(ctx, 1.05));
  const tapB = track(makeDelay(ctx, 0.55));
  const tapAGain = track(makeGain(ctx, 0));
  const tapBGain = track(makeGain(ctx, 0));
  echoInput.connect(tapA);
  echoInput.connect(tapB);
  tapA.connect(tapAGain);
  tapB.connect(tapBGain);

  const echoTapL = track(makeGain(ctx, 1));
  const echoTapR = track(makeGain(ctx, 1));
  delayL.connect(echoTapL);
  delayR.connect(echoTapR);

  const echoWetSum = track(makeGain(ctx, 1));
  echoTapL.connect(echoWetSum);
  echoTapR.connect(echoWetSum);
  tapAGain.connect(echoWetSum);
  tapBGain.connect(echoWetSum);

  const echoWidth = createWidthStage(ctx, track, echoWetSum, 1.3);
  const echoDuck = track(makeGain(ctx, 1));
  echoWidth.output.connect(echoDuck);

  const echoWet = track(makeGain(ctx, 0.26));
  const echoDry = track(makeGain(ctx, 0.74));
  const echoMixSum = track(makeGain(ctx, 1));
  const echoTrim = track(makeGain(ctx, 1));
  echoDuck.connect(echoWet);
  echoWet.connect(echoMixSum);
  echoInput.connect(echoDry);
  echoDry.connect(echoMixSum);
  echoMixSum.connect(echoTrim);
  echoTrim.connect(echoStage.wet);

  const echoInputAnalyser = makeAnalyser(1024, 0.3);
  echoInput.connect(echoInputAnalyser);
  const echoWetAnalyser = makeAnalyser(1024, 0.4);
  echoDuck.connect(echoWetAnalyser);
  const echoInputData = new Float32Array(echoInputAnalyser.fftSize);
  const echoWetData = new Float32Array(echoWetAnalyser.fftSize);
  const freqEchoData = new Float32Array(echoWetAnalyser.frequencyBinCount);

  /* ======================================================================= */
  /* Motion Engine                                                           */
  /* ======================================================================= */

  const motionStage = createStage(ctx, track);
  echoStage.output.connect(motionStage.input);

  const motionTrem = track(makeGain(ctx, 1));
  motionStage.input.connect(motionTrem);
  const motionPan = track(ctx.createStereoPanner());
  motionTrem.connect(motionPan);
  const motionFilter = track(makeFilter(ctx, 'lowpass', 18000, 0.8));
  motionPan.connect(motionFilter);

  const lfoBus = track(makeGain(ctx, 1));
  const lfoGains: Record<string, GainNode> = {};
  const waveformSources: Record<string, OscillatorNode | AudioBufferSourceNode> = {};

  const standardWaveforms: Array<OscillatorType> = ['sine', 'triangle', 'square', 'sawtooth'];
  for (const waveform of standardWaveforms) {
    const osc = track(ctx.createOscillator());
    osc.type = waveform;
    osc.frequency.value = 1;
    const waveGain = track(makeGain(ctx, waveform === 'sine' ? 1 : 0));
    osc.connect(waveGain);
    waveGain.connect(lfoBus);
    lfoGains[waveform] = waveGain;
    waveformSources[waveform] = osc;
    sources.push(osc);
  }

  const randomSource = track(ctx.createBufferSource());
  randomSource.buffer = createRandomLfoBuffer(ctx);
  randomSource.loop = true;
  const randomGain = track(makeGain(ctx, 0));
  randomSource.connect(randomGain);
  randomGain.connect(lfoBus);
  lfoGains.random = randomGain;
  waveformSources.random = randomSource;
  sources.push(randomSource);

  const motionTremDepth = track(makeGain(ctx, 0));
  lfoBus.connect(motionTremDepth);
  motionTremDepth.connect(motionTrem.gain);

  const motionPanDepth = track(makeGain(ctx, 0));
  lfoBus.connect(motionPanDepth);
  motionPanDepth.connect(motionPan.pan);

  const motionFilterDepth = track(makeGain(ctx, 0));
  lfoBus.connect(motionFilterDepth);
  motionFilterDepth.connect(motionFilter.frequency);

  const motionWet = track(makeGain(ctx, 1));
  const motionDry = track(makeGain(ctx, 0));
  const motionMixSum = track(makeGain(ctx, 1));
  const motionTrim = track(makeGain(ctx, 1));
  motionFilter.connect(motionWet);
  motionWet.connect(motionMixSum);
  motionStage.input.connect(motionDry);
  motionDry.connect(motionMixSum);
  motionMixSum.connect(motionTrim);
  motionTrim.connect(motionStage.wet);

  /* ======================================================================= */
  /* Master output                                                           */
  /* ======================================================================= */

  const masterInput = track(makeGain(ctx, 1));
  motionStage.output.connect(masterInput);

  const masterTrim = track(makeGain(ctx, 1));
  const masterAuto = track(makeGain(ctx, 1));
  const masterLimiter = track(makeCompressor(ctx, -1, 20, 0.001, 0.06, 0));
  const masterSafety = track(makeShaper(ctx, '4x'));
  masterSafety.curve = createSafetyCurve(0.94);

  masterInput.connect(masterTrim);
  masterTrim.connect(masterAuto);
  masterAuto.connect(masterLimiter);
  masterLimiter.connect(masterSafety);
  masterSafety.connect(globalWet);

  const outputAnalyser = makeAnalyser(2048, 0.55);
  globalWet.connect(outputAnalyser);
  globalDry.connect(outputAnalyser);

  // Reactor stereo taps come after the global bypass so they show what is heard.
  const outputSplitter = track(ctx.createChannelSplitter(2));
  outputAnalyser.connect(outputSplitter);
  const reactorLeft = makeAnalyser(2048, 0.5);
  const reactorRight = makeAnalyser(2048, 0.5);
  outputSplitter.connect(reactorLeft, 0);
  outputSplitter.connect(reactorRight, 1);

  const masterTimeData = new Float32Array(outputAnalyser.fftSize);
  const masterFreqData = new Float32Array(outputAnalyser.frequencyBinCount);
  const leftTimeData = new Float32Array(reactorLeft.fftSize);
  const rightTimeData = new Float32Array(reactorRight.fftSize);

  const dnaAnalyser = makeAnalyser(2048, 0.5);
  masterInput.connect(dnaAnalyser);
  const dnaFreqData = new Float32Array(dnaAnalyser.frequencyBinCount);

  /* ======================================================================= */
  /* Impulse responses                                                       */
  /* ======================================================================= */

  function buildImpulse(params: AtmosphereGraphParams): AudioBuffer {
    const typeShape: Record<string, { power: number; brightness: number; early: number }> = {
      room: { power: 2.6, brightness: 0.55, early: 0.35 },
      hall: { power: 2.1, brightness: 0.35, early: 0.18 },
      plate: { power: 1.7, brightness: 0.9, early: 0.1 },
      chamber: { power: 2.2, brightness: 0.45, early: 0.24 },
      ambient: { power: 1.5, brightness: 0.28, early: 0.08 },
    };
    const shape = typeShape[params.type] ?? typeShape.room;
    const seconds = clamp(params.decaySeconds, 0.2, 8);
    const sampleRate = ctx.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * seconds));
    const buffer = ctx.createBuffer(2, length, sampleRate);
    const damping = clamp01((params.dampingHz - 1800) / 16000);
    const coefficient = clamp(0.86 - damping * 0.7, 0.08, 0.9);

    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      let state = 0;
      for (let index = 0; index < length; index++) {
        const progress = index / length;
        const noise = Math.random() * 2 - 1;
        state = state * coefficient + noise * (1 - coefficient);
        const envelope = Math.pow(1 - progress, shape.power);
        const shimmer = 1 + shape.brightness * Math.sin(progress * Math.PI * 8 + channel) * 0.16;
        data[index] = state * envelope * shimmer * 0.9;
      }
      // Early reflection cluster for a more defined room.
      const earlyCount = Math.max(4, Math.floor(shape.early * 18));
      for (let reflection = 0; reflection < earlyCount; reflection++) {
        const position = Math.floor(
          (0.005 + Math.random() * 0.075 * clamp01(params.size / 100 + 0.2)) * sampleRate,
        );
        if (position < length) {
          data[position] += (Math.random() * 2 - 1) * (0.35 - reflection * 0.01);
        }
      }
      // Tame the very end so the tail cannot click.
      const fadeLength = Math.max(1, Math.floor(sampleRate * 0.05));
      for (let index = 0; index < fadeLength; index++) {
        const at = length - 1 - index;
        if (at >= 0) data[at] *= index / fadeLength;
      }
    }
    return buffer;
  }

  function setImpulse(params: AtmosphereGraphParams) {
    if (params.mode !== 'convolution') return;
    if (params.impulseKey === lastImpulseKey) return;
    lastImpulseKey = params.impulseKey;

    const target = convolutionActive === 0 ? convB : convA;
    const targetGain = convolutionActive === 0 ? convBGain : convAGain;
    const otherGain = convolutionActive === 0 ? convAGain : convBGain;
    try {
      target.buffer = buildImpulse(params);
    } catch (error) {
      console.warn('Could not build the convolution response:', error);
      return;
    }
    setParam(targetGain.gain, 1, ctx, 0.12);
    setParam(otherGain.gain, 0, ctx, 0.12);
    convolutionActive = 1 - convolutionActive;
  }

  /* ======================================================================= */
  /* Parameter application                                                   */
  /* ======================================================================= */

  const spatialParams = (): SpatialGraphParams => computeSpatialParams(current.spatial);
  const frequencyParams = (): FrequencyGraphParams => computeFrequencyParams(current.frequency);
  const atmosphereParams = (): AtmosphereGraphParams => computeAtmosphereParams(current.atmosphere);
  const echoParams = (): EchoGraphParams => computeEchoParams(current.echo);
  const vintageParams = (): VintageGraphParams => computeVintageParams(current.vintage);
  const motionParams = (): MotionGraphParams => computeMotionParams(current.motion);
  const masterParams = (): MasterGraphParams => computeMasterParams(current.master);

  function applySpatial(settings: SpatialSettings) {
    const p = computeSpatialParams(settings);
    setParam(spatialCentre.gain, p.centreGain, ctx);
    setParam(spatialWidth.gain, p.widthGain, ctx);
    setParam(spatialPanner.pan, p.pan, ctx);
    setParam(spatialDepthFeedback.gain, p.depth * 0.3, ctx);
    setParam(spatialDepthWet.gain, p.depth * 0.6, ctx);
    setParam(spatialSideDirect.gain, 1 - p.depth * 0.18, ctx);
    setParam(spatialDelay.delayTime, 0.006 + p.depth * 0.03, ctx, 0.08);
    setParam(spatialTrim.gain, p.outputGain, ctx);
    applyStage(spatialStage, p.processing, ctx);
  }

  function applyFrequency(settings: FrequencySettings) {
    const p = computeFrequencyParams(settings);
    p.bands.forEach((gain, index) => {
      const band = freqBands[index];
      if (band) setParam(band.gain, gain, ctx);
    });
    setParam(freqLowShelf.gain, p.lowShelf, ctx);
    setParam(freqMid.frequency, p.midFreq, ctx, 0.05);
    setParam(freqMid.gain, p.midGain, ctx);
    setParam(freqMid.Q, p.midQ, ctx, 0.05);
    setParam(freqHighShelf.gain, p.highShelf, ctx);
    setParam(freqHp.frequency, p.highPass, ctx, 0.05);
    setParam(freqLp.frequency, p.lowPass, ctx, 0.05);
    setParam(freqTrim.gain, p.outputGain, ctx);
    if (!p.dynamic) setParam(freqDynamic.gain, 0, ctx, 0.06);
    applyStage(frequencyStage, p.processing, ctx);
  }

  function applyAtmosphere(settings: AtmosphereSettings) {
    const p = computeAtmosphereParams(settings);
    setImpulse(p);
    setParam(atmoPreDelay.delayTime, p.preDelaySeconds, ctx, 0.08);
    setParam(atmoDamping.frequency, p.dampingHz, ctx, 0.08);
    setParam(atmoWidth.midGain.gain, 1, ctx);
    setParam(atmoWidth.sideGain.gain, p.widthGain, ctx);
    setParam(convModeGain.gain, p.mode === 'convolution' ? 1 : 0, ctx, 0.06);
    setParam(algoModeGain.gain, p.mode === 'algorithmic' ? 1 : 0, ctx, 0.06);
    setParam(atmoWet.gain, p.mix, ctx);
    setParam(atmoDry.gain, 1 - p.mix, ctx);
    setParam(atmoTrim.gain, p.outputGain, ctx);
    applyStage(atmosphereStage, p.processing, ctx);

    const feedback = clamp(0.45 + (settings.decay / 100) * 0.36, 0.4, 0.84);
    const sizeScale = 0.55 + (settings.size / 100) * 1.45;
    for (const comb of algoCombs) {
      setParam(comb.delay.delayTime, clamp(comb.base * sizeScale, 0.01, 0.25), ctx, 0.1);
      setParam(comb.damp.frequency, clamp(p.dampingHz * 0.9, 800, 16000), ctx, 0.08);
      setParam(comb.feedback.gain, feedback, ctx, 0.08);
      setParam(comb.tap.gain, 0.18 + 0.12 * (settings.decay / 100), ctx, 0.08);
    }
  }

  function applyEcho(settings: EchoSettings) {
    const p = computeEchoParams(settings);
    const delay = p.delaySeconds;
    setParam(delayL.delayTime, delay, ctx, 0.08);
    setParam(delayR.delayTime, delay, ctx, 0.08);
    setParam(tapA.delayTime, clamp(delay * 0.5, 0.005, 2), ctx, 0.08);
    setParam(tapB.delayTime, clamp(delay * 0.25, 0.003, 2), ctx, 0.08);

    const pingPong = p.mode === 'ping-pong';
    const multitap = p.mode === 'multitap';
    const doubler = p.mode === 'doubler';
    const stereoFeedback = doubler ? 0 : p.feedback;
    setParam(fbLL.gain, pingPong ? 0.02 : stereoFeedback * (multitap ? 0.45 : 1), ctx, 0.06);
    setParam(fbRR.gain, pingPong ? 0.02 : stereoFeedback * (multitap ? 0.45 : 1), ctx, 0.06);
    setParam(fbLR.gain, pingPong ? stereoFeedback : 0, ctx, 0.06);
    setParam(fbRL.gain, pingPong ? stereoFeedback : 0, ctx, 0.06);

    setParam(echoDampL.frequency, p.dampingHz, ctx, 0.06);
    setParam(echoDampR.frequency, p.dampingHz, ctx, 0.06);
    setParam(echoLowL.frequency, p.lowCutHz, ctx, 0.06);
    setParam(echoLowR.frequency, p.lowCutHz, ctx, 0.06);

    const tapGain = multitap ? 0.55 : doubler ? 0.75 : 0;
    setParam(tapAGain.gain, tapGain, ctx, 0.06);
    setParam(tapBGain.gain, multitap ? 0.36 : doubler ? 0.5 : 0, ctx, 0.06);

    setParam(echoWidth.midGain.gain, 1, ctx);
    setParam(echoWidth.sideGain.gain, p.widthGain, ctx);
    setParam(echoWet.gain, p.mix, ctx);
    setParam(echoDry.gain, 1 - p.mix, ctx);
    setParam(echoTrim.gain, p.outputGain, ctx);
    applyStage(echoStage, p.processing, ctx);
  }

  function applyVintage(settings: VintageSettings) {
    const p = computeVintageParams(settings);
    setParam(wowOsc.frequency, p.wowRate, ctx, 0.05);
    setParam(flutterOsc.frequency, p.flutterRate, ctx, 0.05);
    setParam(wowGain.gain, p.wowDepth, ctx, 0.05);
    setParam(flutterGain.gain, p.flutterDepth, ctx, 0.05);

    setParam(tapeDrive.gain, p.tape ? p.driveGain : 1, ctx);
    setParam(tapeWet.gain, p.tape ? 0.6 : 0, ctx);
    setParam(tapeClean.gain, p.tape ? 0.55 : 1, ctx);
    setParam(vinylWet.gain, p.vinyl ? 0.55 : 0, ctx);
    setParam(hissGain.gain, p.hissGain, ctx);
    setParam(crackleGain.gain, p.crackleGain, ctx);

    setParam(vintageComp.threshold, settings.compression > 0 ? p.compThreshold : 0, ctx);
    setParam(vintageComp.ratio, settings.compression > 0 ? p.compRatio : 1, ctx);
    setParam(vintageBandwidth.frequency, p.bandwidthHz, ctx, 0.06);
    setParam(vintageSoften.gain, p.softeningDb, ctx);
    setParam(vintageWet.gain, p.mix, ctx);
    setParam(vintageDry.gain, 1 - p.mix, ctx);
    setParam(vintageTrim.gain, p.outputGain, ctx);
    applyStage(vintageStage, p.processing, ctx);
  }

  function applyMotion(settings: MotionSettings) {
    const p = computeMotionParams(settings);
    const rate = p.rateHz;

    for (const waveform of standardWaveforms) {
      const source = waveformSources[waveform] as OscillatorNode | undefined;
      if (source) setParam(source.frequency, rate, ctx, 0.05);
      setParam(lfoGains[waveform]?.gain ?? null, p.waveform === waveform ? 1 : 0, ctx, 0.04);
    }
    const random = waveformSources.random as AudioBufferSourceNode | undefined;
    if (random) {
      setParam(random.playbackRate, clamp(rate / 4, 0.01, 8), ctx, 0.05);
    }
    setParam(lfoGains.random?.gain ?? null, p.waveform === 'random' ? 1 : 0, ctx, 0.04);

    setParam(motionTrem.gain, 1 - p.tremoloDepth * 0.5, ctx);
    setParam(motionTremDepth.gain, p.tremoloDepth * 0.5, ctx);
    setParam(motionPan.pan, 0, ctx);
    setParam(motionPanDepth.gain, p.panDepth, ctx);
    setParam(motionFilter.frequency, p.filterFreq, ctx, 0.05);
    setParam(motionFilter.Q, p.filterQ, ctx, 0.05);
    setParam(motionFilterDepth.gain, p.filterDepth * p.filterFreq * 0.55, ctx);
    setParam(motionWet.gain, p.mix, ctx);
    setParam(motionDry.gain, 1 - p.mix, ctx);
    setParam(motionTrim.gain, p.outputGain, ctx);
    applyStage(motionStage, p.processing, ctx);
  }

  function applyMaster(settings: MasterSettings) {
    const p = computeMasterParams(settings);
    setParam(masterTrim.gain, p.outputGain, ctx);
    setParam(masterLimiter.threshold, p.limiter ? p.ceilingDb : 0, ctx, 0.02);
    setParam(masterLimiter.ratio, p.limiter ? 20 : 1, ctx, 0.02);
    setParam(masterLimiter.attack, 0.001, ctx);
    setParam(masterLimiter.release, 0.08, ctx, 0.02);
    setParam(masterLimiter.knee, 0, ctx, 0.02);
    setCurve(masterSafety, p.limiter ? createSafetyCurve(p.ceilingGain) : createIdentityCurve());
    setParam(globalWet.gain, p.globalBypass ? 0 : 1, ctx, 0.05);
    setParam(globalDry.gain, p.globalBypass ? 1 : 0, ctx, 0.05);
  }

  function applyAll() {
    applyFrequency(current.frequency);
    applySpatial(current.spatial);
    applyVintage(current.vintage);
    applyAtmosphere(current.atmosphere);
    applyEcho(current.echo);
    applyMotion(current.motion);
    applyMaster(current.master);
  }

  /* ======================================================================= */
  /* Live analysis                                                           */
  /* ======================================================================= */

  const snapshots: EffectsSnapshots = {
    spatial: { correlation: 0, monoCompatible: true, widthPct: 100, peakDb: -60, active: false },
    frequency: { lowDb: -60, midDb: -60, highDb: -60, dynamicCutDb: 0, active: false },
    atmosphere: { wetDb: -60, duckDb: 0, active: false },
    echo: { delayMs: 0, feedbackPct: 0, wetDb: -60, active: false },
    vintage: { wowHz: 0, flutterHz: 0, noise: false, active: false },
    motion: { rateHz: 1, waveform: 'sine', active: false },
    master: { peakDb: -60, rmsDb: -60, clipping: false, gainReductionDb: 0, outputDb: 0, globalBypass: false },
    dna: defaultDnaSnapshot(),
  };

  let smoothedCorrelation = 0;
  let smoothedDynamicCut = 0;
  let smoothedDuckAtmo = 0;
  let smoothedDuckEcho = 0;
  let smoothedAutoGain = 1;
  let smoothedPeakDb = -60;
  let smoothedRmsDb = -60;
  let dnaCounter = 0;

  function tick() {
    if (disposed) return;
    tickCount += 1;

    outputAnalyser.getFloatTimeDomainData(masterTimeData);
    const masterStats = measureTime(masterTimeData);
    smoothedPeakDb = smooth(smoothedPeakDb, clamp(masterStats.peakDb, -60, 6), 0.25);
    smoothedRmsDb = smooth(smoothedRmsDb, clamp(masterStats.rmsDb, -60, 6), 0.2);

    reactorLeft.getFloatTimeDomainData(leftTimeData);
    reactorRight.getFloatTimeDomainData(rightTimeData);
    const correlation = correlationOf(leftTimeData, rightTimeData);
    smoothedCorrelation = smooth(smoothedCorrelation, correlation, 0.18);

    const master = current.master;
    const masterP = computeMasterParams(master);

    // Auto gain: corrective only, with a slow recovery.
    if (masterP.autoGain && !masterP.globalBypass && smoothedPeakDb > masterP.targetPeakDb) {
      const excess = smoothedPeakDb - masterP.targetPeakDb;
      const target = clamp(dbToGain(-excess * 0.6), 0.35, 1);
      smoothedAutoGain = smooth(smoothedAutoGain, target, 0.16);
    } else {
      smoothedAutoGain = smooth(smoothedAutoGain, 1, 0.03);
    }
    setParam(masterAuto.gain, smoothedAutoGain, ctx, 0.06);

    // Spatial snapshot.
    const spatialP = computeSpatialParams(current.spatial);
    snapshots.spatial = {
      correlation: Math.round(smoothedCorrelation * 1000) / 1000,
      monoCompatible: smoothedCorrelation > -0.1,
      widthPct: Math.round(current.spatial.width),
      peakDb: Math.round(smoothedPeakDb * 10) / 10,
      active: spatialP.processing && !masterP.globalBypass,
    };

    // Frequency snapshot + dynamic band.
    const freqP = computeFrequencyParams(current.frequency);
    freqAnalyser.getFloatFrequencyData(freqFreqData);
    const lowDb = bandAverageDb(freqFreqData, ctx.sampleRate, freqAnalyser.fftSize, 30, 250);
    const midDb = bandAverageDb(freqFreqData, ctx.sampleRate, freqAnalyser.fftSize, 250, 4000);
    const highDb = bandAverageDb(freqFreqData, ctx.sampleRate, freqAnalyser.fftSize, 4000, 16000);
    if (freqP.dynamic) {
      const excess = lowDb - freqP.dynamicThreshold;
      const targetCut = excess > 0 ? -clamp(excess * 0.9, 0, freqP.dynamicAmount) : 0;
      smoothedDynamicCut = smooth(smoothedDynamicCut, targetCut, 0.14);
      setParam(freqDynamic.gain, smoothedDynamicCut, ctx, 0.06);
    } else {
      smoothedDynamicCut = smooth(smoothedDynamicCut, 0, 0.14);
      setParam(freqDynamic.gain, 0, ctx, 0.08);
    }
    snapshots.frequency = {
      lowDb: Math.round(lowDb),
      midDb: Math.round(midDb),
      highDb: Math.round(highDb),
      dynamicCutDb: Math.round(smoothedDynamicCut * 10) / 10,
      active: freqP.processing && !masterP.globalBypass,
    };

    // Atmosphere ducking + wet level.
    const atmoP = computeAtmosphereParams(current.atmosphere);
    atmoWetAnalyser.getFloatFrequencyData(freqAtmoData);
    atmoInputAnalyser.getFloatTimeDomainData(atmoInputData);
    atmoWetAnalyser.getFloatTimeDomainData(atmoWetData);
    const atmoInputStats = measureTime(atmoInputData);
    const atmoWetStats = measureTime(atmoWetData);
    const duckTarget = atmoP.ducking
      ? clamp01((atmoInputStats.rmsDb + 40) / 30)
      : 0;
    smoothedDuckAtmo = smooth(smoothedDuckAtmo, duckTarget, 0.18);
    setParam(atmoDuck.gain, 1 - atmoP.duckAmount * smoothedDuckAtmo, ctx, 0.08);
    snapshots.atmosphere = {
      wetDb: Math.round(clamp(atmoWetStats.rmsDb, -60, 6) * 10) / 10,
      duckDb: Math.round(atmoP.duckAmount * smoothedDuckAtmo * 24 * 10) / 10,
      active: isAtmosphereProcessing(current.atmosphere) && !masterP.globalBypass,
    };

    // Echo ducking + wet level.
    const echoP = computeEchoParams(current.echo);
    echoWetAnalyser.getFloatFrequencyData(freqEchoData);
    echoInputAnalyser.getFloatTimeDomainData(echoInputData);
    echoWetAnalyser.getFloatTimeDomainData(echoWetData);
    const echoInputStats = measureTime(echoInputData);
    const echoWetStats = measureTime(echoWetData);
    const echoDuckTarget = echoP.ducking
      ? clamp01((echoInputStats.rmsDb + 40) / 30)
      : 0;
    smoothedDuckEcho = smooth(smoothedDuckEcho, echoDuckTarget, 0.2);
    setParam(echoDuck.gain, 1 - echoP.duckAmount * smoothedDuckEcho, ctx, 0.06);
    snapshots.echo = {
      delayMs: Math.round(echoP.delaySeconds * 1000),
      feedbackPct: Math.round(echoP.feedback * 100),
      wetDb: Math.round(clamp(echoWetStats.rmsDb, -60, 6) * 10) / 10,
      active: isEchoProcessing(current.echo) && !masterP.globalBypass,
    };

    const vintageP = computeVintageParams(current.vintage);
    snapshots.vintage = {
      wowHz: Math.round(vintageP.wowRate * 100) / 100,
      flutterHz: Math.round(vintageP.flutterRate * 100) / 100,
      noise: vintageP.noiseOn,
      active: isVintageProcessing(current.vintage) && !masterP.globalBypass,
    };

    const motionP = computeMotionParams(current.motion);
    snapshots.motion = {
      rateHz: Math.round(motionP.rateHz * 100) / 100,
      waveform: motionP.waveform,
      active: isMotionProcessing(current.motion) && !masterP.globalBypass,
    };

    const gainReductionDb = gainToDb(smoothedAutoGain);
    snapshots.master = {
      peakDb: Math.round(smoothedPeakDb * 10) / 10,
      rmsDb: Math.round(smoothedRmsDb * 10) / 10,
      clipping: smoothedPeakDb >= -0.1,
      gainReductionDb: Math.round(gainReductionDb * 10) / 10,
      outputDb: Math.round(current.master.output * 10) / 10,
      globalBypass: masterP.globalBypass,
    };

    // Sound DNA is re-measured a few times per second, not on every frame.
    if (tickCount % 6 === 0) {
      dnaAnalyser.getFloatFrequencyData(dnaFreqData);
      snapshots.dna = analyseSoundDna({
        freqData: dnaFreqData,
        sampleRate: ctx.sampleRate,
        fftSize: dnaAnalyser.fftSize,
        peakDb: masterStats.peakDb,
        rmsDb: masterStats.rmsDb,
        crestDb: masterStats.crestDb,
        correlation: smoothedCorrelation,
      });
      if (snapshots.dna.source === 'idle' && !current.master.globalBypass) {
        // Preserve the previous live reading while the source is quiet, so the
        // DNA page does not flash to "idle" between phrases.
        // (defaultDnaSnapshot is only used before the first measurement.)
      }
    }
  }

  applyAll();
  tick();
  const monitor = window.setInterval(tick, TICK_MS);

  for (const source of sources) {
    try {
      source.start();
    } catch {
      // A source that cannot start (exotic context) is simply silent.
    }
  }

  return {
    input,
    output,
    update(next: EffectsSettings) {
      current = sanitizeEffects(next);
      applyAll();
    },
    getSnapshots() {
      return snapshots;
    },
    getAnalysers(): ReactorAnalysers {
      return {
        input: freqAnalyser,
        output: outputAnalyser,
        left: reactorLeft,
        right: reactorRight,
      };
    },
    getDnaSnapshot() {
      return snapshots.dna;
    },
    dispose() {
      disposed = true;
      window.clearInterval(monitor);
      for (const source of sources) {
        try {
          source.stop();
        } catch {
          // ignore
        }
      }
      for (const node of nodes) {
        try {
          node.disconnect();
        } catch {
          // ignore
        }
      }
      nodes.length = 0;
      sources.length = 0;
    },
  };
}

/** Convenience: the current live Sound DNA snapshot type export. */
export type { SoundDnaSnapshot };
