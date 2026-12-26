import { describe, expect, it } from 'vitest';
import { SlidingWindowRateLimiter } from '../apps/api/src/domain/rateLimit.js';

describe('SlidingWindowRateLimiter', () => {
  it('allows 5 messages within 10 seconds and blocks the 6th', () => {
    const limiter = new SlidingWindowRateLimiter(5, 10_000);
    const t0 = 1_000_000;

    for (let i = 0; i < 5; i += 1) {
      const res = limiter.check('user-1', t0 + i * 500);
      expect(res.allowed).toBe(true);
    }

    const sixth = limiter.check('user-1', t0 + 3_000);
    expect(sixth.allowed).toBe(false);
    expect(sixth.retryAfterMs).toBeGreaterThan(0);

    // Different user has independent quota
    expect(limiter.check('user-2', t0 + 3_000).allowed).toBe(true);
  });

  it('recovers capacity once the 10-second window rolls over', () => {
    const limiter = new SlidingWindowRateLimiter(5, 10_000);
    const t0 = 2_000_000;

    for (let i = 0; i < 5; i += 1) {
      expect(limiter.check('user-1', t0).allowed).toBe(true);
    }
    expect(limiter.check('user-1', t0 + 9_999).allowed).toBe(false);
    expect(limiter.check('user-1', t0 + 10_001).allowed).toBe(true);
  });
});
