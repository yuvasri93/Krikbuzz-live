# Architecture — Krikbuzz Live

## 1. System Diagram

```mermaid
flowchart LR
  subgraph Client["Client (Next.js 15 PWA)"]
    UI["Dark Broadcast UI<br/>Scoreboard / Feed / Predictions<br/>Leaderboard / Chat / Ask"]
    SW["Service Worker (sw.js)<br/>Offline Shell & Scorecard Cache"]
    Voice["Web Speech API<br/>Voice Ask"]
    Notif["Web Notifications<br/>Wicket Alerts"]
    WSClient["useMatchSocket Hook<br/>lastSeq + Exp Backoff"]
  end

  subgraph Edge["API & Realtime Tier (Node.js + Express + ws)"]
    API1["API Instance 1<br/>HTTP REST + /ws Hub"]
    API2["API Instance 2 (Scale-Out)<br/>HTTP REST + /ws Hub"]
    Sim["Match Simulator<br/>(demo, 2.5s/ball)"]
  end

  subgraph Backbone["State & Fan-Out"]
    Redis["Redis Pub/Sub (G1)<br/>ioredis (or EventEmitter fallback)"]
    PG[("PostgreSQL + Prisma ORM<br/>Ball(matchId, seq) index<br/>Prediction unique constraint")]
  end

  subgraph AI["AI Tier (Non-Blocking & Grounded)"]
    Gemini["Gemini API (@google/genai)<br/>Timeouts + Safe Fallbacks"]
  end

  UI -->|"REST + JWT"| API1
  WSClient <-->|"WS /ws?matchId=demo&since=seq"| API1
  WSClient <-->|"WS (load-balanced)"| API2
  Sim -->|"appendBall (seq++)"| PG
  Sim -->|"1. immediate publish"| Redis
  Sim -.->|"2. async commentary / summary"| Gemini
  Gemini -.->|"commentary / innings_summary"| Redis
  API1 <-->|"SQL / Aggregations"| PG
  API1 <-->|"Pub/Sub krikbuzz:match:*"| Redis
  API2 <-->|"Pub/Sub krikbuzz:match:*"| Redis
  API1 -.->|"moderation / grounded ask"| Gemini
  SW --- UI
  Voice --- UI
  Notif --- UI
```

## 2. Data Model (Prisma + PostgreSQL)

Defined in [`apps/api/prisma/schema.prisma`](apps/api/prisma/schema.prisma):

- **`User`**: `id`, `email` (unique), `name`, `passwordHash` (bcrypt), `role` (`fan` | `admin`).
- **`Match`**: `id` (`"demo"`), teams, `oversLimit`, `status` (`live` | `innings_break` | `completed`), `currentInnings`, `lastSeq` (atomic monotonic counter updated inside a transaction), `target`, `resultText`.
- **`Ball`**: `matchId`, `seq`, `innings`, `over`, `ballInOver`, batter/bowler, `runsOffBat`, `extraRuns`, `totalRuns`, `extraType` (`none` | `wide` | `noball` | `bye` | `legbye`), `isLegal`, `wicket`, `commentary`.
  - **`@@unique([matchId, seq])`** and **`@@index([matchId, seq])`** — guarantees strict monotonic ordering and O(log N + k) replay scans for `?since=<seq>`.
  - **`@@index([matchId, innings, over])`** — speeds up end-of-over prediction scoring aggregations.
- **`Prediction`**: `matchId`, `userId`, `innings`, `over`, `bucket` (`0-5` | `6-10` | `11+`), `points`, `actualRuns`, `outcome`, `scoredAt`.
  - **`@@unique([matchId, innings, over, userId])`** — enforces at most one prediction per user per over directly at the database level (returning Prisma `P2002` → HTTP `409`).
- **`ChatMessage`**: persisted live chat messages (only after passing rate limiter & AI moderation).
- **`InningsSummary`**: `matchId`, `innings` (unique pair), aggregated scoreline, `highlights[3]`, `narrative`.

## 3. Key Trade-Offs

| Decision | Trade-Off Chosen | Why |
|---|---|---|
| **Native `ws` vs Socket.IO** | Native `ws` on the same HTTP server | Smaller wire overhead, exact JSON contract control, no hidden polling fallback, and effortless `?matchId=&since=` query replay. |
| **DB-backed `lastSeq` + transaction** | Single `Match.lastSeq` atomic increment per ball | Prevents sequence gaps/collisions; trivially scales for one-writer-per-match cricket feeds. |
| **Async AI commentary** | Broadcast ball *before* calling Gemini | Guarantees `< 1s` ball fan-out even if Gemini takes 2–5s or times out; commentary merges into the same `seq` row and UI card. |
| **Derived scorecard math** | Recompute scorecard purely from ordered `Ball` rows | Single source of truth eliminates drift between scoreboard, wides/no-balls, bowler economy, and AI stats. |
| **Graceful runtime fallbacks** | Automatic fallback for missing `DATABASE_URL`, `REDIS_URL`, `GEMINI_API_KEY` | Zero-crash free-tier cold starts and instant incognito evaluation while keeping Postgres + Prisma + Redis as the primary production path. |
| **Sliding-window rate limiter** | In-memory 5 msg / 10s limiter per user | O(1) latency for single-node deploys; easily swapped to Redis `ZSET`/Lua script for multi-node rate consistency. |

---

## 4. Round 2 Walkthrough Questions

### Q1: How does a reconnecting fan get missed balls without gaps or duplicates?

1. **Client tracking:** The `useMatchSocket` hook tracks the highest applied `seq` in `lastSeqRef`. On unexpected disconnect, it reconnects with exponential backoff (`600ms * 1.8^attempt`, capped at `10s`) and opens `/ws?matchId=demo&since=<lastSeq>`.
2. **Buffer before replay (server-side):** In `apps/api/src/services/wsHub.ts`, as soon as the socket opens with a valid `since` parameter, the hub registers the client in `clientsByMatch` with **`replaying = true`** and an empty `buffer[]`. Any live ball emitted *while* the DB query runs is appended to `buffer` instead of sent out-of-order.
3. **Ordered DB replay:** The hub calls `store.getBallsSince(matchId, since)`, hitting the PostgreSQL `(matchId, seq)` index to return every ball with `seq > since` ordered strictly `ASC`. It sends each missed ball (`{ type: "ball", seq, ... }`) and records every sent `seq` in `lastBallSeqSent` / `sentBallSeqs`.
4. **Deduplicated buffer flush:** Next, the hub drains `buffer`, **dropping any ball whose `seq <= lastBallSeqSent`** (or already in `sentBallSeqs`), then flips `replaying = false` and emits `{ type: "replay_done", replayedCount, lastSeq }`.
5. **Client-side defense in depth:** `useMatchSocket` also ignores any incoming ball with `ball.seq <= lastSeqRef.current`. The UI displays `Replaying X missed balls` before settling back to `Live`.

Result: **strictly ordered, zero-gap, zero-duplicate delivery** even if a new ball lands mid-reconnect.

### Q2: How is the AI stopped from inventing stats ("hallucinating")?

1. **Zero free-form context:** The `POST /api/matches/:id/ask` handler never passes raw chat history or asks the LLM to "remember" the match. Instead, `buildGroundedStats()` queries persisted ball records and computes deterministic JSON aggregations: `runs`, `wickets`, `overs`, `runRate`, `requiredRunRate`, `extras`, `topScorer`, `bestBowler`, `runsPerOver`, `lastOverSummary`, and `inningsTotals`.
2. **Strict system instruction:** Only that verified JSON object is injected into the Gemini prompt with low temperature (`0.3`) and the explicit system rule:
   > *"Answer strictly from the provided match stats. NEVER invent a number. If the data cannot answer the question, refuse politely and state what stats are available."*
3. **Deterministic refusal guardrail:** When running in fallback mode (or if Gemini times out / is rate-limited), off-scope questions (weather, pitch, umpires, salaries, predictions, speed, etc.) are explicitly refused with a polite message listing the exact stats available in the database.

### Q3: What breaks first at 100,000 concurrent fans, and how would you mitigate it?

1. **WebSocket connections & memory on one Node process (breaks first ~10k–20k sockets):**
   - *Symptom:* Event loop stalls during JSON serialization fan-out, high RAM per TLS socket, and OS file-descriptor (`ulimit`) exhaustion.
   - *Mitigation:* Horizontally scale stateless WS gateway pods behind an L4/L7 load balancer using the **Redis Pub/Sub adapter (G1)** (already wired in `pubsub.ts`), pre-serialize each broadcast JSON payload **once** per pod instead of per socket (already done in `deliverLocal`), and shard high-traffic matches across Redis channels or a dedicated Go/uWebSockets fan-out tier.
2. **Database replay storm after a network blip / restart (breaks next):**
   - *Symptom:* 50k–100k fans reconnecting simultaneously hammer PostgreSQL with `SELECT * FROM "Ball" WHERE matchId=$1 AND seq>$2`.
   - *Mitigation:* Keep a hot **Redis ring buffer / Stream** of the last 200 balls per live match so 99% of reconnects (`since` within the last few overs) replay directly from RAM in sub-millisecond time without touching Postgres; add client **jitter** to exponential backoff, PgBouncer connection pooling, and read replicas for deep replays.
3. **LLM rate limits & cost (chat moderation + Q&A):**
   - *Symptom:* 100k fans chatting or asking the same question ("Who is top scorer?") blow past Gemini RPM quotas and latency budgets.
   - *Mitigation:* Pre-filter abusive chat with fast deterministic regex/classifier rules before calling Gemini; cache common `ask` responses keyed by `(matchId, lastSeq, normalizedQuestion)` in Redis so identical questions during the same ball cost **zero** LLM calls; keep live ball commentary strictly asynchronous (1 call per ball regardless of viewer count—O(1) with respect to fans!).
4. **In-memory chat rate limiter:**
   - *Mitigation:* Move `SlidingWindowRateLimiter` from process memory to a shared **Redis sorted-set (`ZSET`) / atomic Lua script** so the 5 msg / 10s limit is enforced uniformly across all gateway pods.
