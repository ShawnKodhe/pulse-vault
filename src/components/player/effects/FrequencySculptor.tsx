import React, { useRef, useState } from 'react';
import { Activity, AudioLines, MoveHorizontal } from 'lucide-react';
import { usePlayerStore } from '../../../store/playerStore';
import {
  FREQUENCY_PRESETS,
  GRAPHIC_BAND_FREQUENCIES,
  isFrequencyProcessing,
  frequencyPresetName,
} from '../../../audio/effectsDsp';
import type { FrequencyMode, FrequencyPresetId, FrequencySettings } from '../../../types/effects';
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

const GRAPH_WIDTH = 560;
const GRAPH_HEIGHT = 180;
const PAD_X = 26;
const CENTER_Y = GRAPH_HEIGHT / 2;
const GAIN_SCALE = 4; // 18 dB spans 72 px
const MAX_GAIN = 18;

const bandX = (index: number) =>
  PAD_X + (index / (GRAPHIC_BAND_FREQUENCIES.length - 1)) * (GRAPH_WIDTH - PAD_X * 2);
const gainY = (gain: number) => CENTER_Y - Math.max(-MAX_GAIN, Math.min(MAX_GAIN, gain)) * GAIN_SCALE;

const PRESET_OPTIONS = FREQUENCY_PRESETS.map((preset) => ({
  id: preset.id,
  name: preset.name,
  description: preset.description,
}));

const MODE_OPTIONS: Array<{ id: FrequencyMode; label: string }> = [
  { id: 'graphic', label: 'Graphic' },
  { id: 'parametric', label: 'Parametric' },
  { id: 'dynamic', label: 'Dynamic' },
];

const FREQ_LABELS = ['60', '150', '400', '1k', '2.4k', '6k', '12k'];

const pointsFor = (bands: number[]) =>
  GRAPHIC_BAND_FREQUENCIES.map((_, index) => `${bandX(index)},${gainY(bands[index] ?? 0)}`).join(' ');

const areaFor = (bands: number[]) =>
  `${PAD_X},${CENTER_Y} ${pointsFor(bands)} ${GRAPH_WIDTH - PAD_X},${CENTER_Y}`;

export const FrequencySculptor: React.FC = () => {
  const { effects, setEffect, setFrequencyPreset, resetFrequency } = usePlayerStore();
  const frequency = effects.frequency;
  const snapshots = useEffectsSnapshots();
  const live = snapshots?.frequency;
  const processing = isFrequencyProcessing(frequency);
  const [overlay, setOverlay] = useState<'off' | 'A' | 'B'>('off');

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragIndex = useRef<number | null>(null);

  const patch = (next: Partial<FrequencySettings>) => setEffect('frequency', next);

  const status = !frequency.enabled
    ? 'Module off'
    : frequency.bypass
      ? 'A/B bypass — hearing the module input'
      : `${frequencyPresetName(frequency.preset)} · ${frequency.mode} · live`;

  const readGain = (clientY: number, rect: DOMRect) => {
    const y = ((clientY - rect.top) / rect.height) * GRAPH_HEIGHT;
    const gain = (CENTER_Y - y) / GAIN_SCALE;
    return Math.round(Math.max(-MAX_GAIN, Math.min(MAX_GAIN, gain)) * 2) / 2;
  };

  const handleMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const index = dragIndex.current;
    if (index === null || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const gain = readGain(event.clientY, rect);
    const next = [...frequency.bands];
    next[index] = gain;
    patch({ bands: next, mode: 'graphic', enabled: true, bypass: false });
  };

  const overlayBands =
    overlay === 'A' ? frequency.compareA : overlay === 'B' ? frequency.compareB : null;

  return (
    <div className="space-y-5">
      <ModuleHeader
        icon={AudioLines}
        title="Frequency Sculptor"
        status={status}
        enabled={frequency.enabled}
        bypass={frequency.bypass}
        accent="cyan"
        processing={processing}
        onToggleEnabled={() => patch({ enabled: !frequency.enabled, bypass: false })}
        onToggleBypass={() => patch({ bypass: !frequency.bypass })}
        onReset={resetFrequency}
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <StatPill label="Lows" value={live ? `${live.lowDb} dB` : '—'} accent="rose" />
        <StatPill label="Mids" value={live ? `${live.midDb} dB` : '—'} accent="amber" />
        <StatPill label="Highs" value={live ? `${live.highDb} dB` : '—'} accent="cyan" />
        <StatPill
          label="Dynamic cut"
          value={live ? `${live.dynamicCutDb.toFixed(1)} dB` : '—'}
          accent={live && live.dynamicCutDb < -0.1 ? 'emerald' : 'cyan'}
        />
      </div>

      <div className="space-y-2">
        <SectionLabel right={<span className="text-[11px] text-slate-500">Curve presets</span>}>
          Presets
        </SectionLabel>
        <PresetChips
          presets={PRESET_OPTIONS}
          active={frequency.preset}
          onSelect={(id) => setFrequencyPreset(id as FrequencyPresetId)}
          accent="cyan"
        />
      </div>

      <div className="space-y-2">
        <Segmented
          options={MODE_OPTIONS}
          value={frequency.mode}
          onChange={(id) => patch({ mode: id as FrequencyMode })}
          accent="cyan"
        />
        <p className="text-[11px] text-slate-500">
          {frequency.mode === 'graphic'
            ? 'Seven interactive peaking bands. Drag any node to shape the curve.'
            : frequency.mode === 'parametric'
              ? 'Low shelf, one fully parametric mid band and a high shelf.'
              : 'Parametric shaping plus a live low-frequency dynamic cut driven by the analyser.'}
        </p>
      </div>

      <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-slate-300">Interactive response</span>
          <span className="text-[10px] font-mono text-slate-500">±18 dB · drag nodes</span>
        </div>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${GRAPH_WIDTH} ${GRAPH_HEIGHT}`}
          preserveAspectRatio="none"
          className="w-full h-44 touch-none select-none"
          onPointerMove={handleMove}
          onPointerUp={() => { dragIndex.current = null; }}
          onPointerCancel={() => { dragIndex.current = null; }}
        >
          <defs>
            <linearGradient id="freqFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgb(34,211,238)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="rgb(34,211,238)" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {[-12, -6, 6, 12].map((gain) => (
            <line
              key={gain}
              x1={PAD_X}
              x2={GRAPH_WIDTH - PAD_X}
              y1={gainY(gain)}
              y2={gainY(gain)}
              stroke="rgba(255,255,255,0.06)"
              strokeWidth="1"
            />
          ))}
          <line
            x1={PAD_X}
            x2={GRAPH_WIDTH - PAD_X}
            y1={CENTER_Y}
            y2={CENTER_Y}
            stroke="rgba(255,255,255,0.18)"
            strokeWidth="1"
          />
          {GRAPHIC_BAND_FREQUENCIES.map((_, index) => (
            <line
              key={`v-${index}`}
              x1={bandX(index)}
              x2={bandX(index)}
              y1={PAD_X}
              y2={GRAPH_HEIGHT - PAD_X}
              stroke="rgba(255,255,255,0.04)"
              strokeWidth="1"
            />
          ))}

          {overlayBands && (
            <polyline
              points={pointsFor(overlayBands)}
              fill="none"
              stroke="rgba(251,191,36,0.65)"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
          )}

          <polygon points={areaFor(frequency.bands)} fill="url(#freqFill)" />
          <polyline
            points={pointsFor(frequency.bands)}
            fill="none"
            stroke="rgb(34,211,238)"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />

          {frequency.bands.map((gain, index) => (
            <g key={`node-${index}`}>
              <circle
                cx={bandX(index)}
                cy={gainY(gain)}
                r={10}
                fill="rgba(34,211,238,0.12)"
                stroke="rgba(34,211,238,0.45)"
                strokeWidth="1.5"
                className="cursor-ns-resize"
                onPointerDown={(event) => {
                  dragIndex.current = index;
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
              />
              <circle cx={bandX(index)} cy={gainY(gain)} r={3.5} fill="rgb(34,211,238)" />
            </g>
          ))}

          {FREQ_LABELS.map((label, index) => (
            <text
              key={label}
              x={bandX(index)}
              y={GRAPH_HEIGHT - 5}
              textAnchor="middle"
              fontSize="10"
              fill="rgba(148,163,184,0.8)"
            >
              {label}
            </text>
          ))}
        </svg>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => patch({ compareA: [...frequency.bands] })}
            className="px-2 py-1 rounded-lg text-[10px] font-medium border border-white/[0.08] bg-white/[0.03] text-slate-300 hover:text-white transition-all"
          >
            Save curve A
          </button>
          <button
            type="button"
            onClick={() => patch({ compareB: [...frequency.bands] })}
            className="px-2 py-1 rounded-lg text-[10px] font-medium border border-white/[0.08] bg-white/[0.03] text-slate-300 hover:text-white transition-all"
          >
            Save curve B
          </button>
          <button
            type="button"
            disabled={!frequency.compareA}
            onClick={() => frequency.compareA && patch({ bands: [...frequency.compareA], mode: 'graphic' })}
            className="px-2 py-1 rounded-lg text-[10px] font-medium border border-white/[0.08] bg-white/[0.03] text-slate-300 hover:text-white transition-all disabled:opacity-35"
          >
            Apply A
          </button>
          <button
            type="button"
            disabled={!frequency.compareB}
            onClick={() => frequency.compareB && patch({ bands: [...frequency.compareB], mode: 'graphic' })}
            className="px-2 py-1 rounded-lg text-[10px] font-medium border border-white/[0.08] bg-white/[0.03] text-slate-300 hover:text-white transition-all disabled:opacity-35"
          >
            Apply B
          </button>
          <div className="flex items-center gap-1 ml-auto">
            <span className="text-[10px] text-slate-500">Overlay</span>
            <Segmented
              options={[
                { id: 'off', label: 'Off' },
                { id: 'A', label: 'A' },
                { id: 'B', label: 'B' },
              ]}
              value={overlay}
              onChange={(id) => setOverlay(id as 'off' | 'A' | 'B')}
              accent="amber"
              className="!p-0.5"
            />
          </div>
        </div>
        <p className="text-[11px] text-slate-500">
          Drag the seven nodes to set the graphic curve. Saved A/B curves stay with your preset and
          appear as a dashed overlay for comparison.
        </p>
      </div>

      {frequency.mode !== 'graphic' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <EffectSlider
            label="Low shelf"
            value={frequency.lowShelf}
            min={-18}
            max={18}
            step={0.5}
            onChange={(lowShelf) => patch({ lowShelf })}
            accent="cyan"
            unit=" dB"
          />
          <EffectSlider
            label="High shelf"
            value={frequency.highShelf}
            min={-18}
            max={18}
            step={0.5}
            onChange={(highShelf) => patch({ highShelf })}
            accent="cyan"
            unit=" dB"
          />
          <EffectSlider
            label="Mid frequency"
            value={frequency.midFreq}
            min={120}
            max={12000}
            step={10}
            onChange={(midFreq) => patch({ midFreq })}
            accent="cyan"
            format={(value) => `${value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value} Hz`}
          />
          <EffectSlider
            label="Mid gain"
            value={frequency.midGain}
            min={-18}
            max={18}
            step={0.5}
            onChange={(midGain) => patch({ midGain })}
            accent="cyan"
            unit=" dB"
          />
          <EffectSlider
            label="Mid Q"
            value={frequency.midQ}
            min={0.1}
            max={12}
            step={0.1}
            onChange={(midQ) => patch({ midQ })}
            accent="cyan"
            format={(value) => value.toFixed(1)}
          />
          <EffectSlider
            label="Output trim"
            value={frequency.output}
            min={-18}
            max={9}
            step={0.5}
            onChange={(output) => patch({ output })}
            accent="cyan"
            unit=" dB"
          />
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <EffectSlider
          label="High-pass"
          value={frequency.highPass}
          min={20}
          max={1000}
          step={1}
          onChange={(highPass) => patch({ highPass })}
          accent="cyan"
          format={(value) => `${value} Hz`}
          hint="20 Hz is effectively transparent; raise it to remove rumble."
        />
        <EffectSlider
          label="Low-pass"
          value={frequency.lowPass}
          min={2000}
          max={20000}
          step={50}
          onChange={(lowPass) => patch({ lowPass })}
          accent="cyan"
          format={(value) => `${value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value} Hz`}
          hint="20 kHz keeps the top open; lower it for a darker, band-limited tone."
        />
      </div>

      <EffectToggle
        label="Dynamic low control"
        description="Uses the live analyser to cut the low band when it gets louder than the threshold."
        checked={frequency.dynamic}
        onChange={(dynamic) => patch({ dynamic, mode: dynamic ? 'dynamic' : frequency.mode })}
        icon={Activity}
        accent="cyan"
      />

      {frequency.dynamic && (
        <div className="grid gap-4 sm:grid-cols-2">
          <EffectSlider
            label="Maximum cut"
            value={frequency.dynamicAmount}
            min={0}
            max={24}
            step={1}
            onChange={(dynamicAmount) => patch({ dynamicAmount })}
            accent="emerald"
            unit=" dB"
          />
          <EffectSlider
            label="Threshold"
            value={frequency.dynamicThreshold}
            min={-60}
            max={0}
            step={1}
            onChange={(dynamicThreshold) => patch({ dynamicThreshold })}
            accent="emerald"
            unit=" dB"
          />
        </div>
      )}

      <div className="flex items-center gap-2 text-[11px] text-slate-500">
        <MoveHorizontal className="w-3.5 h-3.5" />
        Only the selected control bank is audible. Switching modes is smoothed, so the sound never
        jumps.
      </div>
    </div>
  );
};
