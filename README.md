# Krikbuzz Live

A mobile-first, real-time AI-powered cricket match centre built for **India AI Open Round 2**. Features an always-live India vs Australia T20 simulator, gap-free WebSocket replay, Redis Pub/Sub horizontal scale-out, live over predictions & leaderboard, AI-moderated fan chat, strictly grounded AI Q&A with voice input, wicket push notifications, and an offline-capable PWA scorecard.

## Quick Start (Local Development)

### Prerequisites
- Node.js 20+ (tested on Node 24)
- npm 10+
- Optional: Docker (for local PostgreSQL + Redis via `docker-compose.yml`)

> **Zero-crash graceful degradation:** If `DATABASE_URL`, `REDIS_URL`, or `GEMINI_API_KEY` are unset or temporarily unreachable (e.g. free-tier cold starts or quick local evaluation), Krikbuzz Live automatically degrades to an in-memory datastore, in-memory `EventEmitter` pub/sub, and deterministic AI/stats fallbacks instead of crashing.

### 1. Configure Environment
Copy `.env.example` to `.env` (and optionally `apps/web/.env.local`):

```bash
cp .env.example .env
```

See `.env.example` for every variable:
| Variable | Purpose | Required |
|---|---|---|
| `PORT` | Backend HTTP + WebSocket port (default `4000`) | No |
| `CORS_ORIGIN` | Comma-separated allowed frontend origins | No |
| `JWT_SECRET` | Random hex secret for signing JWTs (`openssl rand -hex 32`) | **Yes in prod** |
| `DATABASE_URL` | PostgreSQL connection string for Prisma ORM | Prod (fallback in dev) |
| `REDIS_URL` | Redis URL for multi-instance WS Pub/Sub (G1) | No (EventEmitter fallback) |
| `GEMINI_API_KEY` | Gemini API key for `@google/genai` | No (deterministic fallback) |
| `GEMINI_MODEL` | Gemini model ID (default `gemini-2.5-flash`) | No |
| `SIMULATOR_AUTOSTART` | Auto-start looping `demo` match (default `true`) | No |
| `SIMULATOR_INTERVAL_MS` | Ball emission interval in ms (default `2500`, `<= 3000`) | No |
| `NEXT_PUBLIC_API_URL` | Public backend API base URL for Next.js | No |
| `NEXT_PUBLIC_WS_URL` | Public WebSocket endpoint (`ws://.../ws`) | No |

**Security:** Zero secrets are hardcoded in the repository. `.gitignore` blocks `.env`, `.env.local`, build artifacts, and `node_modules`.

### 2. Install, Push Schema & Seed
```bash
npm install

# Optional: start PostgreSQL 16 + Redis 7 locally
docker compose up -d

# Generate Prisma client, push schema, and seed demo data
npm run prisma:generate
npm run prisma:push
npm run seed
```

### 3. Run Both Apps
```bash
npm run dev
```
- Frontend (Next.js PWA): `http://localhost:3000`
- Backend API + WebSocket: `http://localhost:4000` (`ws://localhost:4000/ws`)

The `demo` match (`India vs Australia — 3rd T20I`) starts automatically with seeded balls and emits 1 ball every **2.5 seconds**, looping endlessly so an incognito visitor immediately experiences a live match.

## Seeded Test Logins

| Role | Email | Password | Capabilities |
|---|---|---|---|
| **Admin** | `admin@krikbuzz.live` | `Admin@123` | All fan features + Admin Control Panel (`POST /api/matches/:id/simulate`: start/pause/step/reset) |
| **Fan** | `fan@krikbuzz.live` | `Fan@123` | Predictions, leaderboard, rate-limited & moderated chat, voice Ask the Match |

You can also register a fresh fan account via the **Sign up** tab (`POST /api/auth/signup`), which always assigns role `"fan"`.

## API & WebSocket Contract

| Method | Path | Auth | Behavior |
|---|---|---|---|
| `GET` | `/api/health` | Public | `200` `{ "status": "ok" }` |
| `POST` | `/api/auth/signup` | Public | `201` `{ token, user: { id, email, name, role: "fan" } }` |
| `POST` | `/api/auth/login` | Public | `200` `{ token, user: { id, email, name, role } }` |
| `GET` | `/api/matches` | Public | `200` `{ matches: [...] }` (includes `id: "demo"`) |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | `200` `{ balls: [...] }` (`seq > since`, ASC) |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Public | Replays missed balls first (buffered + deduped by `seq`), streams `ball`, `commentary`, `chat`, `prediction_result`, `leaderboard`, `innings_summary`, `scorecard` |
| `POST` | `/api/matches/:id/predictions` | Auth | `201` or `409` if over started/locked or duplicate |
| `GET` | `/api/matches/:id/leaderboard` | Public | Ranked fans with total points, exact hits, near misses, accuracy |
| `POST` | `/api/matches/:id/chat` | Auth | `201`, `429` if > 5 msgs / 10s / user, `422` if abusive/toxic |
| `POST` | `/api/matches/:id/ask` | Public | `200` `{ answer }` strictly grounded in DB aggregations |
| `POST` | `/api/matches/:id/simulate` | **Admin** | `401` unauth, `403` fan, `200` start/pause/step/reset simulator |

## Feature Status Checklist

### Core Requirements (M1–M7)
- [x] **M1 Auth & Roles:** bcrypt hashing, JWT bearer auth, server-enforced `requireAuth` (`401`) and `requireAdmin` (`403`)
- [x] **M2 Live Feed & Simulator:** Always-live looping `demo` match (2.5s/ball), exact cricket math (wides/no-balls do NOT increment legal ball count or overs; byes/leg-byes do NOT charge bowler)
- [x] **M3 Realtime & Replay:** Native `ws` fan-out `< 1s`, exponential backoff reconnect, `since=<lastSeq>` replay with live buffering & `seq` deduplication
- [x] **M4 Predictions & Leaderboard:** Bucket picker (`0-5`, `6-10`, `11+`), locked on ball 1 (including first-ball extras), unique constraint, auto-scoring (`10` exact / `3` adjacent / `0` miss), live WS leaderboard broadcast
- [x] **M5 Fan Chat:** Realtime WS chat, sliding-window rate limiter (`5 msg / 10s / user` → `429`), deterministic + Gemini AI moderation (`422` blocked, never broadcast)
- [x] **M6 AI Features (Async & Grounded):** One-line commentary generated asynchronously *after* ball broadcast; grounded "Ask the Match" strictly from DB-aggregated JSON with refusal guardrails
- [x] **M7 Product Quality:** Dark-mode-first broadcast UI, tabs (Live Feed, Predictions, Leaderboard, Chat, Ask the Match), Connection Health Badge (`Live` / `Reconnecting...` / `Replaying X missed balls`), latency pill (`~ms`), accessible (`aria-live="polite"`, keyboard tabs, skeletons, empty/error states), Admin control panel

### Good-to-Have (G1–G2)
- [x] **G1 Redis Pub/Sub Scale-Out:** `ioredis` adapter across 2+ API instances with automatic `EventEmitter` fallback
- [x] **G2 AI Innings Summary:** Auto-generated 3-highlight summary + narrative broadcast on innings completion

### Bonus Features (+30 pts)
- [x] **Bonus 1 — PWA Offline Scorecard:** `manifest.json` + service worker `sw.js` caching app shell and latest scorecard snapshot + `localStorage` fallback
- [x] **Bonus 2 — Voice "Ask the Match":** Microphone button powered by browser Web Speech API (`SpeechRecognition`) that transcribes and auto-submits
- [x] **Bonus 3 — Wicket Push Notifications:** Header toggle + graceful permission prompt firing native notifications whenever a live ball arrives with `wicket: true`

## Running Tests

```bash
# Unit tests (scoreboard math, prediction locking/scoring, rate limiter, auth guards)
npm test

# Start the API server in one terminal, then run contract + 50-client WS load test
npm run start:api
npm run test:contract
```

## AI Usage Log

| Stage | Tool / Model | How It Was Used | Developer Review & Verification |
|---|---|---|---|
| Architecture & Scaffolding | Coding AI assistant | Helped draft the npm workspaces layout, Prisma schema indexes, and TypeScript route skeletons | Reviewed every file line-by-line; verified zero hardcoded secrets and exact Round 2 API contract |
| Core Cricket Math & Replay | Coding AI assistant | Assisted writing `scoreboard.ts`, `predictions.ts`, and `wsHub.ts` replay buffer logic | Verified edge cases (first-ball wide locking, leg-bye bowler stats, `seq` deduplication) with Vitest unit tests |
| UI Components & PWA | Coding AI assistant | Accelerated Tailwind dark broadcast components, ARIA attributes, Web Speech API hook, and `sw.js` | Verified mobile responsiveness, offline snapshot behavior, and graceful browser feature detection |
| Runtime AI Features | Google Gemini (`@google/genai`) | Async live commentary, chat toxicity classification, grounded match Q&A, 3-highlight innings summaries | Enforced timeouts, JSON-only grounding, strict refusal prompt, and deterministic fallbacks |

## Project Structure

```
apps/api/   Express + ws + Prisma + ioredis + @google/genai + T20 simulator
apps/web/   Next.js 15 App Router + Tailwind + PWA SW + Voice + Notifications
tests/      Vitest unit tests + executable contract & 50-client WS load test
```
