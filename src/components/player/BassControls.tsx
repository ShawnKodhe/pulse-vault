import React from 'react';
import {
  GitCompare,
  RotateCcw,
  Sparkles,
  Waves,
  Zap,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { usePlayerStore } from '../../store/playerStore';
import { BASS_PRESETS, isBassProcessing, presetName } from '../../audio/bassDsp';
import { Button } from '../ui/Button';
import { cn } from '../../utils/helpers';

interface BassControlsProps {
  compact?: boolean;
}

interface SliderProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  hint?: string;
}

const Slider: React.FC<SliderProps> = ({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  unit = '',
  hint,
}) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-3">
      <label className="text-xs font-medium text-slate-300">{label}</label>
      <span className="text-[11px] font-mono text-cyan-300 tabular-nums">
        {Number.isInteger(value) ? value : value.toFixed(1)}{unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
      className="w-full accent-cyan-400"
    />
    {hint && <p className="text-[11px] text-slate-500 leading-snug">{hint}</p>}
  </div>
);

interface ToggleProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  icon: React.ComponentType<{ className?: string }>;
}

const Toggle: React.FC<ToggleProps> = ({ label, description, checked, onChange, icon: Icon }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className={cn(
      'flex items-start gap-3 p-3 rounded-xl border text-left transition-all',
      checked
        ? 'bg-cyan-500/[0.08] border-cyan-400/25'
        : 'bg-white/[0.03] border-white/[0.06] hover:border-white/15',
    )}
  >
    <span
      className={cn(
        'mt-0.5 flex-shrink-0 w-9 h-5 rounded-full p-0.5 transition-colors',
        checked ? 'bg-cyan-400' : 'bg-white/15',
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
      <span className="flex items-center gap-1.5 text-xs font-medium text-white">
        <Icon className="w-3.5 h-3.5 text-cyan-300/80" />
        {label}
      </span>
      <span className="block text-[11px] text-slate-500 leading-snug mt-0.5">{description}</span>
    </span>
  </button>
);

export const BassControls: React.FC<BassControlsProps> = ({ compact = false }) => {
  const { bass, setBass, setBassPreset, resetBass } = usePlayerStore();
  const processing = isBassProcessing(bass);
  const activePreset = BASS_PRESETS.find((preset) => preset.id === bass.preset);

  const status = !bass.enabled
    ? 'Bass engine off'
    : bass.bypass
      ? 'A/B bypass'
      : `${presetName(bass.preset)} · live`;

  return (
    <div className={cn('space-y-5', compact && 'space-y-4')}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={cn(
              'w-10 h-10 rounded-xl flex items-center justify-center border flex-shrink-0 transition-colors',
              processing
                ? 'bg-cyan-500/15 border-cyan-400/30 text-cyan-300'
                : 'bg-white/[0.04] border-white/[0.08] text-slate-500',
            )}
          >
            <Waves className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white">Intelligent Bass Engine</p>
            <p className="text-[11px] text-slate-500 truncate">{status}</p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={bass.enabled}
          aria-label="Enable bass engine"
          onClick={() => setBass({ enabled: !bass.enabled, bypass: false })}
          className={cn(
            'relative w-12 h-6 rounded-full flex-shrink-0 transition-colors',
            bass.enabled ? 'bg-cyan-400' : 'bg-white/15',
          )}
        >
          <span
            className={cn(
              'absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all',
              bass.enabled ? 'left-6' : 'left-0.5',
            )}
          />
        </button>
      </div>

      <div>
        <div className="flex items-center justify-between gap-3 mb-2">
          <span className="text-xs font-medium text-slate-300">Presets</span>
          <span className="text-[11px] text-slate-500 truncate">
            {activePreset ? activePreset.description : 'Custom settings'}
          </span>
        </div>
        <div className={cn('grid gap-2', compact ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 lg:grid-cols-4')}>
          {BASS_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => setBassPreset(preset.id)}
              className={cn(
                'px-2.5 py-2 rounded-xl text-[11px] font-medium border text-left transition-all',
                bass.preset === preset.id
                  ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                  : 'bg-white/[0.03] border-white/[0.06] text-slate-400 hover:text-white hover:border-white/15',
              )}
            >
              {preset.name}
            </button>
          ))}
        </div>
      </div>

      <div className={cn('grid gap-4', compact ? 'sm:grid-cols-2' : 'md:grid-cols-2')}>
        <Slider
          label="Intensity"
          value={bass.intensity}
          onChange={(intensity) => setBass({ intensity })}
          hint="Overall amount of enhancement."
        />
        <Slider
          label="Depth"
          value={bass.depth}
          onChange={(depth) => setBass({ depth })}
          hint="Sub-bass weight around 20-60 Hz."
        />
        <Slider
          label="Punch"
          value={bass.punch}
          onChange={(punch) => setBass({ punch })}
          hint="Kick and transient emphasis around 60-120 Hz."
        />
        <Slider
          label="Warmth"
          value={bass.warmth}
          onChange={(warmth) => setBass({ warmth })}
          hint="Low-mid body around 150-350 Hz."
        />
        <Slider
          label="Tightness"
          value={bass.tightness}
          onChange={(tightness) => setBass({ tightness })}
          hint="Focuses punch and trims bloated low-mids."
        />
      </div>

      <div className={cn('grid gap-2', compact ? 'sm:grid-cols-2' : 'md:grid-cols-2')}>
        <Toggle
          label="Intelligent Bass"
          description="Analyzes the signal and controls excess sub, buildup and masking."
          checked={bass.intelligent}
          onChange={(intelligent) => setBass({ intelligent })}
          icon={Sparkles}
        />
        <Toggle
          label="Kick Sidechain"
          description="Ducks 110-360 Hz under kick transients while keeping the sub thump."
          checked={bass.sidechain}
          onChange={(sidechain) => setBass({ sidechain })}
          icon={Zap}
        />
        <Toggle
          label="Sub Harmonics"
          description="Adds octave-up harmonics so deep bass is heard on small speakers."
          checked={bass.subHarmonics}
          onChange={(subHarmonics) => setBass({ subHarmonics })}
          icon={Waves}
        />
        <Toggle
          label="A/B Bypass"
          description="Hear the unprocessed signal. Loudness matching keeps the comparison fair."
          checked={bass.bypass}
          onChange={(bypass) => setBass({ bypass })}
          icon={GitCompare}
        />
      </div>

      {!compact && (
        <Toggle
          label="Match A/B Loudness"
          description="Automatically trims the bypassed signal to the processed loudness."
          checked={bass.loudnessMatch}
          onChange={(loudnessMatch) => setBass({ loudnessMatch })}
          icon={GitCompare}
        />
      )}

      {!compact && bass.sidechain && (
        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06] space-y-4">
          <p className="text-[11px] uppercase tracking-wider text-slate-500">Kick Sidechain</p>
          <div className="grid md:grid-cols-2 gap-4">
            <Slider
              label="Attack"
              value={bass.sidechainAttack}
              min={1}
              max={80}
              step={0.5}
              unit=" ms"
              onChange={(sidechainAttack) => setBass({ sidechainAttack })}
            />
            <Slider
              label="Release"
              value={bass.sidechainRelease}
              min={40}
              max={600}
              step={5}
              unit=" ms"
              onChange={(sidechainRelease) => setBass({ sidechainRelease })}
            />
            <Slider
              label="Threshold"
              value={bass.sidechainThreshold}
              min={-60}
              max={-6}
              step={1}
              unit=" dB"
              onChange={(sidechainThreshold) => setBass({ sidechainThreshold })}
            />
            <Slider
              label="Reduction"
              value={bass.sidechainAmount}
              min={0}
              max={100}
              unit="%"
              onChange={(sidechainAmount) => setBass({ sidechainAmount })}
            />
          </div>
          <p className="text-[11px] text-slate-500">
            Detection uses a level gate plus a fast-rise test, so sustained bass does not pump.
          </p>
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] text-slate-500 leading-snug max-w-md">
          Every control drives the live Web Audio graph. Bypass compares against the original with
          loudness matching, and the limiter prevents clipping.
        </p>
        <Button
          variant="outline"
          size="sm"
          icon={<RotateCcw className="w-3.5 h-3.5" />}
          onClick={() => {
            resetBass();
            toast.success('Bass controls reset to Balanced');
          }}
        >
          Reset
        </Button>
      </div>
    </div>
  );
};
