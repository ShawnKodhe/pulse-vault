import React, { useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import { usePlayerStore } from '../../store/playerStore';
import { trackApi } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { getCachedAudioURL } from '../../utils/offlineStorage';
import {
  COMP_SPLIT_HZ,
  CROSSOVER_HZ,
  DEFAULT_BASS_SETTINGS,
  KICK_SPLIT_HZ,
  SUB_HARMONIC_CENTER_HZ,
  analyzeBassSignal,
  analyzeTimeDomain,
  clamp01,
  computeBassParams,
  computeIntelligentAdjustments,
  computeKickEnvelope,
  computeSpectralBands,
  createSaturationCurve,
  createSubHarmonicCurve,
  isBassProcessing,
  loudnessMatchGain,
  neutralBassParams,
  smooth,
} from '../../audio/bassDsp';
import type { BassGraphParams } from '../../audio/bassDsp';
import type { BassSettings } from '../../types/bass';
import { DEFAULT_GRIT_SETTINGS, isGritProcessing } from '../../audio/gritDsp';
import { createGritEngine } from '../../audio/gritEngine';
import type { GritEngineHandle } from '../../audio/gritEngine';
import type { GritSettings } from '../../types/grit';
import { DEFAULT_CHARACTER_SETTINGS, isCharacterProcessing } from '../../audio/characterDsp';
import { createCharacterEngine } from '../../audio/characterMorphEngine';
import type { CharacterEngineHandle } from '../../audio/characterMorphEngine';
import type {
  CharacterSettings,
  CharacterSnapshot,
} from '../../types/character';
import { createEffectsChain } from '../../audio/effectsChain';
import type { EffectsChainHandle } from '../../audio/effectsChain';
import { DEFAULT_EFFECTS_SETTINGS, sanitizeEffects } from '../../audio/effectsDsp';
import type {
  EffectsSettings,
  EffectsSnapshots,
  ReactorAnalysers,

} from '../../types/effects';

// Web Audio graph - created lazily on the first user gesture.
// Once created, audio routes through it permanently (Web Audio API limitation).
let _audio: HTMLAudioElement | null = null;
let _sourceEl: HTMLAudioElement | null = null;
let _ctx: AudioContext | null = null;
let _userGestured = false;
let _settings: BassSettings = { ...DEFAULT_BASS_SETTINGS };
let _params: BassGraphParams = neutralBassParams();
let _grit: GritEngineHandle | null = null;
let _gritSettings: GritSettings = { ...DEFAULT_GRIT_SETTINGS };
let _character: CharacterEngineHandle | null = null;
let _characterSettings: CharacterSettings = { ...DEFAULT_CHARACTER_SETTINGS };
let _effects: EffectsChainHandle | null = null;
let _effectsSettings: EffectsSettings = sanitizeEffects(DEFAULT_EFFECTS_SETTINGS);

// Input / routing
let _inputTrim: GainNode | null = null;
let _preHP: BiquadFilterNode | null = null;
let _dryMatch: GainNode | null = null;
let _dryFade: GainNode | null = null;
let _wetFade: GainNode | null = null;
let _finalSum: GainNode | null = null;

// Bass band: 20-360 Hz parametric chain
let _bassLP1: BiquadFilterNode | null = null;
let _bassLP2: BiquadFilterNode | null = null;
let _tightHP: BiquadFilterNode | null = null;
let _subShelf: BiquadFilterNode | null = null;
let _subDepth: BiquadFilterNode | null = null;
let _bassShelf: BiquadFilterNode | null = null;
let _punch: BiquadFilterNode | null = null;
let _upperBass: BiquadFilterNode | null = null;
let _warmth: BiquadFilterNode | null = null;
let _tight: BiquadFilterNode | null = null;

// Dynamic EQ (gain is modulated from live analysis)
let _dynamicSub: BiquadFilterNode | null = null;
let _dynamicBuildup: BiquadFilterNode | null = null;

// Multiband compression split at 120 Hz
let _compLowLP1: BiquadFilterNode | null = null;
let _compLowLP2: BiquadFilterNode | null = null;
let _compHighHP1: BiquadFilterNode | null = null;
let _compHighHP2: BiquadFilterNode | null = null;
let _lowComp: DynamicsCompressorNode | null = null;
let _highComp: DynamicsCompressorNode | null = null;
let _lowMakeup: GainNode | null = null;
let _highMakeup: GainNode | null = null;
let _bassSum: GainNode | null = null;
let _bassMakeup: GainNode | null = null;

// Frequency-dependent kick sidechain (ducks 110-360 Hz, keeps the sub thump)
let _kickSubLP1: BiquadFilterNode | null = null;
let _kickSubLP2: BiquadFilterNode | null = null;
let _kickSubGain: GainNode | null = null;
let _kickMidHP1: BiquadFilterNode | null = null;
let _kickMidHP2: BiquadFilterNode | null = null;
let _kickDuck: GainNode | null = null;
let _bassOut: GainNode | null = null;

// Harmonic saturation
let _satDrive: GainNode | null = null;
let _satShaper: WaveShaperNode | null = null;
let _satHP: BiquadFilterNode | null = null;
let _satWet: GainNode | null = null;

// Octave-up sub harmonic generator
let _subHarmLP: BiquadFilterNode | null = null;
let _subHarmDrive: GainNode | null = null;
let _subHarmShaper: WaveShaperNode | null = null;
let _subHarmBP: BiquadFilterNode | null = null;
let _subHarmWet: GainNode | null = null;

// Main / vocal band: 360 Hz up
let _mainHP1: BiquadFilterNode | null = null;
let _mainHP2: BiquadFilterNode | null = null;
let _presence: BiquadFilterNode | null = null;
let _air: BiquadFilterNode | null = null;
let _mud: BiquadFilterNode | null = null;
let _vocalDuck: GainNode | null = null;
let _mainGain: GainNode | null = null;

// Glue, limiter, output
let _glue: DynamicsCompressorNode | null = null;
let _limiter: DynamicsCompressorNode | null = null;
let _output: GainNode | null = null;
let _analyser: AnalyserNode | null = null;

// Analysis taps
let _inputAnalyser: AnalyserNode | null = null;
let _dryAnalyser: AnalyserNode | null = null;
let _wetAnalyser: AnalyserNode | null = null;
let _analysisSink: GainNode | null = null;

let _freqData: Float32Array<ArrayBuffer> | null = null;
let _inputTimeData: Float32Array<ArrayBuffer> | null = null;
let _dryTimeData: Float32Array<ArrayBuffer> | null = null;
let _wetTimeData: Float32Array<ArrayBuffer> | null = null;

let _monitorTimer: number | null = null;
let _previousBassDb: number | null = null;
let _kickEnvelope = 0;
let _vocalEnvelope = 0;
let _smoothedSubCut = 0;
let _smoothedBuildupCut = 0;
let _smoothedMaskingCut = 0;
let _smoothedPresenceLift = 0;
let _smoothedSatScale = 1;
let _smoothedOutputScale = 1;
let _smoothedSidechainScale = 1;
let _smoothedDryMatch = 1;
let _lastSatDrive = -1;
let _lastSubDrive = -1;

const ANALYSIS_INTERVAL_MS = 30;
const ANALYSIS_SECONDS = ANALYSIS_INTERVAL_MS / 1000;

let _offlineWarnedTrack: string | null = null;

export const getAudioContext = () => _ctx;
export const getAnalyserNode = () => _analyser;

function setParam(
  param: AudioParam | null,
  value: number,
  smoothing = 0.02,
  ctx: AudioContext | null = _ctx,
) {
  if (!param) return;
  if (ctx) {
    try {
      param.setTargetAtTime(value, ctx.currentTime, smoothing);
      return;
    } catch {
      // fall through
    }
  }
  param.value = value;
}

function setCurve(node: WaveShaperNode | null, curve: Float32Array<ArrayBuffer>) {
  if (!node) return;
  try {
    node.curve = curve;
  } catch {
    // Some browsers refuse very fast curve swaps; ignore.
  }
}

function makeFilter(
  ctx: AudioContext,
  type: BiquadFilterType,
  frequency: number,
  q = 0.707,
) {
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  filter.Q.value = q;
  return filter;
}

function makeCompressor(
  ctx: AudioContext,
  threshold: number,
  ratio: number,
  attack: number,
  release: number,
  knee = 6,
) {
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = threshold;
  compressor.ratio.value = ratio;
  compressor.attack.value = attack;
  compressor.release.value = release;
  compressor.knee.value = knee;
  return compressor;
}

/**
 * The mix is split at 360 Hz into a bass band and a main/vocal band using
 * 4th-order Linkwitz-Riley crossovers (flat magnitude when summed).
 *
 * Bass band:
 *   parametric 20-360 Hz EQ -> dynamic EQ -> 2-band compression ->
 *   frequency-dependent kick sidechain -> parallel saturation + sub harmonics.
 * Main band:
 *   presence/air/mud EQ with a subtle vocal duck under sustained bass.
 *
 * A dry path runs in parallel for the A/B bypass and loudness matching.
 */
/** Create (but do not wire up) the AudioContext during a real user gesture.
 *  This keeps the context running so that turning an effect on later does not
 *  silently route audio through a suspended context. No MediaElementSource is
 *  created here, so plain playback stays on the native <audio> path. */
function ensureContext(): AudioContext | null {
  if (_ctx) return _ctx;
  if (!_userGestured) return null; // browsers block AudioContext start before a user gesture
  const AudioCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;
  try {
    _ctx = new AudioCtor();
  } catch (err) {
    console.error('Could not create AudioContext:', err);
    return null;
  }
  return _ctx;
}

function resumeContext() {
  const ctx = _ctx;
  if (ctx && ctx.state === 'suspended') {
    if (!_userGestured) return; // avoid Chrome's "not allowed to start" warning before a gesture
    void ctx.resume().catch(() => {});
  }
}

function buildGraph(audio: HTMLAudioElement, settings: BassSettings) {
  const ctx = ensureContext();
  if (!ctx) throw new Error('Web Audio is not supported in this browser');
  _sourceEl = audio;

  const source = ctx.createMediaElementSource(audio);
  // Safety net: if graph building fails partway, route source directly to
  // destination so the element is never left silently claimed by a dead graph.
  let _graphConnected = false;
  try {

  _inputTrim = ctx.createGain();
  _inputTrim.gain.value = 1;

  _preHP = makeFilter(ctx, 'highpass', 22);

  _dryMatch = ctx.createGain();
  _dryMatch.gain.value = 1;
  _dryFade = ctx.createGain();
  _dryFade.gain.value = isBassProcessing(settings) ? 0 : 1;
  _wetFade = ctx.createGain();
  _wetFade.gain.value = isBassProcessing(settings) ? 1 : 0;
  _finalSum = ctx.createGain();
  _finalSum.gain.value = 1;

  // ---- Bass band -----------------------------------------------------------
  _bassLP1 = makeFilter(ctx, 'lowpass', CROSSOVER_HZ);
  _bassLP2 = makeFilter(ctx, 'lowpass', CROSSOVER_HZ);
  _tightHP = makeFilter(ctx, 'highpass', 30);

  _subShelf = makeFilter(ctx, 'lowshelf', 42);
  _subDepth = makeFilter(ctx, 'peaking', 42, 0.9);
  _bassShelf = makeFilter(ctx, 'lowshelf', 90);
  _punch = makeFilter(ctx, 'peaking', 75, 0.8);
  _upperBass = makeFilter(ctx, 'peaking', 170, 1);
  _warmth = makeFilter(ctx, 'peaking', 280, 0.9);
  _tight = makeFilter(ctx, 'peaking', 240, 1.2);

  _dynamicSub = makeFilter(ctx, 'peaking', 38, 1.1);
  _dynamicBuildup = makeFilter(ctx, 'peaking', 170, 1.2);

  _compLowLP1 = makeFilter(ctx, 'lowpass', COMP_SPLIT_HZ);
  _compLowLP2 = makeFilter(ctx, 'lowpass', COMP_SPLIT_HZ);
  _compHighHP1 = makeFilter(ctx, 'highpass', COMP_SPLIT_HZ);
  _compHighHP2 = makeFilter(ctx, 'highpass', COMP_SPLIT_HZ);
  _lowComp = makeCompressor(ctx, -24, 2, 0.003, 0.14);
  _highComp = makeCompressor(ctx, -20, 1.5, 0.004, 0.12);
  _lowMakeup = ctx.createGain();
  _highMakeup = ctx.createGain();
  _bassSum = ctx.createGain();
  _bassMakeup = ctx.createGain();

  // ---- Kick sidechain ------------------------------------------------------
  _kickSubLP1 = makeFilter(ctx, 'lowpass', KICK_SPLIT_HZ);
  _kickSubLP2 = makeFilter(ctx, 'lowpass', KICK_SPLIT_HZ);
  _kickSubGain = ctx.createGain();
  _kickMidHP1 = makeFilter(ctx, 'highpass', KICK_SPLIT_HZ);
  _kickMidHP2 = makeFilter(ctx, 'highpass', KICK_SPLIT_HZ);
  _kickDuck = ctx.createGain();
  _bassOut = ctx.createGain();

  // ---- Harmonics -----------------------------------------------------------
  _satDrive = ctx.createGain();
  _satShaper = ctx.createWaveShaper();
  // 2x oversampling keeps harmonics clean but is much lighter on mobile CPUs
  // than 4x (4x was causing buffer underruns -> static/noise on phones).
  _satShaper.oversample = '2x';
  _satShaper.curve = createSaturationCurve(1);
  _satHP = makeFilter(ctx, 'highpass', 60);
  _satWet = ctx.createGain();
  _satWet.gain.value = 0;

  _subHarmLP = makeFilter(ctx, 'lowpass', 60);
  _subHarmDrive = ctx.createGain();
  _subHarmShaper = ctx.createWaveShaper();
  _subHarmShaper.oversample = '2x';
  _subHarmShaper.curve = createSubHarmonicCurve(1);
  _subHarmBP = makeFilter(ctx, 'bandpass', SUB_HARMONIC_CENTER_HZ, 0.9);
  _subHarmWet = ctx.createGain();
  _subHarmWet.gain.value = 0;

  // ---- Main / vocal band ---------------------------------------------------
  _mainHP1 = makeFilter(ctx, 'highpass', CROSSOVER_HZ);
  _mainHP2 = makeFilter(ctx, 'highpass', CROSSOVER_HZ);
  _presence = makeFilter(ctx, 'peaking', 2800, 0.8);
  _air = makeFilter(ctx, 'highshelf', 11000);
  _mud = makeFilter(ctx, 'peaking', 420, 0.8);
  _vocalDuck = ctx.createGain();
  _mainGain = ctx.createGain();

  // ---- Output --------------------------------------------------------------
  _glue = makeCompressor(ctx, -8, 1, 0.004, 0.18, 8);
  _limiter = makeCompressor(ctx, -1.2, 20, 0.001, 0.06, 0);
  _output = ctx.createGain();

  _analyser = ctx.createAnalyser();
  _analyser.fftSize = 2048;
  _analyser.smoothingTimeConstant = 0.82;

  _inputAnalyser = ctx.createAnalyser();
  _inputAnalyser.fftSize = 2048;
  _inputAnalyser.smoothingTimeConstant = 0.25;

  _dryAnalyser = ctx.createAnalyser();
  _dryAnalyser.fftSize = 1024;

  _wetAnalyser = ctx.createAnalyser();
  _wetAnalyser.fftSize = 1024;

  _analysisSink = ctx.createGain();
  _analysisSink.gain.value = 0;

  // ---- Routing -------------------------------------------------------------
  source.connect(_inputTrim);
  _inputTrim.connect(_preHP);

  // Dry A/B path (tapped before any processing so bypass is the original).
  source.connect(_dryMatch);
  _dryMatch.connect(_dryFade);
  _dryFade.connect(_finalSum);

  // Bass band EQ.
  _preHP.connect(_bassLP1);
  _bassLP1.connect(_bassLP2);
  _bassLP2.connect(_tightHP);
  _tightHP.connect(_subShelf);
  _subShelf.connect(_subDepth);
  _subDepth.connect(_bassShelf);
  _bassShelf.connect(_punch);
  _punch.connect(_upperBass);
  _upperBass.connect(_warmth);
  _warmth.connect(_tight);
  _tight.connect(_dynamicSub);
  _dynamicSub.connect(_dynamicBuildup);

  // Multiband compression, split at 120 Hz.
  _dynamicBuildup.connect(_compLowLP1);
  _compLowLP1.connect(_compLowLP2);
  _compLowLP2.connect(_lowComp);
  _lowComp.connect(_lowMakeup);
  _lowMakeup.connect(_bassSum);

  _dynamicBuildup.connect(_compHighHP1);
  _compHighHP1.connect(_compHighHP2);
  _compHighHP2.connect(_highComp);
  _highComp.connect(_highMakeup);
  _highMakeup.connect(_bassSum);

  _bassSum.connect(_bassMakeup);

  // Kick sidechain: sub passes untouched, 110 Hz+ is ducked.
  _bassMakeup.connect(_kickSubLP1);
  _kickSubLP1.connect(_kickSubLP2);
  _kickSubLP2.connect(_kickSubGain);
  _kickSubGain.connect(_bassOut);

  _bassMakeup.connect(_kickMidHP1);
  _kickMidHP1.connect(_kickMidHP2);
  _kickMidHP2.connect(_kickDuck);
  _kickDuck.connect(_bassOut);

  // Parallel club saturation.
  _bassMakeup.connect(_satDrive);
  _satDrive.connect(_satShaper);
  _satShaper.connect(_satHP);
  _satHP.connect(_satWet);
  _satWet.connect(_bassOut);

  // Octave-up sub harmonics.
  _preHP.connect(_subHarmLP);
  _subHarmLP.connect(_subHarmDrive);
  _subHarmDrive.connect(_subHarmShaper);
  _subHarmShaper.connect(_subHarmBP);
  _subHarmBP.connect(_subHarmWet);
  _subHarmWet.connect(_bassOut);

  _bassOut.connect(_glue);

  // Main / vocal band.
  _preHP.connect(_mainHP1);
  _mainHP1.connect(_mainHP2);
  _mainHP2.connect(_presence);
  _presence.connect(_air);
  _air.connect(_mud);
  _mud.connect(_vocalDuck);
  _vocalDuck.connect(_mainGain);
  _mainGain.connect(_glue);

  // Glue -> makeup -> limiter -> crossfade. The limiter is last so the
  // makeup gain cannot push peaks into clipping.
  _glue.connect(_output);
  _output.connect(_limiter);
  _limiter.connect(_wetFade);
  _wetFade.connect(_finalSum);

  // GRIT ENGINE: inserted as an independent module between the bass output and
  // the shared output analyser. It reuses this AudioContext and signal source,
  // owns its own bypass/dry/wet and output protection, and can run with or
  // without the bass engine.
  let tail: AudioNode = _finalSum;
  try {
    _grit = createGritEngine(ctx, _gritSettings);
    _finalSum.connect(_grit.input);
    tail = _grit.output;
  } catch (err) {
    console.error('Could not start the Web Audio GRIT engine:', err);
    _grit = null;
    tail = _finalSum;
  }

  // CHARACTER MORPH ENGINE: a continuous shaping stage after GRIT. It reuses
  // this context and the already-routed signal, never creates a media element
  // source, and is transparent (exact input) whenever the morph is at 0, the
  // stage is disabled, or A/B bypass is engaged.
  try {
    _character = createCharacterEngine(ctx, _characterSettings);
    tail.connect(_character.input);
    tail = _character.output;
  } catch (err) {
    console.error('Could not start the Web Audio character morph engine:', err);
    _character = null;
  }

  // SONIC BALANCE EFFECTS: Frequency, Spatial, Vintage, Atmosphere, Echo and
  // Motion run inside one shared chain after Character. The chain also owns the
  // master output stage and a global bypass that routes the original source
  // straight to the output. It reuses this AudioContext and media source.
  try {
    _effects = createEffectsChain(ctx, _effectsSettings, source);
    tail.connect(_effects.input);
    _effects.output.connect(_analyser);
  } catch (err) {
    console.error('Could not start the Sonic Balance effects chain:', err);
    _effects = null;
    tail.connect(_analyser);
  }

  _analyser.connect(ctx.destination);

  // Silent analysis taps.
  _preHP.connect(_inputAnalyser);
  _inputAnalyser.connect(_analysisSink);
  source.connect(_dryAnalyser);
  _dryAnalyser.connect(_analysisSink);
  _limiter.connect(_wetAnalyser);
  _wetAnalyser.connect(_analysisSink);
  _analysisSink.connect(ctx.destination);

  applyStaticParams(settings);
  startMonitoring();
  _graphConnected = true;
  } catch (err) {
    // Never leave the media element claimed by a half-built/silent graph.
    try { source.connect(ctx.destination); } catch {}
    throw err;
  } finally {
    if (!_graphConnected) {
      try { source.connect(ctx.destination); } catch {}
    }
  }
}

function applyStaticParams(settings: BassSettings) {
  if (!_ctx) return;

  const params = computeBassParams(settings);
  _params = params;
  const processing = isBassProcessing(settings);

  setParam(_inputTrim?.gain ?? null, params.inputTrim);

  setParam(_subShelf?.gain ?? null, params.subShelfGain);
  setParam(_subDepth?.gain ?? null, params.subDepthGain);
  setParam(_bassShelf?.gain ?? null, params.bassShelfGain);
  setParam(_punch?.gain ?? null, params.punchGain);
  setParam(_punch?.Q ?? null, params.punchQ, 0.08);
  setParam(_upperBass?.gain ?? null, params.upperBassGain);
  setParam(_warmth?.gain ?? null, params.warmthGain);
  setParam(_tight?.gain ?? null, params.tightGain);

  setParam(_lowComp?.threshold ?? null, params.lowCompThreshold);
  setParam(_lowComp?.ratio ?? null, params.lowCompRatio);
  setParam(_lowComp?.attack ?? null, 0.003);
  setParam(_lowComp?.release ?? null, 0.14);
  setParam(_lowComp?.knee ?? null, 6);
  setParam(_lowMakeup?.gain ?? null, params.lowCompMakeup);

  setParam(_highComp?.threshold ?? null, params.highCompThreshold);
  setParam(_highComp?.ratio ?? null, params.highCompRatio);
  setParam(_highComp?.attack ?? null, 0.004);
  setParam(_highComp?.release ?? null, 0.12);
  setParam(_highComp?.knee ?? null, 6);
  setParam(_highMakeup?.gain ?? null, params.highCompMakeup);

  setParam(_bassMakeup?.gain ?? null, params.bassMakeup);

  setParam(_satDrive?.gain ?? null, 1 + 0.35 * Math.max(0, params.saturationDrive - 1));
  setParam(_satWet?.gain ?? null, params.saturationWet);
  if (Math.abs(params.saturationDrive - _lastSatDrive) > 0.01) {
    setCurve(_satShaper, createSaturationCurve(params.saturationDrive));
    _lastSatDrive = params.saturationDrive;
  }

  setParam(_subHarmDrive?.gain ?? null, 1 + 0.4 * Math.max(0, params.subHarmonicDrive - 1));
  setParam(_subHarmWet?.gain ?? null, params.subHarmonicGain);
  if (Math.abs(params.subHarmonicDrive - _lastSubDrive) > 0.01) {
    setCurve(_subHarmShaper, createSubHarmonicCurve(params.subHarmonicDrive));
    _lastSubDrive = params.subHarmonicDrive;
  }

  setParam(_presence?.gain ?? null, params.presenceGain);
  setParam(_air?.gain ?? null, params.airGain);
  setParam(_mud?.gain ?? null, params.mudGain);
  setParam(_vocalDuck?.gain ?? null, 1);
  setParam(_kickDuck?.gain ?? null, 1);

  setParam(_glue?.threshold ?? null, params.glueThreshold);
  setParam(_glue?.ratio ?? null, params.glueRatio);
  setParam(_glue?.attack ?? null, params.glueAttack);
  setParam(_glue?.release ?? null, params.glueRelease);
  setParam(_glue?.knee ?? null, 8);
  setParam(_limiter?.threshold ?? null, params.limiterThreshold);
  setParam(_output?.gain ?? null, params.outputGain);

  // Dynamic EQ returns to neutral whenever processing is not active.
  if (!processing) {
    setParam(_dynamicSub?.gain ?? null, 0, 0.03);
    setParam(_dynamicBuildup?.gain ?? null, 0, 0.03);
    setParam(_mud?.gain ?? null, 0, 0.03);
    setParam(_presence?.gain ?? null, 0, 0.03);
    setParam(_satWet?.gain ?? null, 0, 0.03);
    setParam(_subHarmWet?.gain ?? null, 0, 0.03);
    setParam(_output?.gain ?? null, 1, 0.03);
    _kickEnvelope = 0;
    _vocalEnvelope = 0;
    _previousBassDb = null;
  }

  // Equal-power-ish crossfade between processed and original.
  setParam(_wetFade?.gain ?? null, processing ? 1 : 0, 0.04);
  setParam(_dryFade?.gain ?? null, processing ? 0 : 1, 0.04);

  const matching = settings.enabled && settings.bypass && settings.loudnessMatch;
  setParam(_dryMatch?.gain ?? null, matching ? _smoothedDryMatch : 1, 0.06);
}

function startMonitoring() {
  if (_monitorTimer !== null) return;

  _previousBassDb = null;
  _kickEnvelope = 0;
  _vocalEnvelope = 0;
  _smoothedSubCut = 0;
  _smoothedBuildupCut = 0;
  _smoothedMaskingCut = 0;
  _smoothedPresenceLift = 0;
  _smoothedSatScale = 1;
  _smoothedOutputScale = 1;
  _smoothedSidechainScale = 1;
  _smoothedDryMatch = 1;

  const tick = () => {
    const ctx = _ctx;
    const input = _inputAnalyser;
    if (!ctx || !input) return;

    const settings = _settings;
    const params = _params;
    const processing = isBassProcessing(settings);

    if (!_freqData || _freqData.length !== input.frequencyBinCount) {
      _freqData = new Float32Array(input.frequencyBinCount);
    }
    input.getFloatFrequencyData(_freqData);
    const bands = computeSpectralBands(_freqData, ctx.sampleRate, input.fftSize);

    if (!_inputTimeData || _inputTimeData.length !== input.fftSize) {
      _inputTimeData = new Float32Array(input.fftSize);
    }
    input.getFloatTimeDomainData(_inputTimeData);
    const time = analyzeTimeDomain(_inputTimeData);

    const analysis = analyzeBassSignal({
      bands,
      time,
      previousBassDb: _previousBassDb,
      sidechainThreshold: params.sidechainThreshold,
    });
    _previousBassDb = bands.bassDb;

    if (processing) {
      const adjustment = computeIntelligentAdjustments(settings, analysis);

      _smoothedSubCut = smooth(_smoothedSubCut, adjustment.subCut, 0.28);
      _smoothedBuildupCut = smooth(_smoothedBuildupCut, adjustment.buildupCut, 0.28);
      _smoothedMaskingCut = smooth(_smoothedMaskingCut, adjustment.maskingCut, 0.22);
      _smoothedPresenceLift = smooth(_smoothedPresenceLift, adjustment.presenceLift, 0.22);
      _smoothedSatScale = smooth(_smoothedSatScale, adjustment.saturationScale, 0.2);
      _smoothedOutputScale = smooth(_smoothedOutputScale, adjustment.outputScale, 0.2);
      _smoothedSidechainScale = smooth(_smoothedSidechainScale, adjustment.sidechainScale, 0.2);

      setParam(_dynamicSub?.gain ?? null, _smoothedSubCut, 0.05);
      setParam(_dynamicBuildup?.gain ?? null, _smoothedBuildupCut, 0.05);
      setParam(_mud?.gain ?? null, params.mudGain + _smoothedMaskingCut, 0.05);
      setParam(_presence?.gain ?? null, params.presenceGain + _smoothedPresenceLift, 0.05);
      setParam(_satWet?.gain ?? null, params.saturationWet * _smoothedSatScale, 0.05);
      setParam(_output?.gain ?? null, params.outputGain * _smoothedOutputScale, 0.05);

      // Kick sidechain envelope.
      const kickTarget = params.sidechainDepth > 0 ? analysis.kick : 0;
      _kickEnvelope = computeKickEnvelope(
        _kickEnvelope,
        kickTarget,
        ANALYSIS_SECONDS,
        settings.sidechainAttack,
        settings.sidechainRelease,
      );
      const sidechainDepth = clamp01(params.sidechainDepth * _smoothedSidechainScale);
      setParam(_kickDuck?.gain ?? null, 1 - sidechainDepth * _kickEnvelope, 0.006);

      // Very gentle vocal duck so the voice rides under sustained bass without
      // losing clarity (max about -1.4 dB at full intensity).
      const vocalTarget = clamp01((analysis.bassDb + 45) / 30);
      _vocalEnvelope = computeKickEnvelope(_vocalEnvelope, vocalTarget, ANALYSIS_SECONDS, 25, 220);
      setParam(_vocalDuck?.gain ?? null, 1 - params.vocalDuck * _vocalEnvelope, 0.02);

      // Track loudness while the processed path is audible.
      const wet = _wetAnalyser;
      if (wet) {
        if (!_wetTimeData || _wetTimeData.length !== wet.fftSize) {
          _wetTimeData = new Float32Array(wet.fftSize);
        }
        wet.getFloatTimeDomainData(_wetTimeData);
        const wetStats = analyzeTimeDomain(_wetTimeData);

        const dry = _dryAnalyser;
        if (dry) {
          if (!_dryTimeData || _dryTimeData.length !== dry.fftSize) {
            _dryTimeData = new Float32Array(dry.fftSize);
          }
          dry.getFloatTimeDomainData(_dryTimeData);
          const dryStats = analyzeTimeDomain(_dryTimeData);
          _smoothedDryMatch = smooth(
            _smoothedDryMatch,
            loudnessMatchGain(wetStats.rmsDb, dryStats.rmsDb),
            0.14,
          );
        }
      }
    }

    const matching = settings.enabled && settings.bypass && settings.loudnessMatch;
    setParam(_dryMatch?.gain ?? null, matching ? _smoothedDryMatch : 1, 0.08);
  };

  tick();
  _monitorTimer = window.setInterval(tick, ANALYSIS_INTERVAL_MS);
}

function stopMonitoring() {
  if (_monitorTimer !== null) {
    window.clearInterval(_monitorTimer);
    _monitorTimer = null;
  }
  _previousBassDb = null;
  _kickEnvelope = 0;
  _vocalEnvelope = 0;
}

function disposeGraph() {
  stopMonitoring();
  if (_effects) {
    _effects.dispose();
    _effects = null;
  }
  if (_character) {
    _character.dispose();
    _character = null;
  }
  if (_grit) {
    _grit.dispose();
    _grit = null;
  }
  const ctx = _ctx;
  _ctx = null;
  _sourceEl = null;
  _inputTrim = null;
  _preHP = null;
  _dryMatch = null;
  _dryFade = null;
  _wetFade = null;
  _finalSum = null;
  _bassLP1 = null;
  _bassLP2 = null;
  _tightHP = null;
  _subShelf = null;
  _subDepth = null;
  _bassShelf = null;
  _punch = null;
  _upperBass = null;
  _warmth = null;
  _tight = null;
  _dynamicSub = null;
  _dynamicBuildup = null;
  _compLowLP1 = null;
  _compLowLP2 = null;
  _compHighHP1 = null;
  _compHighHP2 = null;
  _lowComp = null;
  _highComp = null;
  _lowMakeup = null;
  _highMakeup = null;
  _bassSum = null;
  _bassMakeup = null;
  _kickSubLP1 = null;
  _kickSubLP2 = null;
  _kickSubGain = null;
  _kickMidHP1 = null;
  _kickMidHP2 = null;
  _kickDuck = null;
  _bassOut = null;
  _satDrive = null;
  _satShaper = null;
  _satHP = null;
  _satWet = null;
  _subHarmLP = null;
  _subHarmDrive = null;
  _subHarmShaper = null;
  _subHarmBP = null;
  _subHarmWet = null;
  _mainHP1 = null;
  _mainHP2 = null;
  _presence = null;
  _air = null;
  _mud = null;
  _vocalDuck = null;
  _mainGain = null;
  _glue = null;
  _limiter = null;
  _output = null;
  _analyser = null;
  _inputAnalyser = null;
  _dryAnalyser = null;
  _wetAnalyser = null;
  _analysisSink = null;
  _freqData = null;
  _inputTimeData = null;
  _dryTimeData = null;
  _wetTimeData = null;
  _lastSatDrive = -1;
  _lastSubDrive = -1;
  _params = neutralBassParams();
  if (ctx) {
    try {
      void ctx.close();
    } catch {
      // ignore
    }
  }
}

// When the Web Audio graph cannot be started (unsupported browser, insecure
// context on LAN HTTP, or a runtime error), we fall back to plain <audio>
// playback so the user still hears sound (without effects).
let _graphFailedFor: HTMLAudioElement | null = null;

function ensureGraph(settings: BassSettings): boolean {
  if (!_audio) return false;
  // Wait for a real user gesture before creating/resuming AudioContext.
  // This avoids browser warnings and ensures the graph starts in a valid state.
  if (!_userGestured) return false;
  // If we already failed for this exact audio element, don't retry (a broken
  // createMediaElementSource binding can't be undone for the element).
  if (_graphFailedFor === _audio) return false;

  // React StrictMode / remount creates a new <audio>; the old context is bound
  // to the old element, so rebuild it.
  if (_ctx && _sourceEl !== _audio) disposeGraph();

  if (!_ctx) {
    try {
      buildGraph(_audio, settings);
    } catch (err) {
      console.error('Could not start the Web Audio bass engine:', err);
      // IMPORTANT: if createMediaElementSource() already claimed this element,
      // we must NOT close/dispose the context - that would permanently silence
      // the element (it can't be un-bound). Leave it; plain playback is only
      // possible when the element was never claimed.
      if (_sourceEl !== _audio) {
        disposeGraph();
      }
      _graphFailedFor = _audio;
      return false;
    }
  }

  resumeContext();
  return true;
}

/** Drop the Web Audio graph and return to plain <audio> playback.
 *  Only safe when the media element was NEVER claimed by createMediaElementSource
 *  (or when we intentionally want to tear down). We use this when no effects are wanted. */
function teardownGraphToPlainAudio() {
  if (!_ctx) return;
  // If the element was claimed by createMediaElementSource, we cannot safely
  // return to plain audio (the element would be silent). Only dispose when no
  // source binding exists (shouldn't happen) or just leave it.
  if (_sourceEl === _audio && _audio) {
    // Can't unclaim a MediaElementSourceNode; keep graph but it's ok - we only
    // call this when graphWanted() is false and graph wasn't needed.
    return;
  }
  disposeGraph();
}

function effectsNeedGraph(e: EffectsSettings): boolean {
  if (e.master.globalBypass) return true;
  if (e.master.output !== 0) return true;
  // limiter/autoGain alone are not worth the mobile CPU/CORS cost; they engage
  // automatically once another effect is active.
  return (
    e.spatial.enabled ||
    e.frequency.enabled ||
    e.atmosphere.enabled ||
    e.echo.enabled ||
    e.vintage.enabled ||
    e.motion.enabled
  );
}

function graphWanted(): boolean {
  const s = usePlayerStore.getState();
  const gritActive = isGritProcessing(s.grit);
  const charActive = isCharacterProcessing(s.character);
  return isBassProcessing(s.bass) || gritActive || charActive || effectsNeedGraph(s.effects);
}

/** Must be called from a user gesture (click/tap/key) the first time. */
export function initBassEngine(settings: BassSettings) {
  _settings = { ...settings };
  if (!isBassProcessing(settings) && !_ctx) return; // don't build graph just for defaults
  ensureGraph(_settings);
}

/** Apply settings without forcing AudioContext creation. */
export function applyBassSettings(settings: BassSettings) {
  _settings = { ...settings };
  if (_ctx) {
    applyStaticParams(_settings);
    return;
  }
  // Build the graph on demand when the user turns bass processing on (gesture).
  if (isBassProcessing(settings)) {
    ensureGraph(_settings);
    if (_ctx) applyStaticParams(_settings);
  }
}

/** Must be called from a user gesture the first time, alongside the bass engine. */
export function initGritEngine(settings: GritSettings) {
  _gritSettings = { ...settings };
  if (_ctx && _grit) {
    _grit.update(_gritSettings);
    return;
  }
  if (!isGritProcessing(settings)) return;
  ensureGraph(_settings);
  _grit?.update(_gritSettings);
}

/** Apply GRIT settings without forcing AudioContext creation. */
export function applyGritSettings(settings: GritSettings) {
  _gritSettings = { ...settings };
  if (_grit) {
    _grit.update(_gritSettings);
    return;
  }
  if (isGritProcessing(settings)) {
    ensureGraph(_settings);
    const g = _grit as GritEngineHandle | null;
    g?.update(_gritSettings);
  }
}

/** Must be called from a user gesture the first time, alongside the other engines. */
export function initCharacterEngine(settings: CharacterSettings) {
  _characterSettings = { ...settings };
  if (_ctx && _character) {
    _character.update(_characterSettings);
    return;
  }
  // Character is enabled by default but may still be neutral (morph 0), so
  // only build the graph when it actually changes the sound.
  if (!isCharacterProcessing(settings)) return;
  ensureGraph(_settings);
  _character?.update(_characterSettings);
}

/** Apply morph settings without forcing AudioContext creation. */
export function applyCharacterSettings(settings: CharacterSettings) {
  _characterSettings = { ...settings };
  if (_character) {
    _character.update(_characterSettings);
    return;
  }
  if (isCharacterProcessing(settings)) {
    ensureGraph(_settings);
    const c = _character as CharacterEngineHandle | null;
    c?.update(_characterSettings);
  }
}

/** Live morph readout (effective position, contributions, peak level). */
export function getCharacterSnapshot(): CharacterSnapshot | null {
  return _character?.getSnapshot() ?? null;
}

/** Must be called from a user gesture the first time, alongside the other engines. */
export function initEffectsEngine(settings: EffectsSettings) {
  _effectsSettings = sanitizeEffects(settings);
  if (_ctx && _effects) {
    _effects.update(_effectsSettings);
    return;
  }
  if (!effectsNeedGraph(_effectsSettings)) return;
  ensureGraph(_settings);
  _effects?.update(_effectsSettings);
}

/** Apply Sonic Balance module settings without forcing AudioContext creation. */
export function applyEffectsSettings(settings: EffectsSettings) {
  _effectsSettings = sanitizeEffects(settings);
  if (_effects) {
    _effects.update(_effectsSettings);
    return;
  }
  if (effectsNeedGraph(_effectsSettings)) {
    ensureGraph(_settings);
    const fx = _effects as EffectsChainHandle | null;
    fx?.update(_effectsSettings);
  }
}

/** Live readouts for every Sonic Balance module. */
export function getEffectsSnapshots(): EffectsSnapshots | null {
  return _effects?.getSnapshots() ?? null;
}

/** Analysers for the Sonic Reactor visualiser. */
export function getEffectsAnalysers(): ReactorAnalysers | null {
  return _effects?.getAnalysers() ?? null;
}



export const AudioEngine: React.FC = () => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playRecordedRef = useRef<string | null>(null);

  const {
    currentTrack,
    isPlaying,
    volume,
    muted,
    playbackRate,
    bass,
    grit,
    character,
    effects,
    currentTime,
    sleepTimerEnd,
  } = usePlayerStore();

  useEffect(() => {
    const audio = new Audio();
    // 'auto' lets mobile browsers buffer enough audio to avoid underruns.
    audio.preload = 'auto';
    // Helps mobile playback stability (esp. iOS/Safari).
    (audio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
    audioRef.current = audio;
    _audio = audio;

    // Build/resume the graph on the first gesture. Browsers require a gesture
    // before an AudioContext may produce sound. We also retry play() here so a
    // mobile gesture-blocked play() gets a second chance in a real gesture.
    // IMPORTANT: do NOT build the graph eagerly - on mobile that adds CPU load
    // and routes audio through Web Audio even when no effect is on. We only
    // build it when an effect is actually enabled, or when play() needs it.
    const unlock = () => {
      _userGestured = true;
      const state = usePlayerStore.getState();
      // Create/resume the bare context on EVERY gesture. The DSP graph itself
      // is still only built when an effect is active, so normal playback stays
      // cheap, but toggling an effect on afterwards cannot produce silence.
      ensureContext();
      resumeContext();
      if (graphWanted()) {
        initBassEngine(state.bass);
        initGritEngine(state.grit);
        initCharacterEngine(state.character);
        initEffectsEngine(state.effects);
      }
      const a = audioRef.current;
      if (a && state.isPlaying && a.paused && a.src) {
        void a.play().catch(() => {});
      }
    };
    document.addEventListener('pointerdown', unlock, { capture: true });
    document.addEventListener('keydown', unlock, { capture: true });
    document.addEventListener('touchstart', unlock, { capture: true, passive: true });
    document.addEventListener('touchend', unlock, { capture: true });

    audio.addEventListener('timeupdate', () => {
      usePlayerStore.getState().setCurrentTime(audio.currentTime);
      const { currentTrack: t } = usePlayerStore.getState();
      const user = useAuthStore.getState().user;
      if (t && user && audio.currentTime >= 30 && playRecordedRef.current !== t.id) {
        playRecordedRef.current = t.id;
        trackApi.recordPlay(user.id, t.id, audio.currentTime).catch(() => {});
      }
    });

    audio.addEventListener('loadedmetadata', () => {
      usePlayerStore.getState().setDuration(audio.duration || 0);
    });

    audio.addEventListener('ended', () => {
      usePlayerStore.getState().next();
    });

    audio.addEventListener('error', () => {
      const mediaErr = audio.error;
      const rawSrc = audio.getAttribute('src') || '';
      // Ignore errors caused by intentionally clearing the element (removeAttribute + load)
      // or by an empty/missing source resolving to the page URL.
      if (!rawSrc) return;
      if (audio.src === window.location.href || audio.src === window.location.origin + '/') return;

      console.error('Audio error:', mediaErr, 'src=', audio.src);
      // Common mobile/LAN failure: crossOrigin='anonymous' requires the audio
      // host to send CORS headers. If it doesn't, playback fails silently.
      // Retry once without CORS (loses Web Audio effects/visualizer, but restores sound).
      if (audio.crossOrigin && audio.src && _sourceEl !== audio) {
        console.warn('Retrying audio without crossOrigin (CORS fallback)');
        const wasPlaying = usePlayerStore.getState().isPlaying;
        const pos = audio.currentTime || 0;
        audio.crossOrigin = null;
        // force reload without resolving an empty string to the document URL
        const src = audio.src;
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        audio.src = src;
        audio.load();
        if (pos) {
          try { audio.currentTime = pos; } catch {}
        }
        if (wasPlaying) void audio.play().catch(() => {});
      }
    });

    return () => {
      document.removeEventListener('pointerdown', unlock, { capture: true });
      document.removeEventListener('keydown', unlock, { capture: true });
      document.removeEventListener('touchstart', unlock, { capture: true });
      audio.pause();
      audio.removeAttribute('src');
      audio.load(); // clear active source without resolving to the page URL
      if (_audio === audio) _audio = null;
    };
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!currentTrack) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      delete audio.dataset.trackId;
      return;
    }

    let active = true;
    const run = async () => {
      if (audio.dataset.trackId !== currentTrack.id) {
        const cached = await getCachedAudioURL(currentTrack.id);
        if (!active) return;

        // Offline and not saved on this device yet: do not try a dead URL.
        if (!cached && typeof navigator !== 'undefined' && !navigator.onLine) {
          if (_offlineWarnedTrack !== currentTrack.id) {
            _offlineWarnedTrack = currentTrack.id;
            toast.error('This track is not saved offline yet. Play it once while online to cache it.');
          }
          usePlayerStore.getState().pause();
          return;
        }

        // Reset graph-failed flag when the element is fresh (new src load on a
        // fresh element is fine; we only block retries on the same broken one).
        // (flag is per-element; new element is handled in the other effect)
        const src = cached || currentTrack.file_url;
        if (!src) {
          console.warn('No audio source for track:', currentTrack.id, currentTrack.title);
          usePlayerStore.getState().pause();
          return;
        }
        // Only set crossOrigin for cross-origin sources (needed for visualizer/Web Audio).
        // Setting it unnecessarily can block playback when the server lacks CORS headers.
        try {
          const resolved = new URL(src, window.location.href);
          audio.crossOrigin = resolved.origin === window.location.origin ? null : 'anonymous';
        } catch {
          audio.crossOrigin = null;
        }
        audio.src = src;
        audio.dataset.trackId = currentTrack.id;
        audio.currentTime = 0;
        audio.load();
      }

      if (!active) return;
      if (isPlaying) {
        // Only route through Web Audio when an effect is actually wanted.
        // This keeps mobile playback on the native <audio> path (reliable,
        // no CORS requirement, no extra CPU) unless the user enables an effect.
        const state = usePlayerStore.getState();
        const wantGraph = graphWanted();
        // If a broken/slow-motion graph was left around but no effect is wanted,
        // don't route through it; rebuild cleanly only when needed.
        if (!wantGraph && _ctx && _graphFailedFor !== audio) {
          // leave plain element playback alone (graph may exist but unused)
        }
        const graphOk = wantGraph ? ensureGraph(state.bass) : false;
        if (graphOk && _ctx && _ctx.state === 'suspended' && _userGestured) {
          try { await _ctx.resume(); } catch {}
        }
        // If an effect was requested but the graph couldn't be built (e.g. CORS
        // on the audio source), fall back to plain playback rather than silence.
        if (wantGraph && !graphOk && _graphFailedFor === audio) {
          // graph failed -> plain audio path below (no Web Audio routing)
        }
        try {
          await audio.play();
        } catch (err) {
          console.warn('play() failed:', err);
          // If the graph was the problem, retry as plain audio.
          if (graphOk) {
            try {
              disposeGraph();
              _graphFailedFor = audio;
              await audio.play();
              return;
            } catch (err2) {
              console.warn('plain play() also failed:', err2);
            }
          }
          const message = err instanceof Error ? err.message : String(err);
          // Autoplay/gesture blocks are expected sometimes; real errors are useful.
          if (!/AbortError|interrupted|gesture|NotAllowed/i.test(message)) {
            toast.error('Could not play audio on this device. Check connection/volume.');
          }
        }
      } else {
        audio.pause();
      }
    };
    run();
    return () => { active = false; };
  }, [currentTrack?.id, isPlaying]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = muted ? 0 : volume;
  }, [volume, muted]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => { applyBassSettings(bass); }, [bass]);
  useEffect(() => { applyGritSettings(grit); }, [grit]);
  useEffect(() => { applyCharacterSettings(character); }, [character]);
  useEffect(() => { applyEffectsSettings(effects); }, [effects]);

  const lastSeekRef = useRef(-1);
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (Math.abs(currentTime - audio.currentTime) > 1.5 && currentTime !== lastSeekRef.current) {
      audio.currentTime = currentTime;
      lastSeekRef.current = currentTime;
    }
  }, [currentTime]);

  useEffect(() => {
    if (!sleepTimerEnd) return;
    const id = setInterval(() => {
      if (Date.now() >= sleepTimerEnd) {
        usePlayerStore.getState().pause();
        usePlayerStore.getState().clearSleepTimer();
        clearInterval(id);
      }
    }, 10_000);
    return () => clearInterval(id);
  }, [sleepTimerEnd]);

  return null;
};

export let globalAudioElement: HTMLAudioElement | null = null;
