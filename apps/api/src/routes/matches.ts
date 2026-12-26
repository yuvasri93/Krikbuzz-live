import { Router } from 'express';
import { z } from 'zod';
import { isOverLocked, isValidBucket } from '../domain/predictions.js';
import { SlidingWindowRateLimiter } from '../domain/rateLimit.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { answerMatchQuestion, moderateChatMessage } from '../services/ai.js';
import type { MatchSimulator } from '../services/simulator.js';
import { DuplicateError, type DataStore } from '../services/store.js';
import type { WsHub } from '../services/wsHub.js';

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
  simulator: MatchSimulator;
  chatRateLimiter?: SlidingWindowRateLimiter;
}

function paramId(req: { params: { id?: string | string[] } }): string {
  const id = req.params.id;
  return Array.isArray(id) ? (id[0] ?? '') : (id ?? '');
}

export function createMatchesRouter(deps: MatchRouteDeps): Router {
  const router = Router();
  const { store, wsHub, simulator } = deps;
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
    res.status(200).json({
      simulator: simulator.getStatus(),
      connectedClients: wsHub.getConnectedCount(paramId(req)),
      storeMode: store.mode,
    });
  });

  // POST /api/matches/:id/simulate (ADMIN ONLY -> 401 unauth, 403 fan)
  router.post('/:id/simulate', requireAdmin, async (req, res, next) => {
    try {
      const match = await store.getMatch(paramId(req));
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const parsed = simulateSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid simulator command.' });
        return;
      }

      const { action, intervalMs } = parsed.data;
      if (action === 'start') {
        const status = simulator.start(intervalMs);
        res.status(200).json({ simulator: status });
        return;
      }
      if (action === 'pause' || action === 'stop') {
        const status = simulator.stop();
        res.status(200).json({ simulator: status });
        return;
      }
      if (action === 'reset') {
        await simulator.reset();
        res.status(200).json({ simulator: simulator.getStatus(), reset: true });
        return;
      }

      const ball = await simulator.step();
      res.status(200).json({ simulator: simulator.getStatus(), ball });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
