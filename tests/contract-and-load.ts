/**
 * Executable Contract & 50-Client Concurrent WebSocket Load Test
 *
 * Usage:
 *   API_URL=http://localhost:4000 npm run test:contract
 *
 * Verifies:
 *  - Every required HTTP endpoint, status code & JSON shape (incl. 401, 403, 409, 422, 429)
 *  - 50 concurrent WebSocket clients receiving live balls in < 1000ms
 *  - Reconnect replay with `?since=<seq>` delivering every missed ball in ASC order with zero duplicates
 */
import assert from 'node:assert/strict';
import WebSocket from 'ws';

const API_URL = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
const WS_URL = process.env.WS_URL ?? `${API_URL.replace(/^http/, 'ws')}/ws`;
const CLIENT_COUNT = 50;

async function jsonReq(path: string, init: RequestInit = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers as Record<string, string> ?? {}) },
  });
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try {
    body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    body = { raw: text };
  }
  return { status: res.status, body };
}

function openWs(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => {
      ws.terminate();
      reject(new Error(`WS connect timeout: ${url}`));
    }, 5000);
    ws.once('open', () => {
      clearTimeout(timer);
      resolve(ws);
    });
    ws.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function run() {
  console.log(`=== Krikbuzz Live Contract & Load Test against ${API_URL} ===`);

  // 1) Health check
  const health = await jsonReq('/api/health');
  assert.equal(health.status, 200, 'health should return 200');
  assert.equal(health.body.status, 'ok', 'health body should be { status: "ok" }');
  console.log('[PASS] GET /api/health -> 200 { status: "ok" }');

  // 2) Matches list includes demo
  const matches = await jsonReq('/api/matches');
  assert.equal(matches.status, 200);
  const matchList = matches.body.matches as Array<{ id: string }>;
  assert.ok(Array.isArray(matchList) && matchList.some((m) => m.id === 'demo'), 'demo match must exist');
  console.log('[PASS] GET /api/matches includes id="demo"');

  // 3) Signup fresh fan
  const uniqueEmail = `loadtest_${Date.now()}@krikbuzz.live`;
  const signup = await jsonReq('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email: uniqueEmail, password: 'TestPassword123', name: 'Load Tester' }),
  });
  assert.equal(signup.status, 201, `signup expected 201, got ${signup.status}`);
  const signupUser = signup.body.user as { id: string; role: string; email: string };
  assert.equal(signupUser.role, 'fan', 'signup default role must be fan');
  const fanToken = signup.body.token as string;
  assert.ok(fanToken);
  console.log('[PASS] POST /api/auth/signup -> 201 (role="fan")');

  // 4) Login seeded admin & seeded fan
  const fanLogin = await jsonReq('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'fan@krikbuzz.live', password: 'Fan@123' }),
  });
  assert.equal(fanLogin.status, 200);
  const adminLogin = await jsonReq('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'Admin@123' }),
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.body.token as string;
  console.log('[PASS] POST /api/auth/login -> 200 for seeded fan & admin');

  // 5) Admin guard: 401 unauthenticated, 403 fan role, 200 admin
  const simUnauth = await jsonReq('/api/matches/demo/simulate', {
    method: 'POST',
    body: JSON.stringify({ action: 'pause' }),
  });
  assert.equal(simUnauth.status, 401, 'unauthenticated simulate must return 401');

  const simFan = await jsonReq('/api/matches/demo/simulate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ action: 'pause' }),
  });
  assert.equal(simFan.status, 403, 'fan simulate must return 403');

  const simAdminPause = await jsonReq('/api/matches/demo/simulate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ action: 'pause' }),
  });
  assert.equal(simAdminPause.status, 200, 'admin simulate pause must return 200');
  console.log('[PASS] POST /api/matches/demo/simulate guards (401 / 403 / 200)');

  // 6) Predictions: open future over -> 201, duplicate -> 409, locked over 1 -> 409
  const predOk = await jsonReq('/api/matches/demo/predictions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ innings: 1, over: 19, bucket: '6-10' }),
  });
  assert.equal(predOk.status, 201, `prediction expected 201, got ${predOk.status}`);

  const predDup = await jsonReq('/api/matches/demo/predictions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ innings: 1, over: 19, bucket: '0-5' }),
  });
  assert.equal(predDup.status, 409, 'duplicate prediction must return 409');

  const predLocked = await jsonReq('/api/matches/demo/predictions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ innings: 1, over: 1, bucket: '0-5' }),
  });
  assert.equal(predLocked.status, 409, 'locked over prediction must return 409');
  console.log('[PASS] POST /api/matches/demo/predictions (201 / 409 dup / 409 locked)');

  // 7) Leaderboard
  const lb = await jsonReq('/api/matches/demo/leaderboard');
  assert.equal(lb.status, 200);
  assert.ok(Array.isArray(lb.body.leaderboard));
  console.log('[PASS] GET /api/matches/demo/leaderboard -> 200');

  // 8) Chat AI Moderation (422) & Rate Limit (429)
  const toxicChat = await jsonReq('/api/matches/demo/chat', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ text: 'You are such a fucking idiot loser!' }),
  });
  assert.equal(toxicChat.status, 422, `abusive chat expected 422, got ${toxicChat.status}`);
  console.log('[PASS] POST /api/matches/demo/chat moderation -> 422 blocked');

  const rateEmail = `ratetest_${Date.now()}@krikbuzz.live`;
  const rateSignup = await jsonReq('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email: rateEmail, password: 'TestPassword123', name: 'Rate Tester' }),
  });
  const rateToken = rateSignup.body.token as string;
  const statuses: number[] = [];
  for (let i = 0; i < 6; i += 1) {
    const res = await jsonReq('/api/matches/demo/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${rateToken}` },
      body: JSON.stringify({ text: `Great shot number ${i + 1}!` }),
    });
    statuses.push(res.status);
  }
  assert.deepEqual(statuses.slice(0, 5), [201, 201, 201, 201, 201]);
  assert.equal(statuses[5], 429, `6th chat message in 10s must return 429, got ${statuses[5]}`);
  console.log('[PASS] POST /api/matches/demo/chat rate limit (5x 201, 6th 429)');

  // 9) Ask the match (grounded + refusal)
  const askScore = await jsonReq('/api/matches/demo/ask', {
    method: 'POST',
    body: JSON.stringify({ question: 'Who is the top scorer?' }),
  });
  assert.equal(askScore.status, 200);
  assert.equal(typeof askScore.body.answer, 'string');
  assert.ok((askScore.body.answer as string).length > 5);

  const askRefuse = await jsonReq('/api/matches/demo/ask', {
    method: 'POST',
    body: JSON.stringify({ question: 'What is the weather forecast tomorrow?' }),
  });
  assert.equal(askRefuse.status, 200);
  assert.match(askRefuse.body.answer as string, /cannot|available stats/i);
  console.log('[PASS] POST /api/matches/demo/ask grounded & refusal check');

  // 10) HTTP balls?since=0
  const initialBallsRes = await jsonReq('/api/matches/demo/balls?since=0');
  assert.equal(initialBallsRes.status, 200);
  const initialBalls = initialBallsRes.body.balls as Array<{ seq: number }>;
  assert.ok(initialBalls.length >= 1, 'demo match should have initial balls');
  for (let i = 1; i < initialBalls.length; i += 1) {
    assert.ok(initialBalls[i].seq > initialBalls[i - 1].seq, 'balls must be ordered ASC by seq');
  }
  const baselineSeq = initialBalls[initialBalls.length - 1].seq;
  console.log(`[PASS] GET /api/matches/demo/balls?since=0 (${initialBalls.length} balls, lastSeq=${baselineSeq})`);

  // 11) 50 concurrent WebSocket clients fan-out latency test (< 1000ms)
  console.log(`Opening ${CLIENT_COUNT} concurrent WebSocket clients...`);
  const sockets = await Promise.all(
    Array.from({ length: CLIENT_COUNT }, () => openWs(`${WS_URL}?matchId=demo`))
  );

  const receivedAt = new Map<number, number>();
  const ballPromises = sockets.map(
    (ws, idx) =>
      new Promise<{ idx: number; seq: number; at: number }>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(`Client ${idx} did not receive ball`)), 3000);
        ws.on('message', (raw) => {
          const msg = JSON.parse(String(raw)) as { type?: string; seq?: number };
          if (msg.type === 'ball' && typeof msg.seq === 'number' && msg.seq > baselineSeq) {
            clearTimeout(timeout);
            const at = Date.now();
            receivedAt.set(idx, at);
            resolve({ idx, seq: msg.seq, at });
          }
        });
      })
  );

  const triggerAt = Date.now();
  const stepRes = await jsonReq('/api/matches/demo/simulate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ action: 'step' }),
  });
  assert.equal(stepRes.status, 200);
  const stepBall = stepRes.body.ball as { seq: number };
  assert.ok(stepBall.seq === baselineSeq + 1, 'seq must increment strictly by 1');

  const deliveries = await Promise.all(ballPromises);
  const maxLatencyMs = Math.max(...deliveries.map((d) => d.at - triggerAt));
  assert.ok(maxLatencyMs < 1000, `Fan-out latency ${maxLatencyMs}ms exceeded 1000ms!`);
  assert.ok(
    deliveries.every((d) => d.seq === stepBall.seq),
    'All 50 clients must receive the exact same ball seq'
  );
  console.log(
    `[PASS] 50 concurrent WS clients received seq=${stepBall.seq} (max fan-out latency: ${maxLatencyMs}ms < 1000ms)`
  );

  // Close the 50 load sockets cleanly
  sockets.forEach((ws) => ws.close());

  // 12) Reconnect replay test with ?since=<seq>
  // Emit 2 more balls while disconnected
  await jsonReq('/api/matches/demo/simulate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ action: 'step' }),
  });
  await jsonReq('/api/matches/demo/simulate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ action: 'step' }),
  });

  const replaySeqs: number[] = [];
  const replayWs = await openWs(`${WS_URL}?matchId=demo&since=${baselineSeq}`);
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Replay did not complete in time')), 4000);
    replayWs.on('message', (raw) => {
      const msg = JSON.parse(String(raw)) as { type?: string; seq?: number };
      if (msg.type === 'ball' && typeof msg.seq === 'number') {
        replaySeqs.push(msg.seq);
      }
      if (msg.type === 'replay_done') {
        clearTimeout(timer);
        resolve();
      }
    });
  });
  replayWs.close();

  const expectedReplay = [baselineSeq + 1, baselineSeq + 2, baselineSeq + 3];
  assert.deepEqual(
    replaySeqs,
    expectedReplay,
    `Expected exact ordered replay ${JSON.stringify(expectedReplay)}, got ${JSON.stringify(replaySeqs)}`
  );
  console.log(`[PASS] WS replay ?since=${baselineSeq} delivered exact seqs ${JSON.stringify(replaySeqs)} (0 missed, 0 dupes)`);

  // Restart simulator so the live demo keeps running smoothly
  await jsonReq('/api/matches/demo/simulate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ action: 'start' }),
  });

  // 13) Multi-match admin creation guard & switch verification
  const createUnauth = await jsonReq('/api/matches', {
    method: 'POST',
    body: JSON.stringify({ teamA: 'CSK', teamB: 'MI', venue: 'Chennai', oversLimit: 20 }),
  });
  assert.equal(createUnauth.status, 401, 'unauth match create must return 401');

  const createFan = await jsonReq('/api/matches', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ teamA: 'CSK', teamB: 'MI', venue: 'Chennai', oversLimit: 20 }),
  });
  assert.equal(createFan.status, 403, 'fan match create must return 403');

  const customMatchId = `csk-mi-${Date.now().toString(36)}`;
  const createAdmin = await jsonReq('/api/matches', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      id: customMatchId,
      teamA: 'Chennai Super Kings',
      teamB: 'Mumbai Indians',
      teamAShort: 'CSK',
      teamBShort: 'MI',
      venue: 'M. A. Chidambaram Stadium, Chennai',
      oversLimit: 20,
      autoStart: false,
    }),
  });
  assert.equal(createAdmin.status, 201, `admin match create expected 201, got ${createAdmin.status}`);
  console.log(`[PASS] POST /api/matches multi-match guards (401 / 403 / 201 ${customMatchId})`);

  console.log('\nALL CONTRACT, REPLAY & 50-CLIENT LOAD CHECKS PASSED!');
}

run().catch((err) => {
  console.error('\n[FAIL]', err);
  process.exit(1);
});
