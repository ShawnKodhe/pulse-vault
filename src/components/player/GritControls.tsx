import React, { useState } from 'react';
import {
  AudioWaveform,
  Flame,
  GitCompare,
  Radio,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Waves,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { usePlayerStore } from '../../store/playerStore';
import {
  GRIT_PRESETS,
  gritPresetName,
  isGritProcessing,
} from '../../audio/gritDsp';
import type { GritCurveMode, GritSaturationType } from '../../types/grit';
import { Button } from '../ui/Button';
import { cn } from '../../utils/helpers';

interface GritControlsProps {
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
  format?: (value: number) => string;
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
  format,
}) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-3">
      <label className="text-xs font-medium text-slate-300">{label}</label>
      <span className="text-[11px] font-mono text-amber-300 tabular-nums">
        {format ? format(value) : `${Number.isInteger(value) ? value : value.toFixed(1)}${unit}`}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
      className="w-full accent-amber-400"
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
        ? 'bg-amber-500/[0.08] border-amber-400/25'
        : 'bg-white/[0.03] border-white/[0.06] hover:border-white/15',
    )}
  >
    <span
      className={cn(
        'mt-0.5 flex-shrink-0 w-9 h-5 rounded-full p-0.5 transition-colors',
        checked ? 'bg-amber-400' : 'bg-white/15',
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
        <Icon className="w-3.5 h-3.5 text-amber-300/80" />
        {label}
      </span>
      <span className="block text-[11px] text-slate-500 leading-snug mt-0.5">{description}</span>
    </span>
  </button>
);

const CURVES: Array<{ id: GritCurveMode; label: string }> = [
  { id: 'soft', label: 'Soft' },
  { id: 'hard', label: 'Hard' },
  { id: 'asymmetric', label: 'Asym' },
  { id: 'diode', label: 'Diode' },
  { id: 'fold', label: 'Fold' },
];

export const GritControls: React.FC<GritControlsProps> = ({ compact = false }) => {
  const {
    grit,
    gritCustomPresets,
    setGrit,
    setGritPreset,
    loadGritPreset,
    saveGritPreset,
    deleteGritPreset,
    resetGrit,
  } = usePlayerStore();
  const [presetName, setPresetName] = useState('');

  const processing = isGritProcessing(grit);
  const activeFactory = GRIT_PRESETS.find((preset) => preset.id === grit.preset);
  const activeCustom = gritCustomPresets.find((preset) => preset.id === grit.preset);

  const status = !grit.enabled
    ? 'Grit engine off'
    : grit.bypass
      ? 'A/B bypass'
      : `${activeFactory?.name ?? activeCustom?.name ?? gritPresetName(grit.preset)} · live`;

  const savePreset = () => {
    const id = saveGritPreset(presetName);
    setPresetName('');
    const saved = usePlayerStore.getState().gritCustomPresets.find((preset) => preset.id === id);
    toast.success(`Saved “${saved?.name ?? 'user preset'}” as a user preset`);
  };

  return (
    <div className={cn('space-y-5', compact && 'space-y-4')}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={cn(
              'w-10 h-10 rounded-xl flex items-center justify-center border flex-shrink-0 transition-colors',
              processing
                ? 'bg-amber-500/15 border-amber-400/30 text-amber-300'
                : 'bg-white/[0.04] border-white/[0.08] text-slate-500',
            )}
          >
            <Flame className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white">GRIT Engine</p>
            <p className="text-[11px] text-slate-500 truncate">{status}</p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={grit.enabled}
          aria-label="Enable grit engine"
          onClick={() => setGrit({ enabled: !grit.enabled, bypass: false })}
          className={cn(
            'relative w-12 h-6 rounded-full flex-shrink-0 transition-colors',
            grit.enabled ? 'bg-amber-400' : 'bg-white/15',
          )}
        >
          <span
            className={cn(
              'absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all',
              grit.enabled ? 'left-6' : 'left-0.5',
            )}
          />
        </button>
      </div>

      <div>
        <div className="flex items-center justify-between gap-3 mb-2">
          <span className="text-xs font-medium text-slate-300">Sound profiles</span>
          <span className="text-[11px] text-slate-500 truncate">
            {activeFactory ? activeFactory.description : activeCustom ? 'Saved user preset' : 'Custom settings'}
          </span>
        </div>
        <div className={cn('grid gap-2', compact ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 lg:grid-cols-4')}>
          {GRIT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => setGritPreset(preset.id)}
              className={cn(
                'px-2.5 py-2 rounded-xl text-[11px] font-medium border text-left transition-all',
                grit.preset === preset.id
                  ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                  : 'bg-white/[0.03] border-white/[0.06] text-slate-400 hover:text-white hover:border-white/15',
              )}
            >
              {preset.name}
            </button>
          ))}
        </div>

        {gritCustomPresets.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {gritCustomPresets.map((preset) => (
              <span
                key={preset.id}
                className={cn(
                  'inline-flex items-center gap-1 rounded-xl border pl-2.5 pr-1 py-1 text-[11px] transition-all',
                  grit.preset === preset.id
                    ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                    : 'bg-white/[0.03] border-white/[0.06] text-slate-400',
                )}
              >
                <button
                  type="button"
                  onClick={() => loadGritPreset(preset.id)}
                  className="max-w-[9rem] truncate hover:text-white"
                  title={`Load ${preset.name}`}
                >
                  {preset.name}
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${preset.name}`}
                  onClick={() => {
                    deleteGritPreset(preset.id);
                    toast.success(`Deleted “${preset.name}”`);
                  }}
                  className="p-1 rounded-lg text-slate-500 hover:text-red-300 hover:bg-red-500/10"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="mt-2 flex items-center gap-2">
          <input
            value={presetName}
            onChange={(event) => setPresetName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') savePreset();
            }}
            maxLength={40}
            placeholder="Name your preset…"
            className="input-field !py-2 !text-xs flex-1 min-w-0"
          />
          <Button
            variant="outline"
            size="sm"
            icon={<Save className="w-3.5 h-3.5" />}
            onClick={savePreset}
          >
            Save
          </Button>
        </div>
      </div>

      <div className={cn('grid gap-4', compact ? 'sm:grid-cols-2' : 'md:grid-cols-3')}>
        <Slider
          label="Grit"
          value={grit.grit}
          onChange={(gritValue) => setGrit({ grit: gritValue })}
          hint="Master harmonic excitation across every stage."
        />
        <Slider
          label="Distortion"
          value={grit.distortion}
          onChange={(distortion) => setGrit({ distortion })}
          hint="Midrange drive and harmonic edge."
        />
        <Slider
          label="Saturation"
          value={grit.saturation}
          onChange={(saturation) => setGrit({ saturation })}
          hint="Tape / tube analog coloration."
        />
        <Slider
          label="Bass Drive"
          value={grit.bassDrive}
          onChange={(bassDrive) => setGrit({ bassDrive })}
          hint="Low-frequency saturation while keeping definition."
        />
        <Slider
          label="Texture"
          value={grit.texture}
          onChange={(texture) => setGrit({ texture })}
          hint="Roughness, noise and lo-fi bandwidth."
        />
        <Slider
          label="Crunch"
          value={grit.crunch}
          onChange={(crunch) => setGrit({ crunch })}
          hint="Hard clipping and bit-crush character."
        />
        <Slider
          label="Tone"
          value={grit.tone}
          onChange={(tone) => setGrit({ tone })}
          hint="0 dark · 50 neutral · 100 bright"
        />
        <Slider
          label="Dry / Wet"
          value={grit.mix}
          onChange={(mix) => setGrit({ mix })}
          unit="%"
          hint="Blends the original with the processed bus."
        />
        <Slider
          label="Output Level"
          value={grit.output}
          min={-12}
          max={6}
          step={0.5}
          onChange={(output) => setGrit({ output })}
          format={(value) => `${value > 0 ? '+' : ''}${value.toFixed(1)} dB`}
          hint="Trim inside the protected output path."
        />
      </div>

      <div className="space-y-2">
        <p className="text-[11px] uppercase tracking-wider text-slate-500">Distortion curve</p>
        <div className="flex flex-wrap gap-2">
          {CURVES.map((curve) => (
            <button
              key={curve.id}
              type="button"
              onClick={() => setGrit({ curve: curve.id })}
              className={cn(
                'px-2.5 py-1.5 rounded-lg text-[11px] border transition-all',
                grit.curve === curve.id
                  ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                  : 'bg-white/[0.03] border-white/[0.06] text-slate-400 hover:text-white',
              )}
            >
              {curve.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div className="space-y-2">
          <p className="text-[11px] uppercase tracking-wider text-slate-500">Saturation flavor</p>
          <div className="flex gap-2">
            {(['tape', 'tube'] as GritSaturationType[]).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setGrit({ saturationType: type })}
                className={cn(
                  'flex-1 px-2.5 py-1.5 rounded-lg text-[11px] border capitalize transition-all',
                  grit.saturationType === type
                    ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                    : 'bg-white/[0.03] border-white/[0.06] text-slate-400 hover:text-white',
                )}
              >
                {type}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-[11px] uppercase tracking-wider text-slate-500">Oversampling</p>
          <div className="flex gap-2">
            {[2, 4].map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setGrit({ oversample: value as 2 | 4 })}
                className={cn(
                  'flex-1 px-2.5 py-1.5 rounded-lg text-[11px] border transition-all',
                  grit.oversample === value
                    ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                    : 'bg-white/[0.03] border-white/[0.06] text-slate-400 hover:text-white',
                )}
              >
                {value}x
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={cn('grid gap-2', compact ? 'sm:grid-cols-2' : 'md:grid-cols-2')}>
        <Toggle
          label="Texture Noise"
          description="Adds subtle band-limited noise coloration to the high band."
          checked={grit.textureNoise}
          onChange={(textureNoise) => setGrit({ textureNoise })}
          icon={Radio}
        />
        <Toggle
          label="Lo-Fi Bandwidth"
          description="Narrows the top end for a worn, lo-fi character."
          checked={grit.lofi}
          onChange={(lofi) => setGrit({ lofi })}
          icon={AudioWaveform}
        />
        <Toggle
          label="A/B Bypass"
          description="Hear the unprocessed module output. Loudness matching keeps it fair."
          checked={grit.bypass}
          onChange={(bypass) => setGrit({ bypass })}
          icon={GitCompare}
        />
        <Toggle
          label="Match A/B Loudness"
          description="Automatically trims the bypassed path to the processed loudness."
          checked={grit.loudnessMatch}
          onChange={(loudnessMatch) => setGrit({ loudnessMatch })}
          icon={Sparkles}
        />
      </div>

      {!compact && (
        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06] text-[11px] text-slate-500 leading-relaxed">
          <p className="text-white font-medium mb-1 flex items-center gap-1.5">
            <Waves className="w-3.5 h-3.5 text-amber-300/80" /> Parallel grit architecture
          </p>
          The signal is split into low, mid and high bands with phase-coherent Linkwitz-Riley
          crossovers. Low bass drive, tape/tube saturation, selectable distortion curves, crunch and
          texture run in parallel, then recombine into a dry/wet blend. Oversampled waveshaping,
          band-limited stages, multiband compression and a final limiter plus soft safety curve keep
          peaks controlled. The clean Bass Engine remains completely independent; both can run at
          once.
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] text-slate-500 leading-snug max-w-md">
          Every control drives the live GRIT graph. User presets are saved locally with the rest of
          your player settings.
        </p>
        <Button
          variant="outline"
          size="sm"
          icon={<RotateCcw className="w-3.5 h-3.5" />}
          onClick={() => {
            resetGrit();
            toast.success('GRIT reset to Analog Warmth');
          }}
        >
          Reset
        </Button>
      </div>
    </div>
  );
};
