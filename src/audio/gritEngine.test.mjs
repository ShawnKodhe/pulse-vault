import test from 'node:test';
import assert from 'node:assert/strict';

import { createGritEngine } from './gritEngine.ts';
import {
  DEFAULT_GRIT_SETTINGS,
  GRIT_PRESETS,
  settingsForGritPreset,
} from './gritDsp.ts';

/**
 * These tests drive the real gritEngine graph through a minimal Web Audio mock.
 * They verify that the graph builds, every preset swaps valid curves and
 * parameters, live analysis updates real AudioParams, bypass loudness matching
 * keeps measuring, and dispose cleanly tears everything down.
 */

class MockParam {
  constructor(value) {
    this._value = value;
    this.calls = [];
  }

  get value() {
    return this._value;
  }

  set value(next) {
    this._value = next;
  }

  setTargetAtTime(value, time, constant) {
    this._value = value;
    this.calls.push({ value, time, constant });
  }
}

class MockNode {
  constructor(kind) {
    this.kind = kind;
    this.outputs = [];
    this.disconnected = false;
  }

  connect(destination) {
    this.outputs.push(destination);
    return destination;
  }

  disconnect() {
    this.disconnected = true;
  }
}

class MockAnalyser extends MockNode {
  constructor() {
    super('analyser');
    this.fftSize = 2048;
    this.smoothingTimeConstant = 0;
    this.reads = 0;
    this.signal = null;
  }

  getFloatTimeDomainData(array) {
    this.reads += 1;
    for (let index = 0; index < array.length; index++) {
      array[index] = this.signal ? this.signal(index) : 0;
    }
  }
}

const timers = new Map();
let timerId = 0;

globalThis.window = {
  setInterval(callback) {
    timerId += 1;
    timers.set(timerId, callback);
    return timerId;
  },
  clearInterval(id) {
    timers.delete(id);
  },
};

function createMockContext() {
  const created = [];
  const params = [];
  const register = (node) => {
    created.push(node);
    return node;
  };
  const makeParam = (value) => {
    const param = new MockParam(value);
    params.push(param);
    return param;
  };

  return {
    sampleRate: 48000,
    currentTime: 0,
    destination: new MockNode('destination'),
    created,
    params,
    createGain() {
      const node = register(new MockNode('gain'));
      node.gain = makeParam(1);
      return node;
    },
    createBiquadFilter() {
      const node = register(new MockNode('biquad'));
      node.type = 'lowpass';
      node.frequency = makeParam(350);
      node.Q = makeParam(1);
      node.gain = makeParam(0);
      return node;
    },
    createWaveShaper() {
      const node = register(new MockNode('waveshaper'));
      node.curve = null;
      node.oversample = 'none';
      return node;
    },
    createDynamicsCompressor() {
      const node = register(new MockNode('compressor'));
      node.threshold = makeParam(-24);
      node.knee = makeParam(30);
      node.ratio = makeParam(12);
      node.attack = makeParam(0.003);
      node.release = makeParam(0.25);
      return node;
    },
    createBuffer(channels, length, rate) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate: rate,
        getChannelData: (channel) => data[channel],
      };
    },
    createBufferSource() {
      const node = register(new MockNode('bufferSource'));
      node.buffer = null;
      node.loop = false;
      node.started = false;
      node.stopped = false;
      node.start = () => {
        node.started = true;
      };
      node.stop = () => {
        node.stopped = true;
      };
      return node;
    },
    createAnalyser() {
      return register(new MockAnalyser());
    },
  };
}

const totalParamCalls = (ctx) =>
  ctx.params.reduce((total, param) => total + param.calls.length, 0);

const shapersOf = (ctx) => ctx.created.filter((node) => node.kind === 'waveshaper');

/** Largest deviation from the identity line around the centre of every curve. */
function centreDeviation(ctx) {
  let deviation = 0;
  for (const shaper of shapersOf(ctx)) {
    if (!shaper.curve) continue;
    const size = shaper.curve.length;
    for (const ratio of [0.3, 0.4, 0.5, 0.6, 0.7]) {
      const index = Math.floor((size - 1) * ratio);
      const expected = ratio * 2 - 1;
      deviation = Math.max(deviation, Math.abs(shaper.curve[index] - expected));
    }
  }
  return deviation;
}

test('builds a complete graph and applies every preset without throwing', () => {
  const ctx = createMockContext();
  const engine = createGritEngine(ctx, settingsForGritPreset('analog-warmth'));

  assert.equal(engine.input.kind, 'gain');
  assert.equal(engine.output.kind, 'gain');
  assert.ok(ctx.created.length > 40, 'graph should contain the full node chain');
  assert.ok(engine.input.outputs.length >= 2, 'input feeds both wet and bypass paths');
  assert.equal(engine.output.outputs.length, 0, 'engine output is connected by the host');
  assert.equal(timers.size, 1, 'analysis monitor should run');

  for (const preset of GRIT_PRESETS) {
    engine.update(settingsForGritPreset(preset.id));
    for (const shaper of shapersOf(ctx)) {
      assert.ok(shaper.curve, `${preset.id}: every shaper has a curve`);
      assert.equal(shaper.curve.length, 4096);
      for (const value of shaper.curve) {
        assert.ok(Number.isFinite(value), `${preset.id}: curve value is finite`);
        assert.ok(Math.abs(value) <= 1.0001, `${preset.id}: curve value is bounded`);
      }
    }
    for (const param of ctx.params) {
      for (const call of param.calls) {
        assert.ok(Number.isFinite(call.value), `${preset.id}: parameter is finite`);
        assert.ok(call.constant > 0, `${preset.id}: smoothing is positive`);
      }
    }
  }

  engine.dispose();
  assert.equal(timers.size, 0);
});

test('bypass with loudness matching keeps the wet chain live and analysed', () => {
  const preset = { ...settingsForGritPreset('fuzz-texture'), bypass: true };

  const matchedCtx = createMockContext();
  const matched = createGritEngine(matchedCtx, { ...preset, loudnessMatch: true });
  const unmatchedCtx = createMockContext();
  const unmatched = createGritEngine(unmatchedCtx, { ...preset, loudnessMatch: false });

  // Bypassed + matched must still configure the processed chain so the analyser
  // can compare real processed loudness against the input.
  assert.ok(centreDeviation(matchedCtx) > 0.1, 'matched bypass runs shaped curves');
  // Without loudness matching the wet chain can stay neutral to save CPU.
  assert.ok(centreDeviation(unmatchedCtx) < 0.03, 'unmatched bypass stays neutral');

  const analysers = matchedCtx.created.filter((node) => node.kind === 'analyser');
  for (const analyser of analysers) {
    analyser.signal = (index) => Math.sin(index * 0.12) * 0.3;
  }
  const tick = [...timers.values()][0];
  assert.ok(tick, 'the monitor callback is registered');

  const callsBefore = totalParamCalls(matchedCtx);
  tick();
  assert.ok(totalParamCalls(matchedCtx) > callsBefore, 'analysis updates live params');
  assert.ok(analysers.every((analyser) => analyser.reads > 0), 'all taps are analysed');

  // Disabled must stop reading the graph entirely.
  matched.update({ ...DEFAULT_GRIT_SETTINGS, enabled: false });
  const readsBefore = analysers.map((analyser) => analyser.reads);
  tick();
  assert.deepEqual(
    analysers.map((analyser) => analyser.reads),
    readsBefore,
    'disabled engine does not analyse or update',
  );

  matched.dispose();
  unmatched.dispose();
  assert.equal(timers.size, 0);
});

test('dispose stops the monitor, the noise source and every node', () => {
  const ctx = createMockContext();
  const engine = createGritEngine(ctx, settingsForGritPreset('industrial-grit'));
  const noise = ctx.created.find((node) => node.kind === 'bufferSource');

  assert.ok(noise?.started);
  assert.equal(timers.size, 1);

  engine.dispose();

  assert.equal(timers.size, 0);
  assert.equal(noise.stopped, true);
  assert.ok(ctx.created.every((node) => node.disconnected), 'all nodes are disconnected');
});
