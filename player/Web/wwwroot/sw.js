// Keeps the app itself on the device. Game files and saves live in private storage and never pass through here.
const V = 'app-__BUILD__', FILES = [/*__FILES__*/];
self.addEventListener('install', e => e.waitUntil((async () => { const c = await caches.open(V); for (let i = 0; i < FILES.length; i += 12) await c.addAll(FILES.slice(i, i + 12).map(f => new Request(f, { cache: 'reload' }))); })()));
// A new version waits until the page asks for it, which it only does before the game starts. Mixing files of two versions would break a running game.
self.addEventListener('message', e => { if (e.data === 'use') self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== V) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/game') || u.pathname.startsWith('/download')) return;
  e.respondWith((async () => { const c = await caches.open(V), k = u.pathname.endsWith('/') ? './' : u.pathname; return await c.match(k) || fetch(e.request); })());
});
