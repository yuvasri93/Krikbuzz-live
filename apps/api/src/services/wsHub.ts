import type { Server as HttpServer, IncomingMessage } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { BallEvent, MatchScorecard, WsOutboundMessage } from '../types.js';
import type { RealtimePubSub } from './pubsub.js';

interface ClientState {
  ws: WebSocket;
  matchId: string;
  replaying: boolean;
  buffer: WsOutboundMessage[];
  sentBallSeqs: Set<number>;
  lastBallSeqSent: number;
}

export interface WsHubDependencies {
  getBallsSince: (matchId: string, since: number) => Promise<BallEvent[]>;
  getScorecard: (matchId: string) => Promise<MatchScorecard | null>;
  pubsub: RealtimePubSub;
}

/**
 * Native WebSocket hub mounted at /ws?matchId=<id>&since=<seq>.
 *
 * Guarantees gap-free, duplicate-free replay on reconnect:
 * 1. Register client immediately with `replaying = true` so concurrent live events go to `buffer`.
 * 2. Fetch all missed balls (`seq > since`, ordered ASC) from the datastore.
 * 3. Send every missed ball FIRST, recording each `seq` in `lastBallSeqSent`.
 * 4. Drain `buffer`, skipping any ball with `seq <= lastBallSeqSent` (dedupe).
 * 5. Switch to direct live streaming.
 */
export class WsHub {
  private wss: WebSocketServer | null = null;
  private readonly clientsByMatch = new Map<string, Set<ClientState>>();
  private readonly heartbeatTimer: NodeJS.Timeout;

  constructor(private readonly deps: WsHubDependencies) {
    this.heartbeatTimer = setInterval(() => {
      for (const clients of this.clientsByMatch.values()) {
        for (const client of clients) {
          if (client.ws.readyState === WebSocket.OPEN) {
            client.ws.ping();
          }
        }
      }
    }, 30_000);
    this.heartbeatTimer.unref?.();
  }

  attach(server: HttpServer): void {
    this.wss = new WebSocketServer({ server, path: '/ws' });

    this.wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      void this.handleConnection(ws, req);
    });

    this.wss.on('error', (err: Error) => {
      console.error('[wsHub] WebSocketServer error:', err.message);
    });
  }

  getConnectedCount(matchId?: string): number {
    if (matchId) return this.clientsByMatch.get(matchId)?.size ?? 0;
    let total = 0;
    for (const set of this.clientsByMatch.values()) total += set.size;
    return total;
  }

  /**
   * Publishes a message across Redis Pub/Sub (or local EventEmitter) to all server instances.
   */
  async broadcast(matchId: string, message: WsOutboundMessage): Promise<void> {
    await this.deps.pubsub.publish(matchId, message);
  }

  /**
   * Delivers a pub/sub message to sockets attached to this server instance.
   */
  deliverLocal(matchId: string, message: WsOutboundMessage): void {
    const clients = this.clientsByMatch.get(matchId);
    if (!clients || clients.size === 0) return;

    const payload = JSON.stringify(message);

    for (const client of clients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;

      if (client.replaying) {
        client.buffer.push(message);
        continue;
      }

      if (message.type === 'ball') {
        if (message.seq <= client.lastBallSeqSent || client.sentBallSeqs.has(message.seq)) {
          continue;
        }
        client.lastBallSeqSent = message.seq;
        client.sentBallSeqs.add(message.seq);
      }

      client.ws.send(payload);
    }
  }

  private async handleConnection(ws: WebSocket, req: IncomingMessage): Promise<void> {
    const url = new URL(req.url ?? '/ws', 'http://localhost');
    const matchId = url.searchParams.get('matchId')?.trim() || 'demo';
    const sinceParam = url.searchParams.get('since');
    const hasSince = sinceParam !== null && sinceParam.trim() !== '';
    const since = hasSince ? Number(sinceParam) : NaN;
    const validSince = hasSince && Number.isFinite(since) && since >= 0;

    const state: ClientState = {
      ws,
      matchId,
      replaying: validSince,
      buffer: [],
      sentBallSeqs: new Set<number>(),
      lastBallSeqSent: validSince ? since : -1,
    };

    let set = this.clientsByMatch.get(matchId);
    if (!set) {
      set = new Set();
      this.clientsByMatch.set(matchId, set);
    }
    set.add(state);

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(String(raw)) as { type?: string; ts?: number };
        if (parsed.type === 'ping' && typeof parsed.ts === 'number' && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'pong', ts: parsed.ts, serverTs: Date.now() }));
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    const cleanup = () => {
      const matchClients = this.clientsByMatch.get(matchId);
      if (matchClients) {
        matchClients.delete(state);
        if (matchClients.size === 0) this.clientsByMatch.delete(matchId);
      }
    };

    ws.on('close', cleanup);
    ws.on('error', cleanup);

    try {
      // 1) Replay missed balls strictly before flushing live buffer
      if (validSince) {
        const missedBalls = await this.deps.getBallsSince(matchId, since);
        missedBalls.sort((a, b) => a.seq - b.seq);

        for (const ball of missedBalls) {
          if (ws.readyState !== WebSocket.OPEN) return;
          if (ball.seq <= state.lastBallSeqSent || state.sentBallSeqs.has(ball.seq)) continue;
          const ballMsg: WsOutboundMessage = { ...ball, type: 'ball', seq: ball.seq };
          ws.send(JSON.stringify(ballMsg));
          state.lastBallSeqSent = ball.seq;
          state.sentBallSeqs.add(ball.seq);
        }

        // Send initial scorecard snapshot after replay so UI state is consistent
        const scorecard = await this.deps.getScorecard(matchId);
        if (scorecard && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'scorecard', matchId, scorecard } satisfies WsOutboundMessage));
        }

        // 2) Flush buffered live events that arrived during replay (deduped by seq)
        const pending = state.buffer;
        state.buffer = [];
        for (const msg of pending) {
          if (ws.readyState !== WebSocket.OPEN) return;
          if (msg.type === 'ball') {
            if (msg.seq <= state.lastBallSeqSent || state.sentBallSeqs.has(msg.seq)) continue;
            state.lastBallSeqSent = msg.seq;
            state.sentBallSeqs.add(msg.seq);
          }
          ws.send(JSON.stringify(msg));
        }

        state.replaying = false;
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'replay_done',
              matchId,
              replayedCount: missedBalls.length,
              lastSeq: state.lastBallSeqSent,
            } satisfies WsOutboundMessage)
          );
        }
      } else {
        // Fresh live subscriber without `since`: send current scorecard snapshot immediately
        const scorecard = await this.deps.getScorecard(matchId);
        if (scorecard && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'scorecard', matchId, scorecard } satisfies WsOutboundMessage));
        }
      }
    } catch (err) {
      console.error(`[wsHub] Failed during connection init for match ${matchId}:`, (err as Error).message);
      state.replaying = false;
      state.buffer = [];
    }
  }

  async close(): Promise<void> {
    clearInterval(this.heartbeatTimer);
    for (const clients of this.clientsByMatch.values()) {
      for (const client of clients) {
        try {
          client.ws.close(1001, 'Server shutting down');
        } catch {
          // ignore
        }
      }
    }
    this.clientsByMatch.clear();

    if (this.wss) {
      await new Promise<void>((resolve) => {
        this.wss?.close(() => resolve());
      });
      this.wss = null;
    }
  }
}
