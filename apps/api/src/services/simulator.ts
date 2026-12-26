import { config } from '../config.js';
import { bucketForRuns } from '../domain/predictions.js';
import type { BallEvent, ExtraType } from '../types.js';
import { generateBallCommentary, generateInningsSummary } from './ai.js';
import type { DataStore } from './store.js';
import type { WsHub } from './wsHub.js';

const INDIA_BATTERS = [
  'Rohit Sharma',
  'Yashasvi Jaiswal',
  'Virat Kohli',
  'Suryakumar Yadav',
  'Hardik Pandya',
  'Rishabh Pant',
  'Rinku Singh',
  'Ravindra Jadeja',
  'Axar Patel',
  'Jasprit Bumrah',
  'Arshdeep Singh',
];

const INDIA_BOWLERS = ['Jasprit Bumrah', 'Arshdeep Singh', 'Hardik Pandya', 'Kuldeep Yadav', 'Axar Patel'];

const AUS_BATTERS = [
  'Travis Head',
  'Mitchell Marsh',
  'David Warner',
  'Glenn Maxwell',
  'Marcus Stoinis',
  'Josh Inglis',
  'Tim David',
  'Pat Cummins',
  'Mitchell Starc',
  'Adam Zampa',
  'Josh Hazlewood',
];

const AUS_BOWLERS = ['Mitchell Starc', 'Josh Hazlewood', 'Pat Cummins', 'Adam Zampa', 'Glenn Maxwell'];

const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'caught behind', 'run out'];

interface InningsLiveState {
  strikerIdx: number;
  nonStrikerIdx: number;
  nextBatterIdx: number;
  bowlerIdx: number;
  legalBalls: number;
  wickets: number;
}

interface SimulatorStatus {
  running: boolean;
  intervalMs: number;
  matchId: string;
}

/**
 * Always-live T20 ball simulator for `matchId: "demo"`.
 * - Emits >= 1 ball every <= 3s (default 2.5s), looping endlessly across matches.
 * - Wides & no-balls do NOT increment legal ball count or overs.
 * - Broadcasts ball immediately, then generates AI commentary asynchronously so
 *   LLM latency NEVER blocks the live ball feed.
 * - Scores predictions & broadcasts leaderboard at the end of every over.
 * - Generates & broadcasts AI innings summary (3 highlights, G2) when an innings ends.
 */
export class MatchSimulator {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private intervalMs = config.simulatorIntervalMs;
  private stepping = false;
  private pauseTicksAfterComplete = 0;

  private innState: InningsLiveState = this.freshInningsState();

  constructor(
    private readonly matchId: string,
    private readonly store: DataStore,
    private readonly wsHub: WsHub
  ) {}

  private freshInningsState(): InningsLiveState {
    return {
      strikerIdx: 0,
      nonStrikerIdx: 1,
      nextBatterIdx: 2,
      bowlerIdx: 0,
      legalBalls: 0,
      wickets: 0,
    };
  }

  getStatus(): SimulatorStatus {
    return {
      running: this.running,
      intervalMs: this.intervalMs,
      matchId: this.matchId,
    };
  }

  /**
   * Re-hydrates striker/legalBalls/wickets from persisted DB balls after server restart.
   */
  async hydrate(): Promise<void> {
    const match = await this.store.getMatch(this.matchId);
    if (!match) return;
    const balls = await this.store.getAllBalls(this.matchId);
    const activeBalls = balls.filter((b) => b.innings === match.currentInnings);

    const legalBalls = activeBalls.filter((b) => b.isLegal).length;
    const wickets = activeBalls.filter((b) => b.wicket).length;
    const completedOvers = Math.floor(legalBalls / 6);
    const bowlers = match.currentInnings === 1 ? AUS_BOWLERS : INDIA_BOWLERS;

    this.innState = {
      strikerIdx: Math.min(wickets, 9),
      nonStrikerIdx: Math.min(wickets + 1, 10),
      nextBatterIdx: Math.min(wickets + 2, 10),
      bowlerIdx: completedOvers % bowlers.length,
      legalBalls,
      wickets,
    };
  }

  start(intervalMs?: number): SimulatorStatus {
    if (intervalMs !== undefined && Number.isFinite(intervalMs)) {
      this.intervalMs = Math.max(400, Math.min(3000, Math.floor(intervalMs)));
    }
    this.stop();
    this.running = true;
    this.timer = setInterval(() => {
      void this.step();
    }, this.intervalMs);
    this.timer.unref?.();
    return this.getStatus();
  }

  stop(): SimulatorStatus {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.running = false;
    return this.getStatus();
  }

  async reset(): Promise<void> {
    await this.store.resetMatch(this.matchId);
    this.innState = this.freshInningsState();
    this.pauseTicksAfterComplete = 0;
    const scorecard = await this.store.getScorecard(this.matchId);
    if (scorecard) {
      await this.wsHub.broadcast(this.matchId, { type: 'scorecard', matchId: this.matchId, scorecard });
    }
    const leaderboard = await this.store.getLeaderboard(this.matchId);
    await this.wsHub.broadcast(this.matchId, { type: 'leaderboard', matchId: this.matchId, leaderboard });
  }

  private rollOutcome(): {
    extraType: ExtraType;
    runsOffBat: number;
    extraRuns: number;
    wicket: boolean;
    wicketType: string | null;
  } {
    const r = Math.random();
    if (r < 0.05) {
      return { extraType: 'wide', runsOffBat: 0, extraRuns: 1, wicket: false, wicketType: null };
    }
    if (r < 0.08) {
      const batRuns = Math.random() < 0.35 ? 4 : Math.random() < 0.5 ? 1 : 0;
      return { extraType: 'noball', runsOffBat: batRuns, extraRuns: 1, wicket: false, wicketType: null };
    }
    if (r < 0.10) {
      return { extraType: 'legbye', runsOffBat: 0, extraRuns: 1, wicket: false, wicketType: null };
    }
    if (r < 0.155) {
      const wt = WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)];
      return { extraType: 'none', runsOffBat: 0, extraRuns: 0, wicket: true, wicketType: wt };
    }
    if (r < 0.42) {
      return { extraType: 'none', runsOffBat: 0, extraRuns: 0, wicket: false, wicketType: null };
    }
    if (r < 0.71) {
      return { extraType: 'none', runsOffBat: 1, extraRuns: 0, wicket: false, wicketType: null };
    }
    if (r < 0.80) {
      return { extraType: 'none', runsOffBat: 2, extraRuns: 0, wicket: false, wicketType: null };
    }
    if (r < 0.925) {
      return { extraType: 'none', runsOffBat: 4, extraRuns: 0, wicket: false, wicketType: null };
    }
    return { extraType: 'none', runsOffBat: 6, extraRuns: 0, wicket: false, wicketType: null };
  }

  /**
   * Advances the match by exactly one delivery (or handles innings transition / endless loop reset).
   */
  async step(): Promise<BallEvent | null> {
    if (this.stepping) return null;
    this.stepping = true;

    try {
      let match = await this.store.getMatch(this.matchId);
      if (!match) return null;

      // Loop seamlessly after a brief pause when a match finishes
      if (match.status === 'completed') {
        if (this.pauseTicksAfterComplete < 3) {
          this.pauseTicksAfterComplete += 1;
          return null;
        }
        await this.reset();
        match = await this.store.getMatch(this.matchId);
        if (!match) return null;
      }

      if (match.status === 'innings_break') {
        await this.store.updateMatch(this.matchId, { status: 'live', currentInnings: 2 });
        this.innState = this.freshInningsState();
        match = await this.store.getMatch(this.matchId);
        if (!match) return null;
      }

      const innings = match.currentInnings;
      const batters = innings === 1 ? INDIA_BATTERS : AUS_BATTERS;
      const bowlers = innings === 1 ? AUS_BOWLERS : INDIA_BOWLERS;
      const battingTeam = innings === 1 ? match.teamA : match.teamB;
      const bowlingTeam = innings === 1 ? match.teamB : match.teamA;

      const over = Math.floor(this.innState.legalBalls / 6) + 1;
      const outcome = this.rollOutcome();
      const isLegal = outcome.extraType !== 'wide' && outcome.extraType !== 'noball';
      const ballInOver = isLegal
        ? (this.innState.legalBalls % 6) + 1
        : (this.innState.legalBalls % 6);

      const batter = batters[this.innState.strikerIdx] ?? batters[0];
      const nonStriker = batters[this.innState.nonStrikerIdx] ?? batters[1];
      const bowler = bowlers[this.innState.bowlerIdx % bowlers.length];
      const totalRuns = outcome.runsOffBat + outcome.extraRuns;

      const ball = await this.store.appendBall({
        matchId: this.matchId,
        innings,
        over,
        ballInOver,
        battingTeam,
        bowlingTeam,
        batter,
        nonStriker,
        bowler,
        runsOffBat: outcome.runsOffBat,
        extraRuns: outcome.extraRuns,
        totalRuns,
        extraType: outcome.extraType,
        isLegal,
        wicket: outcome.wicket,
        wicketType: outcome.wicketType,
        dismissedBatter: outcome.wicket ? batter : null,
      });

      // Broadcast ball IMMEDIATELY (strictly < 1s, never waiting on AI!)
      await this.wsHub.broadcast(this.matchId, { ...ball, type: 'ball', seq: ball.seq });

      // Update local innings state
      if (isLegal) {
        this.innState.legalBalls += 1;
      }
      if (outcome.wicket) {
        this.innState.wickets += 1;
        if (this.innState.nextBatterIdx < batters.length) {
          this.innState.strikerIdx = this.innState.nextBatterIdx;
          this.innState.nextBatterIdx += 1;
        }
      } else if (totalRuns % 2 === 1 && outcome.extraType !== 'wide') {
        const tmp = this.innState.strikerIdx;
        this.innState.strikerIdx = this.innState.nonStrikerIdx;
        this.innState.nonStrikerIdx = tmp;
      }

      const overCompleted = isLegal && this.innState.legalBalls > 0 && this.innState.legalBalls % 6 === 0;
      if (overCompleted) {
        // Rotate strike & change bowler at end of over
        const tmp = this.innState.strikerIdx;
        this.innState.strikerIdx = this.innState.nonStrikerIdx;
        this.innState.nonStrikerIdx = tmp;
        this.innState.bowlerIdx = (this.innState.bowlerIdx + 1) % bowlers.length;
      }

      // Compute fresh scorecard and broadcast it
      const scorecard = await this.store.getScorecard(this.matchId);
      if (scorecard) {
        await this.wsHub.broadcast(this.matchId, { type: 'scorecard', matchId: this.matchId, scorecard });

        // Fire-and-forget async AI commentary attached to matching `seq`
        void generateBallCommentary(ball, scorecard)
          .then(async (commentary) => {
            await this.store.attachCommentary(this.matchId, ball.seq, commentary);
            await this.wsHub.broadcast(this.matchId, {
              type: 'commentary',
              matchId: this.matchId,
              seq: ball.seq,
              commentary,
            });
          })
          .catch((err) => {
            console.warn('[simulator] Async commentary failed:', (err as Error).message);
          });
      }

      // Score predictions automatically when an over finishes
      if (overCompleted) {
        const inningsBalls = (await this.store.getAllBalls(this.matchId)).filter(
          (b) => b.innings === innings && b.over === over
        );
        const actualRuns = inningsBalls.reduce((sum, b) => sum + b.totalRuns, 0);
        const results = await this.store.scoreOverPredictions(this.matchId, innings, over, actualRuns);
        const leaderboard = await this.store.getLeaderboard(this.matchId);

        await this.wsHub.broadcast(this.matchId, {
          type: 'prediction_result',
          matchId: this.matchId,
          innings,
          over,
          actualRuns,
          actualBucket: bucketForRuns(actualRuns),
          results,
        });

        await this.wsHub.broadcast(this.matchId, {
          type: 'leaderboard',
          matchId: this.matchId,
          leaderboard,
        });
      }

      // Check innings completion (all out or overs limit reached or target chased)
      if (scorecard) {
        const active = scorecard.activeInnings;
        const maxLegalBalls = match.oversLimit * 6;
        const inningsOver = active.wickets >= 10 || active.legalBalls >= maxLegalBalls;
        const targetChased =
          innings === 2 && match.target !== null && active.runs >= match.target;

        if (innings === 1 && inningsOver) {
          const target = active.runs + 1;
          await this.store.updateMatch(this.matchId, { status: 'innings_break', target });
          void this.publishInningsSummary(1, active.battingTeam, active.runs, active.wickets, active.overs, active.runRate);
        } else if (innings === 2 && (targetChased || inningsOver)) {
          let resultText: string;
          if (targetChased) {
            resultText = `${match.teamB} won by ${Math.max(1, 10 - active.wickets)} wicket(s)`;
          } else if (match.target !== null && active.runs === match.target - 1) {
            resultText = 'Match tied!';
          } else {
            const margin = (match.target ?? 1) - 1 - active.runs;
            resultText = `${match.teamA} won by ${Math.max(1, margin)} run(s)`;
          }
          await this.store.updateMatch(this.matchId, { status: 'completed', resultText });
          this.pauseTicksAfterComplete = 0;
          void this.publishInningsSummary(2, active.battingTeam, active.runs, active.wickets, active.overs, active.runRate);
          const finalCard = await this.store.getScorecard(this.matchId);
          if (finalCard) {
            await this.wsHub.broadcast(this.matchId, { type: 'scorecard', matchId: this.matchId, scorecard: finalCard });
          }
        }
      }

      return ball;
    } finally {
      this.stepping = false;
    }
  }

  private async publishInningsSummary(
    innings: number,
    battingTeam: string,
    runs: number,
    wickets: number,
    overs: string,
    runRate: number
  ): Promise<void> {
    try {
      const stats = await this.store.getGroundedStats(this.matchId);
      if (!stats) return;
      const generated = await generateInningsSummary(stats, innings);
      const summary = await this.store.saveInningsSummary({
        matchId: this.matchId,
        innings,
        battingTeam,
        runs,
        wickets,
        overs,
        runRate,
        highlights: generated.highlights,
        narrative: generated.narrative,
      });
      await this.wsHub.broadcast(this.matchId, {
        type: 'innings_summary',
        matchId: this.matchId,
        summary,
      });
    } catch (err) {
      console.warn('[simulator] Innings summary generation failed:', (err as Error).message);
    }
  }
}
