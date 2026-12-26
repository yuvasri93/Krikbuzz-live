'use client';

import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Sparkles } from 'lucide-react';
import { ApiError, api } from '@/lib/api';

interface AskTabProps {
  matchId: string;
}

interface QaItem {
  id: string;
  question: string;
  answer: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who is the best bowler?',
  'What happened in the last over?',
  'What is the current run rate?',
  'What is the weather forecast tomorrow?',
];

export function AskTab({ matchId }: AskTabProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<QaItem[]>([]);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    setSpeechSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const submitQuestion = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.askMatch(matchId, trimmed);
      setHistory((prev) => [
        { id: `${Date.now()}`, question: trimmed, answer: res.answer },
        ...prev,
      ]);
      setQuestion('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reach AI stats service.');
    } finally {
      setLoading(false);
    }
  };

  // Bonus 2: Voice "Ask the match" via Web Speech API
  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Voice recognition is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    setError(null);
    const recognition = new SpeechRec();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? '';
      if (transcript) {
        setQuestion(transcript);
        void submitQuestion(transcript);
      }
    };
    recognition.onerror = (event) => {
      setError(`Voice input error: ${event.error}`);
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;
    setListening(true);
    try {
      recognition.start();
    } catch {
      setListening(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-pitch-800 bg-pitch-900/80 p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Sparkles className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          Ask the Match (Strictly Grounded AI)
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Answers are generated strictly from verified live database aggregations. Off-scope questions are refused politely.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuestion(question);
          }}
          className="mt-3 flex gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={400}
            placeholder="Ask about top scorer, best bowler, last over, run rate..."
            aria-label="Ask a question about the match"
            className="flex-1 rounded-xl border border-pitch-700 bg-pitch-950 px-3 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none focus:ring-1 focus:ring-emerald-400"
          />

          {/* Voice Microphone Button (Bonus 2) */}
          <button
            type="button"
            onClick={toggleVoice}
            aria-pressed={listening}
            aria-label={listening ? 'Stop voice input' : 'Ask using your voice'}
            title={
              speechSupported
                ? listening
                  ? 'Listening... tap to stop'
                  : 'Ask with Voice (Web Speech API)'
                : 'Voice input requires Chrome/Edge'
            }
            className={`inline-flex items-center justify-center rounded-xl border px-3 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
              listening
                ? 'border-rose-400 bg-rose-500/20 text-rose-300 animate-pulse'
                : 'border-pitch-700 bg-pitch-950 text-slate-300 hover:border-emerald-500/50 hover:text-emerald-300'
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>

          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2.5 text-xs font-bold text-pitch-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{loading ? 'Thinking...' : 'Ask'}</span>
          </button>
        </form>

        {/* Suggested Prompts */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => void submitQuestion(s)}
              className="rounded-full border border-pitch-700 bg-pitch-950 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-emerald-500/50 hover:text-emerald-300"
            >
              {s}
            </button>
          ))}
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </p>
        )}
      </div>

      {/* Q&A History */}
      <div className="space-y-2.5" aria-live="polite">
        {history.length === 0 ? (
          <div className="rounded-2xl border border-pitch-800 bg-pitch-900/60 p-6 text-center text-xs text-slate-500">
            Tap a suggested question or use the microphone button to query live stats.
          </div>
        ) : (
          history.map((item) => (
            <article key={item.id} className="rounded-xl border border-pitch-800 bg-pitch-900/80 p-4 space-y-2">
              <p className="text-xs font-semibold text-emerald-300">Q: {item.question}</p>
              <p className="text-sm leading-relaxed text-slate-100">{item.answer}</p>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
