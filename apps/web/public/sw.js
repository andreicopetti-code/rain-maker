/* RainMaker — SW mínimo: assets estáticos + fallback offline.
 * Não cacheia HTML/RSC autenticado (evita sessões stale). */
const CACHE_VERSION = 'rm-sw-v3';
const PRECACHE = [
  '/offline.html',
  '/manifest.webmanifest',
  '/brand-icon-32.png',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/logo.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

function isSameOrigin(url) {
  return url.origin === self.location.origin;
}

function isNavigationRequest(request) {
  if (request.mode === 'navigate') return true;
  const accept = request.headers.get('accept') || '';
  return request.method === 'GET' && accept.includes('text/html');
}

function isStaticAsset(url) {
  if (url.pathname.startsWith('/_next/static/')) return true;
  if (PRECACHE.includes(url.pathname)) return true;
  return /\.(?:js|css|png|jpg|jpeg|gif|webp|svg|ico|woff2?|ttf|otf)$/i.test(url.pathname);
}

function shouldBypassCache(url) {
  const path = url.pathname;
  if (path.startsWith('/api/')) return true;
  if (path.startsWith('/auth/')) return true;
  if (path.startsWith('/_next/data/')) return true;
  // Flight / RSC payloads e actions — nunca cachear
  if (path.includes('/_next/')) {
    return !path.startsWith('/_next/static/');
  }
  return false;
}

async function networkOnly(request) {
  return fetch(request);
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok && response.type === 'basic') {
    const cache = await caches.open(CACHE_VERSION);
    cache.put(request, response.clone());
  }
  return response;
}

async function navigationWithOfflineFallback(request) {
  try {
    const response = await fetch(request);
    return response;
  } catch {
    const offline = await caches.match('/offline.html');
    if (offline) return offline;
    return new Response('Offline', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (!isSameOrigin(url)) return;

  if (isNavigationRequest(request)) {
    // HTML de rotas autenticadas: só rede; offline → página estática.
    event.respondWith(navigationWithOfflineFallback(request));
    return;
  }

  if (shouldBypassCache(url)) {
    event.respondWith(networkOnly(request));
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith(cacheFirst(request));
  }
});
