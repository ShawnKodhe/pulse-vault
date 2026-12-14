import React, { useEffect, useRef, useState } from 'react';
import { Activity, Grid3X3, Monitor, Radio, ScanLine, Waves } from 'lucide-react';
import { getEffectsAnalysers } from '../AudioEngine';
import {
  Meter,
  ModuleHeader,
  SectionLabel,
  Segmented,
  StatPill,
} from './EffectUi';
import { useEffectsSnapshots } from './useEngineSnapshots';

type ReactorLayout = 'spectrum' | 'waveform' | 'stereo' | 'spectrogram';

const LAYOUTS: Array<{ id: ReactorLayout; label: string }> = [
  { id: 'spectrum', label: 'Spectrum' },
  { id: 'waveform', label: 'Waveform' },
  { id: 'stereo', label: 'Stereo' },
  { id: 'spectrogram', label: 'Waterfall' },
];

/**
 * SONIC REACTOR
 *
 * Renders real analyser data from the shared effects chain. Nothing here is
 * simulated: the spectrum and waveform come from the post-master analyser, the
 * stereo view from the left/right taps, and the waterfall from the live FFT.
 */
export const SonicReactor: React.FC = () => {
  const [layout, setLayout] = useState<ReactorLayout>('spectrum');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [running, setRunning] = useState(false);
  const snapshots = useEffectsSnapshots(140);
  const master = snapshots?.master;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let frame = 0;
    let freq: Uint8Array<ArrayBuffer> | null = null;
    let timeL: Uint8Array<ArrayBuffer> | null = null;
    let timeR: Uint8Array<ArrayBuffer> | null = null;
    let timeMono: Uint8Array<ArrayBuffer> | null = null;

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
    };

    const drawSpectrum = (analyser: AnalyserNode, width: number, height: number) => {
      if (!freq || freq.length !== analyser.frequencyBinCount) {
        freq = new Uint8Array(analyser.frequencyBinCount);
      }
      analyser.getByteFrequencyData(freq);
      ctx.clearRect(0, 0, width, height);

      const bars = 96;
      const gap = 2;
      const barWidth = (width - gap * (bars - 1)) / bars;
      const gradient = ctx.createLinearGradient(0, height, 0, 0);
      gradient.addColorStop(0, 'rgba(34,211,238,0.85)');
      gradient.addColorStop(0.55, 'rgba(168,85,247,0.85)');
      gradient.addColorStop(1, 'rgba(244,114,182,0.9)');
      ctx.fillStyle = gradient;

      for (let index = 0; index < bars; index++) {
        // Logarithmic bin mapping so the low end is not crushed.
        const start = Math.floor(Math.pow(index / bars, 2) * freq.length);
        const end = Math.max(start + 1, Math.floor(Math.pow((index + 1) / bars, 2) * freq.length));
        let sum = 0;
        let count = 0;
        for (let bin = start; bin < end && bin < freq.length; bin++) {
          sum += freq[bin];
          count += 1;
        }
        const value = count ? sum / count / 255 : 0;
        const barHeight = Math.max(2, value * height * 0.92);
        const x = index * (barWidth + gap);
        ctx.globalAlpha = 0.35 + value * 0.65;
        ctx.fillRect(x, height - barHeight, barWidth, barHeight);
      }
      ctx.globalAlpha = 1;
    };

    const drawWaveform = (analyser: AnalyserNode, width: number, height: number) => {
      if (!timeL || timeL.length !== analyser.fftSize) timeL = new Uint8Array(analyser.fftSize);
      analyser.getByteTimeDomainData(timeL);
      ctx.clearRect(0, 0, width, height);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, height / 2);
      ctx.lineTo(width, height / 2);
      ctx.stroke();

      const gradient = ctx.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, 'rgb(34,211,238)');
      gradient.addColorStop(0.5, 'rgb(232,121,249)');
      gradient.addColorStop(1, 'rgb(251,191,36)');
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const step = width / timeL.length;
      for (let index = 0; index < timeL.length; index++) {
        const value = (timeL[index] - 128) / 128;
        const y = height / 2 + value * height * 0.44;
        if (index === 0) ctx.moveTo(0, y);
        else ctx.lineTo(index * step, y);
      }
      ctx.stroke();
    };

    const drawStereo = (
      left: AnalyserNode,
      right: AnalyserNode,
      width: number,
      height: number,
    ) => {
      if (!timeL || timeL.length !== left.fftSize) timeL = new Uint8Array(left.fftSize);
      if (!timeR || timeR.length !== right.fftSize) timeR = new Uint8Array(right.fftSize);
      left.getByteTimeDomainData(timeL);
      right.getByteTimeDomainData(timeR);
      ctx.clearRect(0, 0, width, height);
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.beginPath();
      ctx.moveTo(width / 2, 0);
      ctx.lineTo(width / 2, height);
      ctx.stroke();

      const half = width / 2;
      const drawChannel = (
        data: Uint8Array<ArrayBuffer>,
        x0: number,
        color: string,
      ) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        const step = half / data.length;
        for (let index = 0; index < data.length; index++) {
          const value = (data[index] - 128) / 128;
          const y = height / 2 + value * height * 0.42;
          if (index === 0) ctx.moveTo(x0, y);
          else ctx.lineTo(x0 + index * step, y);
        }
        ctx.stroke();
      };
      drawChannel(timeL, 0, 'rgb(34,211,238)');
      drawChannel(timeR, half, 'rgb(232,121,249)');
      ctx.fillStyle = 'rgba(148,163,184,0.85)';
      ctx.font = `${Math.max(10, Math.floor(height * 0.05))}px monospace`;
      ctx.fillText('L', 8, 16);
      ctx.fillText('R', half + 8, 16);
    };

    const drawWaterfall = (analyser: AnalyserNode, width: number, height: number) => {
      if (!freq || freq.length !== analyser.frequencyBinCount) {
        freq = new Uint8Array(analyser.frequencyBinCount);
      }
      analyser.getByteFrequencyData(freq);
      // Scroll the existing image one pixel to the left.
      ctx.globalCompositeOperation = 'copy';
      ctx.drawImage(canvas, -2, 0, width, height);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgba(8,10,16,0.35)';
      ctx.fillRect(0, 0, width, height);

      const columnWidth = Math.max(2, Math.round(width / 240));
      for (let y = 0; y < height; y++) {
        const ratio = 1 - y / height;
        const bin = Math.floor(Math.pow(ratio, 1.6) * (freq.length - 1));
        const value = freq[bin] / 255;
        if (value < 0.02) continue;
        const r = Math.round(30 + value * 225);
        const g = Math.round(90 + value * 90);
        const b = Math.round(180 + value * 60);
        ctx.fillStyle = `rgba(${r},${g},${b},${0.15 + value * 0.85})`;
        ctx.fillRect(width - columnWidth, y, columnWidth, 1);
      }
    };

    const tick = () => {
      resize();
      const width = canvas.width;
      const height = canvas.height;
      const analysers = getEffectsAnalysers();
      if (analysers) {
        setRunning(true);
        if (layout === 'spectrum' && analysers.output) {
          drawSpectrum(analysers.output, width, height);
        } else if (layout === 'waveform' && analysers.output) {
          drawWaveform(analysers.output, width, height);
        } else if (layout === 'stereo' && analysers.left && analysers.right) {
          drawStereo(analysers.left, analysers.right, width, height);
        } else if (layout === 'spectrogram' && analysers.output) {
          drawWaterfall(analysers.output, width, height);
        }
      } else {
        setRunning(false);
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = 'rgba(148,163,184,0.6)';
        ctx.font = `${Math.max(12, Math.floor(height * 0.06))}px monospace`;
        ctx.textAlign = 'center';
        ctx.fillText('Start playback to feed the reactor', width / 2, height / 2);
        ctx.textAlign = 'start';
      }
      frame = window.requestAnimationFrame(tick);
    };

    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [layout]);

  return (
    <div className="space-y-5">
      <ModuleHeader
        icon={Radio}
        title="Sonic Reactor"
        status={running ? 'Live analyser · post-master' : 'Waiting for audio'}
        enabled={running}
        bypass={false}
        accent="lime"
        processing={running}
        onToggleEnabled={() => setRunning((value) => value)}
        onToggleBypass={() => {}}
        onReset={() => setLayout('spectrum')}
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <StatPill
          label="Peak"
          value={master ? `${master.peakDb.toFixed(1)} dB` : '—'}
          accent={master && master.peakDb > -1 ? 'rose' : 'lime'}
        />
        <StatPill label="RMS" value={master ? `${master.rmsDb.toFixed(1)} dB` : '—'} accent="cyan" />
        <StatPill
          label="Clipping"
          value={master?.clipping ? 'Yes' : 'No'}
          accent={master?.clipping ? 'rose' : 'emerald'}
        />
        <StatPill
          label="Limiter GR"
          value={master ? `${master.gainReductionDb.toFixed(1)} dB` : '—'}
          accent="amber"
        />
      </div>

      <div className="space-y-2">
        <SectionLabel right={<span className="text-[11px] text-slate-500">Real FFT / time-domain data</span>}>
          Layout
        </SectionLabel>
        <Segmented
          options={LAYOUTS.map((item) => ({ id: item.id, label: item.label }))}
          value={layout}
          onChange={(id) => setLayout(id as ReactorLayout)}
          accent="lime"
        />
      </div>

      <div className="relative rounded-2xl border border-white/[0.08] bg-[#070a11] overflow-hidden shadow-inner shadow-black/60">
        <canvas ref={canvasRef} className="block w-full h-64 sm:h-80" />
        <div className="absolute top-2.5 left-3 flex items-center gap-1.5 text-[10px] font-mono text-slate-500">
          {layout === 'spectrum' && <Waves className="w-3 h-3" />}
          {layout === 'waveform' && <Activity className="w-3 h-3" />}
          {layout === 'stereo' && <ScanLine className="w-3 h-3" />}
          {layout === 'spectrogram' && <Grid3X3 className="w-3 h-3" />}
          {layout.toUpperCase()} · POST MASTER
        </div>
        <div className="absolute top-2.5 right-3 flex items-center gap-1 text-[10px] font-mono">
          <Monitor className="w-3 h-3 text-lime-300" />
          <span className={running ? 'text-lime-300' : 'text-slate-500'}>
            {running ? 'LIVE' : 'IDLE'}
          </span>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Meter
          label="Output peak"
          value={master ? Math.max(0, Math.min(1, (master.peakDb + 60) / 60)) : 0}
          accent={master && master.peakDb > -1 ? 'rose' : 'lime'}
          caption={master ? `${master.peakDb.toFixed(1)} dB` : '—'}
        />
        <Meter
          label="Output RMS"
          value={master ? Math.max(0, Math.min(1, (master.rmsDb + 60) / 60)) : 0}
          accent="cyan"
          caption={master ? `${master.rmsDb.toFixed(1)} dB` : '—'}
        />
      </div>

      <p className="text-[11px] text-slate-500 leading-snug">
        Every view is drawn from real AnalyserNode data on the post-master signal. The waterfall
        scrolls the live FFT; the stereo view uses the independent left and right taps.
      </p>
    </div>
  );
};
