import { describe, expect, it } from 'vitest';
import {
  bucketForRuns,
  isOverLocked,
  scorePrediction,
} from '../apps/api/src/domain/predictions.js';
import type { BallEvent } from '../apps/api/src/types.js';

function ballAt(seq: number, over: number, isLegal = true, extraType: BallEvent['extraType'] = 'none'): BallEvent {
  return {
    id: `b-${seq}`,
    matchId: 'demo',
    seq,
    innings: 1,
    over,
    ballInOver: isLegal ? ((seq - 1) % 6) + 1 : 0,
    battingTeam: 'India',
    bowlingTeam: 'Australia',
    batter: 'Rohit Sharma',
    nonStriker: 'Virat Kohli',
    bowler: 'Pat Cummins',
    runsOffBat: 1,
    extraRuns: isLegal ? 0 : 1,
    totalRuns: 1,
    extraType,
    isLegal,
    wicket: false,
    wicketType: null,
    dismissedBatter: null,
    commentary: null,
    createdAt: new Date().toISOString(),
  };
}

describe('Predictions locking & scoring', () => {
  it('maps runs to correct buckets', () => {
    expect(bucketForRuns(0)).toBe('0-5');
    expect(bucketForRuns(5)).toBe('0-5');
    expect(bucketForRuns(6)).toBe('6-10');
    expect(bucketForRuns(10)).toBe('6-10');
    expect(bucketForRuns(11)).toBe('11+');
    expect(bucketForRuns(24)).toBe('11+');
  });

  it('scores exact = 10, adjacent = 3, far = 0', () => {
    expect(scorePrediction('0-5', 3)).toEqual({ points: 10, outcome: 'exact', actualBucket: '0-5' });
    expect(scorePrediction('6-10', 8)).toEqual({ points: 10, outcome: 'exact', actualBucket: '6-10' });
    expect(scorePrediction('11+', 15)).toEqual({ points: 10, outcome: 'exact', actualBucket: '11+' });

    expect(scorePrediction('0-5', 7)).toEqual({ points: 3, outcome: 'near', actualBucket: '6-10' });
    expect(scorePrediction('6-10', 4)).toEqual({ points: 3, outcome: 'near', actualBucket: '0-5' });
    expect(scorePrediction('6-10', 12)).toEqual({ points: 3, outcome: 'near', actualBucket: '11+' });
    expect(scorePrediction('11+', 9)).toEqual({ points: 3, outcome: 'near', actualBucket: '6-10' });

    expect(scorePrediction('0-5', 14)).toEqual({ points: 0, outcome: 'miss', actualBucket: '11+' });
    expect(scorePrediction('11+', 2)).toEqual({ points: 0, outcome: 'miss', actualBucket: '0-5' });
  });

  it('locks over as soon as ball 1 (even a wide) has been bowled', () => {
    expect(
      isOverLocked({ currentInnings: 1, oversLimit: 20, inningsBalls: [] }, 1, 1).locked
    ).toBe(false);

    // Wide on first ball of over 1 locks over 1, leaves over 2 open
    const afterWide = [ballAt(1, 1, false, 'wide')];
    expect(
      isOverLocked({ currentInnings: 1, oversLimit: 20, inningsBalls: afterWide }, 1, 1).locked
    ).toBe(true);
    expect(
      isOverLocked({ currentInnings: 1, oversLimit: 20, inningsBalls: afterWide }, 1, 2).locked
    ).toBe(false);

    // Past innings always locked
    expect(
      isOverLocked({ currentInnings: 2, oversLimit: 20, inningsBalls: [] }, 1, 10).locked
    ).toBe(true);
  });
});
