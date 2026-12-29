// App-shell service worker for 任務清單.
// Same-origin requests are network-first so a running `npm start` always shows
// the files on disk; the cache is kept as the offline fallback. Map tiles and
// Nominatim geocoding go straight to the network and are not intercepted.

const CACHE_NAME = 'huntdate-shell-v16';
const SHELL_ASSETS = [
  './',
  './index.html',
  './css/app.css',
  './js/app.js',
  './js/ai.js',
  './js/daily.js',
  './js/fortune.js',
  './js/gallery.js',
  './js/map.js',
  './js/model.js',
  './js/repository.js',
  './js/sfx.js',
  './js/sortable.js',
  './vendor/leaflet.js',
  './vendor/leaflet.css',
  './vendor/images/layers.png',
  './vendor/images/layers-2x.png',
  './vendor/images/marker-icon.png',
  './vendor/images/marker-icon-2x.png',
  './vendor/images/marker-shadow.png',
  './manifest.webmanifest',
  './fortune-api.json',
  './images/gallery.json',
  './images/gallery/rabbit.svg',
  './icons/favicon.svg',
  './icons/favicon-32.png',
  './icons/favicon.ico',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // Bypass the HTTP cache while refreshing the offline shell.
      await cache.addAll(SHELL_ASSETS.map((url) => new Request(url, { cache: 'reload' })));
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      const oldShellCaches = keys.filter(
        (key) => key.startsWith('huntdate-shell-') && key !== CACHE_NAME
      );
      const isUpgrade = oldShellCaches.length > 0;
      await Promise.all(oldShellCaches.map((key) => caches.delete(key)));
      await self.clients.claim();

      // When upgrading from an older cached version, refresh open tabs so they
      // do not keep showing the previous shell. A first-ever install has no old
      // shell cache, so it never reloads the page.
      if (isUpgrade) {
        // Do not await navigation here: the new fetch must be handled by this
        // worker after activation finishes, so awaiting it could deadlock.
        self.clients
          .matchAll({ type: 'window', includeUncontrolled: true })
          .then((clientList) => {
            for (const client of clientList) {
              try {
                const navigating = client.navigate(client.url);
                if (navigating && typeof navigating.catch === 'function') {
                  navigating.catch(() => {});
                }
              } catch (error) {
                // Some embedded browsers do not allow client.navigate().
              }
            }
          })
          .catch(() => {});
      }
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const scopePath = new URL(self.registration.scope).pathname;
  if (url.pathname.startsWith(`${scopePath}api/`)) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      if (request.mode === 'navigate') {
        const isAppShell = url.pathname === scopePath || url.pathname === `${scopePath}index.html`;
        if (!isAppShell) return fetch(request);
        try {
          const response = await fetch(request);
          if (response && response.ok) {
            cache.put('./index.html', response.clone()).catch(() => {});
          }
          return response;
        } catch (error) {
          const cachedShell = await cache.match('./index.html');
          if (cachedShell) return cachedShell;
          return new Response('目前離線，未能載入「任務清單」。', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
        }
      }

      try {
        const response = await fetch(request);
        if (response && response.ok && response.type === 'basic') {
          cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      } catch (error) {
        const cached = await cache.match(request, { ignoreSearch: true });
        if (cached) return cached;
        throw error;
      }
    })()
  );
});
