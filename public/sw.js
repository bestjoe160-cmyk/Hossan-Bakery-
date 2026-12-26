const CACHE_NAME = 'hosanna-shell-v18';
const SHELL_ASSETS = [
  '/',
  '/manifest.json',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
];

// Hosts and paths that must NEVER be cached so live catalog, orders,
// Supabase queries, and Paystack checkout always hit the network.
function shouldBypassCache(url) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return true;
  }

  const host = url.hostname.toLowerCase();
  if (
    host.endsWith('supabase.co') ||
    host.endsWith('supabase.in') ||
    host.endsWith('paystack.co') ||
    host.endsWith('paystack.com')
  ) {
    return true;
  }

  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) {
    return true;
  }

  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (shouldBypassCache(url)) {
    return;
  }

  // Always prefer fresh HTML for page navigations so updates ship immediately.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/', copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(() => caches.match('/')),
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Network-first for app scripts, styles, and manifest so checkout fixes are never stale.
  const isCodeOrManifest =
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.json') ||
    request.destination === 'script' ||
    request.destination === 'style';

  if (isCodeOrManifest) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(() => caches.match(request)),
    );
    return;
  }

  // Same-origin images/icons (stale-while-revalidate).
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    }),
  );
});
