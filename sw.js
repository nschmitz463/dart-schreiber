// Hält die App nach dem ersten Besuch offline verfügbar, wenn sie von einem Webserver (https) kommt.
// Die index.html funktioniert auch ohne diese Datei.
const CACHE = 'schreiber-1';

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.add('./')).then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('schreiber-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
));

// Sofort aus dem Speicher antworten und im Hintergrund die neueste Fassung für den nächsten Start holen.
self.addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate') return;
  const fresh = fetch(e.request).then(async res => {
    if (res.ok) await (await caches.open(CACHE)).put('./', res.clone());
    return res;
  });
  e.respondWith(caches.match('./').then(hit => hit || fresh));
  e.waitUntil(fresh.catch(() => {}));
});
