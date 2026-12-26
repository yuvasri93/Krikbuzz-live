'use client';

import { Radio } from 'lucide-react';
import type { MatchListItem } from '@/lib/types';

interface MatchSelectorProps {
  matches: MatchListItem[];
  activeMatchId: string;
  onSelect: (matchId: string) => void;
}

export function MatchSelector({ matches, activeMatchId, onSelect }: MatchSelectorProps) {
  if (matches.length === 0) return null;

  return (
    <div
      role="group"
      aria-label="Select match"
      className="flex items-center gap-2 overflow-x-auto pb-0.5"
    >
      <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-400">
        Matches
      </span>
      {matches.map((m) => {
        const active = m.id === activeMatchId;
        return (
          <button
            key={m.id}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(m.id)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
              active
                ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200 shadow-sm shadow-emerald-950/50'
                : 'border-pitch-700 bg-pitch-900/80 text-slate-300 hover:border-pitch-600 hover:text-white'
            }`}
          >
            {active ? (
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
            ) : (
              <Radio className="h-3 w-3 text-slate-500" aria-hidden="true" />
            )}
            <span className="whitespace-nowrap">
              {m.teamAShort} vs {m.teamBShort}
            </span>
            <span className="rounded bg-pitch-950/70 px-1 py-0.5 font-mono text-[9px] uppercase text-slate-400">
              {m.oversLimit}ov
            </span>
          </button>
        );
      })}
    </div>
  );
}
