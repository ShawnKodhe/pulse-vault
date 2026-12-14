import React from 'react';
import { Activity, MoveHorizontal, Waves } from 'lucide-react';
import { usePlayerStore } from '../../../store/playerStore';
import {
  MOTION_PRESETS,
  isMotionProcessing,
  motionPresetName,
  motionRateHz,
} from '../../../audio/effectsDsp';
import type {
  LfoWaveform,
  MotionDivision,
  MotionPresetId,
  MotionSettings,
} from '../../../types/effects';
import {
  EffectSlider,
  EffectToggle,
  ModuleHeader,
  PresetChips,
  SectionLabel,
  Segmented,
  StatPill,
} from './EffectUi';
import { useEffectsSnapshots } from './useEngineSnapshots';

const PRESET_OPTIONS = MOTION_PRESETS.map((preset) => ({
  id: preset.id,
  name: preset.name,
  description: preset.description,
}));

const WAVEFORMS: Array<{ id: LfoWaveform; label: string }> = [
  { id: 'sine', label: 'Sine' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'square', label: 'Square' },
  { id: 'sawtooth', label: 'Saw' },
  { id: 'random', label: 'Random' },
];

const DIVISIONS: MotionDivision[] = ['1/1', '1/2', '1/4', '1/8', '1/16', '1/4D', '1/8T'];

export const MotionEngine: React.FC = () => {
  const { effects, setEffect, setMotionPreset, resetMotion } = usePlayerStore();
  const motion = effects.motion;
  const snapshots = useEffectsSnapshots();
  const live = snapshots?.motion;
  const processing = isMotionProcessing(motion);

  const patch = (next: Partial<MotionSettings>) => setEffect('motion', next);

  const status = !motion.enabled
    ? 'Module off'
    : motion.bypass
      ? 'A/B bypass — hearing the module input'
      : `${motionPresetName(motion.preset)} · ${live?.waveform ?? motion.waveform} · live`;

  const rate = motionRateHz(motion);

  return (
    <div className="space-y-5">
      <ModuleHeader
        icon={Activity}
        title="Motion Engine"
        status={status}
        enabled={motion.enabled}
        bypass={motion.bypass}
        accent="fuchsia"
        processing={processing}
        onToggleEnabled={() => patch({ enabled: !motion.enabled, bypass: false })}
        onToggleBypass={() => patch({ bypass: !motion.bypass })}
        onReset={resetMotion}
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <StatPill label="Rate" value={`${rate.toFixed(2)} Hz`} accent="fuchsia" />
        <StatPill label="Waveform" value={live?.waveform ?? motion.waveform} accent="fuchsia" />
        <StatPill label="Tremolo" value={`${motion.tremolo}%`} accent="cyan" />
        <StatPill label="Auto-pan" value={`${motion.autoPan}%`} accent="cyan" />
      </div>

      <div className="space-y-2">
        <SectionLabel right={<span className="text-[11px] text-slate-500">Modulation shapes</span>}>
          Presets
        </SectionLabel>
        <PresetChips
          presets={PRESET_OPTIONS}
          active={motion.preset}
          onSelect={(id) => setMotionPreset(id as MotionPresetId)}
          accent="fuchsia"
        />
      </div>

      <div className="space-y-1.5">
        <span className="text-xs font-medium text-slate-300">LFO waveform</span>
        <Segmented
          options={WAVEFORMS}
          value={motion.waveform}
          onChange={(id) => patch({ waveform: id as LfoWaveform })}
          accent="fuchsia"
        />
      </div>

      <EffectToggle
        label="Tempo sync"
        description="Locks the LFO cycle to the manual BPM. Without a reliable track tempo this stays manual."
        checked={motion.sync}
        onChange={(sync) => patch({ sync })}
        icon={Waves}
        accent="fuchsia"
      />

      {motion.sync ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <EffectSlider
            label="BPM"
            value={motion.bpm}
            min={30}
            max={300}
            onChange={(bpm) => patch({ bpm })}
            accent="fuchsia"
            format={(value) => `${value} BPM`}
          />
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-slate-300">Cycle division</span>
            <div className="grid grid-cols-4 gap-1">
              {DIVISIONS.map((division) => (
                <button
                  key={division}
                  type="button"
                  onClick={() => patch({ division })}
                  className={`px-1 py-1.5 rounded-lg text-[10px] font-mono border transition-all ${
                    motion.division === division
                      ? 'bg-fuchsia-500/15 border-fuchsia-400/40 text-fuchsia-200'
                      : 'bg-white/[0.03] border-white/[0.06] text-slate-400 hover:text-white'
                  }`}
                >
                  {division}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <EffectSlider
          label="Rate"
          value={motion.rate}
          min={0.05}
          max={20}
          step={0.05}
          onChange={(nextRate) => patch({ rate: nextRate })}
          accent="fuchsia"
          format={(value) => `${value.toFixed(2)} Hz`}
        />
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <EffectSlider
          label="Tremolo"
          value={motion.tremolo}
          onChange={(tremolo) => patch({ tremolo })}
          accent="fuchsia"
          unit="%"
          hint="Amplitude movement. The gain never jumps."
        />
        <EffectSlider
          label="Auto-pan"
          value={motion.autoPan}
          onChange={(autoPan) => patch({ autoPan })}
          accent="fuchsia"
          unit="%"
          hint="Moves the image left and right with the same LFO."
        />
        <EffectSlider
          label="Filter modulation"
          value={motion.filterMod}
          onChange={(filterMod) => patch({ filterMod })}
          accent="fuchsia"
          unit="%"
          hint="Sweeps a low-pass filter around the centre frequency."
        />
        <EffectSlider
          label="Master depth"
          value={motion.depth}
          onChange={(depth) => patch({ depth })}
          accent="fuchsia"
          unit="%"
          hint="Scales all three modulation targets together."
        />
        <EffectSlider
          label="Filter centre"
          value={motion.filterFreq}
          min={80}
          max={18000}
          step={10}
          onChange={(filterFreq) => patch({ filterFreq })}
          accent="fuchsia"
          format={(value) => `${value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value} Hz`}
        />
        <EffectSlider
          label="Filter Q"
          value={motion.filterQ}
          min={0.1}
          max={12}
          step={0.1}
          onChange={(filterQ) => patch({ filterQ })}
          accent="fuchsia"
          format={(value) => value.toFixed(1)}
        />
        <EffectSlider
          label="Dry / wet"
          value={motion.mix}
          onChange={(mix) => patch({ mix })}
          accent="fuchsia"
          unit="%"
        />
        <EffectSlider
          label="Output trim"
          value={motion.output}
          min={-18}
          max={9}
          step={0.5}
          onChange={(output) => patch({ output })}
          accent="fuchsia"
          unit=" dB"
        />
      </div>

      <div className="flex items-center gap-2 text-[11px] text-slate-500">
        <MoveHorizontal className="w-3.5 h-3.5" />
        Sine, triangle, square, saw and a sampled random source are always available; switching
        waves crossfades instead of switching abruptly.
      </div>
    </div>
  );
};
