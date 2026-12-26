/**
 * Sliding-window per-key rate limiter.
 * Used for fan chat: max 5 messages per 10 seconds per user -> HTTP 429.
 */
export class SlidingWindowRateLimiter {
  private readonly timestamps = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number
  ) {}

  /**
   * Checks and records an attempt for `key` at `nowMs`.
   * Returns allowed=false with retryAfterMs when limit is exceeded.
   */
  check(key: string, nowMs: number = Date.now()): {
    allowed: boolean;
    remaining: number;
    retryAfterMs: number;
  } {
    const cutoff = nowMs - this.windowMs;
    const history = (this.timestamps.get(key) ?? []).filter((ts) => ts > cutoff);

    if (history.length >= this.maxRequests) {
      const oldest = history[0];
      const retryAfterMs = Math.max(0, oldest + this.windowMs - nowMs);
      this.timestamps.set(key, history);
      return { allowed: false, remaining: 0, retryAfterMs };
    }

    history.push(nowMs);
    this.timestamps.set(key, history);

    // Opportunistic cleanup so map stays small in long-running processes
    if (this.timestamps.size > 5000) {
      for (const [k, list] of this.timestamps.entries()) {
        const fresh = list.filter((ts) => ts > cutoff);
        if (fresh.length === 0) this.timestamps.delete(k);
        else this.timestamps.set(k, fresh);
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - history.length),
      retryAfterMs: 0,
    };
  }

  reset(key?: string): void {
    if (key) this.timestamps.delete(key);
    else this.timestamps.clear();
  }
}
