import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Prisma, PrismaClient, type PredictionBucket as PrismaBucket } from '@prisma/client';
import { config } from '../config.js';
import { buildGroundedStats, computeMatchScorecard } from '../domain/scoreboard.js';
import { scorePrediction } from '../domain/predictions.js';
import type {
  BallEvent,
  ChatMessageRecord,
  ExtraType,
  GroundedMatchStats,
  InningsSummaryRecord,
  LeaderboardEntry,
  MatchRecord,
  MatchScorecard,
  PredictionBucket,
  PredictionOutcome,
  PredictionRecord,
  PublicUser,
  Role,
  StoredUser,
} from '../types.js';

export class DuplicateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DuplicateError';
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

export interface CreateBallInput {
  matchId: string;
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
}

export interface ScoredPredictionResult {
  userId: string;
  userName: string;
  bucket: PredictionBucket;
  points: number;
  outcome: PredictionOutcome;
}

export interface CreateMatchInput {
  id: string;
  title: string;
  format?: string;
  venue: string;
  teamA: string;
  teamB: string;
  teamAShort: string;
  teamBShort: string;
  oversLimit?: number;
}

export interface DataStore {
  readonly mode: 'postgres' | 'memory';
  init(): Promise<void>;
  close(): Promise<void>;

  // Users
  createUser(input: { email: string; name: string; passwordHash: string; role?: Role }): Promise<PublicUser>;
  findUserByEmail(email: string): Promise<StoredUser | null>;
  findUserById(id: string): Promise<PublicUser | null>;

  // Matches & Balls
  listMatches(): Promise<MatchRecord[]>;
  getMatch(matchId: string): Promise<MatchRecord | null>;
  createMatch(input: CreateMatchInput): Promise<MatchRecord>;
  updateMatch(matchId: string, patch: Partial<Pick<MatchRecord, 'status' | 'currentInnings' | 'target' | 'resultText'>>): Promise<MatchRecord>;
  getBallsSince(matchId: string, since: number): Promise<BallEvent[]>;
  getAllBalls(matchId: string): Promise<BallEvent[]>;
  appendBall(input: CreateBallInput): Promise<BallEvent>;
  attachCommentary(matchId: string, seq: number, commentary: string): Promise<void>;
  resetMatch(matchId: string): Promise<MatchRecord>;

  // Scorecards & Grounding
  getScorecard(matchId: string): Promise<MatchScorecard | null>;
  getGroundedStats(matchId: string): Promise<GroundedMatchStats | null>;

  // Predictions & Leaderboard
  createPrediction(input: {
    matchId: string;
    userId: string;
    innings: number;
    over: number;
    bucket: PredictionBucket;
  }): Promise<PredictionRecord>;
  listUserPredictions(matchId: string, userId: string): Promise<PredictionRecord[]>;
  scoreOverPredictions(matchId: string, innings: number, over: number, actualRuns: number): Promise<ScoredPredictionResult[]>;
  getLeaderboard(matchId: string): Promise<LeaderboardEntry[]>;

  // Chat
  saveChatMessage(input: { matchId: string; userId: string; userName: string; userRole: Role; text: string }): Promise<ChatMessageRecord>;
  listRecentChat(matchId: string, limit?: number): Promise<ChatMessageRecord[]>;

  // Innings Summaries (G2)
  saveInningsSummary(input: Omit<InningsSummaryRecord, 'id' | 'createdAt'>): Promise<InningsSummaryRecord>;
  listInningsSummaries(matchId: string): Promise<InningsSummaryRecord[]>;
}

const DEMO_MATCH_SEED = {
  id: 'demo',
  title: 'India vs Australia — 3rd T20I',
  format: 'T20',
  venue: 'Wankhede Stadium, Mumbai',
  teamA: 'India',
  teamB: 'Australia',
  teamAShort: 'IND',
  teamBShort: 'AUS',
  oversLimit: 20,
  status: 'live' as const,
  currentInnings: 1,
  lastSeq: 0,
  target: null,
  resultText: null,
};

const SECONDARY_MATCH_SEED = {
  id: 'ind-eng',
  title: 'India vs England — 2nd T20I',
  format: 'T20',
  venue: 'Eden Gardens, Kolkata',
  teamA: 'India',
  teamB: 'England',
  teamAShort: 'IND',
  teamBShort: 'ENG',
  oversLimit: 20,
  status: 'live' as const,
  currentInnings: 1,
  lastSeq: 0,
  target: null,
  resultText: null,
};

function toPrismaBucket(b: PredictionBucket): PrismaBucket {
  if (b === '0-5') return 'LOW';
  if (b === '6-10') return 'MEDIUM';
  return 'HIGH';
}

function fromPrismaBucket(b: PrismaBucket): PredictionBucket {
  if (b === 'LOW') return '0-5';
  if (b === 'MEDIUM') return '6-10';
  return '11+';
}

function buildLeaderboard(
  predictions: Array<{ userId: string; userName: string; points: number | null; outcome: string | null }>
): LeaderboardEntry[] {
  const map = new Map<
    string,
    { userId: string; name: string; totalPoints: number; predictions: number; exactHits: number; nearMisses: number; misses: number; scored: number }
  >();

  for (const p of predictions) {
    let row = map.get(p.userId);
    if (!row) {
      row = {
        userId: p.userId,
        name: p.userName,
        totalPoints: 0,
        predictions: 0,
        exactHits: 0,
        nearMisses: 0,
        misses: 0,
        scored: 0,
      };
      map.set(p.userId, row);
    }
    row.predictions += 1;
    if (p.points !== null) {
      row.scored += 1;
      row.totalPoints += p.points;
      if (p.outcome === 'exact') row.exactHits += 1;
      else if (p.outcome === 'near') row.nearMisses += 1;
      else row.misses += 1;
    }
  }

  const sorted = Array.from(map.values()).sort(
    (a, b) =>
      b.totalPoints - a.totalPoints ||
      b.exactHits - a.exactHits ||
      b.nearMisses - a.nearMisses ||
      a.name.localeCompare(b.name)
  );

  return sorted.map((row, idx) => ({
    rank: idx + 1,
    userId: row.userId,
    name: row.name,
    totalPoints: row.totalPoints,
    predictions: row.predictions,
    exactHits: row.exactHits,
    nearMisses: row.nearMisses,
    misses: row.misses,
    accuracy: row.scored > 0 ? Number((((row.exactHits + row.nearMisses) * 100) / row.scored).toFixed(1)) : 0,
  }));
}

/**
 * Primary production datastore backed by PostgreSQL + Prisma ORM.
 * Uses indexed (matchId, seq) reads on Ball and unique (matchId, innings, over, userId) on Prediction.
 */
class PrismaDataStore implements DataStore {
  readonly mode = 'postgres' as const;
  private readonly prisma: PrismaClient;

  constructor(databaseUrl: string) {
    this.prisma = new PrismaClient({
      datasources: { db: { url: databaseUrl } },
    });
  }

  async init(): Promise<void> {
    await this.prisma.$connect();
    await this.prisma.$queryRaw`SELECT 1`;
    await this.ensureSeeded();
    console.log('[store] Connected to PostgreSQL via Prisma ORM.');
  }

  private async ensureSeeded(): Promise<void> {
    const adminHash = await bcrypt.hash('Admin@123', 10);
    const fanHash = await bcrypt.hash('Fan@123', 10);

    await this.prisma.user.upsert({
      where: { email: 'admin@krikbuzz.live' },
      update: {},
      create: {
        email: 'admin@krikbuzz.live',
        name: 'Match Referee',
        passwordHash: adminHash,
        role: 'admin',
      },
    });

    await this.prisma.user.upsert({
      where: { email: 'fan@krikbuzz.live' },
      update: {},
      create: {
        email: 'fan@krikbuzz.live',
        name: 'Aarav Sharma',
        passwordHash: fanHash,
        role: 'fan',
      },
    });

    await this.prisma.match.upsert({
      where: { id: 'demo' },
      update: {},
      create: {
        id: DEMO_MATCH_SEED.id,
        title: DEMO_MATCH_SEED.title,
        format: DEMO_MATCH_SEED.format,
        venue: DEMO_MATCH_SEED.venue,
        teamA: DEMO_MATCH_SEED.teamA,
        teamB: DEMO_MATCH_SEED.teamB,
        teamAShort: DEMO_MATCH_SEED.teamAShort,
        teamBShort: DEMO_MATCH_SEED.teamBShort,
        oversLimit: DEMO_MATCH_SEED.oversLimit,
        status: DEMO_MATCH_SEED.status,
        currentInnings: DEMO_MATCH_SEED.currentInnings,
        lastSeq: 0,
      },
    });

    await this.prisma.match.upsert({
      where: { id: SECONDARY_MATCH_SEED.id },
      update: {},
      create: {
        id: SECONDARY_MATCH_SEED.id,
        title: SECONDARY_MATCH_SEED.title,
        format: SECONDARY_MATCH_SEED.format,
        venue: SECONDARY_MATCH_SEED.venue,
        teamA: SECONDARY_MATCH_SEED.teamA,
        teamB: SECONDARY_MATCH_SEED.teamB,
        teamAShort: SECONDARY_MATCH_SEED.teamAShort,
        teamBShort: SECONDARY_MATCH_SEED.teamBShort,
        oversLimit: SECONDARY_MATCH_SEED.oversLimit,
        status: SECONDARY_MATCH_SEED.status,
        currentInnings: SECONDARY_MATCH_SEED.currentInnings,
        lastSeq: 0,
      },
    });
  }

  async close(): Promise<void> {
    await this.prisma.$disconnect();
  }

  private mapMatch(m: {
    id: string;
    title: string;
    format: string;
    venue: string;
    teamA: string;
    teamB: string;
    teamAShort: string;
    teamBShort: string;
    oversLimit: number;
    status: string;
    currentInnings: number;
    lastSeq: number;
    target: number | null;
    resultText: string | null;
    updatedAt: Date;
  }): MatchRecord {
    return {
      ...m,
      status: (m.status === 'innings_break' || m.status === 'completed' ? m.status : 'live'),
      updatedAt: m.updatedAt.toISOString(),
    };
  }

  private mapBall(b: {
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
    createdAt: Date;
  }): BallEvent {
    return { ...b, createdAt: b.createdAt.toISOString() };
  }

  async createUser(input: { email: string; name: string; passwordHash: string; role?: Role }): Promise<PublicUser> {
    try {
      const user = await this.prisma.user.create({
        data: {
          email: input.email.toLowerCase(),
          name: input.name,
          passwordHash: input.passwordHash,
          role: input.role ?? 'fan',
        },
      });
      return { id: user.id, email: user.email, name: user.name, role: user.role };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new DuplicateError('An account with this email already exists.');
      }
      throw err;
    }
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user) return null;
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      passwordHash: user.passwordHash,
      createdAt: user.createdAt.toISOString(),
    };
  }

  async findUserById(id: string): Promise<PublicUser | null> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) return null;
    return { id: user.id, email: user.email, name: user.name, role: user.role };
  }

  async listMatches(): Promise<MatchRecord[]> {
    const rows = await this.prisma.match.findMany({ orderBy: { createdAt: 'asc' } });
    return rows.map((m) => this.mapMatch(m));
  }

  async getMatch(matchId: string): Promise<MatchRecord | null> {
    const row = await this.prisma.match.findUnique({ where: { id: matchId } });
    return row ? this.mapMatch(row) : null;
  }

  async createMatch(input: CreateMatchInput): Promise<MatchRecord> {
    try {
      const row = await this.prisma.match.create({
        data: {
          id: input.id,
          title: input.title,
          format: input.format ?? 'T20',
          venue: input.venue,
          teamA: input.teamA,
          teamB: input.teamB,
          teamAShort: input.teamAShort,
          teamBShort: input.teamBShort,
          oversLimit: input.oversLimit ?? 20,
          status: 'live',
          currentInnings: 1,
          lastSeq: 0,
        },
      });
      return this.mapMatch(row);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new DuplicateError(`Match with id "${input.id}" already exists.`);
      }
      throw err;
    }
  }

  async updateMatch(
    matchId: string,
    patch: Partial<Pick<MatchRecord, 'status' | 'currentInnings' | 'target' | 'resultText'>>
  ): Promise<MatchRecord> {
    const row = await this.prisma.match.update({ where: { id: matchId }, data: patch });
    return this.mapMatch(row);
  }

  async getBallsSince(matchId: string, since: number): Promise<BallEvent[]> {
    const rows = await this.prisma.ball.findMany({
      where: { matchId, seq: { gt: since } },
      orderBy: { seq: 'asc' },
    });
    return rows.map((b) => this.mapBall(b));
  }

  async getAllBalls(matchId: string): Promise<BallEvent[]> {
    const rows = await this.prisma.ball.findMany({
      where: { matchId },
      orderBy: { seq: 'asc' },
    });
    return rows.map((b) => this.mapBall(b));
  }

  async appendBall(input: CreateBallInput): Promise<BallEvent> {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.match.update({
        where: { id: input.matchId },
        data: { lastSeq: { increment: 1 } },
      });

      const created = await tx.ball.create({
        data: {
          matchId: input.matchId,
          seq: updated.lastSeq,
          innings: input.innings,
          over: input.over,
          ballInOver: input.ballInOver,
          battingTeam: input.battingTeam,
          bowlingTeam: input.bowlingTeam,
          batter: input.batter,
          nonStriker: input.nonStriker,
          bowler: input.bowler,
          runsOffBat: input.runsOffBat,
          extraRuns: input.extraRuns,
          totalRuns: input.totalRuns,
          extraType: input.extraType,
          isLegal: input.isLegal,
          wicket: input.wicket,
          wicketType: input.wicketType,
          dismissedBatter: input.dismissedBatter,
        },
      });
      return this.mapBall(created);
    });
  }

  async attachCommentary(matchId: string, seq: number, commentary: string): Promise<void> {
    await this.prisma.ball.updateMany({
      where: { matchId, seq },
      data: { commentary },
    });
  }

  async resetMatch(matchId: string): Promise<MatchRecord> {
    return this.prisma.$transaction(async (tx) => {
      await tx.ball.deleteMany({ where: { matchId } });
      await tx.inningsSummary.deleteMany({ where: { matchId } });
      await tx.prediction.deleteMany({ where: { matchId } });
      const updated = await tx.match.update({
        where: { id: matchId },
        data: { status: 'live', currentInnings: 1, lastSeq: 0, target: null, resultText: null },
      });
      return this.mapMatch(updated);
    });
  }

  async getScorecard(matchId: string): Promise<MatchScorecard | null> {
    const match = await this.getMatch(matchId);
    if (!match) return null;
    const balls = await this.getAllBalls(matchId);
    return computeMatchScorecard(match, balls);
  }

  async getGroundedStats(matchId: string): Promise<GroundedMatchStats | null> {
    const match = await this.getMatch(matchId);
    if (!match) return null;
    const balls = await this.getAllBalls(matchId);
    return buildGroundedStats(match, balls);
  }

  async createPrediction(input: {
    matchId: string;
    userId: string;
    innings: number;
    over: number;
    bucket: PredictionBucket;
  }): Promise<PredictionRecord> {
    try {
      const row = await this.prisma.prediction.create({
        data: {
          matchId: input.matchId,
          userId: input.userId,
          innings: input.innings,
          over: input.over,
          bucket: toPrismaBucket(input.bucket),
        },
        include: { user: { select: { name: true } } },
      });
      return {
        id: row.id,
        matchId: row.matchId,
        userId: row.userId,
        userName: row.user.name,
        innings: row.innings,
        over: row.over,
        bucket: fromPrismaBucket(row.bucket),
        points: row.points,
        actualRuns: row.actualRuns,
        outcome: row.outcome as PredictionOutcome | null,
        scoredAt: row.scoredAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
      };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new DuplicateError('You already submitted a prediction for this over.');
      }
      throw err;
    }
  }

  async listUserPredictions(matchId: string, userId: string): Promise<PredictionRecord[]> {
    const rows = await this.prisma.prediction.findMany({
      where: { matchId, userId },
      orderBy: [{ innings: 'asc' }, { over: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id,
      matchId: r.matchId,
      userId: r.userId,
      innings: r.innings,
      over: r.over,
      bucket: fromPrismaBucket(r.bucket),
      points: r.points,
      actualRuns: r.actualRuns,
      outcome: r.outcome as PredictionOutcome | null,
      scoredAt: r.scoredAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async scoreOverPredictions(
    matchId: string,
    innings: number,
    over: number,
    actualRuns: number
  ): Promise<ScoredPredictionResult[]> {
    const pending = await this.prisma.prediction.findMany({
      where: { matchId, innings, over, points: null },
      include: { user: { select: { name: true } } },
    });

    const results: ScoredPredictionResult[] = [];
    const now = new Date();

    for (const pred of pending) {
      const bucket = fromPrismaBucket(pred.bucket);
      const scored = scorePrediction(bucket, actualRuns);
      await this.prisma.prediction.update({
        where: { id: pred.id },
        data: {
          points: scored.points,
          actualRuns,
          outcome: scored.outcome,
          scoredAt: now,
        },
      });
      results.push({
        userId: pred.userId,
        userName: pred.user.name,
        bucket,
        points: scored.points,
        outcome: scored.outcome,
      });
    }

    return results;
  }

  async getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
    const rows = await this.prisma.prediction.findMany({
      where: { matchId },
      include: { user: { select: { name: true } } },
    });
    return buildLeaderboard(
      rows.map((r) => ({
        userId: r.userId,
        userName: r.user.name,
        points: r.points,
        outcome: r.outcome,
      }))
    );
  }

  async saveChatMessage(input: {
    matchId: string;
    userId: string;
    userName: string;
    userRole: Role;
    text: string;
  }): Promise<ChatMessageRecord> {
    const row = await this.prisma.chatMessage.create({ data: input });
    return {
      id: row.id,
      matchId: row.matchId,
      userId: row.userId,
      userName: row.userName,
      userRole: row.userRole,
      text: row.text,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async listRecentChat(matchId: string, limit = 60): Promise<ChatMessageRecord[]> {
    const rows = await this.prisma.chatMessage.findMany({
      where: { matchId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.reverse().map((r) => ({
      id: r.id,
      matchId: r.matchId,
      userId: r.userId,
      userName: r.userName,
      userRole: r.userRole,
      text: r.text,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async saveInningsSummary(
    input: Omit<InningsSummaryRecord, 'id' | 'createdAt'>
  ): Promise<InningsSummaryRecord> {
    const row = await this.prisma.inningsSummary.upsert({
      where: { matchId_innings: { matchId: input.matchId, innings: input.innings } },
      update: {
        battingTeam: input.battingTeam,
        runs: input.runs,
        wickets: input.wickets,
        overs: input.overs,
        runRate: input.runRate,
        highlights: input.highlights,
        narrative: input.narrative,
      },
      create: input,
    });
    return { ...row, createdAt: row.createdAt.toISOString() };
  }

  async listInningsSummaries(matchId: string): Promise<InningsSummaryRecord[]> {
    const rows = await this.prisma.inningsSummary.findMany({
      where: { matchId },
      orderBy: { innings: 'asc' },
    });
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  }
}

/**
 * Graceful in-memory fallback used ONLY when DATABASE_URL is absent or unreachable.
 * Enforces identical uniqueness rules, seq ordering, and aggregation semantics.
 */
export class InMemoryDataStore implements DataStore {
  readonly mode = 'memory' as const;

  private readonly users = new Map<string, StoredUser>();
  private readonly usersByEmail = new Map<string, string>();
  private readonly matches = new Map<string, MatchRecord>();
  private readonly ballsByMatch = new Map<string, BallEvent[]>();
  private readonly predictionsByMatch = new Map<string, PredictionRecord[]>();
  private readonly chatByMatch = new Map<string, ChatMessageRecord[]>();
  private readonly summariesByMatch = new Map<string, InningsSummaryRecord[]>();

  async init(): Promise<void> {
    const adminHash = await bcrypt.hash('Admin@123', 10);
    const fanHash = await bcrypt.hash('Fan@123', 10);

    await this.createUser({
      email: 'admin@krikbuzz.live',
      name: 'Match Referee',
      passwordHash: adminHash,
      role: 'admin',
    });
    await this.createUser({
      email: 'fan@krikbuzz.live',
      name: 'Aarav Sharma',
      passwordHash: fanHash,
      role: 'fan',
    });

    this.matches.set('demo', { ...DEMO_MATCH_SEED, updatedAt: new Date().toISOString() });
    this.ballsByMatch.set('demo', []);
    this.predictionsByMatch.set('demo', []);
    this.chatByMatch.set('demo', []);
    this.summariesByMatch.set('demo', []);

    this.matches.set(SECONDARY_MATCH_SEED.id, { ...SECONDARY_MATCH_SEED, updatedAt: new Date().toISOString() });
    this.ballsByMatch.set(SECONDARY_MATCH_SEED.id, []);
    this.predictionsByMatch.set(SECONDARY_MATCH_SEED.id, []);
    this.chatByMatch.set(SECONDARY_MATCH_SEED.id, []);
    this.summariesByMatch.set(SECONDARY_MATCH_SEED.id, []);
  }

  async close(): Promise<void> {
    // Nothing to release
  }

  async createUser(input: { email: string; name: string; passwordHash: string; role?: Role }): Promise<PublicUser> {
    const email = input.email.toLowerCase();
    if (this.usersByEmail.has(email)) {
      throw new DuplicateError('An account with this email already exists.');
    }
    const id = crypto.randomUUID();
    const user: StoredUser = {
      id,
      email,
      name: input.name,
      role: input.role ?? 'fan',
      passwordHash: input.passwordHash,
      createdAt: new Date().toISOString(),
    };
    this.users.set(id, user);
    this.usersByEmail.set(email, id);
    return { id: user.id, email: user.email, name: user.name, role: user.role };
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const id = this.usersByEmail.get(email.toLowerCase());
    return id ? (this.users.get(id) ?? null) : null;
  }

  async findUserById(id: string): Promise<PublicUser | null> {
    const user = this.users.get(id);
    return user ? { id: user.id, email: user.email, name: user.name, role: user.role } : null;
  }

  async listMatches(): Promise<MatchRecord[]> {
    return Array.from(this.matches.values()).map((m) => ({ ...m }));
  }

  async getMatch(matchId: string): Promise<MatchRecord | null> {
    const m = this.matches.get(matchId);
    return m ? { ...m } : null;
  }

  async createMatch(input: CreateMatchInput): Promise<MatchRecord> {
    if (this.matches.has(input.id)) {
      throw new DuplicateError(`Match with id "${input.id}" already exists.`);
    }
    const record: MatchRecord = {
      id: input.id,
      title: input.title,
      format: input.format ?? 'T20',
      venue: input.venue,
      teamA: input.teamA,
      teamB: input.teamB,
      teamAShort: input.teamAShort,
      teamBShort: input.teamBShort,
      oversLimit: input.oversLimit ?? 20,
      status: 'live',
      currentInnings: 1,
      lastSeq: 0,
      target: null,
      resultText: null,
      updatedAt: new Date().toISOString(),
    };
    this.matches.set(input.id, record);
    this.ballsByMatch.set(input.id, []);
    this.predictionsByMatch.set(input.id, []);
    this.chatByMatch.set(input.id, []);
    this.summariesByMatch.set(input.id, []);
    return { ...record };
  }

  async updateMatch(
    matchId: string,
    patch: Partial<Pick<MatchRecord, 'status' | 'currentInnings' | 'target' | 'resultText'>>
  ): Promise<MatchRecord> {
    const m = this.matches.get(matchId);
    if (!m) throw new NotFoundError(`Match ${matchId} not found`);
    const updated: MatchRecord = { ...m, ...patch, updatedAt: new Date().toISOString() };
    this.matches.set(matchId, updated);
    return { ...updated };
  }

  async getBallsSince(matchId: string, since: number): Promise<BallEvent[]> {
    const balls = this.ballsByMatch.get(matchId) ?? [];
    return balls.filter((b) => b.seq > since).sort((a, b) => a.seq - b.seq);
  }

  async getAllBalls(matchId: string): Promise<BallEvent[]> {
    return [...(this.ballsByMatch.get(matchId) ?? [])].sort((a, b) => a.seq - b.seq);
  }

  async appendBall(input: CreateBallInput): Promise<BallEvent> {
    const match = this.matches.get(input.matchId);
    if (!match) throw new NotFoundError(`Match ${input.matchId} not found`);

    match.lastSeq += 1;
    match.updatedAt = new Date().toISOString();

    const ball: BallEvent = {
      id: crypto.randomUUID(),
      ...input,
      seq: match.lastSeq,
      commentary: null,
      createdAt: new Date().toISOString(),
    };

    let list = this.ballsByMatch.get(input.matchId);
    if (!list) {
      list = [];
      this.ballsByMatch.set(input.matchId, list);
    }
    list.push(ball);
    return { ...ball };
  }

  async attachCommentary(matchId: string, seq: number, commentary: string): Promise<void> {
    const balls = this.ballsByMatch.get(matchId);
    const ball = balls?.find((b) => b.seq === seq);
    if (ball) ball.commentary = commentary;
  }

  async resetMatch(matchId: string): Promise<MatchRecord> {
    const match = this.matches.get(matchId);
    if (!match) throw new NotFoundError(`Match ${matchId} not found`);
    this.ballsByMatch.set(matchId, []);
    this.predictionsByMatch.set(matchId, []);
    this.summariesByMatch.set(matchId, []);
    const updated: MatchRecord = {
      ...match,
      status: 'live',
      currentInnings: 1,
      lastSeq: 0,
      target: null,
      resultText: null,
      updatedAt: new Date().toISOString(),
    };
    this.matches.set(matchId, updated);
    return { ...updated };
  }

  async getScorecard(matchId: string): Promise<MatchScorecard | null> {
    const match = this.matches.get(matchId);
    if (!match) return null;
    const balls = this.ballsByMatch.get(matchId) ?? [];
    return computeMatchScorecard(match, balls);
  }

  async getGroundedStats(matchId: string): Promise<GroundedMatchStats | null> {
    const match = this.matches.get(matchId);
    if (!match) return null;
    const balls = this.ballsByMatch.get(matchId) ?? [];
    return buildGroundedStats(match, balls);
  }

  async createPrediction(input: {
    matchId: string;
    userId: string;
    innings: number;
    over: number;
    bucket: PredictionBucket;
  }): Promise<PredictionRecord> {
    let list = this.predictionsByMatch.get(input.matchId);
    if (!list) {
      list = [];
      this.predictionsByMatch.set(input.matchId, list);
    }

    const exists = list.some(
      (p) => p.innings === input.innings && p.over === input.over && p.userId === input.userId
    );
    if (exists) {
      throw new DuplicateError('You already submitted a prediction for this over.');
    }

    const user = this.users.get(input.userId);
    const pred: PredictionRecord = {
      id: crypto.randomUUID(),
      matchId: input.matchId,
      userId: input.userId,
      userName: user?.name ?? 'Fan',
      innings: input.innings,
      over: input.over,
      bucket: input.bucket,
      points: null,
      actualRuns: null,
      outcome: null,
      scoredAt: null,
      createdAt: new Date().toISOString(),
    };
    list.push(pred);
    return { ...pred };
  }

  async listUserPredictions(matchId: string, userId: string): Promise<PredictionRecord[]> {
    const list = this.predictionsByMatch.get(matchId) ?? [];
    return list
      .filter((p) => p.userId === userId)
      .sort((a, b) => a.innings - b.innings || a.over - b.over)
      .map((p) => ({ ...p }));
  }

  async scoreOverPredictions(
    matchId: string,
    innings: number,
    over: number,
    actualRuns: number
  ): Promise<ScoredPredictionResult[]> {
    const list = this.predictionsByMatch.get(matchId) ?? [];
    const results: ScoredPredictionResult[] = [];
    const now = new Date().toISOString();

    for (const pred of list) {
      if (pred.innings === innings && pred.over === over && pred.points === null) {
        const scored = scorePrediction(pred.bucket, actualRuns);
        pred.points = scored.points;
        pred.actualRuns = actualRuns;
        pred.outcome = scored.outcome;
        pred.scoredAt = now;
        results.push({
          userId: pred.userId,
          userName: pred.userName ?? this.users.get(pred.userId)?.name ?? 'Fan',
          bucket: pred.bucket,
          points: scored.points,
          outcome: scored.outcome,
        });
      }
    }

    return results;
  }

  async getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
    const list = this.predictionsByMatch.get(matchId) ?? [];
    return buildLeaderboard(
      list.map((p) => ({
        userId: p.userId,
        userName: p.userName ?? this.users.get(p.userId)?.name ?? 'Fan',
        points: p.points,
        outcome: p.outcome,
      }))
    );
  }

  async saveChatMessage(input: {
    matchId: string;
    userId: string;
    userName: string;
    userRole: Role;
    text: string;
  }): Promise<ChatMessageRecord> {
    const msg: ChatMessageRecord = {
      id: crypto.randomUUID(),
      ...input,
      createdAt: new Date().toISOString(),
    };
    let list = this.chatByMatch.get(input.matchId);
    if (!list) {
      list = [];
      this.chatByMatch.set(input.matchId, list);
    }
    list.push(msg);
    if (list.length > 200) list.splice(0, list.length - 200);
    return { ...msg };
  }

  async listRecentChat(matchId: string, limit = 60): Promise<ChatMessageRecord[]> {
    const list = this.chatByMatch.get(matchId) ?? [];
    return list.slice(-limit).map((m) => ({ ...m }));
  }

  async saveInningsSummary(
    input: Omit<InningsSummaryRecord, 'id' | 'createdAt'>
  ): Promise<InningsSummaryRecord> {
    let list = this.summariesByMatch.get(input.matchId);
    if (!list) {
      list = [];
      this.summariesByMatch.set(input.matchId, list);
    }
    const existingIdx = list.findIndex((s) => s.innings === input.innings);
    const record: InningsSummaryRecord = {
      id: existingIdx >= 0 ? list[existingIdx].id : crypto.randomUUID(),
      ...input,
      createdAt: new Date().toISOString(),
    };
    if (existingIdx >= 0) list[existingIdx] = record;
    else list.push(record);
    return { ...record };
  }

  async listInningsSummaries(matchId: string): Promise<InningsSummaryRecord[]> {
    return [...(this.summariesByMatch.get(matchId) ?? [])].sort((a, b) => a.innings - b.innings);
  }
}

export async function createDataStore(): Promise<DataStore> {
  if (config.databaseUrl) {
    try {
      const pgStore = new PrismaDataStore(config.databaseUrl);
      await pgStore.init();
      return pgStore;
    } catch (err) {
      console.warn(
        `[store] PostgreSQL unreachable (${(err as Error).message}). Falling back to in-memory store for zero-crash operation.`
      );
    }
  } else {
    console.warn('[store] DATABASE_URL not set; using in-memory store fallback.');
  }

  const memStore = new InMemoryDataStore();
  await memStore.init();
  return memStore;
}
