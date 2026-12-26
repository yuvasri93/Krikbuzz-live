'use client';

import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw, Shield, StepForward } from 'lucide-react';
import { ApiError, api } from '@/lib/api';

interface AdminPanelProps {
  matchId: string;
  token: string;
}

export function AdminPanel({ matchId, token }: AdminPanelProps) {
  const [running, setRunning] = useState(true);
  const [intervalMs, setIntervalMs] = useState(2500);
  const [connectedClients, setConnectedClients] = useState<number | null>(null);
  const [storeMode, setStoreMode] = useState<string>('...');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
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
      setStatusMsg(`Action "${action}" executed.`);
    } catch (err) {
      setStatusMsg(err instanceof ApiError ? err.message : 'Admin action failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Admin simulator controls"
      className="rounded-2xl border border-amber-500/35 bg-amber-500/5 p-3.5 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
          <Shield className="h-4 w-4" aria-hidden="true" />
          Admin Control Panel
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

      <div className="mt-3 flex flex-wrap items-center gap-2">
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
        {statusMsg && <span className="text-[11px] text-slate-300">{statusMsg}</span>}
      </div>
    </section>
  );
}
