const SHELL_CACHE = 'krikbuzz-shell-v2';
const DATA_CACHE = 'krikbuzz-scorecard-v1';
const IMAGE_CACHE = 'krikbuzz-images-v1';

const APP_SHELL = ['/', '/manifest.json', '/icon-192.svg', '/icon-512.svg'];
const THEME_IMAGES = ['/images/stadium-bg.webp', '/images/bat-ball-mark.webp'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(SHELL_CACHE).then((cache) => cache.addAll(APP_SHELL)),
      // Pre-cache theme images safely without blocking install if one fails
      caches.open(IMAGE_CACHE).then((cache) =>
        Promise.allSettled(THEME_IMAGES.map((url) => cache.add(url)))
      ),
    ]).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  const allowedCaches = [SHELL_CACHE, DATA_CACHE, IMAGE_CACHE];
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => !allowedCaches.includes(k))
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Network-first cache for scorecard & match API snapshots so offline mode shows latest score
  if (
    url.pathname.includes('/api/matches/') &&
    (url.pathname.endsWith('/scorecard') ||
      url.pathname.endsWith('/demo') ||
      url.pathname.endsWith('/leaderboard') ||
      url.pathname.endsWith('/summaries'))
  ) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(DATA_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // Cache-first with background refresh (stale-while-revalidate) for static theme images
  if (url.origin === self.location.origin && url.pathname.startsWith('/images/')) {
    event.respondWith(
      caches.open(IMAGE_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkFetch = fetch(request)
          .then((response) => {
            if (response.ok) {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
    return;
  }

  // Same-origin navigation & static shell: network-first with offline fallback
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && (request.mode === 'navigate' || APP_SHELL.includes(url.pathname))) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => cached || caches.match('/'))
        )
    );
  }
});
