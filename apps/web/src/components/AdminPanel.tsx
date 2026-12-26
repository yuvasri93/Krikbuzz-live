'use client';

import { useEffect, useState } from 'react';
import { Pause, Play, Plus, RotateCcw, Shield, StepForward, X } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import type { MatchListItem } from '@/lib/types';

interface AdminPanelProps {
  matchId: string;
  token: string;
  onMatchCreated: (match: MatchListItem) => void;
}

const PRESETS = [
  { label: 'CSK vs MI', teamA: 'Chennai Super Kings', teamB: 'Mumbai Indians', teamAShort: 'CSK', teamBShort: 'MI', venue: 'M. A. Chidambaram Stadium, Chennai' },
  { label: 'RCB vs CSK', teamA: 'Royal Challengers Bengaluru', teamB: 'Chennai Super Kings', teamAShort: 'RCB', teamBShort: 'CSK', venue: 'M. Chinnaswamy Stadium, Bengaluru' },
  { label: 'SA vs NZ', teamA: 'South Africa', teamB: 'New Zealand', teamAShort: 'SA', teamBShort: 'NZ', venue: 'Wanderers Stadium, Johannesburg' },
];

export function AdminPanel({ matchId, token, onMatchCreated }: AdminPanelProps) {
  const [running, setRunning] = useState(false);
  const [intervalMs, setIntervalMs] = useState(2500);
  const [connectedClients, setConnectedClients] = useState<number | null>(null);
  const [storeMode, setStoreMode] = useState<string>('...');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Create Match form state
  const [showCreate, setShowCreate] = useState(false);
  const [teamA, setTeamA] = useState('Chennai Super Kings');
  const [teamB, setTeamB] = useState('Mumbai Indians');
  const [teamAShort, setTeamAShort] = useState('CSK');
  const [teamBShort, setTeamBShort] = useState('MI');
  const [venue, setVenue] = useState('M. A. Chidambaram Stadium, Chennai');
  const [oversLimit, setOversLimit] = useState(20);
  const [autoStart, setAutoStart] = useState(true);

  useEffect(() => {
    setStatusMsg(null);
    api
      .getSimulatorStatus(matchId, token)
      .then((res) => {
        setRunning(res.simulator.running);
        setIntervalMs(res.simulator.intervalMs);
        setConnectedClients(res.connectedClients);
        setStoreMode(res.storeMode);
      })
      .catch(() => {
        // Non-fatal
      });
  }, [matchId, token]);

  const sendAction = async (action: 'start' | 'pause' | 'step' | 'reset') => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await api.controlSimulator(matchId, { action, intervalMs }, token);
      setRunning(res.simulator.running);
      setIntervalMs(res.simulator.intervalMs);
      setStatusMsg(`"${action}" executed on ${matchId}.`);
    } catch (err) {
      setStatusMsg(err instanceof ApiError ? err.message : 'Admin action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await api.createMatch(
        {
          teamA: teamA.trim(),
          teamB: teamB.trim(),
          teamAShort: teamAShort.trim() || undefined,
          teamBShort: teamBShort.trim() || undefined,
          venue: venue.trim() || 'International Stadium',
          oversLimit: Math.max(2, Math.min(50, Number(oversLimit) || 20)),
          autoStart,
        },
        token
      );
      setShowCreate(false);
      setStatusMsg(`Created "${res.match.title}" and switched live view!`);
      onMatchCreated(res.match);
    } catch (err) {
      setStatusMsg(err instanceof ApiError ? err.message : 'Failed to create match.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Admin simulator controls"
      className="rounded-2xl border border-amber-500/35 bg-amber-500/5 p-3.5 sm:p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
          <Shield className="h-4 w-4" aria-hidden="true" />
          <span>Admin Control Panel</span>
          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
            {matchId}
          </span>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] text-slate-300">
          <span>{running ? 'SIM: RUNNING' : 'SIM: PAUSED'}</span>
          <span>&bull;</span>
          <span>DB: {storeMode}</span>
          {connectedClients !== null && (
            <>
              <span>&bull;</span>
              <span>WS: {connectedClients}</span>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy || running}
          onClick={() => void sendAction('start')}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500/30 disabled:opacity-40"
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" /> Start
        </button>
        <button
          type="button"
          disabled={busy || !running}
          onClick={() => void sendAction('pause')}
          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-500/40 hover:bg-amber-500/30 disabled:opacity-40"
        >
          <Pause className="h-3.5 w-3.5" aria-hidden="true" /> Pause
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void sendAction('step')}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-300 ring-1 ring-sky-500/40 hover:bg-sky-500/30 disabled:opacity-40"
        >
          <StepForward className="h-3.5 w-3.5" aria-hidden="true" /> Step 1 ball
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void sendAction('reset')}
          className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-300 ring-1 ring-rose-500/40 hover:bg-rose-500/30 disabled:opacity-40"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset match
        </button>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
        >
          {showCreate ? (
            <>
              <X className="h-3.5 w-3.5" aria-hidden="true" /> Close
            </>
          ) : (
            <>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> New Match
            </>
          )}
        </button>
      </div>

      {statusMsg && <p className="text-[11px] text-amber-200">{statusMsg}</p>}

      {showCreate && (
        <form
          onSubmit={(e) => void handleCreateMatch(e)}
          className="rounded-xl border border-pitch-700 bg-pitch-950/90 p-3.5 space-y-3"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-400">Quick presets:</span>
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setTeamA(p.teamA);
                  setTeamB(p.teamB);
                  setTeamAShort(p.teamAShort);
                  setTeamBShort(p.teamBShort);
                  setVenue(p.venue);
                }}
                className="rounded-full border border-pitch-700 bg-pitch-900 px-2 py-0.5 text-[10px] font-semibold text-slate-300 hover:border-emerald-500/50 hover:text-emerald-300"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={teamA}
                onChange={(e) => setTeamA(e.target.value)}
                placeholder="Team A (e.g. India)"
                aria-label="Team A name"
                className="flex-1 rounded-lg border border-pitch-700 bg-pitch-900 px-2.5 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
              />
              <input
                type="text"
                maxLength={5}
                value={teamAShort}
                onChange={(e) => setTeamAShort(e.target.value.toUpperCase())}
                placeholder="IND"
                aria-label="Team A short code"
                className="w-16 rounded-lg border border-pitch-700 bg-pitch-900 px-2 py-1.5 text-center font-mono text-xs uppercase text-white focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                required
                value={teamB}
                onChange={(e) => setTeamB(e.target.value)}
                placeholder="Team B (e.g. Australia)"
                aria-label="Team B name"
                className="flex-1 rounded-lg border border-pitch-700 bg-pitch-900 px-2.5 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
              />
              <input
                type="text"
                maxLength={5}
                value={teamBShort}
                onChange={(e) => setTeamBShort(e.target.value.toUpperCase())}
                placeholder="AUS"
                aria-label="Team B short code"
                className="w-16 rounded-lg border border-pitch-700 bg-pitch-900 px-2 py-1.5 text-center font-mono text-xs uppercase text-white focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <input
              type="text"
              required
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              placeholder="Venue"
              aria-label="Match venue"
              className="rounded-lg border border-pitch-700 bg-pitch-900 px-2.5 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
            />

            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs text-slate-300">
                <span>Overs</span>
                <input
                  type="number"
                  min={2}
                  max={50}
                  value={oversLimit}
                  onChange={(e) => setOversLimit(Number(e.target.value))}
                  className="w-16 rounded-lg border border-pitch-700 bg-pitch-900 px-2 py-1.5 font-mono text-xs text-white focus:border-emerald-400 focus:outline-none"
                />
              </label>

              <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoStart}
                  onChange={(e) => setAutoStart(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span>Auto-start</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-bold text-pitch-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              {busy ? 'Creating...' : 'Create & Launch Match'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
