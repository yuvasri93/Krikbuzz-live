'use client';

import { Sparkles, Trophy, WifiOff } from 'lucide-react';
import type { InningsSummary, MatchScorecard } from '@/lib/types';
import { CricketBatIcon, SeamBallIcon, StumpsIcon } from './CricketAccents';
import { CricketAntiGravityStage } from './CricketAntiGravityStage';

interface ScoreboardProps {
  scorecard: MatchScorecard | null;
  summaries: InningsSummary[];
  isOfflineCached: boolean;
  loading: boolean;
}

function ballChipStyle(token: string): string {
  if (token === 'W') return 'bg-rose-500 text-white border-rose-400 shadow-sm shadow-rose-500/30';
  if (token === '6') return 'bg-purple-500 text-white border-purple-400 shadow-sm shadow-purple-500/30';
  if (token === '4') return 'bg-emerald-500 text-pitch-950 border-emerald-400 shadow-sm shadow-emerald-500/30';
  if (token.includes('Wd') || token.includes('Nb')) {
    return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
  }
  if (token === '0') return 'bg-pitch-800/90 text-slate-400 border-pitch-700';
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
    <section aria-label="Live match scoreboard" className="space-y-3">
      {/* Strictly scoped anti-gravity hero/scoreboard stage */}
      <CricketAntiGravityStage className="overflow-hidden rounded-2xl border border-pitch-700/80 shadow-2xl shadow-black/60">
        {/* Parallax stadium backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <img
            src="/images/stadium-bg.webp"
            alt=""
            className="antigravity-parallax-bg h-full w-full object-cover object-center opacity-55"
          />
          {/* High-contrast dark radial + linear broadcast overlays */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 90% 80% at 15% 15%, rgba(16, 185, 129, 0.14), transparent 55%), linear-gradient(180deg, rgba(7, 11, 17, 0.72) 0%, rgba(7, 11, 17, 0.84) 55%, rgba(7, 11, 17, 0.94) 100%)',
            }}
          />
          {/* Subtle floating broadcast crest (decorative) */}
          <div className="antigravity-parallax hidden sm:block absolute -right-4 top-6 opacity-20">
            <img
              src="/images/bat-ball-mark.webp"
              alt=""
              width={148}
              height={148}
              className="antigravity-float-slow h-36 w-36 rounded-full object-cover mix-blend-lighten"
            />
          </div>
        </div>

        {/* Foreground Broadcast Content */}
        <div className="relative z-10 p-4 sm:p-5">
          {/* Top Metadata Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-400">
                <SeamBallIcon className="h-3.5 w-3.5 text-emerald-400" />
                <span>{scorecard.title}</span>
              </p>
              <p className="mt-0.5 text-xs text-slate-300/90">{scorecard.venue}</p>
            </div>
            <div className="flex items-center gap-2">
              {isOfflineCached && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                  <WifiOff className="h-3 w-3" aria-hidden="true" />
                  Offline snapshot
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-pitch-950/75 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-100 backdrop-blur-sm">
                <StumpsIcon className="h-3 w-3 text-emerald-400" />
                <span>
                  {scorecard.status === 'live'
                    ? `Innings ${scorecard.currentInnings}`
                    : scorecard.status === 'innings_break'
                      ? 'Innings Break'
                      : 'Completed'}
                </span>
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
                <span className="text-sm font-bold uppercase tracking-wider text-slate-200">
                  {active.battingTeam}
                </span>
                {scorecard.currentInnings === 2 && inn1 && (
                  <span className="text-xs text-slate-300 tabular-score">
                    vs {inn1.battingTeam} {inn1.runs}/{inn1.wickets} ({inn1.overs})
                  </span>
                )}
              </div>
              <div className="antigravity-float mt-1 flex items-baseline gap-2.5">
                <span className="font-mono text-4xl font-extrabold tracking-tight text-white tabular-score drop-shadow-md sm:text-5xl">
                  {active.runs}/{active.wickets}
                </span>
                <span className="font-mono text-lg font-semibold text-slate-200 tabular-score">
                  ({active.overs} / {scorecard.oversLimit})
                </span>
              </div>
              {scorecard.resultText && (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-200 backdrop-blur-sm">
                  <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                  {scorecard.resultText}
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2 sm:justify-end">
              <div className="rounded-xl border border-white/10 bg-pitch-950/75 px-3 py-2 text-center backdrop-blur-sm">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">CRR</p>
                <p className="font-mono text-base font-bold tabular-score text-emerald-400">
                  {active.runRate.toFixed(2)}
                </p>
              </div>
              {scorecard.target !== null && (
                <div className="rounded-xl border border-white/10 bg-pitch-950/75 px-3 py-2 text-center backdrop-blur-sm">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Target</p>
                  <p className="font-mono text-base font-bold tabular-score text-white">
                    {scorecard.target}
                  </p>
                </div>
              )}
              {scorecard.requiredRunRate !== null && (
                <div className="rounded-xl border border-white/10 bg-pitch-950/75 px-3 py-2 text-center backdrop-blur-sm">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">RRR</p>
                  <p className="font-mono text-base font-bold tabular-score text-amber-400">
                    {scorecard.requiredRunRate.toFixed(2)}
                  </p>
                </div>
              )}
              <div className="rounded-xl border border-white/10 bg-pitch-950/75 px-3 py-2 text-center backdrop-blur-sm">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Extras</p>
                <p className="font-mono text-base font-bold tabular-score text-slate-100">
                  {active.extras}
                </p>
              </div>
            </div>
          </div>

          {/* Crease & Bowler Row */}
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-pitch-950/72 p-3 backdrop-blur-sm">
              <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                <CricketBatIcon className="h-3.5 w-3.5 text-emerald-400" />
                <span>At the Crease</span>
              </p>
              <div className="space-y-1 text-xs sm:text-sm">
                {striker ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-white">
                      {striker.name} <span className="text-emerald-400">*</span>
                    </span>
                    <span className="font-mono tabular-score text-slate-100 whitespace-nowrap">
                      {striker.runs} <span className="text-slate-400">({striker.balls})</span>
                    </span>
                  </div>
                ) : (
                  <p className="text-slate-400">Waiting for first ball...</p>
                )}
                {nonStriker && (
                  <div className="flex items-center justify-between gap-2 text-slate-200">
                    <span className="truncate">{nonStriker.name}</span>
                    <span className="font-mono tabular-score whitespace-nowrap">
                      {nonStriker.runs} <span className="text-slate-400">({nonStriker.balls})</span>
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-pitch-950/72 p-3 backdrop-blur-sm">
              <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                <SeamBallIcon className="h-3.5 w-3.5 text-rose-400" />
                <span>Current Over {scorecard.currentOverNumber} &bull; Bowler</span>
              </p>
              {bowler && (
                <div className="mb-2 flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <span className="truncate font-semibold text-white">{bowler.name}</span>
                  <span className="font-mono tabular-score text-slate-100 whitespace-nowrap">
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
                      className={`inline-flex h-7 min-w-[28px] items-center justify-center rounded-full border px-1.5 font-mono text-[11px] font-bold tabular-score ${ballChipStyle(token)}`}
                    >
                      {token}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-slate-400">New over starting...</span>
                )}
              </div>
            </div>
          </div>
        </div>
      </CricketAntiGravityStage>

      {/* G2: AI Innings Summary Card (static) */}
      {summaries.length > 0 && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4">
          {summaries.map((s) => (
            <div key={s.id} className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="tabular-score">
                  Innings {s.innings} AI Summary — {s.battingTeam} {s.runs}/{s.wickets} ({s.overs})
                </span>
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
