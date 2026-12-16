const PREFIX = 'palworld-companion-';
const CACHE_NAME = PREFIX + 'steam-27199634-v18';
// Exact URLs as the pages request them (query strings included).
const APP_SHELL = [
  './',
  './index.html',
  './breeding.html',
  './route.html',
  './field-guide.css?v=1',
  './pal-db.css?v=3',
  './notebook.css?v=nb-1',
  './route.css?v=nb-1',
  './route-graph.js?v=parents-1',
  './route-tree.js?v=nb-1',
  './route-ui.js?v=nb-1',
  './route-worker.js?v=parents-1',
  './manifest.json',
  './icon.svg',
  './element.js',
  './pals.json',
  './json/Pals/combis.json',
  './json/Pals/ordinary-breeding.json',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(PREFIX) && key !== CACHE_NAME)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      !url.href.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Route versions must agree across the page and its scripts. Prefer the
    // network when navigating here; keep the last working route for offline.
    const mobilePages = ['route.html', 'breeding.html'].map(path => new URL(path, self.registration.scope));
    const route = mobilePages.find(page => page.pathname === url.pathname);
    if (request.mode === 'navigate' && route) {
      try {
        const fresh = await fetch(request, { cache: 'no-cache' });
        if (fresh.ok) {
          try { await cache.put(request, fresh.clone()); } catch (_) {}
          return fresh;
        }
      } catch (_) {}
      const saved = await cache.match(request) || await cache.match(route);
      if (saved) return saved;
    }
    const hit = await cache.match(request);
    if (hit) return hit;
    try {
      const response = await fetch(request);
      if (response.ok) {
        try { await cache.put(request, response.clone()); } catch (_) {}
      }
      return response;
    } catch (error) {
      if (request.mode === 'navigate') {
        const fallback = await cache.match('./index.html');
        if (fallback) return fallback;
      }
      throw error;
    }
  })());
});
