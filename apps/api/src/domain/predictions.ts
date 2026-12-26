import type { BallEvent, PredictionBucket, PredictionOutcome } from '../types.js';

export const BUCKETS: readonly PredictionBucket[] = ['0-5', '6-10', '11+'] as const;

export function isValidBucket(value: unknown): value is PredictionBucket {
  return value === '0-5' || value === '6-10' || value === '11+';
}

/**
 * Maps total runs scored in an over to its prediction bucket.
 */
export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

/**
 * Scores a fan prediction against actual over runs:
 *  - Exact bucket match: 10 points
 *  - Adjacent bucket match (0-5 <-> 6-10, 6-10 <-> 11+): 3 points
 *  - Otherwise: 0 points
 */
export function scorePrediction(
  predicted: PredictionBucket,
  actualRuns: number
): { points: number; outcome: PredictionOutcome; actualBucket: PredictionBucket } {
  const actualBucket = bucketForRuns(actualRuns);
  const predictedIdx = BUCKETS.indexOf(predicted);
  const actualIdx = BUCKETS.indexOf(actualBucket);
  const distance = Math.abs(predictedIdx - actualIdx);

  if (distance === 0) {
    return { points: 10, outcome: 'exact', actualBucket };
  }
  if (distance === 1) {
    return { points: 3, outcome: 'near', actualBucket };
  }
  return { points: 0, outcome: 'miss', actualBucket };
}

/**
 * Returns true if the target (innings, over) has already started or completed and is therefore locked.
 * Handles edge case where the very first delivery of an over is a wide or no-ball.
 */
export function isOverLocked(
  params: {
    currentInnings: number;
    oversLimit: number;
    inningsBalls: BallEvent[];
  },
  targetInnings: number,
  targetOver: number
): { locked: boolean; reason?: string } {
  if (targetInnings < 1 || targetInnings > 2) {
    return { locked: true, reason: 'Innings must be 1 or 2.' };
  }
  if (targetOver < 1 || targetOver > params.oversLimit) {
    return { locked: true, reason: `Over must be between 1 and ${params.oversLimit}.` };
  }

  // Past innings are always locked
  if (targetInnings < params.currentInnings) {
    return { locked: true, reason: `Innings ${targetInnings} has already completed.` };
  }

  // Future innings (e.g., predicting innings 2 while innings 1 is live) are open
  if (targetInnings > params.currentInnings) {
    return { locked: false };
  }

  // Same innings: check if any delivery (legal or extra) has been bowled in or past targetOver
  const hasDeliveryInOrPastOver = params.inningsBalls.some((b) => b.over >= targetOver);
  if (hasDeliveryInOrPastOver) {
    return { locked: true, reason: `Over ${targetOver} has already started and is locked.` };
  }

  const legalBalls = params.inningsBalls.filter((b) => b.isLegal).length;
  if (legalBalls > (targetOver - 1) * 6) {
    return { locked: true, reason: `Over ${targetOver} has already started and is locked.` };
  }

  return { locked: false };
}
