'use client';

import { useEffect, useRef, useState } from 'react';
import { WS_URL } from './api';
import type {
  BallEvent,
  ChatMessage,
  ConnectionState,
  InningsSummary,
  LeaderboardEntry,
  MatchScorecard,
  PredictionResultBroadcast,
} from './types';

interface UseMatchSocketOptions {
  matchId: string;
  initialLastSeq: number;
  onBall: (ball: BallEvent, isReplay: boolean) => void;
  onCommentary: (seq: number, commentary: string) => void;
  onChat: (message: ChatMessage) => void;
  onPredictionResult: (result: PredictionResultBroadcast) => void;
  onLeaderboard: (leaderboard: LeaderboardEntry[]) => void;
  onInningsSummary: (summary: InningsSummary) => void;
  onScorecard: (scorecard: MatchScorecard) => void;
}

export function useMatchSocket(options: UseMatchSocketOptions) {
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [replayedCount, setReplayedCount] = useState(0);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [lastSeq, setLastSeq] = useState(options.initialLastSeq);

  const lastSeqRef = useRef(options.initialLastSeq);
  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  // Track active matchId so switching matches cleanly resets seq tracking
  const prevMatchIdRef = useRef(options.matchId);
  if (prevMatchIdRef.current !== options.matchId) {
    prevMatchIdRef.current = options.matchId;
    lastSeqRef.current = 0;
  }

  // Keep lastSeqRef in sync only if HTTP hydration returned balls for the current match
  useEffect(() => {
    if (options.initialLastSeq > lastSeqRef.current) {
      lastSeqRef.current = options.initialLastSeq;
      setLastSeq(options.initialLastSeq);
    }
  }, [options.initialLastSeq]);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let attempt = 0;
    let disposed = false;
    let isInitialConnect = true;
    lastSeqRef.current = 0;
    setLastSeq(0);

    const connect = () => {
      if (disposed) return;

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setConnectionState('offline');
        return;
      }

      const since = lastSeqRef.current;
      setConnectionState(isInitialConnect ? 'connecting' : 'reconnecting');

      const wsUrl = `${WS_URL}?matchId=${encodeURIComponent(options.matchId)}&since=${since}`;
      ws = new WebSocket(wsUrl);
      let replayMode = since >= 0 && !isInitialConnect;
      let replayCounter = 0;

      ws.onopen = () => {
        attempt = 0;
        isInitialConnect = false;
        if (replayMode) {
          setConnectionState('replaying');
          setReplayedCount(0);
        } else {
          setConnectionState('live');
        }

        // Send immediate ping for latency pill, then every 5s
        const sendPing = () => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
          }
        };
        sendPing();
        pingTimer = setInterval(sendPing, 5000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
          const type = msg.type;

          if (type === 'pong' && typeof msg.ts === 'number') {
            setLatencyMs(Math.max(1, Math.round(Date.now() - msg.ts)));
            return;
          }

          if (type === 'replay_done') {
            const count = typeof msg.replayedCount === 'number' ? msg.replayedCount : replayCounter;
            if (count > 0) {
              setReplayedCount(count);
              setConnectionState('replaying');
              setTimeout(() => {
                if (!disposed) setConnectionState('live');
              }, 1600);
            } else {
              setConnectionState('live');
            }
            replayMode = false;
            return;
          }

          if (type === 'ball') {
            const ball = msg as unknown as BallEvent;
            if (typeof ball.seq === 'number') {
              // Deduplicate strictly by seq
              if (ball.seq <= lastSeqRef.current) return;
              lastSeqRef.current = ball.seq;
              setLastSeq(ball.seq);
            }
            if (replayMode) {
              replayCounter += 1;
              setReplayedCount(replayCounter);
            }
            callbacksRef.current.onBall(ball, replayMode);
            return;
          }

          if (type === 'commentary' && typeof msg.seq === 'number' && typeof msg.commentary === 'string') {
            callbacksRef.current.onCommentary(msg.seq, msg.commentary);
            return;
          }

          if (type === 'chat' && msg.message) {
            callbacksRef.current.onChat(msg.message as ChatMessage);
            return;
          }

          if (type === 'prediction_result') {
            callbacksRef.current.onPredictionResult(msg as unknown as PredictionResultBroadcast);
            return;
          }

          if (type === 'leaderboard' && Array.isArray(msg.leaderboard)) {
            callbacksRef.current.onLeaderboard(msg.leaderboard as LeaderboardEntry[]);
            return;
          }

          if (type === 'innings_summary' && msg.summary) {
            callbacksRef.current.onInningsSummary(msg.summary as InningsSummary);
            return;
          }

          if (type === 'scorecard' && msg.scorecard) {
            const sc = msg.scorecard as MatchScorecard;
            // Detect match reset (lastSeq went back to 0)
            if (sc.lastSeq === 0 && lastSeqRef.current > 0) {
              lastSeqRef.current = 0;
              setLastSeq(0);
            }
            callbacksRef.current.onScorecard(sc);
          }
        } catch {
          // Ignore malformed message
        }
      };

      const scheduleReconnect = () => {
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (disposed) return;
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setConnectionState('offline');
          return;
        }
        setConnectionState('reconnecting');
        const delayMs = Math.min(10_000, 600 * Math.pow(1.8, attempt));
        attempt += 1;
        reconnectTimer = setTimeout(connect, delayMs);
      };

      ws.onclose = scheduleReconnect;
      ws.onerror = () => {
        ws?.close();
      };
    };

    const handleOnline = () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      attempt = 0;
      connect();
    };
    const handleOffline = () => {
      setConnectionState('offline');
      ws?.close();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      disposed = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      ws?.close();
    };
  }, [options.matchId]);

  return { connectionState, replayedCount, latencyMs, lastSeq };
}
