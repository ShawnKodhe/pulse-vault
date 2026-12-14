import React from 'react';
import { GitCompare, Power, RotateCcw } from 'lucide-react';
import { cn } from '../../../utils/helpers';

/**
 * Shared Sonic Balance UI primitives.
 *
 * Every module uses the same header, toggle, slider and meter vocabulary so the
 * whole suite feels like one instrument instead of seven unrelated pages.
 */

export type AccentKey =
  | 'cyan'
  | 'violet'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'sky'
  | 'fuchsia'
  | 'lime'
  | 'indigo';

interface AccentClasses {
  text: string;
  softText: string;
  bg: string;
  border: string;
  accent: string;
  ring: string;
}

export const ACCENT: Record<AccentKey, AccentClasses> = {  cyan: {
    text: 'text-cyan-300',
    softText: 'text-cyan-200',
    bg: 'bg-cyan-500/15',
    border: 'border-cyan-400/30',
    accent: 'accent-cyan-400',
    ring: 'shadow-cyan-500/20',
  },
  violet: {
    text: 'text-violet-300',
    softText: 'text-violet-200',
    bg: 'bg-violet-500/15',
    border: 'border-violet-400/30',
    accent: 'accent-violet-400',
    ring: 'shadow-violet-500/20',
  },
  emerald: {
    text: 'text-emerald-300',
    softText: 'text-emerald-200',
    bg: 'bg-emerald-500/15',
    border: 'border-emerald-400/30',
    accent: 'accent-emerald-400',
    ring: 'shadow-emerald-500/20',
  },
  amber: {
    text: 'text-amber-300',
    softText: 'text-amber-200',
    bg: 'bg-amber-500/15',
    border: 'border-amber-400/30',
    accent: 'accent-amber-400',
    ring: 'shadow-amber-500/20',
  },
  rose: {
    text: 'text-rose-300',
    softText: 'text-rose-200',
    bg: 'bg-rose-500/15',
    border: 'border-rose-400/30',
    accent: 'accent-rose-400',
    ring: 'shadow-rose-500/20',
  },
  sky: {
    text: 'text-sky-300',
    softText: 'text-sky-200',
    bg: 'bg-sky-500/15',
    border: 'border-sky-400/30',
    accent: 'accent-sky-400',
    ring: 'shadow-sky-500/20',
  },
  fuchsia: {
    text: 'text-fuchsia-300',
    softText: 'text-fuchsia-200',
    bg: 'bg-fuchsia-500/15',
    border: 'border-fuchsia-400/30',
    accent: 'accent-fuchsia-400',
    ring: 'shadow-fuchsia-500/20',
  },
  lime: {
    text: 'text-lime-300',
    softText: 'text-lime-200',
    bg: 'bg-lime-500/15',
    border: 'border-lime-400/30',
    accent: 'accent-lime-400',
    ring: 'shadow-lime-500/20',
  },
  indigo: {
    text: 'text-indigo-300',
    softText: 'text-indigo-200',
    bg: 'bg-indigo-500/15',
    border: 'border-indigo-400/30',
    accent: 'accent-indigo-400',
    ring: 'shadow-indigo-500/20',
  },
};

/** Meter bar colours are literal classes so Tailwind keeps them in the build. */
const BAR: Record<AccentKey, string> = {
  cyan: 'bg-cyan-400',
  violet: 'bg-violet-400',
  emerald: 'bg-emerald-400',
  amber: 'bg-amber-400',
  rose: 'bg-rose-400',
  sky: 'bg-sky-400',
  fuchsia: 'bg-fuchsia-400',
  lime: 'bg-lime-400',
  indigo: 'bg-indigo-400',
};

/* ------------------------------------------------------------------------- */

interface EffectSliderProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  hint?: string;
  accent?: AccentKey;
  format?: (value: number) => string;
  disabled?: boolean;
}

export const EffectSlider: React.FC<EffectSliderProps> = ({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  unit = '',
  hint,
  accent = 'cyan',
  format,
  disabled = false,
}) => {
  const tone = ACCENT[accent];
  return (
    <div className={cn('space-y-1.5', disabled && 'opacity-40 pointer-events-none')}>
      <div className="flex items-center justify-between gap-3">
        <label className="text-xs font-medium text-slate-300">{label}</label>
        <span className={cn('text-[11px] font-mono tabular-nums', tone.text)}>
          {format
            ? format(value)
            : `${Number.isInteger(value) ? value : value.toFixed(1)}${unit}`}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className={cn('w-full', tone.accent)}
      />
      {hint && <p className="text-[11px] text-slate-500 leading-snug">{hint}</p>}
    </div>
  );
};

/* ------------------------------------------------------------------------- */

interface EffectToggleProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  icon?: React.ComponentType<{ className?: string }>;
  accent?: AccentKey;
  disabled?: boolean;
}

export const EffectToggle: React.FC<EffectToggleProps> = ({
  label,
  description,
  checked,
  onChange,
  icon: Icon,
  accent = 'cyan',
  disabled = false,
}) => {
  const tone = ACCENT[accent];
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'flex items-start gap-3 p-3 rounded-xl border text-left transition-all',
        checked ? cn(tone.bg, tone.border) : 'bg-white/[0.03] border-white/[0.06] hover:border-white/15',
        disabled && 'opacity-40 pointer-events-none',
      )}
    >
      <span
        className={cn(
          'mt-0.5 flex-shrink-0 w-9 h-5 rounded-full p-0.5 transition-colors',
          checked ? (accent === 'amber' ? 'bg-amber-400' : 'bg-cyan-400') : 'bg-white/15',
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
          {Icon && <Icon className={cn('w-3.5 h-3.5', tone.text)} />}
          {label}
        </span>
        {description && (
          <span className="block text-[11px] text-slate-500 leading-snug mt-0.5">{description}</span>
        )}
      </span>
    </button>
  );
};

/* ------------------------------------------------------------------------- */

interface SegmentedProps {
  options: Array<{ id: string; label: string }>;
  value: string;
  onChange: (id: string) => void;
  accent?: AccentKey;
  className?: string;
}

export const Segmented: React.FC<SegmentedProps> = ({
  options,
  value,
  onChange,
  accent = 'cyan',
  className,
}) => {
  const tone = ACCENT[accent];
  return (
    <div
      className={cn(
        'flex flex-wrap gap-1 p-1 rounded-xl bg-white/[0.03] border border-white/[0.06]',
        className,
      )}
      role="tablist"
    >
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="tab"
          aria-selected={value === option.id}
          onClick={() => onChange(option.id)}
          className={cn(
            'flex-1 min-w-[4.5rem] px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-all border',
            value === option.id
              ? cn(tone.bg, tone.text, tone.border)
              : 'text-slate-400 hover:text-white border-transparent',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
};

/* ------------------------------------------------------------------------- */

interface ModuleHeaderProps {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  status: string;
  enabled: boolean;
  bypass: boolean;
  accent: AccentKey;
  processing: boolean;
  onToggleEnabled: () => void;
  onToggleBypass: () => void;
  onReset: () => void;
}

export const ModuleHeader: React.FC<ModuleHeaderProps> = ({
  icon: Icon,
  title,
  status,
  enabled,
  bypass,
  accent,
  processing,
  onToggleEnabled,
  onToggleBypass,
  onReset,
}) => {
  const tone = ACCENT[accent];
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div
          className={cn(
            'w-10 h-10 rounded-xl flex items-center justify-center border flex-shrink-0 transition-colors',
            processing
              ? cn(tone.bg, tone.border, tone.text)
              : 'bg-white/[0.04] border-white/[0.08] text-slate-500',
          )}
        >
          <Icon className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white flex items-center gap-2">
            {title}
            <span
              className={cn(
                'w-1.5 h-1.5 rounded-full',
                processing ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600',
              )}
            />
          </p>
          <p className="text-[11px] text-slate-500 truncate">{status}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleBypass}
          disabled={!enabled}
          title="A/B compare against the module input"
          className={cn(
            'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-all',
            bypass
              ? 'bg-amber-500/15 border-amber-400/35 text-amber-200'
              : 'bg-white/[0.03] border-white/[0.06] text-slate-400 hover:text-white',
            !enabled && 'opacity-40 cursor-not-allowed',
          )}
        >
          <GitCompare className="w-3.5 h-3.5" />
          {bypass ? 'Bypassed' : 'A/B'}
        </button>
        <button
          type="button"
          onClick={onReset}
          title="Reset this module to its defaults"
          className="p-1.5 rounded-lg text-slate-500 hover:text-white hover:bg-white/[0.06] transition-all"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={`Enable ${title}`}
          onClick={onToggleEnabled}
          className={cn(
            'relative w-12 h-6 rounded-full flex-shrink-0 transition-colors',
            enabled ? (accent === 'amber' ? 'bg-amber-400' : 'bg-cyan-400') : 'bg-white/15',
          )}
        >
          <span
            className={cn(
              'absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all',
              enabled ? 'left-6' : 'left-0.5',
            )}
          />
        </button>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------------- */

interface MeterProps {
  label: string;
  /** Normalised 0..1 position. */
  value: number;
  accent?: AccentKey;
  caption?: string;
  bipolar?: boolean;
}

export const Meter: React.FC<MeterProps> = ({
  label,
  value,
  accent = 'cyan',
  caption,
  bipolar = false,
}) => {
  const tone = ACCENT[accent];
  const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-400">{label}</span>
        {caption && <span className={cn('font-mono tabular-nums', tone.text)}>{caption}</span>}
      </div>
      <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden relative">
        {bipolar && <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white/25" />}
        <div
          className={cn('h-full rounded-full transition-[width] duration-100', BAR[accent])}
          style={{
            width: `${Math.max(2, clamped * 100)}%`,
            marginLeft: bipolar ? '25%' : undefined,
            maxWidth: bipolar ? '50%' : undefined,
          }}
        />
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------------- */

export const StatPill: React.FC<{
  label: string;
  value: string;
  accent?: AccentKey;
}> = ({ label, value, accent = 'cyan' }) => (
  <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2">
    <p className="text-[10px] uppercase tracking-wider text-slate-500">{label}</p>
    <p className={cn('text-sm font-mono tabular-nums', ACCENT[accent].text)}>{value}</p>
  </div>
);

export const SectionLabel: React.FC<{ children: React.ReactNode; right?: React.ReactNode }> = ({
  children,
  right,
}) => (
  <div className="flex items-center justify-between gap-3">
    <span className="text-xs font-medium text-slate-300">{children}</span>
    {right}
  </div>
);

export const PresetChips: React.FC<{
  presets: Array<{ id: string; name: string; description?: string }>;
  active: string;
  onSelect: (id: string) => void;
  accent?: AccentKey;
}> = ({ presets, active, onSelect, accent = 'cyan' }) => {
  const tone = ACCENT[accent];
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
      {presets.map((preset) => (
        <button
          key={preset.id}
          type="button"
          onClick={() => onSelect(preset.id)}
          title={preset.description}
          className={cn(
            'px-2.5 py-2 rounded-xl text-[11px] font-medium border text-left transition-all truncate',
            active === preset.id
              ? cn(tone.bg, tone.border, tone.softText)
              : 'bg-white/[0.03] border-white/[0.06] text-slate-400 hover:text-white hover:border-white/15',
          )}
        >
          {preset.name}
        </button>
      ))}
    </div>
  );
};

export const PowerBadge: React.FC<{ on: boolean }> = ({ on }) => (
  <span
    className={cn(
      'inline-flex items-center gap-1 text-[10px] font-mono',
      on ? 'text-emerald-300' : 'text-slate-500',
    )}
  >
    <Power className="w-3 h-3" />
    {on ? 'ACTIVE' : 'OFF'}
  </span>
);
