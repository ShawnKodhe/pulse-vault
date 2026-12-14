import React from 'react';
import { Gauge, ShieldCheck, TriangleAlert } from 'lucide-react';
import { usePlayerStore } from '../../../store/playerStore';
import {
  EffectSlider,
  EffectToggle,
  Meter,
  SectionLabel,
  StatPill,
} from './EffectUi';
import { useEffectsSnapshots } from './useEngineSnapshots';

/**
 * Master output stage: trim, optional auto gain, limiter and a hard safety
 * shaper. This is also where the global bypass lives, so the same stage owns
 * both the final level and the escape hatch to the untouched source.
 */
export const MasterOutput: React.FC = () => {
  const { effects, setMaster, resetMaster } = usePlayerStore();
  const master = effects.master;
  const snapshots = useEffectsSnapshots(140);
  const live = snapshots?.master;

  return (
    <div className="space-y-4">
      <SectionLabel
        right={
          <span className="text-[11px] text-slate-500">Final stage before the speakers</span>
        }
      >
        Master output
      </SectionLabel>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <StatPill
          label="Peak"
          value={live ? `${live.peakDb.toFixed(1)} dB` : '—'}
          accent={live && live.peakDb > -1 ? 'rose' : 'emerald'}
        />
        <StatPill label="RMS" value={live ? `${live.rmsDb.toFixed(1)} dB` : '—'} accent="cyan" />
        <StatPill
          label="Gain trim"
          value={live ? `${live.gainReductionDb.toFixed(1)} dB` : '—'}
          accent="amber"
        />
        <StatPill
          label="Clip"
          value={live?.clipping ? 'Detected' : 'Clear'}
          accent={live?.clipping ? 'rose' : 'emerald'}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
        <Meter
          label="Peak"
          value={live ? Math.max(0, Math.min(1, (live.peakDb + 60) / 60)) : 0}
          accent={live && live.peakDb > -1 ? 'rose' : 'emerald'}
          caption={live ? `${live.peakDb.toFixed(1)} dB` : '—'}
        />
        <Meter
          label="RMS"
          value={live ? Math.max(0, Math.min(1, (live.rmsDb + 60) / 60)) : 0}
          accent="cyan"
          caption={live ? `${live.rmsDb.toFixed(1)} dB` : '—'}
        />
        <Meter
          label="Auto-gain reduction"
          value={live ? Math.min(1, Math.abs(live.gainReductionDb) / 12) : 0}
          accent="amber"
          caption={live ? `${live.gainReductionDb.toFixed(1)} dB` : '—'}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <EffectSlider
          label="Output trim"
          value={master.output}
          min={-24}
          max={12}
          step={0.5}
          onChange={(output) => setMaster({ output })}
          accent="cyan"
          unit=" dB"
        />
        <EffectSlider
          label="Limiter ceiling"
          value={master.ceiling}
          min={-6}
          max={0}
          step={0.1}
          onChange={(ceiling) => setMaster({ ceiling })}
          accent="emerald"
          format={(value) => `${value.toFixed(1)} dBFS`}
        />
        <EffectSlider
          label="Auto-gain target"
          value={master.targetPeak}
          min={-12}
          max={0}
          step={0.5}
          onChange={(targetPeak) => setMaster({ targetPeak })}
          accent="amber"
          format={(value) => `${value.toFixed(1)} dBFS`}
        />
        <div className="flex flex-col justify-center gap-2">
          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            {live?.clipping ? (
              <TriangleAlert className="w-3.5 h-3.5 text-rose-300" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
            )}
            {live?.clipping
              ? 'Peaks reached full scale. Lower the trim or ceiling.'
              : 'Output is protected by the limiter and safety shaper.'}
          </div>
          <button
            type="button"
            onClick={resetMaster}
            className="self-start px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-white/[0.08] bg-white/[0.03] text-slate-300 hover:text-white transition-all"
          >
            Reset master stage
          </button>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <EffectToggle
          label="Peak limiter"
          description="A fast limiter catches transients before the safety shaper."
          checked={master.limiter}
          onChange={(limiter) => setMaster({ limiter })}
          icon={ShieldCheck}
          accent="emerald"
        />
        <EffectToggle
          label="Auto gain"
          description="Slowly trims the output when peaks approach the target. It recovers gently."
          checked={master.autoGain}
          onChange={(autoGain) => setMaster({ autoGain })}
          icon={Gauge}
          accent="amber"
        />
      </div>
    </div>
  );
};
