'use client';

import { useEffect, useRef, useState } from 'react';
import { Send, Shield, ShieldAlert } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import type { ChatMessage, User } from '@/lib/types';

interface ChatTabProps {
  matchId: string;
  messages: ChatMessage[];
  user: User | null;
  token: string | null;
  onRequireAuth: () => void;
}

export function ChatTab({ matchId, messages, user, token, onRequireAuth }: ChatTabProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ status?: number; text: string } | null>(null);
  const listEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setError(null);
    try {
      await api.postChat(matchId, trimmed, token);
      setText('');
    } catch (err) {
      if (err instanceof ApiError) {
        setError({ status: err.status, text: err.message });
      } else {
        setError({ text: 'Failed to send message. Please try again.' });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col rounded-2xl border border-pitch-800 bg-pitch-900/80 overflow-hidden">
      <div className="flex items-center justify-between border-b border-pitch-800 px-4 py-2.5 text-xs text-slate-400">
        <span>Live Fan Chat</span>
        <span>AI-moderated &bull; Max 5 msgs / 10s</span>
      </div>

      <div
        className="h-80 overflow-y-auto p-4 space-y-2.5"
        role="log"
        aria-live="polite"
        aria-label="Fan chat messages"
      >
        {messages.length === 0 ? (
          <p className="py-12 text-center text-xs text-slate-500">
            No messages yet. Kick off the match chatter!
          </p>
        ) : (
          messages.map((msg) => {
            const isMine = msg.userId === user?.id;
            return (
              <div
                key={msg.id}
                className={`rounded-xl border px-3 py-2 text-xs sm:text-sm ${
                  isMine
                    ? 'ml-6 border-emerald-500/30 bg-emerald-500/10'
                    : 'mr-6 border-pitch-800 bg-pitch-950/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
                    {msg.userRole === 'admin' && (
                      <Shield className="h-3 w-3 text-amber-400" aria-hidden="true" />
                    )}
                    {msg.userName}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    {new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>
                <p className="mt-0.5 text-slate-100 break-words">{msg.text}</p>
              </div>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      {error && (
        <div
          role="alert"
          className={`mx-4 mb-2 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
            error.status === 422
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
          }`}
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {error.status === 422 && <strong>Moderated (422): </strong>}
            {error.status === 429 && <strong>Rate limited (429): </strong>}
            {error.text}
          </span>
        </div>
      )}

      <form onSubmit={(e) => void handleSend(e)} className="flex gap-2 border-t border-pitch-800 p-3">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={280}
          placeholder={user ? 'Cheer your team cleanly...' : 'Sign in to join fan chat...'}
          aria-label="Chat message"
          className="flex-1 rounded-xl border border-pitch-700 bg-pitch-950 px-3 py-2 text-xs sm:text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none focus:ring-1 focus:ring-emerald-400"
        />
        <button
          type="submit"
          disabled={sending || (!!user && !text.trim())}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-pitch-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">{user ? 'Send' : 'Sign in'}</span>
        </button>
      </form>
    </div>
  );
}
