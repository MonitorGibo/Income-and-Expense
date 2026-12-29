const CACHE = 'ie-tracker-v12';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './js/config.js',
  './js/storage.js',
  './js/sync.js',
  './js/chart.js',
  './js/ui.js',
  './js/menu.js',
  './js/loans.js',
  './js/farm.js',
  './js/overview.js',
  './js/app.js'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(cache =>
      cache.addAll(ASSETS).catch(err => {
        console.error('SW cache install failed (check file paths):', err);
      })
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;

  const url = new URL(e.request.url);

  // Cache-first for Chart.js CDN so it loads instantly offline & online
  if (url.origin === 'https://cdn.jsdelivr.net') {
    e.respondWith(
      caches.match(e.request).then(cached => {
        if (cached) return cached;
        return fetch(e.request).then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(cache => cache.put(e.request, copy));
          }
          return res;
        }).catch(() => cached);
      })
    );
    return;
  }

  // Skip Supabase API requests
  if (url.origin !== self.location.origin) return;

  // Stale-While-Revalidate: serve cached app shell INSTANTLY, refresh cache silently in background
  e.respondWith(
    caches.match(e.request).then(cached => {
      const networkFetch = fetch(e.request)
        .then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(cache => cache.put(e.request, copy));
          }
          return res;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
