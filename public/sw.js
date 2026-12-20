// The app's service worker, for push notifications only (parts/app-push.js turns them on). It has
// no fetch handler, so it never caches anything or changes how pages load.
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
  const url = new URL(e.notification.data?.url || '/', self.location.origin).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = wins.find((w) => new URL(w.url).origin === self.location.origin);
    if (win) { await win.focus(); win.postMessage({ type: 'open-post', url }); return; }
    await self.clients.openWindow(url);
  })());
});
