// Focus: funziona anche offline. Le pagine si aggiornano appena c'è rete.
const CACHE = "focus-v1";
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/", "/index.html", "/manifest.webmanifest", "/icon-192.png"])));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return; // il server online non si mette in cache
  if (req.mode === "navigate") {
    // Pagina: prima la rete, se non c'è si usa la copia salvata
    e.respondWith(fetch(req).then((r) => { caches.open(CACHE).then((c) => c.put("/index.html", r.clone())); return r; }).catch(() => caches.match("/index.html")));
    return;
  }
  // File (JS, CSS, icone): copia salvata, aggiornata in background
  e.respondWith(caches.match(req).then((hit) => {
    const net = fetch(req).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return r; }).catch(() => hit);
    return hit || net;
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((cs) => (cs[0] ? cs[0].focus() : self.clients.openWindow("/"))));
});
