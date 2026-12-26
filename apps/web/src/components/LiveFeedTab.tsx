'use client';

import { Sparkles } from 'lucide-react';
import type { BallEvent } from '@/lib/types';

interface LiveFeedTabProps {
  balls: BallEvent[];
}

function outcomeBadge(ball: BallEvent): { text: string; className: string } {
  if (ball.wicket) {
    return { text: 'W', className: 'bg-rose-500 text-white ring-rose-400/50' };
  }
  if (ball.extraType === 'wide') {
    return {
      text: ball.totalRuns > 1 ? `${ball.totalRuns}Wd` : 'Wd',
      className: 'bg-amber-500/20 text-amber-300 ring-amber-400/40',
    };
  }
  if (ball.extraType === 'noball') {
    return {
      text: ball.totalRuns > 1 ? `${ball.totalRuns}Nb` : 'Nb',
      className: 'bg-amber-500/20 text-amber-300 ring-amber-400/40',
    };
  }
  if (ball.extraType === 'bye' || ball.extraType === 'legbye') {
    return {
      text: `${ball.totalRuns}${ball.extraType === 'bye' ? 'B' : 'Lb'}`,
      className: 'bg-sky-500/20 text-sky-300 ring-sky-400/40',
    };
  }
  if (ball.runsOffBat === 6) {
    return { text: '6', className: 'bg-purple-500 text-white ring-purple-400/50' };
  }
  if (ball.runsOffBat === 4) {
    return { text: '4', className: 'bg-emerald-500 text-pitch-950 ring-emerald-400/50' };
  }
  if (ball.runsOffBat === 0) {
    return { text: '0', className: 'bg-pitch-800 text-slate-300 ring-pitch-700' };
  }
  return {
    text: String(ball.runsOffBat),
    className: 'bg-sky-500/20 text-sky-200 ring-sky-400/40',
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
            className={`rounded-xl border p-3.5 transition ${
              ball.wicket
                ? 'border-rose-500/40 bg-rose-500/5'
                : ball.runsOffBat >= 4
                  ? 'border-emerald-500/30 bg-emerald-500/5'
                  : 'border-pitch-800 bg-pitch-900/80'
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="flex flex-col items-center gap-1 shrink-0">
                <span
                  className={`inline-flex h-10 min-w-[40px] items-center justify-center rounded-xl px-1.5 font-mono text-sm font-extrabold ring-1 ${badge.className}`}
                >
                  {badge.text}
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  {ball.over - 1}.{ball.ballInOver}
                </span>
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                  <span className="font-semibold text-white">
                    {ball.bowler} <span className="font-normal text-slate-400">to</span> {ball.batter}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    seq #{ball.seq}
                    {!ball.isLegal && (
                      <span className="ml-1.5 rounded bg-amber-500/15 px-1 py-0.5 text-amber-300">
                        extra
                      </span>
                    )}
                  </span>
                </div>

                {ball.commentary ? (
                  <p className="flex items-start gap-1.5 text-sm leading-relaxed text-slate-200">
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
