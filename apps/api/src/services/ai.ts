import { GoogleGenAI } from '@google/genai';
import { config } from '../config.js';
import type { BallEvent, GroundedMatchStats, MatchScorecard } from '../types.js';

let geminiClient: GoogleGenAI | null = null;
if (config.geminiApiKey) {
  geminiClient = new GoogleGenAI({ apiKey: config.geminiApiKey });
  console.log(`[ai] Gemini API enabled (model: ${config.geminiModel}).`);
} else {
  console.log('[ai] GEMINI_API_KEY not set; using safe deterministic AI fallbacks.');
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`AI timeout after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function generateText(prompt: string, systemInstruction?: string): Promise<string | null> {
  if (!geminiClient) return null;
  try {
    const response = await withTimeout(
      geminiClient.models.generateContent({
        model: config.geminiModel,
        contents: prompt,
        config: systemInstruction ? { systemInstruction, temperature: 0.3 } : { temperature: 0.4 },
      }),
      config.aiTimeoutMs
    );
    const text = response.text?.trim();
    return text && text.length > 0 ? text : null;
  } catch (err) {
    console.warn('[ai] Gemini call skipped/failed:', (err as Error).message);
    return null;
  }
}

// Deterministic profanity / harassment / toxicity patterns for instant moderation fallback
const ABUSIVE_PATTERNS: RegExp[] = [
  /\b(fuck|fucking|fucker|shit|bullshit|bitch|bastard|asshole|dick|cunt|motherfucker|slut|whore)\b/i,
  /\b(idiot|moron|stupid\s+loser|kill\s+yourself|kys|go\s+die|trash\s+human|worthless)\b/i,
  /\b(hate\s+you\s+all|racial\s+slur|nigger|faggot|retard|chutiya|madarchod|bhenchod|harami)\b/i,
];

/**
 * Checks a fan chat message for abuse, harassment, or toxicity.
 * Runs deterministic checks first (fast + reliable offline), then Gemini when configured.
 */
export async function moderateChatMessage(
  text: string
): Promise<{ allowed: boolean; reason?: string; method: 'rules' | 'gemini' }> {
  const normalized = text.trim();
  if (!normalized) {
    return { allowed: false, reason: 'Message cannot be empty.', method: 'rules' };
  }

  for (const pattern of ABUSIVE_PATTERNS) {
    if (pattern.test(normalized)) {
      return {
        allowed: false,
        reason: 'Message blocked by moderation: abusive or disrespectful language detected.',
        method: 'rules',
      };
    }
  }

  if (geminiClient) {
    const verdict = await generateText(
      `Classify the following live cricket fan chat message.\nReply strictly with either "ALLOW" or "BLOCK: <short reason>".\nBlock profanity, insults, hate speech, harassment, threats, or toxic abuse. Allow passionate but clean sports banter.\n\nMessage: "${normalized.replace(/"/g, '\\"')}"`
    );
    if (verdict && verdict.toUpperCase().startsWith('BLOCK')) {
      const reason =
        verdict.replace(/^BLOCK\s*:?\s*/i, '').trim() ||
        'Message blocked by AI moderation policy.';
      return { allowed: false, reason, method: 'gemini' };
    }
    return { allowed: true, method: 'gemini' };
  }

  return { allowed: true, method: 'rules' };
}

function fallbackBallCommentary(ball: BallEvent, scorecard: MatchScorecard): string {
  const active = scorecard.activeInnings;
  const score = `${active.runs}/${active.wickets} (${active.overs})`;

  if (ball.wicket) {
    return `OUT! ${ball.bowler} strikes — ${ball.dismissedBatter ?? ball.batter} departs (${ball.wicketType ?? 'out'}). ${active.battingTeam} ${score}.`;
  }
  if (ball.extraType === 'wide') {
    return `Wide ball from ${ball.bowler}, drifting outside the tramline. Free run added (${score}).`;
  }
  if (ball.extraType === 'noball') {
    return `No-ball! ${ball.bowler} oversteps — ${ball.totalRuns} run(s) added and an extra ball to come (${score}).`;
  }
  if (ball.runsOffBat === 6) {
    return `SIX! ${ball.batter} launches ${ball.bowler} cleanly over the ropes! Massive hit — ${score}.`;
  }
  if (ball.runsOffBat === 4) {
    return `FOUR! Crisp timing from ${ball.batter} off ${ball.bowler}, racing away to the boundary (${score}).`;
  }
  if (ball.runsOffBat === 0) {
    return `Dot ball. ${ball.bowler} keeps it tight to ${ball.batter}, building pressure (${score}).`;
  }
  return `${ball.batter} works ${ball.bowler} for ${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'}, keeping the scoreboard ticking (${score}).`;
}

/**
 * Generates ONE punchy line of live cricket commentary asynchronously AFTER ball broadcast.
 */
export async function generateBallCommentary(
  ball: BallEvent,
  scorecard: MatchScorecard
): Promise<string> {
  const fallback = fallbackBallCommentary(ball, scorecard);
  if (!geminiClient) return fallback;

  const active = scorecard.activeInnings;
  const prompt = [
    `Write ONE energetic T20 broadcast commentary sentence (max 22 words) using ONLY these facts:`,
    `Over ${ball.over}.${ball.ballInOver}, Bowler: ${ball.bowler}, Batter: ${ball.batter}`,
    `Outcome: ${ball.wicket ? `WICKET (${ball.wicketType})` : ball.extraType !== 'none' ? `${ball.extraType} (${ball.totalRuns} total runs)` : `${ball.runsOffBat} run(s)`}`,
    `Score: ${active.battingTeam} ${active.runs}/${active.wickets} in ${active.overs} overs (RR ${active.runRate}).`,
    `Do not invent fielder names, distances, or bowling speeds.`,
  ].join('\n');

  const generated = await generateText(prompt);
  return generated ? generated.replace(/\n+/g, ' ').trim() : fallback;
}

function fallbackGroundedAnswer(question: string, stats: GroundedMatchStats): string {
  const q = question.toLowerCase();
  const availableList =
    'Available stats: live score, wickets, overs, run rate, required run rate, extras, top scorer, best bowler, runs per over, and last over summary.';

  // Explicitly refuse questions outside match aggregations
  const unanswerableTerms = [
    'weather',
    'pitch',
    'crowd',
    'attendance',
    'umpire',
    'ticket',
    'price',
    'salary',
    'career',
    'world cup',
    'ranking',
    'wife',
    'age',
    'height',
    'injury',
    'tomorrow',
    'who will win',
    'predict the winner',
    'toss',
    'speed',
    'wagon wheel',
  ];
  if (unanswerableTerms.some((term) => q.includes(term))) {
    return `I cannot answer that from the live match database alone. ${availableList}`;
  }

  if (q.includes('top scorer') || q.includes('highest') || q.includes('most runs') || q.includes('leading batter')) {
    if (!stats.topScorer) return 'No batting stats have been recorded yet in this match.';
    const ts = stats.topScorer;
    return `${ts.name} is the top scorer with ${ts.runs} runs off ${ts.balls} balls (${ts.fours} fours, ${ts.sixes} sixes, SR ${ts.strikeRate}).`;
  }

  if (q.includes('best bowler') || q.includes('most wickets') || q.includes('bowling') || q.includes('leading bowler')) {
    if (!stats.bestBowler) return 'No completed bowling spells have been recorded yet.';
    const bb = stats.bestBowler;
    return `${bb.name} is the best bowler so far with ${bb.wickets} wicket${bb.wickets === 1 ? '' : 's'} for ${bb.runsConceded} runs in ${bb.overs} overs (economy ${bb.economy}).`;
  }

  if (q.includes('last over') || q.includes('previous over') || q.includes('recent over')) {
    if (!stats.lastOverSummary) return 'No over summary is available yet.';
    const lo = stats.lastOverSummary;
    return `Innings ${lo.innings}, Over ${lo.over}: ${lo.runs} run(s) and ${lo.wickets} wicket(s) (${lo.events.join(', ')}).`;
  }

  if (q.includes('runs per over') || q.includes('over by over') || q.includes('breakdown')) {
    if (stats.runsPerOver.length === 0) return 'No overs have been bowled yet.';
    const summary = stats.runsPerOver
      .slice(-6)
      .map((o) => `Inn ${o.innings} Ov ${o.over}: ${o.runs}/${o.wickets}`)
      .join('; ');
    return `Recent runs per over: ${summary}.`;
  }

  if (q.includes('run rate') || q.includes('rrr') || q.includes('required')) {
    const rrr =
      stats.requiredRunRate !== null ? ` Required run rate is ${stats.requiredRunRate} (target ${stats.target}).` : '';
    return `${stats.battingTeam}'s current run rate is ${stats.runRate} (${stats.runs}/${stats.wickets} in ${stats.overs} overs).${rrr}`;
  }

  if (q.includes('extra') || q.includes('wide') || q.includes('no ball')) {
    return `${stats.battingTeam} has ${stats.extras} extra run(s) in the current innings.`;
  }

  if (
    q.includes('score') ||
    q.includes('wicket') ||
    q.includes('over') ||
    q.includes('status') ||
    q.includes('summary') ||
    q.includes('winning') ||
    q.includes('target') ||
    q.includes('who')
  ) {
    const targetBit = stats.target !== null ? ` Chasing target ${stats.target}.` : '';
    const resultBit = stats.resultText ? ` Result: ${stats.resultText}.` : '';
    const scorerBit = stats.topScorer
      ? ` Top scorer: ${stats.topScorer.name} (${stats.topScorer.runs} off ${stats.topScorer.balls}).`
      : '';
    return `${stats.battingTeam} is ${stats.runs}/${stats.wickets} in ${stats.overs} overs (RR ${stats.runRate}).${targetBit}${resultBit}${scorerBit}`;
  }

  return `Based strictly on the live database, I cannot find that specific stat. ${availableList}`;
}

/**
 * Answers a fan's question strictly grounded in verified SQL/Prisma JSON aggregations.
 */
export async function answerMatchQuestion(
  question: string,
  stats: GroundedMatchStats
): Promise<string> {
  const systemInstruction =
    'Answer strictly from the provided match stats. NEVER invent a number. If the data cannot answer the question, refuse politely and state what stats are available.';

  if (!geminiClient) {
    return fallbackGroundedAnswer(question, stats);
  }

  const prompt = [
    'VERIFIED MATCH STATS (JSON):',
    JSON.stringify(stats, null, 2),
    '',
    `USER QUESTION: ${question.trim()}`,
    '',
    'Respond concisely in 1-3 sentences using ONLY the numbers above.',
  ].join('\n');

  const answer = await generateText(prompt, systemInstruction);
  return answer ?? fallbackGroundedAnswer(question, stats);
}

/**
 * Generates an innings summary with exactly 3 highlights (G2) when an innings ends.
 */
export async function generateInningsSummary(
  stats: GroundedMatchStats,
  inningsNum: number
): Promise<{ highlights: string[]; narrative: string }> {
  const inn = stats.inningsTotals.find((i) => i.innings === inningsNum);
  const team = inn?.battingTeam ?? stats.battingTeam;
  const score = `${inn?.runs ?? stats.runs}/${inn?.wickets ?? stats.wickets}`;
  const overs = inn?.overs ?? stats.overs;
  const rr = inn?.runRate ?? stats.runRate;

  const innOvers = stats.runsPerOver.filter((o) => o.innings === inningsNum);
  const bestOver = [...innOvers].sort((a, b) => b.runs - a.runs)[0];

  const fallbackHighlights: string[] = [
    `${team} finished innings ${inningsNum} on ${score} in ${overs} overs (RR ${rr}).`,
    stats.topScorer
      ? `Top batting effort: ${stats.topScorer.name} scored ${stats.topScorer.runs} (${stats.topScorer.balls} balls, ${stats.topScorer.fours}×4, ${stats.topScorer.sixes}×6).`
      : `Extras contributed ${stats.extras} run(s) to the innings total.`,
    bestOver
      ? `Biggest over: Over ${bestOver.over} produced ${bestOver.runs} runs (${bestOver.wickets} wicket${bestOver.wickets === 1 ? '' : 's'}).`
      : stats.bestBowler
        ? `Bowling highlight: ${stats.bestBowler.name} took ${stats.bestBowler.wickets}/${stats.bestBowler.runsConceded} (${stats.bestBowler.overs} ov).`
        : `${stats.bowlingTeam} kept the pressure on across ${overs} overs.`,
  ];

  const fallbackNarrative = `${team} posted ${score} in ${overs} overs at a run rate of ${rr}, setting up an exciting next phase of the contest.`;

  if (!geminiClient) {
    return { highlights: fallbackHighlights, narrative: fallbackNarrative };
  }

  const prompt = [
    `Using strictly the verified stats JSON below, write an innings ${inningsNum} summary as valid JSON with keys:`,
    `{"highlights": ["point 1", "point 2", "point 3"], "narrative": "1-2 sentence summary"}`,
    `Provide EXACTLY 3 concise highlights and NEVER invent numbers.`,
    JSON.stringify(stats),
  ].join('\n');

  const raw = await generateText(
    prompt,
    'Return ONLY valid JSON without markdown code fences. Never invent numbers.'
  );

  if (!raw) return { highlights: fallbackHighlights, narrative: fallbackNarrative };

  try {
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleaned) as { highlights?: unknown; narrative?: unknown };
    if (
      Array.isArray(parsed.highlights) &&
      parsed.highlights.length === 3 &&
      parsed.highlights.every((h) => typeof h === 'string') &&
      typeof parsed.narrative === 'string'
    ) {
      return { highlights: parsed.highlights as string[], narrative: parsed.narrative };
    }
  } catch {
    // fall through to deterministic summary
  }

  return { highlights: fallbackHighlights, narrative: fallbackNarrative };
}
