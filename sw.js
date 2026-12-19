// Service Worker: App-Dateien offline verfügbar machen.
// Bei Änderungen an der App VERSION erhöhen – die App zeigt dann „Neue Version verfügbar“.
const VERSION = 'v5';
const CACHE = `kalorien-${VERSION}`;
const ASSETS = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'ui.js',
  'storage.js',
  'strength.js',
  'food-api.js',
  'fastfood.js',
  'scanner.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-180.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' umgeht den HTTP-Cache, damit wirklich die neuen Dateien gespeichert werden
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))));
  // Kein skipWaiting hier: die neue Version wartet, bis du im Hinweis auf „Aktualisieren“ tippst.
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('kalorien-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;

  // Lebensmittel-API: immer live aus dem Netz
  if (url.hostname.endsWith('openfoodfacts.org')) return;

  // Scanner-Bibliothek vom CDN: nach erstem Laden aus dem Cache
  if (url.hostname === 'unpkg.com') {
    e.respondWith(
      caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      }))
    );
    return;
  }

  // Eigene Dateien: aus dem Cache dieser Version (offline-fähig), sonst Netz
  if (url.origin === self.location.origin) {
    e.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(e.request, { ignoreSearch: true });
        if (hit) return hit;
        try {
          const res = await fetch(e.request);
          if (res.ok) cache.put(e.request, res.clone());
          return res;
        } catch {
          return (await cache.match('index.html')) || Response.error();
        }
      })
    );
  }
});
