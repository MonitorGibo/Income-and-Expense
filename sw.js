const CACHE = 'ie-tracker-v3';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './manifest.json',
  './js/chart.js',
  './js/config.js',
  './js/storage.js',
  './js/sync.js',
  './js/charts.js',
  './js/ui.js',
  './js/app.js'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(ASSETS))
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
  e.respondWith(
    caches.match(e.request).then(res => res || fetch(e.request))
  );
});
