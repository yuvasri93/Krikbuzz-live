import type {
  BallEvent,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchListItem,
  MatchScorecard,
  PredictionBucket,
  PredictionRecord,
  User,
} from './types';

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') || 'http://localhost:4000';

export const WS_URL =
  process.env.NEXT_PUBLIC_WS_URL?.replace(/\/$/, '') ||
  API_URL.replace(/^http/, 'ws') + '/ws';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    cache: 'no-store',
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const message =
      typeof data.error === 'string' ? data.error : `Request failed with status ${res.status}`;
    throw new ApiError(message, res.status);
  }

  return data as T;
}

export const api = {
  signup(body: { email: string; password: string; name: string }) {
    return request<{ token: string; user: User }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  login(body: { email: string; password: string }) {
    return request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  me(token: string) {
    return request<{ user: User }>('/api/auth/me', {}, token);
  },
  listMatches() {
    return request<{ matches: MatchListItem[] }>('/api/matches');
  },
  createMatch(
    body: {
      teamA: string;
      teamB: string;
      teamAShort?: string;
      teamBShort?: string;
      title?: string;
      venue: string;
      oversLimit: number;
      autoStart?: boolean;
    },
    token: string
  ) {
    return request<{
      match: MatchListItem;
      scorecard: MatchScorecard;
      simulator: { running: boolean; intervalMs: number; matchId: string };
    }>(
      '/api/matches',
      { method: 'POST', body: JSON.stringify(body) },
      token
    );
  },
  getMatch(matchId: string) {
    return request<{
      match: MatchListItem;
      scorecard: MatchScorecard;
      summaries: InningsSummary[];
    }>(`/api/matches/${encodeURIComponent(matchId)}`);
  },
  getBalls(matchId: string, since = 0) {
    return request<{ balls: BallEvent[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`
    );
  },
  getLeaderboard(matchId: string) {
    return request<{ leaderboard: LeaderboardEntry[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/leaderboard`
    );
  },
  getChat(matchId: string) {
    return request<{ messages: ChatMessage[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat`
    );
  },
  postChat(matchId: string, text: string, token: string) {
    return request<{ message: ChatMessage }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat`,
      { method: 'POST', body: JSON.stringify({ text }) },
      token
    );
  },
  getMyPredictions(matchId: string, token: string) {
    return request<{ predictions: PredictionRecord[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions/me`,
      {},
      token
    );
  },
  submitPrediction(
    matchId: string,
    body: { innings: number; over: number; bucket: PredictionBucket },
    token: string
  ) {
    return request<{ prediction: PredictionRecord }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions`,
      { method: 'POST', body: JSON.stringify(body) },
      token
    );
  },
  askMatch(matchId: string, question: string) {
    return request<{ answer: string }>(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    });
  },
  getSimulatorStatus(matchId: string, token: string) {
    return request<{
      simulator: { running: boolean; intervalMs: number; matchId: string };
      connectedClients: number;
      storeMode: 'postgres' | 'memory';
    }>(`/api/matches/${encodeURIComponent(matchId)}/simulate`, {}, token);
  },
  controlSimulator(
    matchId: string,
    body: { action: 'start' | 'pause' | 'step' | 'reset'; intervalMs?: number },
    token: string
  ) {
    return request<{
      simulator: { running: boolean; intervalMs: number; matchId: string };
    }>(
      `/api/matches/${encodeURIComponent(matchId)}/simulate`,
      { method: 'POST', body: JSON.stringify(body) },
      token
    );
  },
};
