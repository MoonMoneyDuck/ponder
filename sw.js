// Ponder offline support (same pattern as Liftbook): answer from the cache at once, fetch the newest
// version in the background, and tell the page when something changed.
const CACHE = 'ponder-v2';
const FILES = ['./', 'index.html', 'sync.js', 'cards.json', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'qrcode.js'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;   // GitHub sync calls go straight to the network
  const fresh = caches.open(CACHE).then(async cache => {
    try {
      const res = await fetch(req.mode === 'navigate' ? req.url : req, {cache: 'no-cache'});
      if (res.ok && !res.redirected) {
        const old = await cache.match(req, {ignoreSearch: true});
        const changed = old && (await old.text()) !== (await res.clone().text());
        await cache.put(req, res.clone());
        if (changed) (await self.clients.matchAll({type: 'window'})).forEach(c => c.postMessage('updated'));
      }
      return res;
    } catch (err) { return null; }
  });
  e.respondWith(caches.match(req, {ignoreSearch: true}).then(hit => hit || fresh.then(r => r || Response.error())));
  e.waitUntil(fresh);
});
