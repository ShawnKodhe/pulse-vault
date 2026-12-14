import React from 'react';
import { Timer, Repeat2, Waves } from 'lucide-react';
import { usePlayerStore } from '../../../store/playerStore';
import {
  ECHO_PRESETS,
  echoDelaySeconds,
  echoPresetName,
  isEchoProcessing,
} from '../../../audio/effectsDsp';
import type {
  EchoDivision,
  EchoMode,
  EchoPresetId,
  EchoSettings,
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

const PRESET_OPTIONS = ECHO_PRESETS.map((preset) => ({
  id: preset.id,
  name: preset.name,
  description: preset.description,
}));

const MODE_OPTIONS: Array<{ id: EchoMode; label: string }> = [
  { id: 'stereo', label: 'Stereo' },
  { id: 'ping-pong', label: 'Ping-Pong' },
  { id: 'multitap', label: 'Multitap' },
  { id: 'doubler', label: 'Doubler' },
];

const DIVISIONS: EchoDivision[] = [
  '1/1',
  '1/2',
  '1/4',
  '1/8',
  '1/16',
  '1/4D',
  '1/8D',
  '1/4T',
  '1/8T',
];

export const EchoChamber: React.FC = () => {
  const { effects, setEffect, setEchoPreset, resetEcho } = usePlayerStore();
  const echo = effects.echo;
  const snapshots = useEffectsSnapshots();
  const live = snapshots?.echo;
  const processing = isEchoProcessing(echo);

  const patch = (next: Partial<EchoSettings>) => setEffect('echo', next);

  const status = !echo.enabled
    ? 'Module off'
    : echo.bypass
      ? 'A/B bypass — hearing the module input'
      : `${echoPresetName(echo.preset)} · ${echo.mode} · live`;

  const delayMs = Math.round(echoDelaySeconds(echo) * 1000);

  return (
    <div className="space-y-5">
      <ModuleHeader
        icon={Timer}
        title="Echo Chamber"
        status={status}
        enabled={echo.enabled}
        bypass={echo.bypass}
        accent="emerald"
        processing={processing}
        onToggleEnabled={() => patch({ enabled: !echo.enabled, bypass: false })}
        onToggleBypass={() => patch({ bypass: !echo.bypass })}
        onReset={resetEcho}
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <StatPill label="Delay" value={`${delayMs} ms`} accent="emerald" />
        <StatPill label="Feedback" value={`${echo.feedback}%`} accent="emerald" />
        <StatPill label="Wet" value={live ? `${live.wetDb.toFixed(1)} dB` : '—'} accent="cyan" />
        <StatPill
          label="Loop safety"
          value={echo.feedback >= 90 ? 'Limited' : 'Stable'}
          accent={echo.feedback >= 90 ? 'amber' : 'emerald'}
        />
      </div>

      <div className="space-y-2">
        <SectionLabel right={<span className="text-[11px] text-slate-500">Delay characters</span>}>
          Presets
        </SectionLabel>
        <PresetChips
          presets={PRESET_OPTIONS}
          active={echo.preset}
          onSelect={(id) => setEchoPreset(id as EchoPresetId)}
          accent="emerald"
        />
      </div>

      <div className="space-y-1.5">
        <span className="text-xs font-medium text-slate-300">Delay mode</span>
        <Segmented
          options={MODE_OPTIONS}
          value={echo.mode}
          onChange={(id) => patch({ mode: id as EchoMode })}
          accent="emerald"
        />
        <p className="text-[11px] text-slate-500">
          {echo.mode === 'ping-pong'
            ? 'Repeats alternate left/right for a wide bouncing image.'
            : echo.mode === 'multitap'
              ? 'Adds two shorter taps alongside the main delay for a denser pattern.'
              : echo.mode === 'doubler'
                ? 'A very short double-track for width. Feedback is forced to zero.'
                : 'A standard stereo delay with independent left and right tails.'}
        </p>
      </div>

      <EffectToggle
        label="Tempo sync"
        description="Sync the delay to the manual BPM using musical divisions, including dotted and triplet values."
        checked={echo.sync}
        onChange={(sync) => patch({ sync })}
        icon={Timer}
        accent="emerald"
      />

      {echo.sync ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <EffectSlider
            label="BPM"
            value={echo.bpm}
            min={30}
            max={300}
            onChange={(bpm) => patch({ bpm })}
            accent="emerald"
            format={(value) => `${value} BPM`}
            hint="Tracks do not carry a reliable tempo, so this is intentionally manual."
          />
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-slate-300">Division</span>
            <div className="grid grid-cols-5 gap-1">
              {DIVISIONS.map((division) => (
                <button
                  key={division}
                  type="button"
                  onClick={() => patch({ division })}
                  className={`px-1 py-1.5 rounded-lg text-[10px] font-mono border transition-all ${
                    echo.division === division
                      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                      : 'bg-white/[0.03] border-white/[0.06] text-slate-400 hover:text-white'
                  }`}
                >
                  {division}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500">D = dotted · T = triplet</p>
          </div>
        </div>
      ) : (
        <EffectSlider
          label="Delay time"
          value={echo.timeMs}
          min={5}
          max={2000}
          step={1}
          onChange={(timeMs) => patch({ timeMs })}
          accent="emerald"
          format={(value) => `${value} ms`}
        />
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <EffectSlider
          label="Feedback"
          value={echo.feedback}
          min={0}
          max={95}
          onChange={(feedback) => patch({ feedback })}
          accent="emerald"
          unit="%"
          hint="Capped at 95% and protected by a feedback compressor so the loop cannot run away."
        />
        <EffectSlider
          label="Damping"
          value={echo.damping}
          onChange={(damping) => patch({ damping })}
          accent="emerald"
          unit="%"
          hint="Darkens each repeat, like tape or an analog bucket brigade."
        />
        <EffectSlider
          label="Low cut"
          value={echo.lowCut}
          onChange={(lowCut) => patch({ lowCut })}
          accent="emerald"
          unit="%"
          hint="Removes low-frequency build-up inside the feedback loop."
        />
        <EffectSlider
          label="Stereo width"
          value={echo.width}
          min={0}
          max={200}
          onChange={(width) => patch({ width })}
          accent="emerald"
          unit="%"
        />
        <EffectSlider
          label="Dry / wet"
          value={echo.mix}
          onChange={(mix) => patch({ mix })}
          accent="emerald"
          unit="%"
        />
        <EffectSlider
          label="Output trim"
          value={echo.output}
          min={-18}
          max={9}
          step={0.5}
          onChange={(output) => patch({ output })}
          accent="emerald"
          unit=" dB"
        />
      </div>

      <EffectToggle
        label="Dry ducking"
        description="Reduces the delay level under loud dry passages to keep vocals clear."
        checked={echo.ducking}
        onChange={(ducking) => patch({ ducking })}
        icon={Waves}
        accent="emerald"
      />

      {echo.ducking && (
        <EffectSlider
          label="Ducking amount"
          value={echo.duckAmount}
          onChange={(duckAmount) => patch({ duckAmount })}
          accent="emerald"
          unit="%"
        />
      )}

      <div className="grid gap-3 sm:grid-cols-2 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
        <Meter
          label="Delay return"
          value={live ? Math.max(0, Math.min(1, (live.wetDb + 60) / 60)) : 0}
          accent="emerald"
          caption={live ? `${live.wetDb.toFixed(1)} dB` : '—'}
        />
        <Meter
          label="Feedback load"
          value={echo.feedback / 100}
          accent={echo.feedback >= 90 ? 'amber' : 'emerald'}
          caption={`${live?.feedbackPct ?? echo.feedback}%`}
        />
      </div>

      <div className="flex items-center gap-2 text-[11px] text-slate-500">
        <Repeat2 className="w-3.5 h-3.5" />
        Feedback filtering stays inside the loop; changing delay time, mode or feedback is
        smoothed to avoid clicks.
      </div>
    </div>
  );
};
