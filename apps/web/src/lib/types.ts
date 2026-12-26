export type Role = 'fan' | 'admin';
export type ExtraType = 'none' | 'wide' | 'noball' | 'bye' | 'legbye';
export type PredictionBucket = '0-5' | '6-10' | '11+';
export type PredictionOutcome = 'exact' | 'near' | 'miss';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface BallEvent {
  id: string;
  matchId: string;
  seq: number;
  innings: number;
  over: number;
  ballInOver: number;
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
  status: 'live' | 'innings_break' | 'completed';
  currentInnings: number;
  oversLimit: number;
  lastSeq: number;
  target: number | null;
  resultText: string | null;
  requiredRunRate: number | null;
  innings: InningsScorecard[];
  activeInnings: InningsScorecard;
  currentOverNumber: number;
  updatedAt: string;
}

export interface PredictionRecord {
  id: string;
  matchId: string;
  userId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  points: number | null;
  actualRuns: number | null;
  outcome: PredictionOutcome | null;
  scoredAt: string | null;
  createdAt: string;
}

export interface PredictionResultBroadcast {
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

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  totalPoints: number;
  predictions: number;
  exactHits: number;
  nearMisses: number;
  misses: number;
  accuracy: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userRole: Role;
  text: string;
  createdAt: string;
}

export interface InningsSummary {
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

export interface MatchListItem {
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
}

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'replaying' | 'offline';
