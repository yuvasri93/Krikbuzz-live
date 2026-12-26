'use client';

import { Sparkles } from 'lucide-react';
import type { BallEvent } from '@/lib/types';
import { CricketBatIcon, SeamBallIcon, StumpsIcon } from './CricketAccents';

interface LiveFeedTabProps {
  balls: BallEvent[];
}

function outcomeBadge(ball: BallEvent): {
  text: string;
  className: string;
  rowClassName: string;
  calloutLabel?: string;
  calloutClassName?: string;
  calloutIcon?: 'bat' | 'stumps' | 'ball';
} {
  if (ball.wicket) {
    return {
      text: 'W',
      className: 'bg-rose-500 text-white ring-rose-400/70 shadow-sm shadow-rose-500/40',
      rowClassName:
        'broadcast-wicket-accent border-rose-500/45 bg-gradient-to-r from-rose-500/14 via-rose-500/6 to-pitch-900/90',
      calloutLabel: `WICKET${ball.wicketType ? ` • ${ball.wicketType.toUpperCase()}` : ''}`,
      calloutClassName: 'bg-rose-500/20 text-rose-200 border-rose-400/40',
      calloutIcon: 'stumps',
    };
  }
  if (ball.extraType === 'wide') {
    return {
      text: ball.totalRuns > 1 ? `${ball.totalRuns}Wd` : 'Wd',
      className: 'bg-amber-500/20 text-amber-300 ring-amber-400/40',
      rowClassName: 'border-amber-500/25 bg-pitch-900/85',
      calloutLabel: 'WIDE • EXTRA BALL',
      calloutClassName: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
      calloutIcon: 'ball',
    };
  }
  if (ball.extraType === 'noball') {
    return {
      text: ball.totalRuns > 1 ? `${ball.totalRuns}Nb` : 'Nb',
      className: 'bg-amber-500/20 text-amber-300 ring-amber-400/40',
      rowClassName: 'border-amber-500/25 bg-pitch-900/85',
      calloutLabel: 'NO BALL • FREE HIT',
      calloutClassName: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
      calloutIcon: 'ball',
    };
  }
  if (ball.extraType === 'bye' || ball.extraType === 'legbye') {
    return {
      text: `${ball.totalRuns}${ball.extraType === 'bye' ? 'B' : 'Lb'}`,
      className: 'bg-sky-500/20 text-sky-300 ring-sky-400/40',
      rowClassName: 'border-pitch-800 bg-pitch-900/80',
    };
  }
  if (ball.runsOffBat === 6) {
    return {
      text: '6',
      className: 'bg-purple-500 text-white ring-purple-400/70 shadow-sm shadow-purple-500/40',
      rowClassName:
        'broadcast-six-accent border-purple-500/40 bg-gradient-to-r from-purple-500/14 via-purple-500/6 to-pitch-900/90',
      calloutLabel: 'MAXIMUM • SIX',
      calloutClassName: 'bg-purple-500/20 text-purple-200 border-purple-400/40',
      calloutIcon: 'bat',
    };
  }
  if (ball.runsOffBat === 4) {
    return {
      text: '4',
      className: 'bg-emerald-500 text-pitch-950 ring-emerald-400/70 shadow-sm shadow-emerald-500/40',
      rowClassName:
        'broadcast-boundary-accent border-emerald-500/40 bg-gradient-to-r from-emerald-500/14 via-emerald-500/5 to-pitch-900/90',
      calloutLabel: 'BOUNDARY • FOUR',
      calloutClassName: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
      calloutIcon: 'bat',
    };
  }
  if (ball.runsOffBat === 0) {
    return {
      text: '0',
      className: 'bg-pitch-800 text-slate-300 ring-pitch-700',
      rowClassName: 'border-pitch-800 bg-pitch-900/80',
    };
  }
  return {
    text: String(ball.runsOffBat),
    className: 'bg-sky-500/20 text-sky-200 ring-sky-400/40',
    rowClassName: 'border-pitch-800 bg-pitch-900/80',
  };
}

export function LiveFeedTab({ balls }: LiveFeedTabProps) {
  if (balls.length === 0) {
    return (
      <div className="rounded-2xl border border-pitch-800 bg-pitch-900/70 p-8 text-center text-sm text-slate-400">
        Waiting for the first delivery to stream live...
      </div>
    );
  }

  return (
    <div className="space-y-2.5" role="feed" aria-label="Live ball-by-ball commentary feed">
      {balls.map((ball) => {
        const badge = outcomeBadge(ball);
        return (
          <article
            key={ball.seq}
            className={`rounded-xl border p-3.5 transition-colors ${badge.rowClassName}`}
          >
            <div className="flex items-start gap-3">
              <div className="flex flex-col items-center gap-1 shrink-0">
                <span
                  className={`inline-flex h-10 min-w-[40px] items-center justify-center rounded-xl px-1.5 font-mono text-sm font-extrabold tabular-score ring-1 ${badge.className}`}
                >
                  {badge.text}
                </span>
                <span className="font-mono text-[10px] tabular-score text-slate-400">
                  {ball.over - 1}.{ball.ballInOver}
                </span>
              </div>

              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-white">
                      {ball.bowler} <span className="font-normal text-slate-400">to</span> {ball.batter}
                    </span>
                    {badge.calloutLabel && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wider ${badge.calloutClassName}`}
                      >
                        {badge.calloutIcon === 'stumps' && <StumpsIcon className="h-3 w-3" />}
                        {badge.calloutIcon === 'bat' && <CricketBatIcon className="h-3 w-3" />}
                        {badge.calloutIcon === 'ball' && <SeamBallIcon className="h-3 w-3" />}
                        <span>{badge.calloutLabel}</span>
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[10px] tabular-score text-slate-500">
                    seq #{ball.seq}
                    {!ball.isLegal && (
                      <span className="ml-1.5 rounded bg-amber-500/15 px-1 py-0.5 text-amber-300">
                        extra
                      </span>
                    )}
                  </span>
                </div>

                {ball.commentary ? (
                  <p className="flex items-start gap-1.5 text-sm leading-relaxed text-slate-100">
                    <Sparkles className="mt-1 h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                    <span>{ball.commentary}</span>
                  </p>
                ) : (
                  <p className="text-xs italic text-slate-400">
                    {ball.wicket
                      ? `WICKET! ${ball.dismissedBatter ?? ball.batter} (${ball.wicketType ?? 'out'})`
                      : `${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'} — AI commentary generating...`}
                  </p>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
