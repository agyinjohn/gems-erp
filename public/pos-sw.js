/**
 * Keeps the till openable with no connection.
 *
 * Scoped to /pos, the till and nothing else (the shop has its own worker at
 * /sw.js, scoped to /store/). It never touches calls to the backend: sales made
 * offline are kept by the till itself and sent when the connection is back.
 *
 * - Till pages: from the network when it answers, so a deploy is picked up at
 *   once; the last copy is kept for when it does not.
 * - Build files (/_next/static): named by their contents, so a kept copy is
 *   always right. Kept as the till loads them, and trimmed to the newest few
 *   hundred so old deploys do not pile up.
 *
 * Bump VERSION to throw away everything this worker has kept.
 */

const VERSION = 1;
const CACHE = `gems-till-v${VERSION}`;
const MAX_FILES = 400;

self.addEventListener('install', (e) => { e.waitUntil(self.skipWaiting()); });

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('gems-till-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .catch(() => self.clients.claim()),
  );
});

const isTillPage = (url) => url.pathname === '/pos' || url.pathname.startsWith('/pos/');
const isBuildFile = (url) => url.pathname.startsWith('/_next/static/');
const pageKey = (url) => new Request(url.origin + url.pathname);

async function trim(cache) {
  const keys = await cache.keys();
  const files = keys.filter((r) => isBuildFile(new URL(r.url)));
  for (const r of files.slice(0, Math.max(0, files.length - MAX_FILES))) await cache.delete(r);
}

async function keep(cache, request, response) {
  if (response && response.ok && response.type === 'basic') await cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  let url;
  try { url = new URL(request.url); } catch { return; }
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate' && isTillPage(url)) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        return await keep(cache, pageKey(url), await fetch(request));
      } catch {
        // Next marks pages as varying by its own request headers; any copy of the page will do.
        const opts = { ignoreVary: true, ignoreSearch: true };
        const kept = (await cache.match(pageKey(url), opts)) || (await cache.match(new Request(url.origin + '/pos'), opts));
        return kept || Response.error();
      }
    })());
    return;
  }

  if (isBuildFile(url)) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(request);
      if (hit) return hit;
      const res = await fetch(request);
      await keep(cache, request, res);
      return res;
    })());
  }
});

// The till sends the page and the build files it loaded before this worker
// was running, so the very first visit is enough to work offline next time.
self.addEventListener('message', (e) => {
  const data = e.data || {};
  if (data.type !== 'keep' || !Array.isArray(data.urls)) return;
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const raw of data.urls.slice(0, 300)) {
      let url;
      try { url = new URL(raw, self.location.origin); } catch { continue; }
      if (url.origin !== self.location.origin || !(isTillPage(url) || isBuildFile(url))) continue;
      const key = isTillPage(url) ? pageKey(url) : new Request(url.href);
      if (isBuildFile(url) && await cache.match(key)) continue;
      try { await keep(cache, key, await fetch(key, { credentials: 'same-origin' })); } catch { /* try again next visit */ }
    }
    await trim(cache);
  })());
});
