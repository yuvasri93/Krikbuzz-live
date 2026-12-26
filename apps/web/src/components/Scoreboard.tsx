'use client';

import { Sparkles, Trophy, WifiOff } from 'lucide-react';
import type { InningsSummary, MatchScorecard } from '@/lib/types';

interface ScoreboardProps {
  scorecard: MatchScorecard | null;
  summaries: InningsSummary[];
  isOfflineCached: boolean;
  loading: boolean;
}

function ballChipStyle(token: string): string {
  if (token === 'W') return 'bg-rose-500 text-white border-rose-400';
  if (token === '6') return 'bg-purple-500/90 text-white border-purple-400';
  if (token === '4') return 'bg-emerald-500 text-pitch-950 border-emerald-400';
  if (token.includes('Wd') || token.includes('Nb')) {
    return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
  }
  if (token === '0') return 'bg-pitch-800 text-slate-400 border-pitch-700';
  return 'bg-sky-500/20 text-sky-200 border-sky-500/40';
}

export function Scoreboard({ scorecard, summaries, isOfflineCached, loading }: ScoreboardProps) {
  if (loading && !scorecard) {
    return (
      <section
        aria-label="Loading scoreboard"
        className="rounded-2xl border border-pitch-700/70 bg-pitch-900/90 p-5 shadow-xl"
      >
        <div className="animate-pulse space-y-4">
          <div className="flex justify-between">
            <div className="h-4 w-48 rounded bg-pitch-800" />
            <div className="h-5 w-16 rounded-full bg-pitch-800" />
          </div>
          <div className="h-12 w-56 rounded bg-pitch-800" />
          <div className="grid grid-cols-2 gap-3">
            <div className="h-16 rounded-xl bg-pitch-800" />
            <div className="h-16 rounded-xl bg-pitch-800" />
          </div>
        </div>
      </section>
    );
  }

  if (!scorecard) {
    return (
      <section className="rounded-2xl border border-pitch-700/70 bg-pitch-900 p-6 text-center text-sm text-slate-400">
        No scorecard data available yet. Waiting for match feed...
      </section>
    );
  }

  const active = scorecard.activeInnings;
  const inn1 = scorecard.innings[0];
  const striker = active.batters.find((b) => b.name === active.currentStriker && !b.isOut) ?? active.batters.find((b) => !b.isOut);
  const nonStriker = active.batters.find((b) => b.name === active.currentNonStriker && b.name !== striker?.name && !b.isOut);
  const bowler = active.bowlers.find((b) => b.name === active.currentBowler) ?? active.bowlers[active.bowlers.length - 1];

  return (
    <section
      aria-label="Live match scoreboard"
      className="space-y-3"
    >
      <div className="overflow-hidden rounded-2xl border border-pitch-700/80 bg-gradient-to-br from-pitch-900 via-pitch-900 to-pitch-850 p-4 shadow-2xl sm:p-5">
        {/* Top Metadata Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-pitch-800 pb-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              {scorecard.title}
            </p>
            <p className="text-xs text-slate-400">{scorecard.venue}</p>
          </div>
          <div className="flex items-center gap-2">
            {isOfflineCached && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                <WifiOff className="h-3 w-3" aria-hidden="true" />
                Offline snapshot
              </span>
            )}
            <span className="rounded-full border border-pitch-700 bg-pitch-800 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-200">
              {scorecard.status === 'live'
                ? `Innings ${scorecard.currentInnings}`
                : scorecard.status === 'innings_break'
                  ? 'Innings Break'
                  : 'Completed'}
            </span>
          </div>
        </div>

        {/* Main Score Display (aria-live for screen reader broadcast updates) */}
        <div
          aria-live="polite"
          aria-atomic="true"
          className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-end"
        >
          <div>
            <div className="flex items-baseline gap-3">
              <span className="text-sm font-bold uppercase tracking-wider text-slate-300">
                {active.battingTeam}
              </span>
              {scorecard.currentInnings === 2 && inn1 && (
                <span className="text-xs text-slate-400">
                  vs {inn1.battingTeam} {inn1.runs}/{inn1.wickets} ({inn1.overs})
                </span>
              )}
            </div>
            <div className="mt-1 flex items-baseline gap-2.5">
              <span className="font-mono text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
                {active.runs}/{active.wickets}
              </span>
              <span className="font-mono text-lg font-medium text-slate-300">
                ({active.overs} / {scorecard.oversLimit})
              </span>
            </div>
            {scorecard.resultText && (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                {scorecard.resultText}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2 sm:justify-end">
            <div className="rounded-xl border border-pitch-700/70 bg-pitch-950/60 px-3 py-2 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">CRR</p>
              <p className="font-mono text-base font-bold text-emerald-400">{active.runRate.toFixed(2)}</p>
            </div>
            {scorecard.target !== null && (
              <div className="rounded-xl border border-pitch-700/70 bg-pitch-950/60 px-3 py-2 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Target</p>
                <p className="font-mono text-base font-bold text-white">{scorecard.target}</p>
              </div>
            )}
            {scorecard.requiredRunRate !== null && (
              <div className="rounded-xl border border-pitch-700/70 bg-pitch-950/60 px-3 py-2 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">RRR</p>
                <p className="font-mono text-base font-bold text-amber-400">
                  {scorecard.requiredRunRate.toFixed(2)}
                </p>
              </div>
            )}
            <div className="rounded-xl border border-pitch-700/70 bg-pitch-950/60 px-3 py-2 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Extras</p>
              <p className="font-mono text-base font-bold text-slate-200">{active.extras}</p>
            </div>
          </div>
        </div>

        {/* Crease & Bowler Row */}
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl border border-pitch-800 bg-pitch-950/50 p-3">
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              At the Crease
            </p>
            <div className="space-y-1 text-xs sm:text-sm">
              {striker ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-white">
                    {striker.name} <span className="text-emerald-400">*</span>
                  </span>
                  <span className="font-mono text-slate-200 whitespace-nowrap">
                    {striker.runs} <span className="text-slate-400">({striker.balls})</span>
                  </span>
                </div>
              ) : (
                <p className="text-slate-500">Waiting for first ball...</p>
              )}
              {nonStriker && (
                <div className="flex items-center justify-between gap-2 text-slate-300">
                  <span className="truncate">{nonStriker.name}</span>
                  <span className="font-mono whitespace-nowrap">
                    {nonStriker.runs} <span className="text-slate-500">({nonStriker.balls})</span>
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-pitch-800 bg-pitch-950/50 p-3">
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Current Over {scorecard.currentOverNumber} &bull; Bowler
            </p>
            {bowler && (
              <div className="mb-2 flex items-center justify-between gap-2 text-xs sm:text-sm">
                <span className="truncate font-semibold text-white">{bowler.name}</span>
                <span className="font-mono text-slate-200 whitespace-nowrap">
                  {bowler.wickets}/{bowler.runsConceded}{' '}
                  <span className="text-slate-400">({bowler.overs})</span>
                </span>
              </div>
            )}
            <div className="flex flex-wrap gap-1.5" aria-label="Deliveries in current over">
              {active.currentOverBalls.length > 0 ? (
                active.currentOverBalls.map((token, idx) => (
                  <span
                    key={`${scorecard.currentOverNumber}-${idx}`}
                    className={`inline-flex h-7 min-w-[28px] items-center justify-center rounded-full border px-1.5 font-mono text-[11px] font-bold ${ballChipStyle(token)}`}
                  >
                    {token}
                  </span>
                ))
              ) : (
                <span className="text-xs text-slate-500">New over starting...</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* G2: AI Innings Summary Card */}
      {summaries.length > 0 && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4">
          {summaries.map((s) => (
            <div key={s.id} className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Innings {s.innings} AI Summary — {s.battingTeam} {s.runs}/{s.wickets} ({s.overs})
              </div>
              <p className="text-sm text-slate-200">{s.narrative}</p>
              <ul className="space-y-1 text-xs text-slate-300">
                {s.highlights.map((h, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-[10px] font-bold text-emerald-300">
                      {i + 1}
                    </span>
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
