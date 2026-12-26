'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, MessageSquare, Sparkles, Target, Trophy } from 'lucide-react';
import { api } from '@/lib/api';
import { loadOfflineScorecard, registerServiceWorker, saveOfflineScorecard } from '@/lib/offline';
import type {
  BallEvent,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchListItem,
  MatchScorecard,
  PredictionRecord,
  PredictionResultBroadcast,
  User,
} from '@/lib/types';
import { useMatchSocket } from '@/lib/useMatchSocket';
import { AdminPanel } from './AdminPanel';
import { AskTab } from './AskTab';
import { AuthModal } from './AuthModal';
import { ChatTab } from './ChatTab';
import { HeaderBar } from './HeaderBar';
import { LeaderboardTab } from './LeaderboardTab';
import { LiveFeedTab } from './LiveFeedTab';
import { MatchSelector } from './MatchSelector';
import { PredictionsTab } from './PredictionsTab';
import { Scoreboard } from './Scoreboard';

const DEFAULT_MATCH_ID = 'demo';
const TOKEN_KEY = 'krikbuzz:auth:token';

type TabKey = 'live' | 'predictions' | 'leaderboard' | 'chat' | 'ask';

const TABS: Array<{ key: TabKey; label: string; shortLabel: string; icon: typeof Activity }> = [
  { key: 'live', label: 'Live Feed', shortLabel: 'Live', icon: Activity },
  { key: 'predictions', label: 'Predictions', shortLabel: 'Predict', icon: Target },
  { key: 'leaderboard', label: 'Leaderboard', shortLabel: 'Ranks', icon: Trophy },
  { key: 'chat', label: 'Chat', shortLabel: 'Chat', icon: MessageSquare },
  { key: 'ask', label: 'Ask the Match', shortLabel: 'Ask AI', icon: Sparkles },
];

export function KrikbuzzApp() {
  const [matches, setMatches] = useState<MatchListItem[]>([]);
  const [matchId, setMatchId] = useState<string>(DEFAULT_MATCH_ID);

  const [activeTab, setActiveTab] = useState<TabKey>('live');
  const [loading, setLoading] = useState(true);
  const [isOfflineCached, setIsOfflineCached] = useState(false);

  const [scorecard, setScorecard] = useState<MatchScorecard | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [initialLastSeq, setInitialLastSeq] = useState(0);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [summaries, setSummaries] = useState<InningsSummary[]>([]);
  const [predictions, setPredictions] = useState<PredictionRecord[]>([]);
  const [latestResult, setLatestResult] = useState<PredictionResultBroadcast | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Bonus 3: Wicket push notifications
  const [wicketAlertsEnabled, setWicketAlertsEnabled] = useState(false);
  const wicketAlertsRef = useRef(false);
  wicketAlertsRef.current = wicketAlertsEnabled;

  // Register PWA Service Worker (Bonus 1)
  useEffect(() => {
    registerServiceWorker();
  }, []);

  // Load match list on mount
  const refreshMatches = useCallback(async () => {
    try {
      const res = await api.listMatches();
      setMatches(res.matches);
    } catch {
      // Offline / non-fatal
    }
  }, []);

  useEffect(() => {
    void refreshMatches();
  }, [refreshMatches]);

  // Restore saved session if present
  useEffect(() => {
    const saved = localStorage.getItem(TOKEN_KEY);
    if (!saved) return;
    api
      .me(saved)
      .then((res) => {
        setToken(saved);
        setUser(res.user);
      })
      .catch(() => {
        localStorage.removeItem(TOKEN_KEY);
      });
  }, []);

  // Load user's predictions when signed in or active match changes
  useEffect(() => {
    if (!token) {
      setPredictions([]);
      return;
    }
    api
      .getMyPredictions(matchId, token)
      .then((res) => setPredictions(res.predictions))
      .catch(() => setPredictions([]));
  }, [token, matchId]);

  // Hydrate match state whenever active matchId changes (with offline fallback for default demo match)
  useEffect(() => {
    let active = true;
    setLoading(true);
    setBalls([]);
    setInitialLastSeq(0);
    setLeaderboard([]);
    setChatMessages([]);
    setSummaries([]);
    setLatestResult(null);

    const hydrate = async () => {
      try {
        const [matchRes, ballsRes, lbRes, chatRes] = await Promise.all([
          api.getMatch(matchId),
          api.getBalls(matchId, 0),
          api.getLeaderboard(matchId),
          api.getChat(matchId),
        ]);
        if (!active) return;

        setScorecard(matchRes.scorecard);
        if (matchId === DEFAULT_MATCH_ID) {
          saveOfflineScorecard(matchRes.scorecard);
        }
        setSummaries(matchRes.summaries);
        setIsOfflineCached(false);

        const orderedDesc = [...ballsRes.balls].sort((a, b) => b.seq - a.seq);
        setBalls((prev) => {
          const map = new Map<number, BallEvent>();
          for (const b of prev) {
            if (b.matchId === matchId) map.set(b.seq, b);
          }
          for (const b of orderedDesc) {
            map.set(b.seq, b);
          }
          return Array.from(map.values()).sort((a, b) => b.seq - a.seq).slice(0, 120);
        });
        // Set initialLastSeq strictly from loaded ball rows so cold-start races never drop balls
        setInitialLastSeq(orderedDesc[0]?.seq ?? 0);

        setLeaderboard(lbRes.leaderboard);
        setChatMessages(chatRes.messages);
      } catch {
        if (!active) return;
        const cached = loadOfflineScorecard();
        if (cached && matchId === DEFAULT_MATCH_ID) {
          setScorecard(cached.scorecard);
          setIsOfflineCached(true);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void hydrate();
    return () => {
      active = false;
    };
  }, [matchId]);

  const triggerWicketNotification = useCallback((ball: BallEvent) => {
    if (!wicketAlertsRef.current) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    try {
      new Notification('WICKET! — Krikbuzz Live', {
        body: `${ball.dismissedBatter ?? ball.batter} OUT (${ball.wicketType ?? 'out'}) — bowled by ${ball.bowler} (Over ${ball.over - 1}.${ball.ballInOver})`,
        icon: '/icon-192.svg',
        tag: `wicket-${ball.matchId}-${ball.seq}`,
      });
    } catch {
      // Some mobile browsers require SW notification only
    }
  }, []);

  const handleToggleWicketAlerts = async () => {
    if (wicketAlertsEnabled) {
      setWicketAlertsEnabled(false);
      return;
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return;
    }
    if (Notification.permission === 'granted') {
      setWicketAlertsEnabled(true);
      return;
    }
    if (Notification.permission !== 'denied') {
      const result = await Notification.requestPermission();
      setWicketAlertsEnabled(result === 'granted');
    }
  };

  // Realtime WebSocket with replay, exponential backoff & dedupe
  const { connectionState, replayedCount, latencyMs } = useMatchSocket({
    matchId,
    initialLastSeq,
    onBall: (ball, isReplay) => {
      setBalls((prev) => {
        if (prev.some((b) => b.seq === ball.seq)) return prev;
        return [ball, ...prev].sort((a, b) => b.seq - a.seq).slice(0, 120);
      });
      if (ball.wicket && !isReplay) {
        triggerWicketNotification(ball);
      }
    },
    onCommentary: (seq, commentary) => {
      setBalls((prev) => prev.map((b) => (b.seq === seq ? { ...b, commentary } : b)));
    },
    onChat: (message) => {
      setChatMessages((prev) => {
        if (prev.some((m) => m.id === message.id)) return prev;
        return [...prev, message].slice(-80);
      });
    },
    onPredictionResult: (result) => {
      setLatestResult(result);
      if (token) {
        api
          .getMyPredictions(matchId, token)
          .then((res) => setPredictions(res.predictions))
          .catch(() => {});
      }
    },
    onLeaderboard: (lb) => setLeaderboard(lb),
    onInningsSummary: (summary) => {
      setSummaries((prev) => {
        const filtered = prev.filter((s) => s.innings !== summary.innings);
        return [...filtered, summary].sort((a, b) => a.innings - b.innings);
      });
    },
    onScorecard: (sc) => {
      setScorecard(sc);
      setIsOfflineCached(false);
      if (matchId === DEFAULT_MATCH_ID) {
        saveOfflineScorecard(sc);
      }
      if (sc.lastSeq === 0) {
        setBalls([]);
        setSummaries([]);
      }
    },
  });

  const handleAuthSuccess = (newToken: string, newUser: User) => {
    localStorage.setItem(TOKEN_KEY, newToken);
    setToken(newToken);
    setUser(newUser);
  };

  const handleLogout = () => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
    setPredictions([]);
  };

  const handleMatchCreated = (created: MatchListItem) => {
    setMatches((prev) => {
      if (prev.some((m) => m.id === created.id)) return prev;
      return [...prev, created];
    });
    setMatchId(created.id);
  };

  return (
    <div className="min-h-screen bg-pitch-950 text-slate-100">
      <HeaderBar
        connectionState={connectionState}
        replayedCount={replayedCount}
        latencyMs={latencyMs}
        wicketAlertsEnabled={wicketAlertsEnabled}
        onToggleWicketAlerts={() => void handleToggleWicketAlerts()}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
      />

      <main className="mx-auto max-w-5xl space-y-4 px-3 py-4 sm:px-5 sm:py-6">
        {/* Multi-Match Switcher */}
        <MatchSelector
          matches={matches}
          activeMatchId={matchId}
          onSelect={(nextId) => {
            if (nextId !== matchId) setMatchId(nextId);
          }}
        />

        {/* Broadcast Scoreboard */}
        <Scoreboard
          scorecard={scorecard}
          summaries={summaries}
          isOfflineCached={isOfflineCached}
          loading={loading}
        />

        {/* Admin-only Control Panel */}
        {user?.role === 'admin' && token && (
          <AdminPanel
            matchId={matchId}
            token={token}
            onMatchCreated={handleMatchCreated}
          />
        )}

        {/* Tab Bar */}
        <nav
          role="tablist"
          aria-label="Match centre sections"
          className="flex gap-1.5 overflow-x-auto rounded-2xl border border-pitch-800 bg-pitch-900 p-1.5"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`panel-${tab.key}`}
                id={`tab-${tab.key}`}
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex min-w-0 flex-1 items-center justify-center gap-1 sm:gap-1.5 rounded-xl px-2 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                  active
                    ? 'bg-emerald-500 text-pitch-950 shadow-sm'
                    : 'text-slate-300 hover:bg-pitch-800 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate sm:hidden">{tab.shortLabel}</span>
                <span className="hidden whitespace-nowrap sm:inline">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active Tab Panel */}
        <div
          id={`panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`tab-${activeTab}`}
        >
          {activeTab === 'live' && <LiveFeedTab balls={balls} />}
          {activeTab === 'predictions' && (
            <PredictionsTab
              matchId={matchId}
              scorecard={scorecard}
              user={user}
              token={token}
              predictions={predictions}
              latestResult={latestResult}
              onPredictionCreated={(p) => setPredictions((prev) => [...prev, p])}
              onRequireAuth={() => setAuthModalOpen(true)}
            />
          )}
          {activeTab === 'leaderboard' && (
            <LeaderboardTab leaderboard={leaderboard} currentUserId={user?.id} />
          )}
          {activeTab === 'chat' && (
            <ChatTab
              matchId={matchId}
              messages={chatMessages}
              user={user}
              token={token}
              onRequireAuth={() => setAuthModalOpen(true)}
            />
          )}
          {activeTab === 'ask' && <AskTab matchId={matchId} />}
        </div>
      </main>

      <footer className="mx-auto max-w-5xl px-4 pb-8 pt-2 text-center text-[11px] text-slate-500">
        Krikbuzz Live &bull; India AI Open Round 2 &bull; Real-time WebSocket replay &bull; PWA offline-ready
      </footer>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
}
