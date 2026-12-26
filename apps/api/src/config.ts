import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

const nodeEnv = process.env.NODE_ENV ?? 'development';
const isProd = nodeEnv === 'production';

function resolveJwtSecret(): string {
  const envSecret = process.env.JWT_SECRET?.trim();
  if (envSecret) return envSecret;

  if (isProd) {
    throw new Error('JWT_SECRET environment variable must be set in production.');
  }

  console.warn(
    '[config] JWT_SECRET not set; generating ephemeral secret for this session. Set JWT_SECRET in .env for persistent sessions.'
  );
  return crypto.randomBytes(32).toString('hex');
}

function parseCorsOrigins(raw?: string): string[] {
  if (!raw || raw.trim() === '') return ['http://localhost:3000', 'http://127.0.0.1:3000'];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv,
  isProd,
  corsOrigins: parseCorsOrigins(process.env.CORS_ORIGIN),
  jwtSecret: resolveJwtSecret(),
  jwtExpiresIn: '7d' as const,
  databaseUrl: process.env.DATABASE_URL?.trim() || '',
  redisUrl: process.env.REDIS_URL?.trim() || '',
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
  simulatorAutostart: (process.env.SIMULATOR_AUTOSTART ?? 'true').toLowerCase() !== 'false',
  simulatorIntervalMs: Math.max(500, Number(process.env.SIMULATOR_INTERVAL_MS ?? 2500)),
  aiTimeoutMs: Math.max(1000, Number(process.env.AI_TIMEOUT_MS ?? 5000)),
};
