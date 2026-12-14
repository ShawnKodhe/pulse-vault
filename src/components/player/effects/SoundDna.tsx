import React from 'react';
import { Brain, Check, Dna, FlaskConical, Info, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import { usePlayerStore } from '../../../store/playerStore';
import { defaultDnaSnapshot } from '../../../audio/effectsDsp';
import { dnaConfidence } from '../../../audio/soundDna';
import type { DnaRecommendation } from '../../../types/effects';
import { Meter, SectionLabel, StatPill } from './EffectUi';
import { useEffectsSnapshots } from './useEngineSnapshots';

export const SoundDna: React.FC = () => {
  const { effects, applyModulePatch, setMaster } = usePlayerStore();
  const snapshots = useEffectsSnapshots(220);
  const dna = snapshots?.dna ?? defaultDnaSnapshot();
  const real = dna.real;
  const inferred = dna.inferred;
  const confidence = dnaConfidence(dna);

  const apply = (recommendation: DnaRecommendation) => {
    if (recommendation.module === 'master') {
      const { output, limiter, ceiling, autoGain, targetPeak } = recommendation.patch as {
        output?: number;
        limiter?: boolean;
        ceiling?: number;
        autoGain?: boolean;
        targetPeak?: number;
      };
      setMaster({
        ...(typeof output === 'number' ? { output } : {}),
        ...(typeof limiter === 'boolean' ? { limiter } : {}),
        ...(typeof ceiling === 'number' ? { ceiling } : {}),
        ...(typeof autoGain === 'boolean' ? { autoGain } : {}),
        ...(typeof targetPeak === 'number' ? { targetPeak } : {}),
      });
    } else {
      applyModulePatch(recommendation.module, recommendation.patch);
    }
    toast.success(`Applied “${recommendation.label}”`);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center border bg-emerald-500/15 border-emerald-400/30 text-emerald-300 flex-shrink-0">
            <Dna className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white">Sound DNA</p>
            <p className="text-[11px] text-slate-500 truncate">
              {dna.source === 'live'
                ? `Measured live · ${Math.round(confidence * 100)}% confidence`
                : 'Waiting for playback — measurements begin automatically'}
            </p>
          </div>
        </div>
        <span className="text-[10px] font-mono px-2 py-1 rounded-lg border border-white/[0.08] text-slate-400">
          {dna.source === 'live' ? 'LIVE ANALYSIS' : 'IDLE'}
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* MEASURED --------------------------------------------------------- */}
        <div className="rounded-2xl border border-emerald-400/20 bg-emerald-500/[0.04] p-4 space-y-3">
          <div className="flex items-center gap-2 text-emerald-200">
            <FlaskConical className="w-4 h-4" />
            <span className="text-xs font-semibold uppercase tracking-wider">Measured</span>
            <span className="ml-auto text-[10px] font-mono text-emerald-300/60">
              analyser data only
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <StatPill label="Peak" value={`${real.peakDb.toFixed(1)} dBFS`} accent="emerald" />
            <StatPill label="RMS" value={`${real.rmsDb.toFixed(1)} dBFS`} accent="emerald" />
            <StatPill label="Crest" value={`${real.crestDb.toFixed(1)} dB`} accent="cyan" />
            <StatPill
              label="Dynamic range"
              value={`${real.dynamicRangeDb.toFixed(1)} dB`}
              accent="cyan"
            />
          </div>

          <div className="space-y-2">
            <Meter
              label="Low energy"
              value={real.lowPct / 100}
              accent="rose"
              caption={`${real.lowPct}%`}
            />
            <Meter
              label="Mid energy"
              value={real.midPct / 100}
              accent="amber"
              caption={`${real.midPct}%`}
            />
            <Meter
              label="High energy"
              value={real.highPct / 100}
              accent="cyan"
              caption={`${real.highPct}%`}
            />
          </div>

          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400">Stereo correlation</span>
            <span className="font-mono text-emerald-300">{real.stereoCorrelation.toFixed(3)}</span>
          </div>
          <p className="text-[10px] text-slate-500 leading-snug">
            Captured {dna.capturedAt ? new Date(dna.capturedAt).toLocaleTimeString() : '—'}. These
            values come straight from the post-master analyser and are never inferred.
          </p>
        </div>

        {/* INFERRED --------------------------------------------------------- */}
        <div className="rounded-2xl border border-amber-400/20 bg-amber-500/[0.04] p-4 space-y-3">
          <div className="flex items-center gap-2 text-amber-200">
            <Brain className="w-4 h-4" />
            <span className="text-xs font-semibold uppercase tracking-wider">Interpreted</span>
            <span className="ml-auto text-[10px] font-mono text-amber-300/60">
              heuristic reading
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2">
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Character</p>
              <p className="text-sm text-amber-200">{inferred.character}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2">
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Likely genre</p>
                <p className="text-sm text-amber-200">{inferred.genre}</p>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2">
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Energy</p>
                <p className="text-sm text-amber-200">{inferred.energy}</p>
              </div>
            </div>
          </div>

          <ul className="space-y-1.5">
            {inferred.notes.map((note) => (
              <li key={note} className="flex items-start gap-2 text-[11px] text-slate-400">
                <Info className="w-3.5 h-3.5 text-amber-300/70 mt-0.5 flex-shrink-0" />
                <span className="leading-snug">{note}</span>
              </li>
            ))}
          </ul>
          <p className="text-[10px] text-slate-500 leading-snug">
            Interpretation is a guide, not a verdict. Genres are guessed from spectral balance and
            crest factor, so unusual material can be misread.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <SectionLabel
          right={<span className="text-[11px] text-slate-500">Never applied automatically</span>}
        >
          Suggested moves
        </SectionLabel>
        {dna.recommendations.length === 0 ? (
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-4 text-center text-[11px] text-slate-500">
            {dna.source === 'live'
              ? 'No corrective moves suggested. The measured balance looks healthy.'
              : 'Suggestions appear after a few seconds of playback.'}
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {dna.recommendations.map((recommendation) => (
              <div
                key={recommendation.id}
                className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-medium text-white">{recommendation.label}</p>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-slate-400">
                    {recommendation.module}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">{recommendation.reason}</p>
                <button
                  type="button"
                  onClick={() => apply(recommendation)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-emerald-400/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20 transition-all"
                >
                  <Check className="w-3.5 h-3.5" />
                  Apply with consent
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 text-[11px] text-slate-500">
        <Sparkles className="w-3.5 h-3.5" />
        Effective chain: {effects.master.globalBypass ? 'global bypass engaged' : 'live processors active'}.
        Recommendations only change the module they name and can always be reset.
      </div>
    </div>
  );
};
