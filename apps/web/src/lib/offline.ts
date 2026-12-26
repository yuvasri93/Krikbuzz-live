import type { MatchScorecard } from './types';

const SCORECARD_KEY = 'krikbuzz:offline:scorecard:demo';

export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('[pwa] Service worker registration skipped:', err);
    });
  });
}

export function saveOfflineScorecard(scorecard: MatchScorecard): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SCORECARD_KEY, JSON.stringify({ savedAt: Date.now(), scorecard }));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadOfflineScorecard(): { savedAt: number; scorecard: MatchScorecard } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SCORECARD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt: number; scorecard: MatchScorecard };
    if (parsed && parsed.scorecard) return parsed;
  } catch {
    // ignore corrupt cache
  }
  return null;
}
