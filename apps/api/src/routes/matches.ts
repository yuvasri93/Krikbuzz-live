import { Router } from 'express';
import { z } from 'zod';
import { isOverLocked, isValidBucket } from '../domain/predictions.js';
import { SlidingWindowRateLimiter } from '../domain/rateLimit.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { answerMatchQuestion, moderateChatMessage } from '../services/ai.js';
import type { SimulatorManager } from '../services/simulator.js';
import { DuplicateError, type DataStore } from '../services/store.js';
import type { WsHub } from '../services/wsHub.js';

const createMatchSchema = z.object({
  id: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Match ID must use lowercase letters, numbers, or hyphens.')
    .min(2)
    .max(40)
    .optional(),
  title: z.string().trim().min(3, 'Title is required.').max(100).optional(),
  venue: z.string().trim().min(2, 'Venue is required.').max(100).default('International Stadium'),
  teamA: z.string().trim().min(2, 'Team A is required.').max(50),
  teamB: z.string().trim().min(2, 'Team B is required.').max(50),
  teamAShort: z.string().trim().min(2).max(5).toUpperCase().optional(),
  teamBShort: z.string().trim().min(2).max(5).toUpperCase().optional(),
  oversLimit: z.number().int().min(2).max(50).default(20),
  autoStart: z.boolean().default(true),
});

const predictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(50),
  bucket: z.string().refine(isValidBucket, {
    message: 'Bucket must be one of "0-5", "6-10", or "11+".',
  }),
});

const chatSchema = z.object({
  text: z.string().trim().min(1, 'Message text is required.').max(280, 'Message max length is 280 chars.'),
});

const askSchema = z.object({
  question: z.string().trim().min(1, 'Question is required.').max(400),
});

const simulateSchema = z.object({
  action: z.enum(['start', 'pause', 'stop', 'step', 'reset']).default('step'),
  intervalMs: z.number().int().min(400).max(3000).optional(),
});

export interface MatchRouteDeps {
  store: DataStore;
  wsHub: WsHub;
  simulatorManager: SimulatorManager;
  chatRateLimiter?: SlidingWindowRateLimiter;
}

function slugifyMatchId(teamAShort: string, teamBShort: string): string {
  const base = `${teamAShort}-${teamBShort}-${Date.now().toString(36).slice(-4)}`
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return base || `match-${Date.now().toString(36)}`;
}

function deriveShort(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return words
      .map((w) => w[0])
      .join('')
      .slice(0, 4)
      .toUpperCase();
  }
  return (words[0] ?? 'TM').slice(0, 3).toUpperCase();
}

function paramId(req: { params: { id?: string | string[] } }): string {
  const id = req.params.id;
  return Array.isArray(id) ? (id[0] ?? '') : (id ?? '');
}

export function createMatchesRouter(deps: MatchRouteDeps): Router {
  const router = Router();
  const { store, wsHub, simulatorManager } = deps;
  // Max 5 chat messages per 10 seconds per user -> HTTP 429
  const chatRateLimiter = deps.chatRateLimiter ?? new SlidingWindowRateLimiter(5, 10_000);

  // GET /api/matches
  router.get('/', async (_req, res, next) => {
    try {
      const matches = await store.listMatches();
      res.status(200).json({ matches });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/matches (ADMIN ONLY — create a new match fixture)
  router.post('/', requireAdmin, async (req, res, next) => {
    try {
      const parsed = createMatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid match payload.' });
        return;
      }

      const data = parsed.data;
      const teamAShort = data.teamAShort ?? deriveShort(data.teamA);
      const teamBShort = data.teamBShort ?? deriveShort(data.teamB);
      const id = data.id ?? slugifyMatchId(teamAShort, teamBShort);
      const title = data.title ?? `${data.teamA} vs ${data.teamB} — T20`;

      const match = await store.createMatch({
        id,
        title,
        format: data.oversLimit <= 20 ? 'T20' : data.oversLimit <= 50 ? 'ODI' : 'Custom',
        venue: data.venue,
        teamA: data.teamA,
        teamB: data.teamB,
        teamAShort,
        teamBShort,
        oversLimit: data.oversLimit,
      });

      const sim = simulatorManager.getOrCreate(match.id);
      await sim.hydrate();
      // Seed 1 opening ball so scorecard is immediately live
      await sim.step();
      if (data.autoStart) {
        sim.start();
      }

      const scorecard = await store.getScorecard(match.id);
      res.status(201).json({ match, scorecard, simulator: sim.getStatus() });
    } catch (err) {
      if (err instanceof DuplicateError) {
        res.status(409).json({ error: err.message });
        return;
      }
      next(err);
    }
  });

  // GET /api/matches/:id
  router.get('/:id', async (req, res, next) => {
    try {
      const match = await store.getMatch(paramId(req));
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const [scorecard, summaries] = await Promise.all([
        store.getScorecard(match.id),
        store.listInningsSummaries(match.id),
      ]);
      res.status(200).json({ match, scorecard, summaries });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/matches/:id/scorecard
  router.get('/:id/scorecard', async (req, res, next) => {
    try {
      const scorecard = await store.getScorecard(paramId(req));
      if (!scorecard) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      res.status(200).json({ scorecard });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/matches/:id/summaries
  router.get('/:id/summaries', async (req, res, next) => {
    try {
      const match = await store.getMatch(paramId(req));
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const summaries = await store.listInningsSummaries(match.id);
      res.status(200).json({ summaries });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/matches/:id/balls?since=<seq>
  router.get('/:id/balls', async (req, res, next) => {
    try {
      const matchId = paramId(req);
      const match = await store.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const sinceRaw = req.query.since;
      const since =
        typeof sinceRaw === 'string' && sinceRaw.trim() !== '' ? Number(sinceRaw) : 0;
      const safeSince = Number.isFinite(since) && since >= 0 ? Math.floor(since) : 0;

      const balls = await store.getBallsSince(matchId, safeSince);
      res.status(200).json({ balls });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/matches/:id/predictions (auth required)
  router.post('/:id/predictions', requireAuth, async (req, res, next) => {
    try {
      const matchId = paramId(req);
      const match = await store.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const parsed = predictionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid prediction payload.' });
        return;
      }

      const { innings, over, bucket } = parsed.data;
      const allBalls = await store.getAllBalls(matchId);
      const inningsBalls = allBalls.filter((b) => b.innings === innings);

      const lockCheck = isOverLocked(
        {
          currentInnings: match.currentInnings,
          oversLimit: match.oversLimit,
          inningsBalls,
        },
        innings,
        over
      );

      if (lockCheck.locked) {
        res.status(409).json({ error: lockCheck.reason ?? 'This over is already locked.' });
        return;
      }

      const prediction = await store.createPrediction({
        matchId,
        userId: req.user!.id,
        innings,
        over,
        bucket,
      });

      const leaderboard = await store.getLeaderboard(matchId);
      await wsHub.broadcast(matchId, { type: 'leaderboard', matchId, leaderboard });

      res.status(201).json({ prediction });
    } catch (err) {
      if (err instanceof DuplicateError) {
        res.status(409).json({ error: err.message });
        return;
      }
      next(err);
    }
  });

  // GET /api/matches/:id/predictions/me (auth required)
  router.get('/:id/predictions/me', requireAuth, async (req, res, next) => {
    try {
      const match = await store.getMatch(paramId(req));
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const predictions = await store.listUserPredictions(match.id, req.user!.id);
      res.status(200).json({ predictions });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/matches/:id/leaderboard
  router.get('/:id/leaderboard', async (req, res, next) => {
    try {
      const match = await store.getMatch(paramId(req));
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const leaderboard = await store.getLeaderboard(match.id);
      res.status(200).json({ leaderboard });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/matches/:id/chat
  router.get('/:id/chat', async (req, res, next) => {
    try {
      const match = await store.getMatch(paramId(req));
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const messages = await store.listRecentChat(match.id, 60);
      res.status(200).json({ messages });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/matches/:id/chat (auth required, 5 msg/10s -> 429, AI moderation -> 422)
  router.post('/:id/chat', requireAuth, async (req, res, next) => {
    try {
      const matchId = paramId(req);
      const match = await store.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const rateResult = chatRateLimiter.check(req.user!.id);
      if (!rateResult.allowed) {
        res.setHeader('Retry-After', String(Math.ceil(rateResult.retryAfterMs / 1000)));
        res.status(429).json({
          error: 'Rate limit exceeded: max 5 messages per 10 seconds.',
          retryAfterMs: rateResult.retryAfterMs,
        });
        return;
      }

      const parsed = chatSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid chat message.' });
        return;
      }

      const moderation = await moderateChatMessage(parsed.data.text);
      if (!moderation.allowed) {
        res.status(422).json({
          error: moderation.reason ?? 'Message blocked by content moderation.',
          moderated: true,
        });
        return;
      }

      const message = await store.saveChatMessage({
        matchId,
        userId: req.user!.id,
        userName: req.user!.name,
        userRole: req.user!.role,
        text: parsed.data.text,
      });

      await wsHub.broadcast(matchId, { type: 'chat', matchId, message });

      res.status(201).json({ message });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/matches/:id/ask (grounded AI Q&A)
  router.post('/:id/ask', async (req, res, next) => {
    try {
      const matchId = paramId(req);
      const stats = await store.getGroundedStats(matchId);
      if (!stats) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const parsed = askSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Question is required.' });
        return;
      }

      const answer = await answerMatchQuestion(parsed.data.question, stats);
      res.status(200).json({ answer });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/matches/:id/simulate (status, admin only)
  router.get('/:id/simulate', requireAdmin, async (req, res) => {
    const matchId = paramId(req);
    const match = await store.getMatch(matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const sim = simulatorManager.getOrCreate(matchId);
    res.status(200).json({
      simulator: sim.getStatus(),
      connectedClients: wsHub.getConnectedCount(matchId),
      storeMode: store.mode,
    });
  });

  // POST /api/matches/:id/simulate (ADMIN ONLY -> 401 unauth, 403 fan)
  router.post('/:id/simulate', requireAdmin, async (req, res, next) => {
    try {
      const matchId = paramId(req);
      const match = await store.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const parsed = simulateSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid simulator command.' });
        return;
      }

      const sim = simulatorManager.getOrCreate(matchId);
      await sim.hydrate();

      const { action, intervalMs } = parsed.data;
      if (action === 'start') {
        const status = sim.start(intervalMs);
        res.status(200).json({ simulator: status });
        return;
      }
      if (action === 'pause' || action === 'stop') {
        const status = sim.stop();
        res.status(200).json({ simulator: status });
        return;
      }
      if (action === 'reset') {
        await sim.reset();
        res.status(200).json({ simulator: sim.getStatus(), reset: true });
        return;
      }

      const ball = await sim.step();
      res.status(200).json({ simulator: sim.getStatus(), ball });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
