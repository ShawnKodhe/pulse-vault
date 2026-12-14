import test from 'node:test';
import assert from 'node:assert/strict';

import { createCharacterEngine } from './characterMorphEngine.ts';
import { DEFAULT_CHARACTER_SETTINGS } from './characterDsp.ts';

/**
 * Drives the real character engine through a minimal Web Audio mock. The goal
 * is to prove the graph builds without a second AudioContext, settings changes
 * update real AudioParams, live analysis produces snapshots, and dispose tears
 * everything down (including its monitor timer).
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
  }

  getFloatTimeDomainData(array) {
    this.reads += 1;
    array.fill(0);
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
  setTimeout(callback) {
    timerId += 1;
    timers.set(timerId, callback);
    return timerId;
  },
  clearTimeout(id) {
    timers.delete(id);
  },
};

function createMockContext() {
  const created = [];
  const register = (node) => {
    created.push(node);
    return node;
  };

  return {
    sampleRate: 48000,
    currentTime: 0,
    destination: new MockNode('destination'),
    created,
    createGain() {
      const node = register(new MockNode('gain'));
      node.gain = new MockParam(1);
      return node;
    },
    createBiquadFilter() {
      const node = register(new MockNode('biquad'));
      node.type = 'lowpass';
      node.frequency = new MockParam(350);
      node.Q = new MockParam(0.707);
      node.gain = new MockParam(0);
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
      node.threshold = new MockParam(-24);
      node.knee = new MockParam(30);
      node.ratio = new MockParam(12);
      node.attack = new MockParam(0.003);
      node.release = new MockParam(0.25);
      return node;
    },
    createAnalyser() {
      return register(new MockAnalyser());
    },
  };
}

test.beforeEach(() => {
  timers.clear();
});

test('builds a real graph on the supplied context and starts its monitor', () => {
  const ctx = createMockContext();
  const engine = createCharacterEngine(ctx, { ...DEFAULT_CHARACTER_SETTINGS, morph: 74 });

  assert.notEqual(engine.input, engine.output);
  assert.ok(ctx.created.length > 20, 'expected a full multiband graph');
  assert.equal(timers.size, 1, 'expected exactly one analysis interval');

  const shapers = ctx.created.filter((node) => node.kind === 'waveshaper');
  assert.ok(shapers.length >= 4);
  for (const shaper of shapers) {
    assert.ok(shaper.curve && shaper.curve.length > 0);
    assert.ok(['2x', '4x'].includes(shaper.oversample));
  }

  const snapshot = engine.getSnapshot();
  assert.equal(snapshot.active, true);
  assert.equal(snapshot.region, 'grit');
  assert.equal(snapshot.morph, 74);
  assert.ok(snapshot.grit > 0);

  engine.dispose();
  assert.equal(timers.size, 0);
  assert.ok(ctx.created.every((node) => node.disconnected));
});

test('update rewrites AudioParams without rebuilding the graph', () => {
  const ctx = createMockContext();
  const engine = createCharacterEngine(ctx, { ...DEFAULT_CHARACTER_SETTINGS, morph: 0 });
  const nodeCount = ctx.created.length;

  engine.update({ ...DEFAULT_CHARACTER_SETTINGS, morph: 88, blend: 'warm-industrial' });
  assert.equal(ctx.created.length, nodeCount, 'update must not allocate a new graph');

  const boosted = ctx.created
    .filter((node) => node.kind === 'compressor')
    .flatMap((node) => [node.threshold, node.ratio]);
  assert.ok(boosted.some((param) => param.calls.length > 0));

  assert.equal(engine.getSnapshot().active, true);
  assert.equal(engine.getSnapshot().region, 'raw');

  engine.update({ ...DEFAULT_CHARACTER_SETTINGS, morph: 88, enabled: false });
  assert.equal(engine.getSnapshot().active, false);

  engine.update({ ...DEFAULT_CHARACTER_SETTINGS, morph: 88, bypass: true });
  assert.equal(engine.getSnapshot().active, false);

  engine.dispose();
});

test('a full sweep passes through every region without invalid automations', () => {
  const ctx = createMockContext();
  const engine = createCharacterEngine(ctx, { ...DEFAULT_CHARACTER_SETTINGS, morph: 0 });
  const regions = new Set();

  for (let morph = 0; morph <= 100; morph += 2.5) {
    engine.update({
      ...DEFAULT_CHARACTER_SETTINGS,
      morph,
      blend: 'analog-distortion',
      transitionMs: 180,
    });
    const snapshot = engine.getSnapshot();
    regions.add(snapshot.region);
    assert.ok(Number.isFinite(snapshot.morph));
    assert.ok(snapshot.morph >= 0 && snapshot.morph <= 100);
  }

  assert.deepEqual(
    [...regions],
    ['pure', 'warm', 'analog', 'grit', 'raw'],
    'the sweep must visit all five regions',
  );

  // No AudioParam may ever be scheduled with NaN/Infinity or a zero/negative
  // time constant, whatever the transition settings are.
  const params = ctx.created
    .flatMap((node) => [node.gain, node.frequency, node.Q, node.threshold, node.ratio, node.attack, node.release, node.knee])
    .filter(Boolean);
  for (const param of params) {
    for (const call of param.calls) {
      assert.ok(Number.isFinite(call.value));
      assert.ok(Number.isFinite(call.constant) && call.constant > 0);
    }
  }

  engine.dispose();
});

test('live analysis advances the snapshot and stops after dispose', () => {
  const ctx = createMockContext();
  const engine = createCharacterEngine(ctx, { ...DEFAULT_CHARACTER_SETTINGS, morph: 55 });

  const analysers = ctx.created.filter((node) => node.kind === 'analyser');
  const [tick] = [...timers.values()];
  tick();
  assert.ok(analysers.every((analyser) => analyser.reads > 0));
  assert.equal(engine.getSnapshot().active, true);

  engine.dispose();
  assert.equal(timers.size, 0);
  const reads = analysers.reduce((sum, analyser) => sum + analyser.reads, 0);
  assert.ok(reads > 0);
});

test('malformed persisted settings cannot poison the audio graph', () => {
  const ctx = createMockContext();
  const engine = createCharacterEngine(ctx, {
    ...DEFAULT_CHARACTER_SETTINGS,
    morph: Number.NaN,
    speed: Number.POSITIVE_INFINITY,
    transitionMs: Number.NaN,
    output: Number.NaN,
    blend: 'not-a-blend',
  });

  assert.equal(engine.getSnapshot().morph, 0);
  assert.equal(engine.getSnapshot().active, false);

  engine.update({
    ...DEFAULT_CHARACTER_SETTINGS,
    morph: 80,
    transitionMs: Number.NaN,
    output: Number.NEGATIVE_INFINITY,
  });

  // Every scheduled AudioParam value has to stay finite, or a browser throws.
  const params = ctx.created
    .flatMap((node) => [node.gain, node.frequency, node.Q, node.threshold, node.ratio, node.attack, node.release, node.knee])
    .filter(Boolean);
  for (const param of params) {
    for (const call of param.calls) {
      assert.ok(Number.isFinite(call.value), 'scheduled a non-finite AudioParam value');
      assert.ok(Number.isFinite(call.constant) && call.constant > 0, 'scheduled an invalid time constant');
    }
  }

  const [tick] = [...timers.values()];
  tick();
  const snapshot = engine.getSnapshot();
  assert.ok(Number.isFinite(snapshot.peakDb));
  assert.ok(Number.isFinite(snapshot.rmsDb));
  assert.equal(snapshot.active, true);

  engine.dispose();
});
