/* ==========================================================================
   En İyi Tel — service worker
   - API istekleri ve GET dışı istekler hiçbir zaman önbelleğe alınmaz.
   - Sayfa gezintileri: ağ öncelikli; çevrimdışıysa önbellek / offline.html.
   - Aynı kaynaklı statik dosyalar: önbellek öncelikli + arka planda tazeleme.
   ========================================================================== */
'use strict';

const VERSION = 'v15';
const CORE_CACHE = `eniyitel-core-${VERSION}`;
const RUNTIME_CACHE = `eniyitel-runtime-${VERSION}`;
const RUNTIME_MAX_ENTRIES = 60;
const OFFLINE_URL = '/offline.html';

const CORE_ASSETS = [
  '/',
  '/index.html',
  '/offline.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/theme-init.js',
  '/menu.js',
  '/fonts.css',
  '/styles.css',
  '/weights.js',
  '/app.js',
  '/modeller.js',
  '/efsaneler.js',
  '/markalar.js',
  '/sozluk.js',
  '/asistan.html',
  '/sonuclar.html',
  '/katlanabilir.html',
  '/modeller.html',
  '/izleme.html',
  '/efsaneler.html',
  '/markalar.html',
  '/sozluk.html',
  '/js/modal.js',
  '/js/util.js',
  '/js/state.js',
  '/js/api.js',
  '/js/form-ui.js',
  '/js/navigation.js',
  '/js/scan.js',
  '/js/home.js',
  '/js/results-page.js',
  '/js/render.js',
  '/js/ai.js',
  '/js/watchlist.js',
  '/js/watchlist-global.js',
  '/js/watchlist-page.js',
  '/js/phone-page.js',
  '/js/asistan-page.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CORE_CACHE)
      .then((cache) => cache.addAll(CORE_ASSETS.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => (key.startsWith('eniyitel-core-') || key.startsWith('eniyitel-runtime-'))
            && key !== CORE_CACHE && key !== RUNTIME_CACHE)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

function isCacheableResponse(response) {
  if (!response || !response.ok) return false;
  if (!(response.type === 'basic' || response.type === 'default')) return false;
  const cacheControl = String(response.headers.get('cache-control') || '');
  if (/\bno-store\b/i.test(cacheControl)) return false;
  return true;
}

async function trimRuntimeCache(max = RUNTIME_MAX_ENTRIES) {
  const cache = await caches.open(RUNTIME_CACHE);
  const keys = await cache.keys();
  if (keys.length <= max) return;
  await Promise.all(keys.slice(0, keys.length - max).map((key) => cache.delete(key)));
}

async function putRuntimeCache(key, response) {
  const cache = await caches.open(RUNTIME_CACHE);
  await cache.put(key, response);
  await trimRuntimeCache();
}

/** Gezinme önbelleği için sorgu parametrelerini at; aynı sayfanın onlarca varyantı birikmesin. */
function navigationCacheKey(request) {
  const url = new URL(request.url);
  return new Request(url.origin + url.pathname, { method: 'GET' });
}

function offlineFallback() {
  return caches.match(OFFLINE_URL).then((cached) => cached || new Response(
    '<!doctype html><html lang="tr"><meta charset="utf-8"><title>Çevrimdışısın · En İyi Tel</title><p>İnternet bağlantısı yok. Bağlantı gelince tekrar dene.</p></html>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  ));
}

async function handleNavigation(request, event) {
  try {
    const fresh = await fetch(request);
    if (isCacheableResponse(fresh)) {
      const copy = fresh.clone();
      const write = putRuntimeCache(navigationCacheKey(request), copy).catch(() => {});
      if (event && typeof event.waitUntil === 'function') event.waitUntil(write);
      else await write;
    }
    return fresh;
  } catch {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    return offlineFallback();
  }
}

async function handleStatic(request, event) {
  const network = fetch(request)
    .then(async (response) => {
      if (isCacheableResponse(response)) {
        try { await putRuntimeCache(request, response.clone()); } catch { /* önbellek hatası ağı engellemesin */ }
      }
      return response;
    })
    .catch(() => null);
  const pathname = new URL(request.url).pathname;
  const networkFirst = /\.(?:css|js|webmanifest)$/.test(pathname);

  if (networkFirst) {
    const fresh = await network;
    if (fresh) return fresh;
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
  } else {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) {
      // Önbellekten hemen dön; ağ yanıtı geldiyse bir sonraki açılış için tazele.
      if (event && typeof event.waitUntil === 'function') event.waitUntil(network);
      return cached;
    }
    const fresh = await network;
    if (fresh) return fresh;
  }

  return new Response('Çevrimdışı içerik önbellekte yok.', {
    status: 504,
    statusText: 'Offline',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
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
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname === '/sw.js') return;
  if (request.headers.has('range')) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request, event));
    return;
  }

  event.respondWith(handleStatic(request, event));
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

// Fiyat bildirimi tıklanınca ilgili telefon sayfasını aç / siteyi öne getir.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.path) || '/izleme.html';
  event.waitUntil((async () => {
    const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clientList) {
      if ('focus' in client) {
        await client.focus();
        if ('navigate' in client) {
          try { await client.navigate(target); } catch { /* mevcut sekme kalsın */ }
        }
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});
