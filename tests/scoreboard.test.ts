import { describe, expect, it } from 'vitest';
import {
  computeInningsScorecard,
  computeRunRate,
  formatOvers,
  isLegalDelivery,
} from '../apps/api/src/domain/scoreboard.js';
import type { BallEvent } from '../apps/api/src/types.js';

function makeBall(overrides: Partial<BallEvent> & { seq: number }): BallEvent {
  return {
    id: `b-${overrides.seq}`,
    matchId: 'demo',
    innings: 1,
    over: 1,
    ballInOver: 1,
    battingTeam: 'India',
    bowlingTeam: 'Australia',
    batter: 'Rohit Sharma',
    nonStriker: 'Yashasvi Jaiswal',
    bowler: 'Mitchell Starc',
    runsOffBat: 0,
    extraRuns: 0,
    totalRuns: 0,
    extraType: 'none',
    isLegal: true,
    wicket: false,
    wicketType: null,
    dismissedBatter: null,
    commentary: null,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('Scoreboard math', () => {
  it('formats overs accurately from legal ball count', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(14)).toBe('2.2');
    expect(formatOvers(120)).toBe('20.0');
  });

  it('computes run rate correctly and handles 0 balls safely', () => {
    expect(computeRunRate(10, 0)).toBe(0);
    expect(computeRunRate(9, 6)).toBe(9);
    expect(computeRunRate(15, 9)).toBe(10);
    expect(computeRunRate(10, 7)).toBe(8.57);
  });

  it('treats wides and no-balls as illegal deliveries', () => {
    expect(isLegalDelivery('none')).toBe(true);
    expect(isLegalDelivery('bye')).toBe(true);
    expect(isLegalDelivery('legbye')).toBe(true);
    expect(isLegalDelivery('wide')).toBe(false);
    expect(isLegalDelivery('noball')).toBe(false);
  });

  it('does NOT increment legal balls, overs, or batter balls on wides', () => {
    const balls: BallEvent[] = [
      makeBall({ seq: 1, ballInOver: 1, runsOffBat: 4, totalRuns: 4 }),
      makeBall({ seq: 2, ballInOver: 1, extraType: 'wide', extraRuns: 1, totalRuns: 1, isLegal: false }),
      makeBall({ seq: 3, ballInOver: 1, extraType: 'noball', runsOffBat: 2, extraRuns: 1, totalRuns: 3, isLegal: false }),
      makeBall({ seq: 4, ballInOver: 2, runsOffBat: 1, totalRuns: 1 }),
    ];

    const sc = computeInningsScorecard(1, 'India', 'Australia', balls);
    expect(sc.runs).toBe(9);
    expect(sc.extras).toBe(2);
    expect(sc.legalBalls).toBe(2);
    expect(sc.overs).toBe('0.2');
    expect(sc.runRate).toBe(27);

    const rohit = sc.batters.find((b) => b.name === 'Rohit Sharma')!;
    // Faced seq 1 (legal), seq 3 (noball counts as ball faced), seq 4 (legal); wide does NOT count
    expect(rohit.balls).toBe(3);
    expect(rohit.runs).toBe(7);

    const starc = sc.bowlers.find((b) => b.name === 'Mitchell Starc')!;
    expect(starc.legalBalls).toBe(2);
    expect(starc.overs).toBe('0.2');
    expect(starc.runsConceded).toBe(9);
  });

  it('does NOT charge leg-byes/byes to bowler runs conceded', () => {
    const balls: BallEvent[] = [
      makeBall({ seq: 1, ballInOver: 1, extraType: 'legbye', extraRuns: 2, totalRuns: 2, isLegal: true }),
      makeBall({ seq: 2, ballInOver: 2, runsOffBat: 0, totalRuns: 0, wicket: true, wicketType: 'bowled' }),
    ];

    const sc = computeInningsScorecard(1, 'India', 'Australia', balls);
    expect(sc.runs).toBe(2);
    expect(sc.wickets).toBe(1);
    expect(sc.legalBalls).toBe(2);
    const starc = sc.bowlers[0];
    expect(starc.runsConceded).toBe(0);
    expect(starc.wickets).toBe(1);
  });
});
