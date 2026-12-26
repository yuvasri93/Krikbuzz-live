import type {
  BallEvent,
  BatterStats,
  BowlerStats,
  GroundedMatchStats,
  InningsScorecard,
  MatchRecord,
  MatchScorecard,
  OverSummary,
} from '../types.js';

/**
 * Formats legal balls into cricket over notation (e.g., 14 legal balls -> "2.2").
 * Wides and no-balls do NOT increment legalBalls.
 */
export function formatOvers(legalBalls: number): string {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safeBalls / 6);
  const remainder = safeBalls % 6;
  return `${completedOvers}.${remainder}`;
}

/**
 * Computes cricket run rate as runs per over (rounded to 2 decimal places).
 */
export function computeRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

/**
 * Determines whether a delivery is a legal ball that increments overs & ball-in-over.
 * Wides and no-balls are illegal deliveries and must be re-bowled.
 */
export function isLegalDelivery(extraType: BallEvent['extraType']): boolean {
  return extraType !== 'wide' && extraType !== 'noball';
}

/**
 * Short display token for a ball in the over pill strip.
 */
export function formatBallBadge(ball: Pick<BallEvent, 'wicket' | 'extraType' | 'runsOffBat' | 'totalRuns'>): string {
  if (ball.wicket) return 'W';
  if (ball.extraType === 'wide') return ball.totalRuns > 1 ? `${ball.totalRuns}Wd` : 'Wd';
  if (ball.extraType === 'noball') return ball.totalRuns > 1 ? `${ball.totalRuns}Nb` : 'Nb';
  if (ball.extraType === 'bye') return `${ball.totalRuns}B`;
  if (ball.extraType === 'legbye') return `${ball.totalRuns}Lb`;
  return String(ball.runsOffBat);
}

/**
 * Builds a complete innings scorecard from ordered BallEvent records.
 */
export function computeInningsScorecard(
  innings: number,
  battingTeam: string,
  bowlingTeam: string,
  balls: BallEvent[]
): InningsScorecard {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extras = 0;

  const batterMap = new Map<string, BatterStats>();
  const bowlerMap = new Map<string, BowlerStats>();
  const overMap = new Map<number, OverSummary>();

  const ensureBatter = (name: string): BatterStats => {
    let b = batterMap.get(name);
    if (!b) {
      b = { name, runs: 0, balls: 0, fours: 0, sixes: 0, strikeRate: 0, isOut: false, dismissal: null };
      batterMap.set(name, b);
    }
    return b;
  };

  const ensureBowler = (name: string): BowlerStats => {
    let bw = bowlerMap.get(name);
    if (!bw) {
      bw = { name, legalBalls: 0, overs: '0.0', runsConceded: 0, wickets: 0, economy: 0 };
      bowlerMap.set(name, bw);
    }
    return bw;
  };

  const ensureOver = (overNum: number): OverSummary => {
    let ov = overMap.get(overNum);
    if (!ov) {
      ov = { innings, over: overNum, runs: 0, wickets: 0, legalBalls: 0, extras: 0, events: [] };
      overMap.set(overNum, ov);
    }
    return ov;
  };

  let lastBall: BallEvent | null = null;

  for (const ball of balls) {
    lastBall = ball;
    const legal = ball.isLegal && isLegalDelivery(ball.extraType);

    runs += ball.totalRuns;
    extras += ball.extraRuns;
    if (legal) legalBalls += 1;
    if (ball.wicket) wickets += 1;

    // Batter stats: wides do NOT count as balls faced by batter.
    const batter = ensureBatter(ball.batter);
    ensureBatter(ball.nonStriker);
    if (ball.extraType !== 'wide') {
      batter.balls += 1;
    }
    batter.runs += ball.runsOffBat;
    if (ball.runsOffBat === 4) batter.fours += 1;
    if (ball.runsOffBat === 6) batter.sixes += 1;
    batter.strikeRate = batter.balls > 0 ? Number(((batter.runs * 100) / batter.balls).toFixed(1)) : 0;

    if (ball.wicket) {
      const dismissedName = ball.dismissedBatter || ball.batter;
      const dismissedBatter = ensureBatter(dismissedName);
      dismissedBatter.isOut = true;
      dismissedBatter.dismissal = ball.wicketType || 'out';
    }

    // Bowler stats: byes and leg-byes do NOT count against bowler runs conceded.
    const bowler = ensureBowler(ball.bowler);
    if (legal) bowler.legalBalls += 1;
    const bowlerConceded =
      ball.extraType === 'bye' || ball.extraType === 'legbye' ? 0 : ball.totalRuns;
    bowler.runsConceded += bowlerConceded;
    if (ball.wicket && ball.wicketType !== 'run out') {
      bowler.wickets += 1;
    }
    bowler.overs = formatOvers(bowler.legalBalls);
    bowler.economy = computeRunRate(bowler.runsConceded, bowler.legalBalls);

    // Over summary
    const ov = ensureOver(ball.over);
    ov.runs += ball.totalRuns;
    ov.extras += ball.extraRuns;
    if (legal) ov.legalBalls += 1;
    if (ball.wicket) ov.wickets += 1;
    ov.events.push(formatBallBadge(ball));
  }

  const overSummaries = Array.from(overMap.values()).sort((a, b) => a.over - b.over);
  const currentOverNumber = Math.floor(legalBalls / 6) + 1;
  const activeOverSummary = overMap.get(currentOverNumber);

  return {
    innings,
    battingTeam,
    bowlingTeam,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: computeRunRate(runs, legalBalls),
    extras,
    batters: Array.from(batterMap.values()),
    bowlers: Array.from(bowlerMap.values()),
    currentStriker: lastBall ? lastBall.batter : null,
    currentNonStriker: lastBall ? lastBall.nonStriker : null,
    currentBowler: lastBall ? lastBall.bowler : null,
    currentOverBalls: activeOverSummary ? activeOverSummary.events : [],
    overSummaries,
  };
}

/**
 * Computes full match scorecard across innings from ordered BallEvent records.
 */
export function computeMatchScorecard(match: MatchRecord, allBalls: BallEvent[]): MatchScorecard {
  const ordered = [...allBalls].sort((a, b) => a.seq - b.seq);
  const inn1Balls = ordered.filter((b) => b.innings === 1);
  const inn2Balls = ordered.filter((b) => b.innings === 2);

  const inn1 = computeInningsScorecard(1, match.teamA, match.teamB, inn1Balls);
  const inningsList: InningsScorecard[] = [inn1];

  if (match.currentInnings >= 2 || inn2Balls.length > 0) {
    const inn2 = computeInningsScorecard(2, match.teamB, match.teamA, inn2Balls);
    inningsList.push(inn2);
  }

  const activeInnings = inningsList[inningsList.length - 1];
  const currentOverNumber = Math.floor(activeInnings.legalBalls / 6) + 1;

  let requiredRunRate: number | null = null;
  if (match.currentInnings === 2 && match.target !== null && match.status === 'live') {
    const remainingRuns = Math.max(0, match.target - activeInnings.runs);
    const remainingBalls = Math.max(0, match.oversLimit * 6 - activeInnings.legalBalls);
    requiredRunRate = remainingBalls > 0 ? computeRunRate(remainingRuns, remainingBalls) : null;
  }

  return {
    matchId: match.id,
    title: match.title,
    venue: match.venue,
    status: match.status,
    currentInnings: match.currentInnings,
    oversLimit: match.oversLimit,
    lastSeq: ordered.length > 0 ? ordered[ordered.length - 1].seq : match.lastSeq,
    target: match.target,
    resultText: match.resultText,
    requiredRunRate,
    innings: inningsList,
    activeInnings,
    currentOverNumber,
    updatedAt: match.updatedAt,
  };
}

/**
 * Extracts strictly verified statistical aggregations to ground the AI "Ask the Match" prompt.
 */
export function buildGroundedStats(match: MatchRecord, allBalls: BallEvent[]): GroundedMatchStats {
  const scorecard = computeMatchScorecard(match, allBalls);
  const active = scorecard.activeInnings;

  const allBatters = scorecard.innings.flatMap((i) => i.batters);
  const topScorerRaw = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0] ?? null;

  const allBowlers = scorecard.innings.flatMap((i) => i.bowlers).filter((b) => b.legalBalls > 0);
  const bestBowlerRaw =
    [...allBowlers].sort(
      (a, b) => b.wickets - a.wickets || a.economy - b.economy || a.runsConceded - b.runsConceded
    )[0] ?? null;

  const runsPerOver = scorecard.innings.flatMap((i) =>
    i.overSummaries.map((ov) => ({
      innings: ov.innings,
      over: ov.over,
      runs: ov.runs,
      wickets: ov.wickets,
    }))
  );

  const completedOvers = active.overSummaries.filter((ov) => ov.legalBalls === 6);
  const lastOverRaw =
    completedOvers[completedOvers.length - 1] ??
    active.overSummaries[active.overSummaries.length - 1] ??
    null;

  return {
    matchId: match.id,
    title: match.title,
    status: match.status,
    currentInnings: match.currentInnings,
    oversLimit: match.oversLimit,
    target: match.target,
    resultText: match.resultText,
    battingTeam: active.battingTeam,
    bowlingTeam: active.bowlingTeam,
    runs: active.runs,
    wickets: active.wickets,
    overs: active.overs,
    runRate: active.runRate,
    requiredRunRate: scorecard.requiredRunRate,
    extras: active.extras,
    topScorer: topScorerRaw
      ? {
          name: topScorerRaw.name,
          runs: topScorerRaw.runs,
          balls: topScorerRaw.balls,
          fours: topScorerRaw.fours,
          sixes: topScorerRaw.sixes,
          strikeRate: topScorerRaw.strikeRate,
        }
      : null,
    bestBowler: bestBowlerRaw
      ? {
          name: bestBowlerRaw.name,
          wickets: bestBowlerRaw.wickets,
          runsConceded: bestBowlerRaw.runsConceded,
          overs: bestBowlerRaw.overs,
          economy: bestBowlerRaw.economy,
        }
      : null,
    runsPerOver,
    lastOverSummary: lastOverRaw
      ? {
          innings: lastOverRaw.innings,
          over: lastOverRaw.over,
          runs: lastOverRaw.runs,
          wickets: lastOverRaw.wickets,
          events: lastOverRaw.events,
        }
      : null,
    inningsTotals: scorecard.innings.map((i) => ({
      innings: i.innings,
      battingTeam: i.battingTeam,
      runs: i.runs,
      wickets: i.wickets,
      overs: i.overs,
      runRate: i.runRate,
    })),
    totalBallsRecorded: allBalls.length,
  };
}
