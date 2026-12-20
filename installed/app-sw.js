// Never cache a feed, account data, league snapshot or authenticated response.
// Only a failed document navigation gets this self-contained offline page.
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.mode !== 'navigate' || request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(request).catch(() => new Response(`<!doctype html><html lang="en">
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Offline · AD2L</title><style>body{background:#101311;color:#faf6ef;font:17px/1.5 system-ui;max-width:28rem;margin:18vh auto;padding:24px}button{background:#b6ebc7;color:#162820;font:inherit;font-weight:700;padding:12px 22px;border:0;border-radius:14px}</style>
  <main><b>AD2L</b><h1>You're offline</h1><p>We couldn't refresh this page at ${new Date().toLocaleTimeString()}. Reconnect to try again.</p>
  <button onclick="location.reload()">Try again</button></main></html>`, {
    status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }
  })));
});
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// A notice from the Worker (workers/steam-auth/src/webpush.js noticePush): { title, body, url, tag }.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'AD2L', {
    body: d.body || '', tag: d.tag || 'ad2l', icon: '/img/app/icon-192.png', data: { url: d.url || '/' },
  }));
});

// Tapping one opens its post: in the app if it's open, or a new window of it.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL(e.notification.data?.url || '/', self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin + '/';
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const eligible = wins.filter((w) => new URL(w.url).origin === self.location.origin && !/^\/(stream-kit|showing)\//.test(new URL(w.url).pathname));
    const win = eligible.find((w) => w.focused) ?? eligible[0];
    if (win) { await win.focus(); win.postMessage({ type: 'open-post', url }); return; }
    await self.clients.openWindow(url);
  })());
});
