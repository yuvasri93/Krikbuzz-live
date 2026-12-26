'use client';

import { Trophy } from 'lucide-react';
import type { LeaderboardEntry } from '@/lib/types';

interface LeaderboardTabProps {
  leaderboard: LeaderboardEntry[];
  currentUserId?: string;
}

export function LeaderboardTab({ leaderboard, currentUserId }: LeaderboardTabProps) {
  if (leaderboard.length === 0) {
    return (
      <div className="rounded-2xl border border-pitch-800 bg-pitch-900/70 p-8 text-center">
        <Trophy className="mx-auto h-8 w-8 text-slate-600" aria-hidden="true" />
        <p className="mt-2 text-sm text-slate-300">No predictions scored yet.</p>
        <p className="mt-1 text-xs text-slate-500">
          Head to the Predictions tab to claim the #1 spot on the live leaderboard!
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-pitch-800 bg-pitch-900/80">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="border-b border-pitch-800 bg-pitch-950/60 text-[11px] uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-4 py-3">Rank</th>
              <th className="px-4 py-3">Fan</th>
              <th className="px-4 py-3 text-right">Points</th>
              <th className="px-4 py-3 text-right">Exact</th>
              <th className="px-4 py-3 text-right">Near</th>
              <th className="px-4 py-3 text-right">Accuracy</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-pitch-800/80">
            {leaderboard.map((row) => {
              const isMe = row.userId === currentUserId;
              return (
                <tr
                  key={row.userId}
                  className={isMe ? 'bg-emerald-500/10' : 'hover:bg-pitch-800/40'}
                >
                  <td className="px-4 py-3 font-mono font-bold text-slate-300">
                    {row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : `#${row.rank}`}
                  </td>
                  <td className="px-4 py-3 font-semibold text-white">
                    {row.name}
                    {isMe && (
                      <span className="ml-1.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                        YOU
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-emerald-400">
                    {row.totalPoints}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-200">{row.exactHits}</td>
                  <td className="px-4 py-3 text-right font-mono text-amber-300">{row.nearMisses}</td>
                  <td className="px-4 py-3 text-right font-mono text-slate-300">
                    {row.accuracy.toFixed(1)}%
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
