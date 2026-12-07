/*
 * Matchday Arena service worker.
 *
 * - Pages: network first, so scores and new releases always win; with no
 *   connection the cached app shell opens and the app shows what it can.
 * - Built files (/assets/*, hashed names): cache first, they never change.
 * - Fonts and team crests: cache first, trimmed so the cache stays small.
 * - ESPN data and our own /api: never cached here (react-query handles freshness).
 * - Notifications: clicking one focuses an open tab or opens the match.
 */

const SHELL = 'shell-v1';
const ASSETS = 'assets-v1';
const IMAGES = 'images-v1';
const KEEP = [SHELL, ASSETS, IMAGES];
const LIMITS = { [ASSETS]: 80, [IMAGES]: 400 };

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    const res = await fetch('/', { cache: 'no-store' });
    if (res.ok) {
      const html = await res.clone().text();
      await cache.put('/', res);
      // Cache the files the shell needs, so it opens offline from the first visit.
      const files = [...new Set(html.match(/\/assets\/[^"'\s)]+/g) || [])];
      const assets = await caches.open(ASSETS);
      await Promise.all(files.map((f) => assets.add(f).catch(() => {})));
    }
    await cache.addAll(['/manifest.webmanifest', '/icons/icon-192.png']).catch(() => {});
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => !KEEP.includes(n)).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

async function trim(name) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  const extra = keys.length - (LIMITS[name] || 200);
  for (let i = 0; i < extra; i += 1) await cache.delete(keys[i]);
}

async function cacheFirst(request, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  // Opaque responses (cross-origin images without CORS) are fine to keep for <img>.
  if (res.ok || res.type === 'opaque') {
    cache.put(request, res.clone()).then(() => trim(name)).catch(() => {});
  }
  return res;
}

async function page(request) {
  try {
    const res = await fetch(request);
    if (res.ok && new URL(request.url).pathname === '/') {
      const cache = await caches.open(SHELL);
      cache.put('/', res.clone()).catch(() => {});
    }
    return res;
  } catch {
    const cache = await caches.open(SHELL);
    // Any route: the app shell renders it client-side from the URL.
    return (await cache.match(request)) || (await cache.match('/')) || Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.mode === 'navigate') {
    event.respondWith(page(request));
    return;
  }
  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
      event.respondWith(cacheFirst(request, ASSETS));
    }
    return; // /api, /og and the rest go straight to the network
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(cacheFirst(request, ASSETS));
    return;
  }
  if (url.hostname === 'a.espncdn.com' && request.destination === 'image') {
    event.respondWith(cacheFirst(request, IMAGES));
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const tab = tabs.find((c) => new URL(c.url).origin === self.location.origin);
    if (tab) {
      // The app routes it itself (no reload): see src/pwa.js.
      tab.postMessage({ type: 'open-url', url: new URL(target).pathname });
      await tab.focus();
      return;
    }
    await self.clients.openWindow(target);
  })());
});
