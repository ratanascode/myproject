// Sales CRM service worker: lets the app install on phones/computers and keeps
// its design files (scripts, fonts, background photos) cached so it opens fast.
// Your business data is never cached here; it always comes live from the database.
// The page layouts you have opened are kept too (network first), so the Samples pages
// still open without signal and records can be saved on the phone until it is back online.
const CACHE = 'crm-static-v1';
const PAGES = 'crm-pages-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== PAGES).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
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
  // page data Next.js loads when moving between pages: network first, the saved copy when offline
  if (url.searchParams.has('_rsc') || e.request.headers.get('RSC') === '1') {
    e.respondWith(fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(PAGES).then((c) => c.put(url.pathname + '?rsc', copy)); }
      return res;
    }).catch(() => caches.open(PAGES).then((c) => c.match(url.pathname + '?rsc')).then((hit) => hit || Response.error())));
    return;
  }
  if (e.request.mode === 'navigate') {
    // pages: always try the network (and keep a copy); offline, use the copy or show a simple message
    e.respondWith(fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(PAGES).then((c) => c.put(url.pathname, copy)); }
      return res;
    }).catch(async () => (await caches.open(PAGES).then((c) => c.match(url.pathname))) || new Response(
      '<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body style="font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0;background:#f2f2f2;color:#111"><div style="text-align:center"><h2>No internet connection</h2><p>This page has not been opened on this phone before, so it needs the internet once.<br>Check your connection and try again.</p><button onclick="location.reload()" style="padding:8px 16px;border-radius:8px;border:0;background:#111;color:#fff">Try again</button></div>',
      { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
  }
});
