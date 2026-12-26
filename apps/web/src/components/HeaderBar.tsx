'use client';

import { Bell, BellOff, LogOut, Radio, RefreshCw, Shield, WifiOff } from 'lucide-react';
import type { ConnectionState, User } from '@/lib/types';
import { SeamBallIcon } from './CricketAccents';

interface HeaderBarProps {
  connectionState: ConnectionState;
  replayedCount: number;
  latencyMs: number | null;
  wicketAlertsEnabled: boolean;
  onToggleWicketAlerts: () => void;
  user: User | null;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export function HeaderBar({
  connectionState,
  replayedCount,
  latencyMs,
  wicketAlertsEnabled,
  onToggleWicketAlerts,
  user,
  onOpenAuth,
  onLogout,
}: HeaderBarProps) {
  const badgeConfig = (() => {
    switch (connectionState) {
      case 'live':
        return {
          label: 'Live',
          className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
          icon: <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />,
        };
      case 'replaying':
        return {
          label:
            replayedCount > 0
              ? `Replaying ${replayedCount} missed ball${replayedCount === 1 ? '' : 's'}`
              : 'Syncing replay...',
          className: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
          icon: <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />,
        };
      case 'reconnecting':
        return {
          label: 'Reconnecting...',
          className: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
          icon: <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />,
        };
      case 'offline':
        return {
          label: 'Offline (cached)',
          className: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
          icon: <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />,
        };
      default:
        return {
          label: 'Connecting...',
          className: 'bg-slate-700/40 text-slate-300 border-slate-600/40',
          icon: <Radio className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />,
        };
    }
  })();

  return (
    <header className="sticky top-0 z-30 border-b border-pitch-700/80 bg-pitch-950/92 backdrop-blur-md">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
        {/* Brand with broadcast bat-and-ball mark */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-xl bg-pitch-900 ring-1 ring-emerald-500/40 shadow-md shadow-emerald-950/40">
            <img
              src="/images/bat-ball-mark.webp"
              alt=""
              width={36}
              height={36}
              className="h-full w-full object-cover"
              aria-hidden="true"
            />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-extrabold tracking-tight text-white sm:text-base">
              Krikbuzz <span className="text-emerald-400">Live</span>
            </h1>
            <p className="hidden items-center gap-1 text-[11px] text-slate-400 sm:flex">
              <SeamBallIcon className="h-3 w-3 text-rose-400" />
              <span>Real-Time AI Match Centre</span>
            </p>
          </div>
        </div>

        {/* Telemetry & Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Connection Health Badge */}
          <span
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${badgeConfig.className}`}
          >
            {badgeConfig.icon}
            <span>{badgeConfig.label}</span>
          </span>

          {/* Latency Pill */}
          <span
            aria-label={`WebSocket latency ${latencyMs ?? 'measuring'} milliseconds`}
            className="inline-flex items-center rounded-full border border-pitch-700 bg-pitch-900 px-2 py-1 font-mono text-[10px] sm:text-[11px] sm:px-2.5 font-medium tabular-score text-slate-300 whitespace-nowrap"
          >
            {latencyMs !== null ? `~${latencyMs}ms` : '—ms'}
          </span>

          {/* Wicket Push Notifications Toggle (Bonus 3) */}
          <button
            type="button"
            onClick={onToggleWicketAlerts}
            aria-pressed={wicketAlertsEnabled}
            aria-label={wicketAlertsEnabled ? 'Disable wicket notifications' : 'Enable wicket notifications'}
            title={wicketAlertsEnabled ? 'Wicket alerts ON' : 'Enable wicket alerts'}
            className={`inline-flex items-center justify-center rounded-full border p-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
              wicketAlertsEnabled
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                : 'border-pitch-700 bg-pitch-900 text-slate-400 hover:text-white'
            }`}
          >
            {wicketAlertsEnabled ? (
              <Bell className="h-4 w-4" aria-hidden="true" />
            ) : (
              <BellOff className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {/* Auth Control */}
          {user ? (
            <div className="flex items-center gap-1.5">
              <span className="hidden md:inline-flex items-center gap-1 rounded-full border border-pitch-700 bg-pitch-900 px-2.5 py-1 text-xs font-medium text-slate-200">
                {user.role === 'admin' && (
                  <Shield className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                )}
                <span className="max-w-[110px] truncate">{user.name}</span>
              </span>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Log out"
                title="Log out"
                className="inline-flex items-center gap-1 rounded-full border border-pitch-700 bg-pitch-900 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-rose-500/50 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="rounded-full bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-pitch-950 transition hover:bg-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
            >
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
