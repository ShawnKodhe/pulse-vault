import test from 'node:test';
import assert from 'node:assert/strict';

import { createEffectsChain } from './effectsChain.ts';
import {
  DEFAULT_EFFECTS_SETTINGS,
  sanitizeEffects,
} from './effectsDsp.ts';

/**
 * Drives the real Sonic Balance graph through a minimal Web Audio mock.
 *
 * This proves the chain builds from the shared context, exposes live analysers,
 * applies smoothed parameter updates, reports global bypass in its snapshots
 * and tears every node and timer down on dispose. It never creates its own
 * AudioContext or media source.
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
    this.connections = [];
    this.disconnected = false;
  }

  connect(destination) {
    this.connections.push(destination);
    return destination;
  }

  disconnect() {
    this.disconnected = true;
  }
}

class MockAnalyser extends MockNode {
  constructor() {
    super('analyser');
    this._fftSize = 2048;
    this.smoothingTimeConstant = 0.3;
  }

  get fftSize() {
    return this._fftSize;
  }

  set fftSize(value) {
    this._fftSize = value;
  }

  get frequencyBinCount() {
    return this._fftSize / 2;
  }

  getFloatTimeDomainData(array) {
    for (let index = 0; index < array.length; index++) {
      array[index] = 0.1 * Math.sin(index * 0.08);
    }
  }

  getFloatFrequencyData(array) {
    array.fill(-72);
  }
}

const allNodes = [];
const trackNode = (node) => {
  allNodes.push(node);
  return node;
};

const paramNode = (kind, extra) => {
  const node = trackNode(new MockNode(kind));
  return Object.assign(node, extra);
};

const mockContext = {
  currentTime: 0.1,
  sampleRate: 48000,
  destination: trackNode(new MockNode('destination')),
  createGain() {
    return paramNode('gain', { gain: new MockParam(1) });
  },
  createBiquadFilter() {
    return paramNode('biquad', {
      type: 'lowpass',
      frequency: new MockParam(350),
      Q: new MockParam(1),
      gain: new MockParam(0),
    });
  },
  createDelay() {
    return paramNode('delay', { delayTime: new MockParam(0) });
  },
  createDynamicsCompressor() {
    return paramNode('compressor', {
      threshold: new MockParam(-24),
      knee: new MockParam(30),
      ratio: new MockParam(12),
      attack: new MockParam(0.003),
      release: new MockParam(0.25),
      reduction: 0,
    });
  },
  createWaveShaper() {
    return paramNode('shaper', { oversample: 'none', curve: null });
  },
  createChannelSplitter() {
    return paramNode('splitter', {});
  },
  createChannelMerger() {
    return paramNode('merger', {});
  },
  createAnalyser() {
    return trackNode(new MockAnalyser());
  },
  createBuffer(channels, length) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      numberOfChannels: channels,
      length,
      sampleRate: mockContext.sampleRate,
      getChannelData(channel) {
        return data[channel];
      },
    };
  },
  createBufferSource() {
    return paramNode('bufferSource', {
      buffer: null,
      loop: false,
      playbackRate: new MockParam(1),
      started: false,
      stopped: false,
      start() {
        this.started = true;
      },
      stop() {
        this.stopped = true;
      },
    });
  },
  createOscillator() {
    return paramNode('oscillator', {
      type: 'sine',
      frequency: new MockParam(440),
      started: false,
      stopped: false,
      start() {
        this.started = true;
      },
      stop() {
        this.stopped = true;
      },
    });
  },
  createConvolver() {
    return paramNode('convolver', { normalize: true, buffer: null });
  },
  createStereoPanner() {
    return paramNode('panner', { pan: new MockParam(0) });
  },
};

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

let contextsCreated = 0;
globalThis.AudioContext = class MockAudioContext {
  constructor() {
    contextsCreated += 1;
  }
};

const runTicks = (count = 1) => {
  for (let index = 0; index < count; index++) {
    for (const callback of [...timers.values()]) callback();
  }
};

const settings = (patch = {}) =>
  sanitizeEffects({
    ...DEFAULT_EFFECTS_SETTINGS,
    ...patch,
  });

test('the chain builds one shared graph and exposes live analysers', () => {
  allNodes.length = 0;
  const bypassSource = trackNode(new MockNode('media-source'));
  const chain = createEffectsChain(mockContext, settings(), bypassSource);

  assert.ok(chain.input);
  assert.ok(chain.output);
  assert.equal(contextsCreated, 0, 'the chain must never create an AudioContext');
  assert.ok(bypassSource.connections.includes(chain.output) || bypassSource.connections.length > 0);

  const analysers = chain.getAnalysers();
  for (const key of ['input', 'output', 'left', 'right']) {
    assert.ok(analysers[key], key);
    assert.ok(analysers[key].fftSize > 0);
  }

  const snapshots = chain.getSnapshots();
  assert.equal(typeof snapshots.spatial.correlation, 'number');
  assert.ok(snapshots.master.peakDb > -60, 'mock signal should register on the master meter');
  assert.ok(snapshots.master.peakDb < 0, 'mock signal must not clip');
  assert.equal(snapshots.master.clipping, false);
  assert.equal(snapshots.master.globalBypass, false);

  // Let the monitor tick run to prove analysis stays stable without Sound DNA.
  runTicks(6);
  const afterTicks = chain.getSnapshots();
  assert.equal(typeof afterTicks.master.peakDb, 'number');
  assert.equal(afterTicks.dna, undefined);

  chain.dispose();
});

test('updates reach real AudioParams and global bypass is reported', () => {
  allNodes.length = 0;
  const chain = createEffectsChain(mockContext, settings());

  const aggressive = settings({
    spatial: { enabled: true, width: 170, depth: 50, invertSide: true },
    frequency: {
      enabled: true,
      mode: 'graphic',
      bands: [4, 0, -2, 1, 0, 2, 3],
      highPass: 35,
      lowPass: 18000,
    },
    vintage: { enabled: true, tape: true, vinyl: true, noise: true, hiss: 30, crackle: 20 },
    atmosphere: { enabled: true, mode: 'algorithmic', mix: 40, ducking: true },
    echo: { enabled: true, mode: 'ping-pong', sync: true, bpm: 128, division: '1/8D', mix: 35 },
    motion: {
      enabled: true,
      tremolo: 40,
      autoPan: 30,
      filterMod: 20,
      waveform: 'random',
      mix: 100,
    },
    master: { globalBypass: false, limiter: true, autoGain: true, ceiling: -1 },
  });

  chain.update(aggressive);

  const gainNodes = allNodes.filter((node) => node.kind === 'gain');
  assert.ok(gainNodes.length > 20);
  assert.ok(
    gainNodes.some((node) => node.gain.calls.some((call) => call.value > 0 && call.value < 1)),
    'smoothed wet/dry gains should be scheduled',
  );

  const shapers = allNodes.filter((node) => node.kind === 'shaper');
  assert.ok(shapers.every((node) => node.curve && node.curve.length > 0));
  assert.ok(shapers.some((node) => node.curve.length === 4096));

  runTicks(7);
  let snapshots = chain.getSnapshots();
  assert.equal(snapshots.master.globalBypass, false);
  assert.equal(snapshots.spatial.active, true);
  assert.equal(snapshots.frequency.active, true);
  assert.equal(snapshots.echo.active, true);
  assert.equal(snapshots.motion.active, true);

  chain.update({ ...aggressive, master: { ...aggressive.master, globalBypass: true } });
  runTicks(2);
  snapshots = chain.getSnapshots();
  assert.equal(snapshots.master.globalBypass, true);
  assert.equal(snapshots.spatial.active, false);
  assert.equal(snapshots.frequency.active, false);
  assert.equal(snapshots.echo.active, false);
  assert.equal(snapshots.vintage.active, false);
  assert.equal(snapshots.motion.active, false);

  chain.dispose();
});

test('dispose stops sources, clears the monitor and disconnects every node', () => {
  allNodes.length = 0;
  const chain = createEffectsChain(mockContext, settings());
  assert.ok(timers.size > 0);

  chain.dispose();
  assert.equal(timers.size, 0, 'leftover timers: ' + [...timers.keys()].join(','));
  assert.ok(allNodes.length > 20);

  for (const node of allNodes) {
    assert.equal(node.disconnected, true, `${node.kind} was not disconnected`);
  }
  for (const source of allNodes.filter((node) => node.kind === 'oscillator' || node.kind === 'bufferSource')) {
    assert.equal(source.stopped, true, `${source.kind} was not stopped`);
  }

  // A tick that somehow arrives late must not throw after disposal.
  runTicks(1);
});
