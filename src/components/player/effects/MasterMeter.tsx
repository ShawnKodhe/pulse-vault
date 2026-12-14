import React from 'react';
import { Gauge, Power, ShieldCheck, TriangleAlert } from 'lucide-react';
import { usePlayerStore } from '../../../store/playerStore';
import { cn } from '../../../utils/helpers';
import { useEffectsSnapshots } from './useEngineSnapshots';

/**
 * Compact and expanded master output readouts.
 *
 * Both variants read the same post-master analyser snapshot, so the mini
 * player LED strip and the full meter can never disagree. Rendering is purely
 * visual: no audio nodes are created here.
 */

const SEGMENTS = 14;

const levelToSegments = (peakDb: number) =>
  Math.max(0, Math.min(SEGMENTS, Math.round(((peakDb + 60) / 60) * SEGMENTS)));

const segmentTone = (index: number, clipping: boolean) => {
  if (clipping && index >= SEGMENTS - 2) return 'bg-rose-400';
  if (index >= SEGMENTS - 2) return 'bg-rose-400/80';
  if (index >= SEGMENTS - 5) return 'bg-amber-300/80';
  return 'bg-emerald-400/80';
};

export const MasterMeter: React.FC<{ variant?: 'strip' | 'panel'; className?: string }> = ({
  variant = 'strip',
  className,
}) => {
  const snapshots = useEffectsSnapshots(120);
  const master = snapshots?.master;
  const bypassed = usePlayerStore((state) => state.effects.master.globalBypass);
  const toggleGlobalBypass = usePlayerStore((state) => state.toggleGlobalBypass);

  const peak = master?.peakDb ?? -60;
  const lit = levelToSegments(peak);
  const clipping = master?.clipping ?? false;
  const ceiling = usePlayerStore((state) => state.effects.master.ceiling);

  if (variant === 'strip') {
    return (
      <div
        className={cn('flex items-center gap-1.5', className)}
        title={
          master
            ? `Master peak ${peak.toFixed(1)} dBFS · RMS ${master.rmsDb.toFixed(1)} dBFS`
            : 'Master meter starts with playback'
        }
      >
        <span className="text-[9px] font-mono tracking-wider text-slate-500">MASTER</span>
        <div className="flex items-end gap-[2px] h-4">
          {Array.from({ length: SEGMENTS }).map((_, index) => (
            <span
              key={index}
              className={cn(
                'w-[3px] rounded-sm transition-colors duration-75',
                index < lit ? segmentTone(index, clipping) : 'bg-white/[0.08]',
              )}
              style={{ height: `${6 + index * 0.6}px` }}
            />
          ))}
        </div>
        {clipping ? (
          <TriangleAlert className="w-3 h-3 text-rose-300" aria-label="Clipping detected" />
        ) : (
          <ShieldCheck
            className={cn('w-3 h-3', bypassed ? 'text-amber-300/70' : 'text-emerald-300/70')}
          />
        )}
      </div>
    );
  }

  return (
    <div className={cn('rounded-xl border border-white/[0.06] bg-white/[0.025] p-3 space-y-2', className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
          <Gauge className="w-3.5 h-3.5 text-cyan-300" />
          Master output
        </span>
        <button
          type="button"
          onClick={toggleGlobalBypass}
          className={cn(
            'inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-medium border transition-all',
            bypassed
              ? 'bg-amber-500/15 border-amber-400/35 text-amber-200'
              : 'bg-white/[0.03] border-white/[0.06] text-slate-400 hover:text-white',
          )}
          title="Crossfade the whole Sonic Balance chain out of the signal path"
        >
          <Power className="w-3 h-3" />
          {bypassed ? 'Bypassed' : 'Chain on'}
        </button>
      </div>

      <div className="flex items-end gap-[2px] h-8">
        {Array.from({ length: SEGMENTS }).map((_, index) => (
          <span
            key={index}
            className={cn(
              'flex-1 rounded-sm transition-colors duration-75',
              index < lit ? segmentTone(index, clipping) : 'bg-white/[0.06]',
            )}
            style={{ height: `${30 + index * 2}%` }}
          />
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2 text-[10px] font-mono text-slate-400">
        <span className="flex flex-col">
          <span className="text-slate-500">Peak</span>
          <span className={cn('tabular-nums', clipping ? 'text-rose-300' : 'text-emerald-300')}>
            {master ? `${peak.toFixed(1)} dB` : '—'}
          </span>
        </span>
        <span className="flex flex-col">
          <span className="text-slate-500">RMS</span>
          <span className="tabular-nums text-cyan-300">
            {master ? `${master.rmsDb.toFixed(1)} dB` : '—'}
          </span>
        </span>
        <span className="flex flex-col">
          <span className="text-slate-500">Ceiling</span>
          <span className="tabular-nums text-slate-300">{ceiling.toFixed(1)} dB</span>
        </span>
      </div>

      {clipping && (
        <p className="flex items-center gap-1.5 text-[10px] text-rose-300">
          <TriangleAlert className="w-3 h-3" />
          Peaks hit full scale. Trim the chain or lower the ceiling.
        </p>
      )}
      {bypassed && (
        <p className="text-[10px] text-amber-300/80">
          Global bypass is listening to the untouched source.
        </p>
      )}
    </div>
  );
};
