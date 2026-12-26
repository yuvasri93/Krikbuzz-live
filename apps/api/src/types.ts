export type Role = 'fan' | 'admin';

export type ExtraType = 'none' | 'wide' | 'noball' | 'bye' | 'legbye';

export type PredictionBucket = '0-5' | '6-10' | '11+';

export type PredictionOutcome = 'exact' | 'near' | 'miss';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface StoredUser extends PublicUser {
  passwordHash: string;
  createdAt: string;
}

export interface MatchRecord {
  id: string;
  title: string;
  format: string;
  venue: string;
  teamA: string;
  teamB: string;
  teamAShort: string;
  teamBShort: string;
  oversLimit: number;
  status: 'live' | 'innings_break' | 'completed';
  currentInnings: number;
  lastSeq: number;
  target: number | null;
  resultText: string | null;
  updatedAt: string;
}

export interface BallEvent {
  id: string;
  matchId: string;
  seq: number;
  innings: number;
  over: number; // 1-indexed over number
  ballInOver: number; // 1..6 legal delivery slot
  battingTeam: string;
  bowlingTeam: string;
  batter: string;
  nonStriker: string;
  bowler: string;
  runsOffBat: number;
  extraRuns: number;
  totalRuns: number;
  extraType: ExtraType;
  isLegal: boolean;
  wicket: boolean;
  wicketType: string | null;
  dismissedBatter: string | null;
  commentary: string | null;
  createdAt: string;
}

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string | null;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  overs: string;
  runsConceded: number;
  wickets: number;
  economy: number;
}

export interface OverSummary {
  innings: number;
  over: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: number;
  events: string[];
}

export interface InningsScorecard {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: number;
  batters: BatterStats[];
  bowlers: BowlerStats[];
  currentStriker: string | null;
  currentNonStriker: string | null;
  currentBowler: string | null;
  currentOverBalls: string[];
  overSummaries: OverSummary[];
}

export interface MatchScorecard {
  matchId: string;
  title: string;
  venue: string;
  status: MatchRecord['status'];
  currentInnings: number;
  oversLimit: number;
  lastSeq: number;
  target: number | null;
  resultText: string | null;
  requiredRunRate: number | null;
  innings: InningsScorecard[];
  activeInnings: InningsScorecard;
  currentOverNumber: number; // 1-indexed over currently in play (or next unstarted over)
  updatedAt: string;
}

export interface PredictionRecord {
  id: string;
  matchId: string;
  userId: string;
  userName?: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  points: number | null;
  actualRuns: number | null;
  outcome: PredictionOutcome | null;
  scoredAt: string | null;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  totalPoints: number;
  predictions: number;
  exactHits: number;
  nearMisses: number;
  misses: number;
  accuracy: number; // percentage 0..100 of scored predictions that were exact or near? (exact% documented)
}

export interface ChatMessageRecord {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userRole: Role;
  text: string;
  createdAt: string;
}

export interface InningsSummaryRecord {
  id: string;
  matchId: string;
  innings: number;
  battingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  highlights: string[];
  narrative: string;
  createdAt: string;
}

export interface GroundedMatchStats {
  matchId: string;
  title: string;
  status: string;
  currentInnings: number;
  oversLimit: number;
  target: number | null;
  resultText: string | null;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  requiredRunRate: number | null;
  extras: number;
  topScorer: { name: string; runs: number; balls: number; fours: number; sixes: number; strikeRate: number } | null;
  bestBowler: { name: string; wickets: number; runsConceded: number; overs: string; economy: number } | null;
  runsPerOver: Array<{ innings: number; over: number; runs: number; wickets: number }>;
  lastOverSummary: { innings: number; over: number; runs: number; wickets: number; events: string[] } | null;
  inningsTotals: Array<{ innings: number; battingTeam: string; runs: number; wickets: number; overs: string; runRate: number }>;
  totalBallsRecorded: number;
}

export type WsOutboundMessage =
  | ({ type: 'ball'; seq: number } & BallEvent)
  | { type: 'commentary'; matchId: string; seq: number; commentary: string }
  | { type: 'chat'; matchId: string; message: ChatMessageRecord }
  | {
      type: 'prediction_result';
      matchId: string;
      innings: number;
      over: number;
      actualRuns: number;
      actualBucket: PredictionBucket;
      results: Array<{
        userId: string;
        userName: string;
        bucket: PredictionBucket;
        points: number;
        outcome: PredictionOutcome;
      }>;
    }
  | { type: 'leaderboard'; matchId: string; leaderboard: LeaderboardEntry[] }
  | { type: 'innings_summary'; matchId: string; summary: InningsSummaryRecord }
  | { type: 'scorecard'; matchId: string; scorecard: MatchScorecard }
  | { type: 'pong'; ts: number; serverTs: number }
  | { type: 'replay_done'; matchId: string; replayedCount: number; lastSeq: number };
