// Deja la app disponible sin conexión: primero la red, y si no hay, lo guardado.
const CACHE = 'notas-app-v38';
const FILES = ['./', 'index.html', 'styles.css', 'js/app.js', 'js/store.js', 'js/sync.js', 'js/html.js', 'js/zip.js', 'js/pdf.js', 'js/import.js', 'js/links.js', 'js/photo.js', 'js/calendar.js', 'js/find.js', 'js/utils.js', 'js/theme.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => e.waitUntil(
  caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('notas-app') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const r = await fetch(e.request, { cache: 'no-cache' });
      if (r.ok) await cache.put(e.request, r.clone());
      return r;
    } catch {
      return (await cache.match(e.request, { ignoreSearch: true })) || Response.error();
    }
  })());
});
