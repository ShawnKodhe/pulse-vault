import {
  CHARACTER_HIGH_SPLIT_HZ,
  CHARACTER_LOW_SPLIT_HZ,
  DEFAULT_CHARACTER_SETTINGS,
  characterDisplay,
  clamp,
  clamp01,
  computeMorphParams,
  computeTransientProtection,
  createMorphDistortionCurve,
  createMorphSafetyCurve,
  createMorphSaturationCurve,
  createMorphTextureCurve,
  isCharacterProcessing,
  loudnessMatchGain,
  measureSignal,
  neutralMorphParams,
  sanitizeCharacterSettings,
  smooth,
} from './characterDsp.ts';
import type { MorphGraphParams } from './characterDsp';
import type { CharacterSettings, CharacterSnapshot } from '../types/character';

/**
 * CHARACTER MORPH ENGINE - a continuous tone-shaping stage that sits after the
 * bass and GRIT engines.
 *
 * The engine never creates an AudioContext or a media element source; both are
 * supplied by AudioEngine, so the page keeps exactly one of each and playback
 * is never interrupted when the character changes.
 *
 * Signal flow:
 *
 * input -> DC block -> LR4 low/mid/high split
 *   low  (20-180 Hz)    -> body EQ -> bass saturation -> compressor
 *   mid  (180-5.2 kHz)  -> tilt EQ -> tape saturation -> distortion (native or
 *                          AudioWorklet) -> band-limited harmonics -> compressor
 *   high (5.2 kHz+)     -> texture/roughness -> lo-fi bandwidth -> compressor
 * -> dry bus + wet bus -> equal-power dry/wet -> output trim -> limiter -> safety
 * -> bypass crossfade -> output
 *
 * Every control change is applied with AudioParam.setTargetAtTime, the shaper
 * curves themselves never change, and the transfer into and out of bypass is a
 * short crossfade. That is what keeps slider moves click-free while audio plays.
 */

export interface CharacterEngineHandle {
  input: AudioNode;
  output: AudioNode;
  update(settings: CharacterSettings): void;
  getSnapshot(): CharacterSnapshot;
  dispose(): void;
}

const ANALYSIS_INTERVAL_MS = 40;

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

function setCurve(node: WaveShaperNode, curve: Float32Array<ArrayBuffer>) {
  try {
    node.curve = curve;
  } catch {
    // Some browsers reject very fast curve swaps; the previous curve is kept.
  }
}

function readStats(analyser: AnalyserNode, buffer: Float32Array<ArrayBuffer>) {
  analyser.getFloatTimeDomainData(buffer);
  return measureSignal(buffer);
}

export function createCharacterEngine(
  ctx: AudioContext,
  initial: CharacterSettings,
): CharacterEngineHandle {
  let current: CharacterSettings = sanitizeCharacterSettings({
    ...DEFAULT_CHARACTER_SETTINGS,
    ...initial,
  });
  let params: MorphGraphParams = neutralMorphParams();
  let displayMorph = current.morph;
  let autoPhase = 0;
  let lastTick = nowMs();
  let smoothedProtection = 0;
  let smoothedWetMatch = 1;
  let peakDb = -60;
  let rmsDb = -60;
  let disposed = false;

  const nodes: AudioNode[] = [];
  const track = <T extends AudioNode>(node: T): T => {
    nodes.push(node);
    return node;
  };

  // ---- Input and phase-coherent band split --------------------------------
  const input = track(makeGain(ctx));
  const dcBlock = track(makeFilter(ctx, 'highpass', 18, 0.707));

  const lowLp1 = track(makeFilter(ctx, 'lowpass', CHARACTER_LOW_SPLIT_HZ));
  const lowLp2 = track(makeFilter(ctx, 'lowpass', CHARACTER_LOW_SPLIT_HZ));

  const midHp1 = track(makeFilter(ctx, 'highpass', CHARACTER_LOW_SPLIT_HZ));
  const midHp2 = track(makeFilter(ctx, 'highpass', CHARACTER_LOW_SPLIT_HZ));
  const midLp1 = track(makeFilter(ctx, 'lowpass', CHARACTER_HIGH_SPLIT_HZ));
  const midLp2 = track(makeFilter(ctx, 'lowpass', CHARACTER_HIGH_SPLIT_HZ));

  const highHp1 = track(makeFilter(ctx, 'highpass', CHARACTER_HIGH_SPLIT_HZ));
  const highHp2 = track(makeFilter(ctx, 'highpass', CHARACTER_HIGH_SPLIT_HZ));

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

  // The dry bus is reconstructed from the same crossover network as the wet
  // path, so blending the two cannot create phase cancellation or a hole at
  // the crossover frequencies.
  lowLp2.connect(dryBus);
  midLp2.connect(dryBus);
  highHp2.connect(dryBus);

  // ---- Low band: body, bass drive, compression -----------------------------
  const lowBody = track(makeFilter(ctx, 'lowshelf', 110));
  const lowClean = track(makeGain(ctx, 1));
  const lowDrive = track(makeGain(ctx, 1));
  const lowShaper = track(makeShaper(ctx, '4x'));
  const lowDcBlock = track(makeFilter(ctx, 'highpass', 22, 0.707));
  const lowPostLp = track(makeFilter(ctx, 'lowpass', 340, 0.707));
  const lowPostGain = track(makeGain(ctx, 1));
  const lowWet = track(makeGain(ctx, 0));
  const lowSum = track(makeGain(ctx, 1));
  const lowComp = track(makeCompressor(ctx, -18, 1.4, 0.008, 0.15, 6));
  const lowMakeup = track(makeGain(ctx, 1));

  lowLp2.connect(lowBody);
  lowBody.connect(lowClean);
  lowClean.connect(lowSum);
  lowBody.connect(lowDrive);
  lowDrive.connect(lowShaper);
  lowShaper.connect(lowDcBlock);
  lowDcBlock.connect(lowPostLp);
  lowPostLp.connect(lowPostGain);
  lowPostGain.connect(lowWet);
  lowWet.connect(lowSum);
  lowSum.connect(lowComp);
  lowComp.connect(lowMakeup);
  lowMakeup.connect(wetBus);

  // ---- Mid band: tilt EQ -> saturation -> distortion -> harmonics ----------
  const toneLow = track(makeFilter(ctx, 'lowshelf', 300));
  const toneHigh = track(makeFilter(ctx, 'highshelf', 3400));
  const presence = track(makeFilter(ctx, 'peaking', 2800, 0.8));

  const satClean = track(makeGain(ctx, 1));
  const satDrive = track(makeGain(ctx, 1));
  const satShaper = track(makeShaper(ctx, '4x'));
  const satDcBlock = track(makeFilter(ctx, 'highpass', 26, 0.707));
  const satPostGain = track(makeGain(ctx, 1));
  const satWet = track(makeGain(ctx, 0));
  const satSum = track(makeGain(ctx, 1));

  const distClean = track(makeGain(ctx, 1));
  const distDrive = track(makeGain(ctx, 1));
  const distShaper = track(makeShaper(ctx, '4x'));
  const nativeFade = track(makeGain(ctx, 1));
  const workletFade = track(makeGain(ctx, 0));
  const distPostLp = track(makeFilter(ctx, 'lowpass', 16000));
  const distPostGain = track(makeGain(ctx, 1));
  const distWet = track(makeGain(ctx, 0));
  const distSum = track(makeGain(ctx, 1));

  const harmPreHp = track(makeFilter(ctx, 'highpass', 700));
  const harmPreLp = track(makeFilter(ctx, 'lowpass', 3600));
  const harmonicDrive = track(makeGain(ctx, 1));
  const harmShaper = track(makeShaper(ctx, '2x'));
  const harmPostHp = track(makeFilter(ctx, 'highpass', 1200));
  const harmPostGain = track(makeGain(ctx, 1));
  const harmonicGain = track(makeGain(ctx, 0));

  const midCompIn = track(makeGain(ctx, 1));
  const midComp = track(makeCompressor(ctx, -18, 1.4, 0.018, 0.2, 8));
  const midMakeup = track(makeGain(ctx, 1));

  midLp2.connect(toneLow);
  toneLow.connect(toneHigh);
  toneHigh.connect(presence);

  presence.connect(satClean);
  satClean.connect(satSum);
  presence.connect(satDrive);
  satDrive.connect(satShaper);
  satShaper.connect(satDcBlock);
  satDcBlock.connect(satPostGain);
  satPostGain.connect(satWet);
  satWet.connect(satSum);

  satSum.connect(distClean);
  distClean.connect(distSum);
  satSum.connect(distDrive);
  distDrive.connect(distShaper);
  distShaper.connect(nativeFade);
  nativeFade.connect(distPostLp);
  workletFade.connect(distPostLp);
  distPostLp.connect(distPostGain);
  distPostGain.connect(distWet);
  distWet.connect(distSum);

  distSum.connect(harmPreHp);
  harmPreHp.connect(harmPreLp);
  harmPreLp.connect(harmonicDrive);
  harmonicDrive.connect(harmShaper);
  harmShaper.connect(harmPostHp);
  harmPostHp.connect(harmPostGain);
  harmPostGain.connect(harmonicGain);
  harmonicGain.connect(midCompIn);
  distSum.connect(midCompIn);
  midCompIn.connect(midComp);
  midComp.connect(midMakeup);
  midMakeup.connect(wetBus);

  lowShaper.curve = createMorphSaturationCurve();
  satShaper.curve = createMorphSaturationCurve();
  distShaper.curve = createMorphDistortionCurve();
  harmShaper.curve = createMorphDistortionCurve();
  // 2x oversampling keeps harmonics clean but is stable on mobile CPUs.
  // 4x was causing buffer underruns -> static/noise and lag on phones.
  lowShaper.oversample = '2x';
  satShaper.oversample = '2x';
  distShaper.oversample = '2x';
  harmShaper.oversample = '2x';

  // ---- High band: texture, roughness, lo-fi bandwidth ----------------------
  const highClean = track(makeGain(ctx, 1));
  const textureClean = track(makeGain(ctx, 1));
  const textureDrive = track(makeGain(ctx, 1));
  const textureShaper = track(makeShaper(ctx, '2x'));
  const texturePostHp = track(makeFilter(ctx, 'highpass', 2400));
  const lofiLp = track(makeFilter(ctx, 'lowpass', 20000));
  const texturePostGain = track(makeGain(ctx, 1));
  const textureWet = track(makeGain(ctx, 0));
  const highSum = track(makeGain(ctx, 1));
  const highComp = track(makeCompressor(ctx, -22, 1.2, 0.005, 0.12, 8));
  const highMakeup = track(makeGain(ctx, 1));

  textureShaper.curve = createMorphTextureCurve();
  textureShaper.oversample = '2x';

  highHp2.connect(highClean);
  highClean.connect(highSum);
  highHp2.connect(textureClean);
  textureClean.connect(highSum);
  highHp2.connect(textureDrive);
  textureDrive.connect(textureShaper);
  textureShaper.connect(texturePostHp);
  texturePostHp.connect(lofiLp);
  lofiLp.connect(texturePostGain);
  texturePostGain.connect(textureWet);
  textureWet.connect(highSum);
  highSum.connect(highComp);
  highComp.connect(highMakeup);
  highMakeup.connect(wetBus);

  // ---- Recombination, dry/wet, output protection ---------------------------
  const mixDry = track(makeGain(ctx, 1));
  const mixWet = track(makeGain(ctx, 0));
  const mixSum = track(makeGain(ctx, 1));
  // `wetMatch` is a slow loudness trim on the processed path only. It is
  // applied *before* the limiter/safety ceiling, so loudness matching can never
  // push peaks past the protected ceiling.
  const wetMatch = track(makeGain(ctx, 1));
  const outputGain = track(makeGain(ctx, 1));
  const limiter = track(makeCompressor(ctx, -2.5, 20, 0.001, 0.08, 0));
  const safety = track(makeShaper(ctx, '2x'));
  safety.curve = createMorphSafetyCurve();

  dryBus.connect(mixDry);
  mixDry.connect(mixSum);
  wetBus.connect(mixWet);
  mixWet.connect(mixSum);
  mixSum.connect(wetMatch);
  wetMatch.connect(outputGain);
  outputGain.connect(limiter);
  limiter.connect(safety);

  // Independent bypass: disabled, A/B or fully clean routes the original input
  // straight through, so the stage is bit-transparent when it is not working.
  // The A/B reference stays the exact original input; only the processed path
  // receives the loudness trim above.
  const wetFade = track(makeGain(ctx, 0));
  const bypassDry = track(makeGain(ctx, 1));
  const outSum = track(makeGain(ctx, 1));
  safety.connect(wetFade);
  wetFade.connect(outSum);
  input.connect(bypassDry);
  bypassDry.connect(outSum);

  // ---- Silent analysis taps -------------------------------------------------
  const inputAnalyser = track(ctx.createAnalyser());
  inputAnalyser.fftSize = 1024;
  inputAnalyser.smoothingTimeConstant = 0.2;

  const wetAnalyser = track(ctx.createAnalyser());
  wetAnalyser.fftSize = 1024;
  wetAnalyser.smoothingTimeConstant = 0.2;

  const outputAnalyser = track(ctx.createAnalyser());
  outputAnalyser.fftSize = 1024;
  outputAnalyser.smoothingTimeConstant = 0.2;

  const analysisSink = track(makeGain(ctx, 0));
  input.connect(inputAnalyser);
  // Match loudness from the processed mix before the user output trim, so the
  // trim stays an intentional control instead of being auto-compensated.
  mixSum.connect(wetAnalyser);
  outSum.connect(outputAnalyser);
  inputAnalyser.connect(analysisSink);
  wetAnalyser.connect(analysisSink);
  outputAnalyser.connect(analysisSink);
  analysisSink.connect(ctx.destination);

  const inputTime = new Float32Array(inputAnalyser.fftSize);
  const outputTime = new Float32Array(outputAnalyser.fftSize);

  // ---- Optional AudioWorklet upgrade for the distortion stage --------------
  let workletNode: AudioWorkletNode | null = null;
  let nativeCleanupTimer: number | null = null;

  function setWorkletParam(name: string, value: number, smoothing: number) {
    if (!workletNode) return;
    const param = workletNode.parameters.get(name);
    setParam(param, value, ctx, smoothing);
  }

  function applyWorkletParams(p: MorphGraphParams) {
    setWorkletParam('hardness', p.distortionAmount, 0.05);
    setWorkletParam('bias', 0.07 * p.distortionAmount, 0.05);
    setWorkletParam('drive', 1, 0.05);
    setWorkletParam('mix', 1, 0.05);
    setWorkletParam('tone', 0.7, 0.05);
    setWorkletParam('ceiling', 0.97, 0.05);
  }

  const transitionTime = () =>
    clamp(current.transitionMs / 1000 / 3, 0.008, 0.35);

  if (typeof AudioWorkletNode !== 'undefined' && ctx.audioWorklet) {
    const moduleUrl = new URL('./characterWorklet.js', import.meta.url);
    ctx.audioWorklet
      .addModule(moduleUrl)
      .then(() => {
        if (disposed) return;
        try {
          const node = new AudioWorkletNode(ctx, 'character-morph-saturator', {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [2],
            channelCount: 2,
            channelCountMode: 'explicit',
          });
          distDrive.connect(node);
          node.connect(workletFade);
          workletNode = node;
          applyWorkletParams(params);

          // Crossfade from the native shaper to the oversampled worklet.
          setParam(nativeFade.gain, 0, ctx, 0.02);
          setParam(workletFade.gain, 1, ctx, 0.02);

          nativeCleanupTimer = window.setTimeout(() => {
            nativeCleanupTimer = null;
            try {
              nativeFade.disconnect();
            } catch {
              // ignore
            }
            try {
              distShaper.disconnect();
            } catch {
              // ignore
            }
          }, 400);
        } catch (error) {
          console.warn('Character morph worklet unavailable, using native shaper:', error);
        }
      })
      .catch((error) => {
        console.warn('Character morph worklet module failed to load:', error);
      });
  }

  // ---- Parameter application ----------------------------------------------
  function applyParams() {
    const effective = { ...current, morph: displayMorph };
    params = computeMorphParams(effective);

    const p = params;
    const smoothTime = transitionTime();

    setParam(lowDrive.gain, p.lowDrive, ctx, smoothTime);
    setParam(lowClean.gain, p.lowCleanGain, ctx, smoothTime);
    setParam(lowWet.gain, p.lowWetGain * (1 - 0.12 * smoothedProtection), ctx, smoothTime);
    setParam(lowPostGain.gain, p.lowPostGain, ctx, smoothTime);
    setParam(lowPostLp.frequency, p.lowPostLP, ctx, smoothTime);
    setParam(lowBody.gain, p.lowBodyDb, ctx, smoothTime);
    setParam(lowComp.threshold, p.lowCompThreshold, ctx, smoothTime);
    setParam(lowComp.ratio, p.lowCompRatio, ctx, smoothTime);
    setParam(lowComp.attack, p.lowCompAttack, ctx, smoothTime);
    setParam(lowComp.release, p.lowCompRelease, ctx, smoothTime);
    setParam(lowComp.knee, 6, ctx, smoothTime);
    setParam(lowMakeup.gain, p.lowMakeup, ctx, smoothTime);

    setParam(toneLow.gain, p.toneLowDb, ctx, smoothTime);
    setParam(toneHigh.gain, p.toneHighDb, ctx, smoothTime);
    setParam(presence.gain, p.presenceDb, ctx, smoothTime);

    setParam(satDrive.gain, p.satDrive, ctx, smoothTime);
    setParam(satClean.gain, p.satCleanGain, ctx, smoothTime);
    setParam(satWet.gain, p.satWetGain * (1 - 0.2 * smoothedProtection), ctx, smoothTime);
    setParam(satPostGain.gain, p.satPostGain, ctx, smoothTime);

    setParam(distDrive.gain, p.distDrive, ctx, smoothTime);
    setParam(distClean.gain, p.distCleanGain, ctx, smoothTime);
    setParam(distWet.gain, p.distWetGain * (1 - 0.34 * smoothedProtection), ctx, smoothTime);
    setParam(distPostLp.frequency, p.distPostLP, ctx, smoothTime);
    setParam(distPostGain.gain, p.distPostGain, ctx, smoothTime);

    setParam(harmonicDrive.gain, p.harmonicDrive, ctx, smoothTime);
    setParam(harmonicGain.gain, p.harmonicGain, ctx, smoothTime);
    setParam(harmPostGain.gain, p.harmonicPostGain, ctx, smoothTime);

    setParam(midComp.threshold, p.midCompThreshold, ctx, smoothTime);
    setParam(midComp.ratio, p.midCompRatio, ctx, smoothTime);
    setParam(midComp.attack, p.midCompAttack, ctx, smoothTime);
    setParam(midComp.release, p.midCompRelease, ctx, smoothTime);
    setParam(midComp.knee, 8, ctx, smoothTime);
    setParam(midMakeup.gain, p.midMakeup, ctx, smoothTime);

    setParam(textureDrive.gain, p.textureDrive, ctx, smoothTime);
    setParam(textureClean.gain, p.textureCleanGain, ctx, smoothTime);
    setParam(textureWet.gain, p.textureWetGain, ctx, smoothTime);
    setParam(texturePostGain.gain, p.texturePostGain, ctx, smoothTime);
    setParam(texturePostHp.frequency, p.texturePostHP, ctx, smoothTime);
    setParam(lofiLp.frequency, p.lofiCutoffHz, ctx, smoothTime);

    setParam(highComp.threshold, p.highCompThreshold, ctx, smoothTime);
    setParam(highComp.ratio, p.highCompRatio, ctx, smoothTime);
    setParam(highComp.attack, p.highCompAttack, ctx, smoothTime);
    setParam(highComp.release, p.highCompRelease, ctx, smoothTime);
    setParam(highComp.knee, 8, ctx, smoothTime);
    setParam(highMakeup.gain, p.highMakeup, ctx, smoothTime);

    setParam(mixDry.gain, p.dryGain, ctx, smoothTime);
    setParam(mixWet.gain, p.wetGain, ctx, smoothTime);
    setParam(outputGain.gain, p.outputGain, ctx, smoothTime);
    setParam(limiter.threshold, p.limiterThreshold, ctx, smoothTime * 0.7);
    setParam(limiter.ratio, 20, ctx, smoothTime * 0.7);
    setParam(limiter.attack, 0.001, ctx, smoothTime * 0.7);
    setParam(limiter.release, p.limiterRelease, ctx, smoothTime * 0.7);
    setParam(limiter.knee, 0, ctx, smoothTime * 0.7);

    const processing = isCharacterProcessing(effective);
    setParam(wetFade.gain, processing ? 1 : 0, ctx, smoothTime * 0.8);
    setParam(bypassDry.gain, processing ? 0 : 1, ctx, smoothTime * 0.8);
    setParam(
      wetMatch.gain,
      processing && effective.loudnessMatch ? smoothedWetMatch : 1,
      ctx,
      smoothTime * 0.8,
    );

    applyWorkletParams(p);
  }

  function buildSnapshot(active: boolean): CharacterSnapshot {
    const display = characterDisplay({ morph: displayMorph, blend: current.blend });
    return {
      morph: Math.round(display.morph * 10) / 10,
      region: display.region,
      regionName: display.regionName,
      bass: display.bass,
      grit: display.grit,
      saturation: display.saturation,
      distortion: display.distortion,
      texture: display.texture,
      compression: display.compression,
      transient: display.transient,
      mix: display.mix,
      peakDb: Math.round(peakDb * 10) / 10,
      rmsDb: Math.round(rmsDb * 10) / 10,
      active,
      autoMorph: current.autoMorph,
    };
  }

  let snapshot: CharacterSnapshot = buildSnapshot(false);

  function analyse() {
    if (disposed) return;

    // Automatic morphing: a slow, musical ping-pong around the current
    // position. The effective position is smoothed so toggling auto-morph
    // never jumps.
    if (current.autoMorph) {
      const now = nowMs();
      const dt = clamp((now - lastTick) / 1000, 0, 0.5);
      lastTick = now;
      const rate = 0.03 + clamp01(current.speed / 100) * 0.27;
      autoPhase = (autoPhase + dt * rate) % 1;
      const span = 25;
      const low = Math.max(0, current.morph - span);
      const high = Math.min(100, current.morph + span);
      const triangle = 1 - Math.abs(2 * autoPhase - 1);
      const target = low + (high - low) * triangle;
      displayMorph = smooth(displayMorph, target, 1 - Math.exp(-dt / 0.18));
      applyParams();
    }

    const effective = { ...current, morph: displayMorph };
    const processing = isCharacterProcessing(effective);

    const outputStats = readStats(outputAnalyser, outputTime);
    peakDb = smooth(peakDb, clamp(outputStats.peakDb, -60, 6), 0.3);
    rmsDb = smooth(rmsDb, clamp(outputStats.rmsDb, -60, 6), 0.2);

    if (processing) {
      const inputStats = readStats(inputAnalyser, inputTime);

      const protection = computeTransientProtection({
        crestDb: inputStats.crestDb,
        transient: params.transientPreservation,
        distortion: params.distortionAmount,
      });
      smoothedProtection = smooth(smoothedProtection, protection, 0.18);
      // Corrective only: never add gain, just back the nonlinear wet stages
      // off when the source has a lot of transient content.
      setParam(lowWet.gain, params.lowWetGain * (1 - 0.12 * smoothedProtection), ctx, 0.06);
      setParam(satWet.gain, params.satWetGain * (1 - 0.2 * smoothedProtection), ctx, 0.06);
      setParam(distWet.gain, params.distWetGain * (1 - 0.34 * smoothedProtection), ctx, 0.06);

      if (effective.loudnessMatch) {
        // Measure the processed path before its trim, then slowly pull it to the
        // loudness of the stage input. The limiter still owns the peaks, this
        // only removes the volume jump between characters.
        const wetStats = readStats(wetAnalyser, outputTime);
        smoothedWetMatch = smooth(
          smoothedWetMatch,
          clamp(loudnessMatchGain(wetStats.rmsDb, inputStats.rmsDb), 0.45, 1.8),
          0.12,
        );
        setParam(wetMatch.gain, smoothedWetMatch, ctx, 0.08);
      } else {
        smoothedWetMatch = smooth(smoothedWetMatch, 1, 0.12);
        setParam(wetMatch.gain, 1, ctx, 0.08);
      }
    } else {
      smoothedProtection = smooth(smoothedProtection, 0, 0.12);
      smoothedWetMatch = smooth(smoothedWetMatch, 1, 0.12);
      setParam(wetMatch.gain, 1, ctx, 0.1);
    }

    snapshot = buildSnapshot(processing);
  }

  applyParams();
  snapshot = buildSnapshot(isCharacterProcessing({ ...current, morph: displayMorph }));
  lastTick = nowMs();
  const monitor = window.setInterval(analyse, ANALYSIS_INTERVAL_MS);

  return {
    input,
    output: outSum,
    update(next: CharacterSettings) {
      current = sanitizeCharacterSettings({ ...DEFAULT_CHARACTER_SETTINGS, ...next });
      if (!current.autoMorph) {
        displayMorph = current.morph;
        autoPhase = 0;
      }
      applyParams();
      snapshot = buildSnapshot(
        isCharacterProcessing({ ...current, morph: displayMorph }),
      );
    },
    getSnapshot() {
      return snapshot;
    },
    dispose() {
      disposed = true;
      window.clearInterval(monitor);
      if (nativeCleanupTimer !== null) {
        window.clearTimeout(nativeCleanupTimer);
        nativeCleanupTimer = null;
      }
      if (workletNode) {
        try {
          workletNode.disconnect();
        } catch {
          // ignore
        }
        workletNode = null;
      }
      lowComp.disconnect();
      lowMakeup.disconnect();
      midComp.disconnect();
      highComp.disconnect();
      limiter.disconnect();
      safety.disconnect();
      outputGain.disconnect();
      outSum.disconnect();
      input.disconnect();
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
