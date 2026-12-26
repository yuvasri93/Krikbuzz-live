import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, signToken } from '../middleware/auth.js';
import { DuplicateError, type DataStore } from '../services/store.js';

const signupSchema = z.object({
  email: z.string().trim().email('Valid email is required.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
  name: z.string().trim().min(1, 'Name is required.').max(60),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required.'),
  password: z.string().min(1, 'Password is required.'),
});

export function createAuthRouter(store: DataStore): Router {
  const router = Router();

  router.post('/signup', async (req, res, next) => {
    try {
      const parsed = signupSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid signup payload.' });
        return;
      }

      const passwordHash = await bcrypt.hash(parsed.data.password, 10);
      const user = await store.createUser({
        email: parsed.data.email,
        name: parsed.data.name,
        passwordHash,
        role: 'fan', // Default role strictly enforced server-side
      });

      const token = signToken(user);
      res.status(201).json({
        token,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
        },
      });
    } catch (err) {
      if (err instanceof DuplicateError) {
        res.status(409).json({ error: err.message });
        return;
      }
      next(err);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid login payload.' });
        return;
      }

      const stored = await store.findUserByEmail(parsed.data.email);
      if (!stored) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const matches = await bcrypt.compare(parsed.data.password, stored.passwordHash);
      if (!matches) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const user = {
        id: stored.id,
        email: stored.email,
        name: stored.name,
        role: stored.role,
      };
      const token = signToken(user);
      res.status(200).json({ token, user });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, (req, res) => {
    res.status(200).json({ user: req.user });
  });

  return router;
}
