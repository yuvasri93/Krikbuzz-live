'use client';

import { useState } from 'react';
import { CheckCircle2, Lock, Target } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import type {
  MatchScorecard,
  PredictionBucket,
  PredictionRecord,
  PredictionResultBroadcast,
  User,
} from '@/lib/types';
import { CricketBatIcon, SeamBallIcon, StumpsIcon } from './CricketAccents';

interface PredictionsTabProps {
  matchId: string;
  scorecard: MatchScorecard | null;
  user: User | null;
  token: string | null;
  predictions: PredictionRecord[];
  latestResult: PredictionResultBroadcast | null;
  onPredictionCreated: (prediction: PredictionRecord) => void;
  onRequireAuth: () => void;
}

const BUCKET_OPTIONS: Array<{
  value: PredictionBucket;
  label: string;
  hint: string;
  accent: 'stumps' | 'ball' | 'bat';
}> = [
  { value: '0-5', label: '0–5 runs', hint: 'Quiet / wicket over', accent: 'stumps' },
  { value: '6-10', label: '6–10 runs', hint: 'Steady scoring', accent: 'ball' },
  { value: '11+', label: '11+ runs', hint: 'Big hitting over', accent: 'bat' },
];

export function PredictionsTab({
  matchId,
  scorecard,
  user,
  token,
  predictions,
  latestResult,
  onPredictionCreated,
  onRequireAuth,
}: PredictionsTabProps) {
  const nextOpenOver = scorecard
    ? Math.min(scorecard.oversLimit, scorecard.currentOverNumber + 1)
    : 2;
  const currentInnings = scorecard?.currentInnings ?? 1;

  const [selectedOver, setSelectedOver] = useState<number>(nextOpenOver);
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const effectiveOver = selectedOver >= nextOpenOver ? selectedOver : nextOpenOver;
  const alreadyPredicted = predictions.some(
    (p) => p.innings === currentInnings && p.over === effectiveOver
  );

  const overChoices: number[] = [];
  if (scorecard) {
    for (let i = 0; i < 4; i += 1) {
      const ov = nextOpenOver + i;
      if (ov <= scorecard.oversLimit) overChoices.push(ov);
    }
  }

  const handleSubmit = async () => {
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await api.submitPrediction(
        matchId,
        { innings: currentInnings, over: effectiveOver, bucket: selectedBucket },
        token
      );
      onPredictionCreated(res.prediction);
      setFeedback({
        kind: 'ok',
        text: `Locked in "${selectedBucket}" for Innings ${currentInnings}, Over ${effectiveOver}!`,
      });
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Unable to submit prediction. Please retry.';
      setFeedback({ kind: 'err', text: message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Scoring Rules (static for reliable taps) */}
      <div className="rounded-2xl border border-pitch-800 bg-pitch-900/80 p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Target className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          Predict Next Over Runs
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Pick before the over starts. Exact match: <strong className="text-emerald-300">10 pts</strong>{' '}
          &bull; Adjacent bucket: <strong className="text-amber-300">3 pts</strong> &bull; Otherwise: 0 pts.
        </p>

        {/* Over Picker */}
        <div className="mt-4">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Select Upcoming Over (Innings {currentInnings})
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {overChoices.length > 0 ? (
              overChoices.map((ov) => {
                const predicted = predictions.some(
                  (p) => p.innings === currentInnings && p.over === ov
                );
                const active = effectiveOver === ov;
                return (
                  <button
                    key={ov}
                    type="button"
                    onClick={() => setSelectedOver(ov)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold tabular-score transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'border-pitch-700 bg-pitch-950 text-slate-300 hover:border-pitch-600'
                    }`}
                  >
                    <span>Over {ov}</span>
                    {predicted && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                  </button>
                );
              })
            ) : (
              <p className="text-xs text-slate-500">All overs in this innings have started.</p>
            )}
          </div>
        </div>

        {/* Bucket Selector with subtle cricket accents */}
        <div className="mt-4 grid grid-cols-3 gap-2">
          {BUCKET_OPTIONS.map((opt) => {
            const active = selectedBucket === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setSelectedBucket(opt.value)}
                className={`rounded-xl border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                  active
                    ? 'border-emerald-400 bg-emerald-500/15 text-white shadow-sm shadow-emerald-500/20'
                    : 'border-pitch-700 bg-pitch-950 text-slate-300 hover:border-pitch-600'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <p className="font-mono text-sm font-bold tabular-score">{opt.label}</p>
                  {opt.accent === 'stumps' && (
                    <StumpsIcon
                      className={`h-4 w-4 ${active ? 'text-rose-300' : 'text-slate-500'}`}
                    />
                  )}
                  {opt.accent === 'ball' && (
                    <SeamBallIcon
                      className={`h-4 w-4 ${active ? 'text-sky-300' : 'text-slate-500'}`}
                    />
                  )}
                  {opt.accent === 'bat' && (
                    <CricketBatIcon
                      className={`h-4 w-4 ${active ? 'text-emerald-300' : 'text-slate-500'}`}
                    />
                  )}
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">{opt.hint}</p>
              </button>
            );
          })}
        </div>

        {feedback && (
          <p
            role="status"
            className={`mt-3 rounded-lg border px-3 py-2 text-xs font-medium ${
              feedback.kind === 'ok'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
            }`}
          >
            {feedback.text}
          </p>
        )}

        <div className="mt-4 flex items-center justify-between gap-3">
          {alreadyPredicted ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Already predicted Over {effectiveOver}
            </span>
          ) : (
            <span className="text-xs text-slate-400">
              Locks automatically on ball 1 of Over {effectiveOver}.
            </span>
          )}
          <button
            type="button"
            disabled={submitting || alreadyPredicted || overChoices.length === 0}
            onClick={() => void handleSubmit()}
            className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-pitch-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {!user ? 'Sign in to predict' : submitting ? 'Submitting...' : 'Lock prediction'}
          </button>
        </div>
      </div>

      {/* Latest Broadcast Result */}
      {latestResult && (
        <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-xs tabular-score text-sky-200">
          <strong>Over {latestResult.over} scored:</strong> {latestResult.actualRuns} runs (bucket{' '}
          <span className="font-mono font-bold">{latestResult.actualBucket}</span>) &bull;{' '}
          {latestResult.results.length} prediction(s) settled.
        </div>
      )}

      {/* User Prediction History */}
      <div className="rounded-2xl border border-pitch-800 bg-pitch-900/80 p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Your Predictions
        </h3>
        {!user ? (
          <p className="mt-2 text-xs text-slate-400">
            Sign in to track your predictions and climb the live leaderboard.
          </p>
        ) : predictions.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            No predictions yet. Pick an upcoming over above to get started!
          </p>
        ) : (
          <div className="mt-2.5 divide-y divide-pitch-800">
            {predictions
              .slice()
              .reverse()
              .map((p) => (
                <div key={p.id} className="flex items-center justify-between py-2 text-xs tabular-score">
                  <div>
                    <span className="font-semibold text-white">
                      Inn {p.innings}, Over {p.over}
                    </span>{' '}
                    <span className="ml-1 rounded bg-pitch-800 px-1.5 py-0.5 font-mono text-slate-200">
                      {p.bucket}
                    </span>
                  </div>
                  <div>
                    {p.points === null ? (
                      <span className="text-amber-300">Pending</span>
                    ) : (
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold ${
                          p.outcome === 'exact'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : p.outcome === 'near'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-pitch-800 text-slate-400'
                        }`}
                      >
                        +{p.points} pts ({p.outcome}, actual {p.actualRuns})
                      </span>
                    )}
                  </div>
                </div>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}
