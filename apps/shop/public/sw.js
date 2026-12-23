/* Dorjee shop service worker.
 *
 * Deliberately conservative, because shop data must never be stale:
 *  - Only same-origin GET requests are handled, and never /api/ (proxied to the
 *    API), so API calls (orders, customers, payments, auth) always go to the network.
 *  - /_next/static/* files are content-hashed and immutable: cache-first.
 *  - Icons and fonts: stale-while-revalidate.
 *  - Page navigations: network-first, started in parallel with the worker's own
 *    start-up (navigation preload). If the network is slow (over 1.5 s) the last
 *    copy of that page is shown while the fresh one is saved for next time; if
 *    the device is offline, the last copy or /offline.html. Pages are only the
 *    app shell: all shop data comes from the API, never from this cache.
 */
const VERSION = "v2";
const SLOW_NETWORK_MS = 1500;
const STATIC_CACHE = `dorjee-static-${VERSION}`;
const PAGE_CACHE = `dorjee-pages-${VERSION}`;
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("dorjee-") && k !== STATIC_CACHE && k !== PAGE_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.registration.navigationPreload?.enable())
      .then(() => self.clients.claim())
  );
});

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) (await caches.open(STATIC_CACHE)).put(request, response.clone());
  return response;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  return cached || network;
}

async function networkFirstPage(event) {
  const { request } = event;
  const cache = await caches.open(PAGE_CACHE);
  const network = Promise.resolve(event.preloadResponse)
    .then((preloaded) => preloaded || fetch(request))
    .then((response) => {
      if (response.ok && (response.type === "basic" || response.type === "default")) {
        event.waitUntil(cache.put(request, response.clone()));
      }
      return response;
    });
  network.catch(() => {});

  const cached = await cache.match(request);
  if (!cached) {
    try {
      return await network;
    } catch {
      return (await caches.match(OFFLINE_URL)) || Response.error();
    }
  }
  // A saved copy exists: use the network if it answers in time, else the copy.
  const slow = new Promise((resolve) => setTimeout(() => resolve(cached), SLOW_NETWORK_MS));
  return Promise.race([network.catch(() => cached), slow]);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return; // API and third parties: untouched

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(event));
    return;
  }
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (url.pathname.startsWith("/icons/") || /\.(?:woff2?|png|svg|ico)$/.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});
