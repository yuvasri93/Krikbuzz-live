import { EventEmitter } from 'node:events';
import { Redis } from 'ioredis';
import { config } from '../config.js';
import type { WsOutboundMessage } from '../types.js';

export type PubSubHandler = (matchId: string, message: WsOutboundMessage) => void;

const CHANNEL_PREFIX = 'krikbuzz:match:';

/**
 * Realtime Pub/Sub adapter (G1).
 * Uses Redis Pub/Sub via ioredis when REDIS_URL is configured so WebSocket fan-out
 * works horizontally across 2+ API server instances.
 * Gracefully falls back to an in-memory EventEmitter if REDIS_URL is absent or unreachable.
 */
export class RealtimePubSub {
  private readonly localBus = new EventEmitter();
  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;
  private mode: 'redis' | 'memory' = 'memory';
  private handler: PubSubHandler | null = null;

  constructor() {
    this.localBus.setMaxListeners(0);
  }

  getMode(): 'redis' | 'memory' {
    return this.mode;
  }

  async init(onMessage: PubSubHandler): Promise<void> {
    this.handler = onMessage;

    if (!config.redisUrl) {
      console.log('[pubsub] REDIS_URL not set; using in-memory EventEmitter fan-out.');
      this.mode = 'memory';
      this.localBus.on('message', onMessage);
      return;
    }

    try {
      const pub = new Redis(config.redisUrl, {
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
        lazyConnect: true,
        retryStrategy: (times: number) => (times > 3 ? null : Math.min(times * 250, 1000)),
      });
      const sub = new Redis(config.redisUrl, {
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
        lazyConnect: true,
        retryStrategy: (times: number) => (times > 3 ? null : Math.min(times * 250, 1000)),
      });

      pub.on('error', (err: Error) => {
        console.warn('[pubsub] Redis publisher error:', err.message);
      });
      sub.on('error', (err: Error) => {
        console.warn('[pubsub] Redis subscriber error:', err.message);
      });

      await Promise.all([pub.connect(), sub.connect()]);
      await sub.psubscribe(`${CHANNEL_PREFIX}*`);

      sub.on('pmessage', (_pattern: string, channel: string, raw: string) => {
        const matchId = channel.slice(CHANNEL_PREFIX.length);
        try {
          const parsed = JSON.parse(raw) as WsOutboundMessage;
          this.handler?.(matchId, parsed);
        } catch (err) {
          console.warn('[pubsub] Failed to parse Redis message:', (err as Error).message);
        }
      });

      this.pubClient = pub;
      this.subClient = sub;
      this.mode = 'redis';
      console.log('[pubsub] Connected to Redis Pub/Sub adapter (multi-instance fan-out enabled).');
    } catch (err) {
      console.warn(
        `[pubsub] Redis unavailable (${(err as Error).message}); falling back to in-memory EventEmitter.`
      );
      this.mode = 'memory';
      this.localBus.on('message', onMessage);
    }
  }

  async publish(matchId: string, message: WsOutboundMessage): Promise<void> {
    if (this.mode === 'redis' && this.pubClient) {
      try {
        await this.pubClient.publish(`${CHANNEL_PREFIX}${matchId}`, JSON.stringify(message));
        return;
      } catch (err) {
        console.warn('[pubsub] Redis publish failed, delivering locally:', (err as Error).message);
      }
    }
    this.localBus.emit('message', matchId, message);
  }

  async close(): Promise<void> {
    this.localBus.removeAllListeners();
    if (this.subClient) {
      try {
        await this.subClient.quit();
      } catch {
        this.subClient.disconnect();
      }
      this.subClient = null;
    }
    if (this.pubClient) {
      try {
        await this.pubClient.quit();
      } catch {
        this.pubClient.disconnect();
      }
      this.pubClient = null;
    }
  }
}
