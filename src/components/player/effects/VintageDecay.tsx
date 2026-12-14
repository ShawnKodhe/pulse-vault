import React from 'react';
import { Disc3, Radio, Waves } from 'lucide-react';
import { usePlayerStore } from '../../../store/playerStore';
import {
  VINTAGE_PRESETS,
  isVintageProcessing,
  vintagePresetName,
} from '../../../audio/effectsDsp';
import type { VintagePresetId, VintageSettings } from '../../../types/effects';
import {
  EffectSlider,
  EffectToggle,
  ModuleHeader,
  PresetChips,
  SectionLabel,
  StatPill,
} from './EffectUi';
import { useEffectsSnapshots } from './useEngineSnapshots';

const PRESET_OPTIONS = VINTAGE_PRESETS.map((preset) => ({
  id: preset.id,
  name: preset.name,
  description: preset.description,
}));

export const VintageDecay: React.FC = () => {
  const { effects, setEffect, setVintagePreset, resetVintage } = usePlayerStore();
  const vintage = effects.vintage;
  const snapshots = useEffectsSnapshots();
  const live = snapshots?.vintage;
  const processing = isVintageProcessing(vintage);

  const patch = (next: Partial<VintageSettings>) => setEffect('vintage', next);

  const status = !vintage.enabled
    ? 'Module off'
    : vintage.bypass
      ? 'A/B bypass — hearing the module input'
      : `${vintagePresetName(vintage.preset)} · ${vintage.tape ? 'tape' : vintage.vinyl ? 'vinyl' : 'bus'} · live`;

  return (
    <div className="space-y-5">
      <ModuleHeader
        icon={Disc3}
        title="Vintage Decay"
        status={status}
        enabled={vintage.enabled}
        bypass={vintage.bypass}
        accent="amber"
        processing={processing}
        onToggleEnabled={() => patch({ enabled: !vintage.enabled, bypass: false })}
        onToggleBypass={() => patch({ bypass: !vintage.bypass })}
        onReset={resetVintage}
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <StatPill
          label="Wow"
          value={live ? `${live.wowHz.toFixed(2)} Hz` : '—'}
          accent="amber"
        />
        <StatPill
          label="Flutter"
          value={live ? `${live.flutterHz.toFixed(2)} Hz` : '—'}
          accent="amber"
        />
        <StatPill
          label="Noise"
          value={live?.noise ? 'On' : 'Off'}
          accent={live?.noise ? 'rose' : 'emerald'}
        />
        <StatPill label="Mix" value={`${vintage.mix}%`} accent="cyan" />
      </div>

      <div className="space-y-2">
        <SectionLabel right={<span className="text-[11px] text-slate-500">Tape & vinyl profiles</span>}>
          Presets
        </SectionLabel>
        <PresetChips
          presets={PRESET_OPTIONS}
          active={vintage.preset}
          onSelect={(id) => setVintagePreset(id as VintagePresetId)}
          accent="amber"
        />
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <EffectToggle
          label="Tape path"
          description="Saturation, wow/flutter and a softened top end. Combine with the vinyl path."
          checked={vintage.tape}
          onChange={(tape) => patch({ tape })}
          icon={Radio}
          accent="amber"
        />
        <EffectToggle
          label="Vinyl path"
          description="Band-limited vinyl tone with optional surface noise and crackle."
          checked={vintage.vinyl}
          onChange={(vinyl) => patch({ vinyl })}
          icon={Disc3}
          accent="amber"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <EffectSlider
          label="Drive"
          value={vintage.drive}
          onChange={(drive) => patch({ drive })}
          accent="amber"
          unit="%"
          hint="Tape saturation amount. Runs through a 4x oversampled shaper."
        />
        <EffectSlider
          label="Wow"
          value={vintage.wow}
          onChange={(wow) => patch({ wow })}
          accent="amber"
          unit="%"
          hint="Slow pitch drift from an uneven tape transport."
        />
        <EffectSlider
          label="Flutter"
          value={vintage.flutter}
          onChange={(flutter) => patch({ flutter })}
          accent="amber"
          unit="%"
          hint="Faster, finer pitch instability."
        />
        <EffectSlider
          label="Compression"
          value={vintage.compression}
          onChange={(compression) => patch({ compression })}
          accent="amber"
          unit="%"
          hint="Gentle bus compression to glue the signal."
        />
        <EffectSlider
          label="Bandwidth limit"
          value={vintage.bandwidth}
          onChange={(bandwidth) => patch({ bandwidth })}
          accent="amber"
          unit="%"
          hint="Narrows the top end for an older recording."
        />
        <EffectSlider
          label="Softening"
          value={vintage.softening}
          onChange={(softening) => patch({ softening })}
          accent="amber"
          unit="%"
          hint="High-shelf roll-off that removes digital edge."
        />
      </div>

      <EffectToggle
        label="Allow noise"
        description="Master switch for hiss and crackle. Off by default and always opt-in."
        checked={vintage.noise}
        onChange={(noise) => patch({ noise })}
        icon={Waves}
        accent="rose"
      />

      {vintage.noise && (
        <div className="grid gap-4 sm:grid-cols-2">
          <EffectSlider
            label="Hiss"
            value={vintage.hiss}
            onChange={(hiss) => patch({ hiss })}
            accent="rose"
            unit="%"
            hint="Filtered high-frequency tape hiss."
          />
          <EffectSlider
            label="Crackle"
            value={vintage.crackle}
            onChange={(crackle) => patch({ crackle })}
            accent="rose"
            unit="%"
            hint="Random surface pops and dust."
          />
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <EffectSlider
          label="Dry / wet"
          value={vintage.mix}
          onChange={(mix) => patch({ mix })}
          accent="amber"
          unit="%"
        />
        <EffectSlider
          label="Output trim"
          value={vintage.output}
          min={-18}
          max={9}
          step={0.5}
          onChange={(output) => patch({ output })}
          accent="amber"
          unit=" dB"
        />
      </div>

      <p className="text-[11px] text-slate-500 leading-snug">
        Tape and vinyl can be combined. Noise only appears when the master noise switch is on and a
        hiss or crackle amount is above zero.
      </p>
    </div>
  );
};
