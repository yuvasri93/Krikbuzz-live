import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { config } from './config.js';
import { createAuthRouter } from './routes/auth.js';
import { createHealthRouter } from './routes/health.js';
import { createMatchesRouter, type MatchRouteDeps } from './routes/matches.js';

export function createApp(deps: MatchRouteDeps): express.Express {
  const app = express();

  app.disable('x-powered-by');

  const normalizedCorsOrigins = config.corsOrigins.map((o) => o.replace(/\/$/, ''));
  const vercelProjectOriginRe = /^https:\/\/krikbuzz-live(-[a-z0-9-]+)?\.vercel\.app$/i;

  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow curl / server-to-server / same-origin requests with no Origin header
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalizedOrigin = origin.replace(/\/$/, '');
        if (
          normalizedCorsOrigins.includes('*') ||
          normalizedCorsOrigins.includes(normalizedOrigin) ||
          vercelProjectOriginRe.test(normalizedOrigin)
        ) {
          callback(null, true);
          return;
        }
        // In non-production allow localhost ports smoothly
        if (!config.isProd && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalizedOrigin)) {
          callback(null, true);
          return;
        }
        callback(new Error(`CORS blocked for origin: ${origin}`));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '256kb' }));

  app.use('/api', createHealthRouter());
  app.use('/api/auth', createAuthRouter(deps.store));
  app.use('/api/matches', createMatchesRouter(deps));

  app.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint not found.' });
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[api] Unhandled error:', err.message);
    if (err.message.startsWith('CORS blocked')) {
      res.status(403).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
