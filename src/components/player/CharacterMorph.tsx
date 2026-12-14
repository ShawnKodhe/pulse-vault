import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Activity,
  Flame,
  GitCompare,
  Music2,
  Radio,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Waves,
  Zap,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { usePlayerStore } from '../../store/playerStore';
import {
  CHARACTER_BLENDS,
  CHARACTER_REGIONS,
  characterDisplay,
  characterProfileName,
  clamp,
  isCharacterProcessing,
  regionForMorph,
} from '../../audio/characterDsp';
import { getAnalyserNode, getCharacterSnapshot } from './AudioEngine';
import type { CharacterBlendId, CharacterSnapshot } from '../../types/character';
import { Button } from '../ui/Button';
import { cn } from '../../utils/helpers';

interface CharacterMorphProps {
  compact?: boolean;
}

/* ------------------------------------------------------------------------- */
/* Circular morph dial                                                        */
/* ------------------------------------------------------------------------- */

const DIAL = 320;
const CENTER = DIAL / 2;
const RADIUS = 124;
const START_ANGLE = (135 * Math.PI) / 180;
const SWEEP_ANGLE = (270 * Math.PI) / 180;

const polar = (angle: number, radius: number) => ({
  x: CENTER + Math.cos(angle) * radius,
  y: CENTER + Math.sin(angle) * radius,
});

const arcPath = (from: number, to: number, radius: number) => {
  const start = polar(from, radius);
  const end = polar(to, radius);
  const large = to - from > Math.PI ? 1 : 0;
  return `M ${start.x.toFixed(3)} ${start.y.toFixed(3)} A ${radius} ${radius} 0 ${large} 1 ${end.x.toFixed(3)} ${end.y.toFixed(3)}`;
};

const valueToAngle = (value: number) => START_ANGLE + (SWEEP_ANGLE * clamp(value, 0, 100)) / 100;

const angleToValue = (clientX: number, clientY: number, rect: DOMRect) => {
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  let angle = Math.atan2(clientY - cy, clientX - cx);
  if (angle < 0) angle += Math.PI * 2;

  let relative = angle - START_ANGLE;
  if (relative < 0) relative += Math.PI * 2;

  if (relative > SWEEP_ANGLE) {
    // The pointer is in the dead zone at the bottom of the dial. Snap to the
    // nearest end instead of letting the value jump across the full travel.
    relative = relative < SWEEP_ANGLE + (Math.PI * 2 - SWEEP_ANGLE) / 2
      ? SWEEP_ANGLE
      : 0;
  }

  return Math.round((relative / SWEEP_ANGLE) * 100);
};

const MorphDial: React.FC<{
  value: number;
  accent: string;
  regionName: string;
  auto: boolean;
  onChange: (value: number) => void;
}> = ({ value, accent, regionName, auto, onChange }) => {
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const update = useCallback((clientX: number, clientY: number) => {
    const element = ref.current;
    if (!element) return;
    onChange(angleToValue(clientX, clientY, element.getBoundingClientRect()));
  }, [onChange]);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    update(event.clientX, event.clientY);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    update(event.clientX, event.clientY);
  };

  const finish = (event: React.PointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 10 : 1;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      onChange(clamp(value - step, 0, 100));
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      onChange(clamp(value + step, 0, 100));
    } else if (event.key === 'Home') {
      event.preventDefault();
      onChange(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      onChange(100);
    }
  };

  const activeAngle = valueToAngle(value);
  const thumb = polar(activeAngle, RADIUS);
  const activePath = arcPath(START_ANGLE, Math.max(START_ANGLE + 0.002, activeAngle), RADIUS);

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label="Character morph"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value)}
      aria-valuetext={`${Math.round(value)} percent, ${regionName}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onKeyDown={onKeyDown}
      className="relative w-full max-w-[360px] mx-auto aspect-square touch-none select-none cursor-grab active:cursor-grabbing outline-none focus-visible:ring-2 focus-visible:ring-pulse-400/40 rounded-full"
    >
      <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_50%_45%,rgba(168,85,247,0.10),rgba(6,182,212,0.04)_45%,transparent_70%)]" />
      <svg viewBox={`0 0 ${DIAL} ${DIAL}`} className="absolute inset-0 w-full h-full overflow-visible">
        <defs>
          <linearGradient id="morph-spectrum" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#67e8f9" />
            <stop offset="25%" stopColor="#fbbf24" />
            <stop offset="50%" stopColor="#fb923c" />
            <stop offset="75%" stopColor="#f87171" />
            <stop offset="100%" stopColor="#e879f9" />
          </linearGradient>
          <filter id="morph-glow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <circle cx={CENTER} cy={CENTER} r={RADIUS - 18} fill="rgba(255,255,255,0.015)" stroke="rgba(255,255,255,0.05)" />

        {/* Base track */}
        <path
          d={arcPath(START_ANGLE, START_ANGLE + SWEEP_ANGLE, RADIUS)}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth={14}
          strokeLinecap="round"
        />

        {/* Region segments: these are labels on the same continuous track. */}
        {CHARACTER_REGIONS.map((region) => {
          const from = START_ANGLE + (SWEEP_ANGLE * region.start) / 100 + 0.012;
          const to = START_ANGLE + (SWEEP_ANGLE * region.end) / 100 - 0.012;
          const current = regionForMorph(value) === region.id;
          return (
            <path
              key={region.id}
              d={arcPath(from, to, RADIUS)}
              fill="none"
              stroke={region.accent}
              strokeOpacity={current ? 0.9 : 0.32}
              strokeWidth={current ? 7 : 5}
              strokeLinecap="round"
            />
          );
        })}

        {/* Active travel */}
        {value > 0.4 && (
          <>
            <path d={activePath} fill="none" stroke="#000" strokeOpacity={0.5} strokeWidth={26} strokeLinecap="round" />
            <path
              d={activePath}
              fill="none"
              stroke="url(#morph-spectrum)"
              strokeWidth={14}
              strokeLinecap="round"
              filter="url(#morph-glow)"
              opacity={0.95}
            />
          </>
        )}

        {/* Ticks */}
        {Array.from({ length: 41 }, (_, index) => {
          const ratio = index / 40;
          const angle = START_ANGLE + SWEEP_ANGLE * ratio;
          const major = index % 8 === 0;
          const inner = polar(angle, RADIUS - (major ? 34 : 27));
          const outer = polar(angle, RADIUS - 20);
          return (
            <line
              key={index}
              x1={inner.x}
              y1={inner.y}
              x2={outer.x}
              y2={outer.y}
              stroke={major ? 'rgba(255,255,255,0.30)' : 'rgba(255,255,255,0.12)'}
              strokeWidth={major ? 1.5 : 1}
              strokeLinecap="round"
            />
          );
        })}

        {/* Thumb */}
        <circle cx={thumb.x} cy={thumb.y} r={13} fill={accent} opacity={0.18} />
        <circle cx={thumb.x} cy={thumb.y} r={8.5} fill="#0a0a0f" stroke={accent} strokeWidth={2.5} />
        <circle cx={thumb.x} cy={thumb.y} r={3} fill={accent} filter="url(#morph-glow)" />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <span className="text-[10px] tracking-[0.42em] text-slate-500 uppercase">Character</span>
        <span
          className="mt-1 text-2xl sm:text-3xl font-semibold tracking-[0.18em] transition-colors"
          style={{ color: accent }}
        >
          {regionName}
        </span>
        <span className="mt-2 flex items-baseline gap-1 font-mono tabular-nums text-white">
          <span className="text-5xl sm:text-6xl leading-none font-light">{Math.round(value)}</span>
          <span className="text-lg text-slate-500">%</span>
        </span>
        <span className="mt-2 text-[10px] tracking-[0.32em] text-slate-500 uppercase">
          {auto ? 'Auto morph' : 'Morph position'}
        </span>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------------- */
/* Visualizer                                                                 */
/* ------------------------------------------------------------------------- */

const BARS = 72;

const MorphVisualizer: React.FC<{ accent: string }> = ({ accent }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    let frame = 0;
    let frequency: Uint8Array<ArrayBuffer> | null = null;
    let waveform: Uint8Array<ArrayBuffer> | null = null;
    const smoothed = new Float32Array(BARS);

    const render = () => {
      frame = requestAnimationFrame(render);

      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.offsetWidth;
      const height = canvas.offsetHeight;
      if (!width || !height) return;

      const pixelWidth = Math.floor(width * ratio);
      const pixelHeight = Math.floor(height * ratio);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }

      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);

      const analyser = getAnalyserNode();
      if (analyser) {
        if (!frequency || frequency.length !== analyser.frequencyBinCount) {
          frequency = new Uint8Array(analyser.frequencyBinCount);
        }
        if (!waveform || waveform.length !== analyser.fftSize) {
          waveform = new Uint8Array(analyser.fftSize);
        }
        analyser.getByteFrequencyData(frequency);
        analyser.getByteTimeDomainData(waveform);
      }

      // Spectrum
      const barWidth = width / BARS;
      const gradient = context.createLinearGradient(0, height, 0, 0);
      gradient.addColorStop(0, `${accent}22`);
      gradient.addColorStop(0.55, `${accent}99`);
      gradient.addColorStop(1, accent);
      context.fillStyle = gradient;

      for (let index = 0; index < BARS; index++) {
        const ratioIndex = index / BARS;
        const bin = frequency
          ? Math.min(frequency.length - 1, Math.floor(Math.pow(ratioIndex, 1.5) * frequency.length * 0.72))
          : -1;
        const target = bin >= 0 && frequency ? frequency[bin] / 255 : 0;
        smoothed[index] += (target - smoothed[index]) * 0.24;
        const barHeight = Math.max(1.5, smoothed[index] * height * 0.72);
        const x = index * barWidth;
        context.globalAlpha = 0.35 + smoothed[index] * 0.65;
        context.fillRect(x + barWidth * 0.18, height - barHeight, barWidth * 0.64, barHeight);
      }
      context.globalAlpha = 1;

      // Centre reference line
      context.strokeStyle = 'rgba(255,255,255,0.07)';
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(0, height / 2);
      context.lineTo(width, height / 2);
      context.stroke();

      // Waveform
      context.strokeStyle = accent;
      context.lineWidth = 1.6;
      context.shadowBlur = 10;
      context.shadowColor = accent;
      context.beginPath();
      if (waveform) {
        const step = Math.max(1, Math.floor(waveform.length / width));
        let x = 0;
        for (let index = 0; index < waveform.length; index += step) {
          const sample = (waveform[index] - 128) / 128;
          const y = height / 2 + sample * height * 0.36;
          if (x === 0) context.moveTo(0, y);
          else context.lineTo(x, y);
          x += 1;
        }
      } else {
        context.moveTo(0, height / 2);
        context.lineTo(width, height / 2);
      }
      context.stroke();
      context.shadowBlur = 0;
    };

    render();
    return () => cancelAnimationFrame(frame);
  }, [accent]);

  return (
    <div className="relative rounded-2xl overflow-hidden border border-white/[0.07] bg-[#080810]">
      <div
        className="absolute inset-0 opacity-40"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />
      <canvas ref={canvasRef} className="relative w-full h-[104px]" />
      <div className="absolute top-2 left-3 flex items-center gap-1.5 text-[9px] tracking-[0.24em] uppercase text-slate-500">
        <Activity className="w-3 h-3" style={{ color: accent }} />
        Signal
      </div>
      <div className="absolute top-2 right-3 text-[9px] tracking-[0.24em] uppercase text-slate-600">
        Post-character
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------------- */
/* Small controls                                                             */
/* ------------------------------------------------------------------------- */

const MorphSlider: React.FC<{
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  hint?: string;
  format?: (value: number) => string;
}> = ({ label, value, onChange, min = 0, max = 100, step = 1, unit = '', hint, format }) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-3">
      <label className="text-[11px] font-medium text-slate-300">{label}</label>
      <span className="text-[10px] font-mono text-pulse-300 tabular-nums">
        {format ? format(value) : `${Math.round(value)}${unit}`}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
      className="w-full accent-pulse-400"
    />
    {hint && <p className="text-[10px] text-slate-500 leading-snug">{hint}</p>}
  </div>
);

const Toggle: React.FC<{
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  icon: React.ComponentType<{ className?: string }>;
}> = ({ label, description, checked, onChange, icon: Icon }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className={cn(
      'flex items-start gap-3 p-3 rounded-xl border text-left transition-all',
      checked
        ? 'bg-pulse-500/[0.08] border-pulse-400/25'
        : 'bg-white/[0.03] border-white/[0.06] hover:border-white/15',
    )}
  >
    <span
      className={cn(
        'mt-0.5 flex-shrink-0 w-9 h-5 rounded-full p-0.5 transition-colors',
        checked ? 'bg-pulse-400' : 'bg-white/15',
      )}
    >
      <span
        className={cn(
          'block w-4 h-4 rounded-full bg-white shadow transition-transform',
          checked && 'translate-x-4',
        )}
      />
    </span>
    <span className="min-w-0">
      <span className="flex items-center gap-1.5 text-[11px] font-medium text-white">
        <Icon className="w-3.5 h-3.5 text-pulse-300/80" />
        {label}
      </span>
      <span className="block text-[10px] text-slate-500 leading-snug mt-0.5">{description}</span>
    </span>
  </button>
);

const Stat: React.FC<{
  label: string;
  value: number;
  suffix?: string;
  accent?: string;
  detail?: string;
}> = ({ label, value, suffix = '%', accent = '#a855f7', detail }) => (
  <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2.5 min-w-0">
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-[9px] tracking-[0.18em] uppercase text-slate-500 truncate">{label}</span>
      <span className="font-mono text-sm tabular-nums text-white">
        {Math.round(value)}
        <span className="text-[10px] text-slate-500 ml-0.5">{suffix}</span>
      </span>
    </div>
    <div className="mt-2 h-1 rounded-full bg-white/[0.06] overflow-hidden">
      <div
        className="h-full rounded-full transition-[width] duration-150"
        style={{
          width: `${clamp(value, 0, 100)}%`,
          background: `linear-gradient(90deg, ${accent}66, ${accent})`,
        }}
      />
    </div>
    {detail && <p className="mt-1.5 text-[9px] text-slate-600 truncate">{detail}</p>}
  </div>
);

/* ------------------------------------------------------------------------- */
/* Main component                                                             */
/* ------------------------------------------------------------------------- */

export const CharacterMorph: React.FC<CharacterMorphProps> = ({ compact = false }) => {
  const {
    character,
    characterCustomProfiles,
    setCharacter,
    setCharacterBlend,
    loadCharacterProfile,
    saveCharacterProfile,
    deleteCharacterProfile,
    resetCharacter,
    restoreOriginalCharacter,
  } = usePlayerStore();

  const [profileName, setProfileName] = useState('');
  const [snapshot, setSnapshot] = useState<CharacterSnapshot | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      setSnapshot(getCharacterSnapshot());
    }, 110);
    return () => window.clearInterval(id);
  }, []);

  const liveMorph = character.autoMorph && snapshot ? snapshot.morph : character.morph;
  const display = useMemo(
    () => characterDisplay({ morph: liveMorph, blend: character.blend }),
    [liveMorph, character.blend],
  );

  const processing = isCharacterProcessing({ ...character, morph: liveMorph });
  const peakDb = snapshot?.peakDb ?? -60;
  const peakRatio = clamp(((peakDb + 54) / 54) * 100, 0, 100);
  const accent = display.accent;

  const status = !character.enabled
    ? 'Morph stage off'
    : character.bypass
      ? 'A/B · original signal'
      : character.autoMorph
        ? 'Automatic morph · live'
        : processing
          ? `${display.regionName} · live`
          : 'Pure · transparent';

  const saveProfile = () => {
    const id = saveCharacterProfile(profileName);
    setProfileName('');
    const saved = usePlayerStore.getState().characterCustomProfiles.find((item) => item.id === id);
    toast.success(`Saved “${saved?.name ?? 'character profile'}”`);
  };

  return (
    <div className={cn('space-y-5', compact && 'space-y-4')}>
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={cn(
              'w-10 h-10 rounded-xl flex items-center justify-center border flex-shrink-0 transition-colors',
              processing
                ? 'bg-pulse-500/15 border-pulse-400/30 text-pulse-300'
                : 'bg-white/[0.04] border-white/[0.08] text-slate-500',
            )}
          >
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white">Character Morph</p>
            <p className="text-[11px] text-slate-500 truncate">{status}</p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={character.enabled}
          aria-label="Enable character morph"
          onClick={() => setCharacter({ enabled: !character.enabled, bypass: false })}
          className={cn(
            'relative w-12 h-6 rounded-full flex-shrink-0 transition-colors',
            character.enabled ? 'bg-pulse-500' : 'bg-white/15',
          )}
        >
          <span
            className={cn(
              'absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all',
              character.enabled ? 'left-6' : 'left-0.5',
            )}
          />
        </button>
      </div>

      <div className={cn('grid gap-5', compact ? 'lg:grid-cols-2' : 'lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]')}>
        {/* Dial */}
        <div className="relative rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.05] to-transparent p-4 overflow-hidden">
          <div className="flex items-center justify-between text-[9px] tracking-[0.24em] uppercase text-slate-500 px-1">
            <span className="flex items-center gap-1.5"><Music2 className="w-3 h-3" /> Morph</span>
            <span>{character.autoMorph ? 'Auto' : 'Manual'}</span>
          </div>
          <MorphDial
            value={liveMorph}
            accent={accent}
            regionName={display.regionName}
            auto={character.autoMorph}
            onChange={(morph) => setCharacter({ morph })}
          />
          <div className="grid grid-cols-5 gap-1.5 mt-1">
            {CHARACTER_REGIONS.map((region) => {
              const active = regionForMorph(liveMorph) === region.id;
              const center = (region.start + region.end) / 2;
              return (
                <button
                  key={region.id}
                  type="button"
                  title={region.description}
                  onClick={() => setCharacter({ morph: center })}
                  className={cn(
                    'rounded-lg px-1 py-1.5 text-[9px] font-semibold tracking-[0.14em] border transition-all',
                    active
                      ? 'text-white'
                      : 'text-slate-500 border-white/[0.06] bg-white/[0.02] hover:text-white hover:border-white/15',
                  )}
                  style={active
                    ? { borderColor: `${region.accent}66`, background: `${region.accent}1a`, color: region.accent }
                    : undefined}
                >
                  {region.name}
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-[10px] leading-snug text-slate-500 text-center min-h-[30px]">
            {display.regionDescription}
          </p>
        </div>

        {/* Metering + engine controls */}
        <div className="space-y-3">
          <MorphVisualizer accent={accent} />

          <div className="grid grid-cols-2 gap-2">
            <Stat label="Bass contribution" value={display.bass} accent="#22d3ee" detail="Low-band drive" />
            <Stat label="Grit contribution" value={display.grit} accent="#f87171" detail="Mid-band texture" />
            <Stat label="Saturation" value={display.saturation} accent="#fbbf24" detail="Analog harmonics" />
            <Stat label="Output peak" value={peakDb <= -59 ? 0 : peakRatio} suffix="" accent={peakDb > -1 ? '#fb7185' : '#34d399'} detail={peakDb <= -59 ? '-∞ dBFS' : `${peakDb.toFixed(1)} dBFS`} />
          </div>

          <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2.5">
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span className="flex items-center gap-1.5"><Zap className="w-3 h-3 text-pulse-300" /> Output peak</span>
              <span className="font-mono tabular-nums text-white">
                {peakDb <= -59 ? '-∞' : peakDb.toFixed(1)} dB
              </span>
            </div>
            <div className="mt-2 h-1.5 rounded-full bg-black/40 overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-100"
                style={{
                  width: `${peakRatio}%`,
                  background: peakDb > -1
                    ? 'linear-gradient(90deg,#34d399,#fbbf24,#fb7185)'
                    : 'linear-gradient(90deg,#22d3ee,#a855f7)',
                }}
              />
            </div>
            <div className="mt-1 flex justify-between text-[8px] font-mono text-slate-600">
              <span>-54</span><span>-36</span><span>-18</span><span>0 dB</span>
            </div>
          </div>
        </div>
      </div>

      {/* Character blends */}
      <div>
        <div className="flex items-center justify-between gap-3 mb-2">
          <span className="text-[11px] font-medium text-slate-300">Character blends</span>
          <span className="text-[10px] text-slate-500 truncate">
            {CHARACTER_BLENDS.find((blend) => blend.id === character.blend)?.description}
          </span>
        </div>
        <div className={cn('grid gap-2', compact ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-5')}>
          {CHARACTER_BLENDS.map((blend) => (
            <button
              key={blend.id}
              type="button"
              onClick={() => setCharacterBlend(blend.id as CharacterBlendId)}
              className={cn(
                'px-2.5 py-2 rounded-xl text-[10px] font-medium border text-left transition-all min-h-[46px]',
                character.blend === blend.id
                  ? 'bg-pulse-500/15 border-pulse-400/40 text-pulse-200'
                  : 'bg-white/[0.03] border-white/[0.06] text-slate-400 hover:text-white hover:border-white/15',
              )}
            >
              {blend.name}
            </button>
          ))}
        </div>
      </div>

      {/* Performance controls */}
      <div className="grid gap-4 sm:grid-cols-3">
        <MorphSlider
          label="Morph speed"
          value={character.speed}
          onChange={(speed) => setCharacter({ speed })}
          hint="Automatic morph rate."
        />
        <MorphSlider
          label="Smooth time"
          value={character.transitionMs}
          min={20}
          max={900}
          step={10}
          unit=" ms"
          onChange={(transitionMs) => setCharacter({ transitionMs })}
          hint="AudioParam transition."
        />
        <MorphSlider
          label="Output trim"
          value={character.output}
          min={-12}
          max={6}
          step={0.5}
          onChange={(output) => setCharacter({ output })}
          format={(value) => `${value > 0 ? '+' : ''}${value.toFixed(1)} dB`}
          hint="Protected output gain."
        />
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <Toggle
          label="Automatic Morph"
          description="Slowly sweeps the character around the current position."
          checked={character.autoMorph}
          onChange={(autoMorph) => setCharacter({ autoMorph })}
          icon={Radio}
        />
        <Toggle
          label="A/B Compare"
          description="Crossfades to the untouched input of this stage."
          checked={character.bypass}
          onChange={(bypass) => setCharacter({ bypass })}
          icon={GitCompare}
        />
        <Toggle
          label="Match Original Loudness"
          description="Keeps the processed character at the original level, so morphing and A/B stay even."
          checked={character.loudnessMatch}
          onChange={(loudnessMatch) => setCharacter({ loudnessMatch })}
          icon={Sparkles}
        />
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            icon={<RotateCcw className="w-3.5 h-3.5" />}
            onClick={() => {
              restoreOriginalCharacter();
              toast.success('Returned to the original sound');
            }}
          >
            Original
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={<Waves className="w-3.5 h-3.5" />}
            onClick={() => {
              resetCharacter();
              toast.success('Character morph reset');
            }}
          >
            Reset
          </Button>
        </div>
      </div>

      {/* Saved profiles */}
      <div>
        <div className="flex items-center justify-between gap-3 mb-2">
          <span className="text-[11px] font-medium text-slate-300">Saved character profiles</span>
          <span className="text-[10px] text-slate-500 truncate">
            {characterProfileName(character.profile, characterCustomProfiles)}
          </span>
        </div>

        {characterCustomProfiles.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {characterCustomProfiles.map((profile) => (
              <span
                key={profile.id}
                className={cn(
                  'inline-flex items-center gap-1 rounded-xl border pl-2.5 pr-1 py-1 text-[10px] transition-all',
                  character.profile === profile.id
                    ? 'bg-pulse-500/15 border-pulse-400/40 text-pulse-200'
                    : 'bg-white/[0.03] border-white/[0.06] text-slate-400',
                )}
              >
                <button
                  type="button"
                  onClick={() => loadCharacterProfile(profile.id)}
                  className="max-w-[10rem] truncate hover:text-white"
                  title={`Load ${profile.name}`}
                >
                  {profile.name}
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${profile.name}`}
                  onClick={() => {
                    deleteCharacterProfile(profile.id);
                    toast.success(`Deleted “${profile.name}”`);
                  }}
                  className="p-1 rounded-lg text-slate-500 hover:text-red-300 hover:bg-red-500/10"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2">
          <input
            value={profileName}
            onChange={(event) => setProfileName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') saveProfile();
            }}
            maxLength={40}
            placeholder="Name this character…"
            className="input-field !py-2 !text-xs flex-1 min-w-0"
          />
          <Button
            variant="outline"
            size="sm"
            icon={<Save className="w-3.5 h-3.5" />}
            onClick={saveProfile}
          >
            Save
          </Button>
        </div>
      </div>

      {!compact && (
        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06] text-[11px] text-slate-500 leading-relaxed">
          <p className="text-white font-medium mb-1 flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-pulse-300/80" /> Continuous character morphing
          </p>
          The five regions are labels on one continuous interpolated macro, not presets. Bass drive,
          grit, saturation, distortion, harmonics, compression, texture, coloration and dry/wet each
          use their own perceptual response curve. The stage reuses the existing AudioContext and
          signal path, runs oversampled nonlinear processing and a 4x AudioWorklet saturator when
          available, and keeps a loudness-matched original reference for A/B listening.
        </div>
      )}

      <p className="text-[10px] text-slate-600 leading-snug">
        A/B and Pure both return the untouched stage input. For a completely original mix, also
        bypass the Bass and GRIT engines.
      </p>
    </div>
  );
};
