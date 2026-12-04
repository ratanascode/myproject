// Sales CRM service worker: lets the app install on phones/computers and keeps
// its design files (scripts, fonts, background photos) cached so it opens fast.
// Your business data is never cached here; it always comes live from the database.
const CACHE = 'crm-static-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const isStatic = url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/backgrounds/') || url.pathname.startsWith('/icons/') || url.pathname.endsWith('.woff2');
  if (isStatic) {
    e.respondWith(caches.open(CACHE).then(async (c) => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }));
    return;
  }
  if (e.request.mode === 'navigate') {
    // pages: always try the network; show a simple message when offline
    e.respondWith(fetch(e.request).catch(() => new Response(
      '<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body style="font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0;background:#f2f2f2;color:#111"><div style="text-align:center"><h2>No internet connection</h2><p>Sales CRM needs the internet to load your data.<br>Check your connection and try again.</p><button onclick="location.reload()" style="padding:8px 16px;border-radius:8px;border:0;background:#111;color:#fff">Try again</button></div>',
      { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
  }
});
