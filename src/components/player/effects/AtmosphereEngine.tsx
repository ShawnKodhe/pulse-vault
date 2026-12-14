import React from 'react';
import { CloudRain, Droplets, Waves } from 'lucide-react';
import { usePlayerStore } from '../../../store/playerStore';
import {
  ATMOSPHERE_PRESETS,
  atmospherePresetName,
  isAtmosphereProcessing,
} from '../../../audio/effectsDsp';
import type {
  AtmosphereMode,
  AtmospherePresetId,
  AtmosphereSettings,
  AtmosphereType,
} from '../../../types/effects';
import {
  EffectSlider,
  EffectToggle,
  Meter,
  ModuleHeader,
  PresetChips,
  SectionLabel,
  Segmented,
  StatPill,
} from './EffectUi';
import { useEffectsSnapshots } from './useEngineSnapshots';

const PRESET_OPTIONS = ATMOSPHERE_PRESETS.map((preset) => ({
  id: preset.id,
  name: preset.name,
  description: preset.description,
}));

const MODE_OPTIONS: Array<{ id: AtmosphereMode; label: string }> = [
  { id: 'convolution', label: 'Convolution' },
  { id: 'algorithmic', label: 'Algorithmic' },
];

const TYPE_OPTIONS: Array<{ id: AtmosphereType; label: string }> = [
  { id: 'room', label: 'Room' },
  { id: 'hall', label: 'Hall' },
  { id: 'plate', label: 'Plate' },
  { id: 'chamber', label: 'Chamber' },
  { id: 'ambient', label: 'Ambient' },
];

export const AtmosphereEngine: React.FC = () => {
  const { effects, setEffect, setAtmospherePreset, resetAtmosphere } = usePlayerStore();
  const atmosphere = effects.atmosphere;
  const snapshots = useEffectsSnapshots();
  const live = snapshots?.atmosphere;
  const processing = isAtmosphereProcessing(atmosphere);

  const patch = (next: Partial<AtmosphereSettings>) => setEffect('atmosphere', next);

  const status = !atmosphere.enabled
    ? 'Module off'
    : atmosphere.bypass
      ? 'A/B bypass — hearing the module input'
      : `${atmospherePresetName(atmosphere.preset)} · ${atmosphere.mode} · live`;

  return (
    <div className="space-y-5">
      <ModuleHeader
        icon={CloudRain}
        title="Atmosphere Engine"
        status={status}
        enabled={atmosphere.enabled}
        bypass={atmosphere.bypass}
        accent="sky"
        processing={processing}
        onToggleEnabled={() => patch({ enabled: !atmosphere.enabled, bypass: false })}
        onToggleBypass={() => patch({ bypass: !atmosphere.bypass })}
        onReset={resetAtmosphere}
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <StatPill label="Wet level" value={live ? `${live.wetDb.toFixed(1)} dB` : '—'} accent="sky" />
        <StatPill label="Ducking" value={live ? `−${live.duckDb.toFixed(1)} dB` : '—'} accent="emerald" />
        <StatPill label="Decay" value={`${atmosphere.decay}%`} accent="sky" />
        <StatPill label="Mix" value={`${atmosphere.mix}%`} accent="cyan" />
      </div>

      <div className="space-y-2">
        <SectionLabel right={<span className="text-[11px] text-slate-500">Reverb spaces</span>}>
          Presets
        </SectionLabel>
        <PresetChips
          presets={PRESET_OPTIONS}
          active={atmosphere.preset}
          onSelect={(id) => setAtmospherePreset(id as AtmospherePresetId)}
          accent="sky"
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-slate-300">Engine type</span>
          <Segmented
            options={MODE_OPTIONS}
            value={atmosphere.mode}
            onChange={(id) => patch({ mode: id as AtmosphereMode })}
            accent="sky"
          />
          <p className="text-[11px] text-slate-500">
            {atmosphere.mode === 'convolution'
              ? 'Generated impulse responses per space. The most natural, at slightly higher CPU cost.'
              : 'Feedback comb network. Lighter on CPU and easier to morph in real time.'}
          </p>
        </div>
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-slate-300">Space character</span>
          <div className="grid grid-cols-3 gap-1">
            {TYPE_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => patch({ type: option.id, preset: 'custom' })}
                className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-all ${
                  atmosphere.type === option.id
                    ? 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                    : 'bg-white/[0.03] border-white/[0.06] text-slate-400 hover:text-white'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <EffectSlider
          label="Size"
          value={atmosphere.size}
          onChange={(size) => patch({ size })}
          accent="sky"
          unit="%"
          hint="Changes the room dimensions and early reflection density."
        />
        <EffectSlider
          label="Decay"
          value={atmosphere.decay}
          onChange={(decay) => patch({ decay })}
          accent="sky"
          unit="%"
          hint="Length of the tail. Long decays remain smoothed."
        />
        <EffectSlider
          label="Pre-delay"
          value={atmosphere.preDelay}
          min={0}
          max={200}
          onChange={(preDelay) => patch({ preDelay })}
          accent="sky"
          unit=" ms"
          hint="Gap before the reverb starts, keeping the dry vocal forward."
        />
        <EffectSlider
          label="Damping"
          value={atmosphere.damping}
          onChange={(damping) => patch({ damping })}
          accent="sky"
          unit="%"
          hint="High-frequency absorption in the tail."
        />
        <EffectSlider
          label="Stereo width"
          value={atmosphere.width}
          min={0}
          max={200}
          onChange={(width) => patch({ width })}
          accent="sky"
          unit="%"
        />
        <EffectSlider
          label="Dry / wet"
          value={atmosphere.mix}
          onChange={(mix) => patch({ mix })}
          accent="sky"
          unit="%"
        />
        <EffectSlider
          label="Output trim"
          value={atmosphere.output}
          min={-18}
          max={9}
          step={0.5}
          onChange={(output) => patch({ output })}
          accent="sky"
          unit=" dB"
        />
      </div>

      <EffectToggle
        label="Dry ducking"
        description="Pulls the reverb down under loud dry passages so the original stays intelligible."
        checked={atmosphere.ducking}
        onChange={(ducking) => patch({ ducking })}
        icon={Droplets}
        accent="emerald"
      />

      {atmosphere.ducking && (
        <EffectSlider
          label="Ducking amount"
          value={atmosphere.duckAmount}
          onChange={(duckAmount) => patch({ duckAmount })}
          accent="emerald"
          unit="%"
        />
      )}

      <div className="grid gap-3 sm:grid-cols-2 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
        <Meter
          label="Reverb return"
          value={live ? Math.max(0, Math.min(1, (live.wetDb + 60) / 60)) : 0}
          accent="sky"
          caption={live ? `${live.wetDb.toFixed(1)} dB` : '—'}
        />
        <Meter
          label="Duck gain reduction"
          value={live ? Math.min(1, live.duckDb / 24) : 0}
          accent="emerald"
          caption={live ? `−${live.duckDb.toFixed(1)} dB` : '—'}
        />
      </div>

      <div className="flex items-center gap-2 text-[11px] text-slate-500">
        <Waves className="w-3.5 h-3.5" />
        Impulse responses are regenerated only when size, decay, type or mode change; every gain and
        mix change is smoothed.
      </div>
    </div>
  );
};
