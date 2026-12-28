const CACHE = 'ie-tracker-v1';
const ASSETS = [
  './', './index.html', './style.css', './manifest.json',
  './js/config.js', './js/storage.js', './js/sync.js',
  './js/charts.js', './js/ui.js', './js/app.js'
];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS))));
self.addEventListener('fetch', e => e.respondWith(caches.match(e.request).then(r => r || fetch(e.request))));
