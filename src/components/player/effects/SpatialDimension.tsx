import React from 'react';
import { Boxes, CircleDot, GitCompare } from 'lucide-react';
import { usePlayerStore } from '../../../store/playerStore';
import { SPATIAL_PRESETS, isSpatialProcessing, spatialPresetName } from '../../../audio/effectsDsp';
import type { SpatialPresetId, SpatialSettings } from '../../../types/effects';
import {
  EffectSlider,
  EffectToggle,
  Meter,
  ModuleHeader,
  PresetChips,
  SectionLabel,
  StatPill,
} from './EffectUi';
import { useEffectsSnapshots } from './useEngineSnapshots';

const PRESET_OPTIONS = SPATIAL_PRESETS.map((preset) => ({
  id: preset.id,
  name: preset.name,
  description: preset.description,
}));

export const SpatialDimension: React.FC = () => {
  const { effects, setEffect, setSpatialPreset, resetSpatial } = usePlayerStore();
  const spatial = effects.spatial;
  const snapshots = useEffectsSnapshots();
  const live = snapshots?.spatial;
  const processing = isSpatialProcessing(spatial);

  const patch = (next: Partial<SpatialSettings>) => setEffect('spatial', next);

  const status = !spatial.enabled
    ? 'Module off'
    : spatial.bypass
      ? 'A/B bypass — hearing the module input'
      : `${spatialPresetName(spatial.preset)} · live`;

  const correlation = live?.correlation ?? 0;
  const monoCompatible = live?.monoCompatible ?? true;

  return (
    <div className="space-y-5">
      <ModuleHeader
        icon={Boxes}
        title="Spatial Dimension"
        status={status}
        enabled={spatial.enabled}
        bypass={spatial.bypass}
        accent="violet"
        processing={processing}
        onToggleEnabled={() => patch({ enabled: !spatial.enabled, bypass: false })}
        onToggleBypass={() => patch({ bypass: !spatial.bypass })}
        onReset={resetSpatial}
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <StatPill
          label="Correlation"
          value={live ? correlation.toFixed(3) : '—'}
          accent={monoCompatible ? 'emerald' : 'rose'}
        />
        <StatPill
          label="Mono"
          value={monoCompatible ? 'Compatible' : 'Check phase'}
          accent={monoCompatible ? 'emerald' : 'rose'}
        />
        <StatPill label="Width" value={`${Math.round(spatial.width)}%`} accent="violet" />
        <StatPill
          label="Peak"
          value={live ? `${live.peakDb.toFixed(1)} dB` : '—'}
          accent={live && live.peakDb > -1 ? 'rose' : 'cyan'}
        />
      </div>

      <div className="space-y-2">
        <SectionLabel
          right={<span className="text-[11px] text-slate-500">Factory spatial profiles</span>}
        >
          Presets
        </SectionLabel>
        <PresetChips
          presets={PRESET_OPTIONS}
          active={spatial.preset}
          onSelect={(id) => setSpatialPreset(id as SpatialPresetId)}
          accent="violet"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <EffectSlider
          label="Side width"
          value={spatial.width}
          min={0}
          max={200}
          onChange={(width) => patch({ width })}
          accent="violet"
          unit="%"
          hint="0 collapses the sides, 100 is untouched, above 100 opens the image."
        />
        <EffectSlider
          label="Centre"
          value={spatial.centre}
          min={0}
          max={200}
          onChange={(centre) => patch({ centre })}
          accent="violet"
          unit="%"
          hint="Controls the mono/centre component independently of the sides."
        />
        <EffectSlider
          label="Depth"
          value={spatial.depth}
          onChange={(depth) => patch({ depth })}
          accent="violet"
          unit="%"
          hint="Short, phase-coherent side reflection for front-to-back depth."
        />
        <EffectSlider
          label="Balance"
          value={spatial.balance}
          min={-100}
          max={100}
          onChange={(balance) => patch({ balance })}
          accent="violet"
          format={(value) => (value === 0 ? 'Centre' : `${value > 0 ? 'R' : 'L'} ${Math.abs(value)}%`)}
          hint="Output balance. Centre is 0."
        />
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <EffectToggle
          label="Mono fold"
          description="Sums the output so you can audition mono compatibility instantly."
          checked={spatial.mono}
          onChange={(mono) => patch({ mono })}
          icon={CircleDot}
          accent="violet"
        />
        <EffectToggle
          label="Invert side polarity"
          description="Flips the side component to expose phase-cancellation problems."
          checked={spatial.invertSide}
          onChange={(invertSide) => patch({ invertSide })}
          icon={GitCompare}
          accent="violet"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <EffectSlider
          label="Output trim"
          value={spatial.output}
          min={-18}
          max={9}
          step={0.5}
          onChange={(output) => patch({ output })}
          accent="violet"
          unit=" dB"
        />
        <div className="space-y-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
          <Meter
            label="Phase correlation"
            value={(correlation + 1) / 2}
            accent={monoCompatible ? 'emerald' : 'rose'}
            caption={correlation.toFixed(3)}
            bipolar
          />
          <Meter
            label="Mono compatibility"
            value={monoCompatible ? 1 : 0.15}
            accent={monoCompatible ? 'emerald' : 'rose'}
            caption={monoCompatible ? 'Safe' : 'Risk'}
          />
        </div>
      </div>
    </div>
  );
};
