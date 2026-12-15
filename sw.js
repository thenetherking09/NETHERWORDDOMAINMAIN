const CACHE = "netherworld-shell-v3";
const CORE = [
  "/",
  "/HTML/index.html",
  "/HTML/map.html",
  "/HTML/gallery.html",
  "/HTML/oracle.html",
  "/HTML/contact.html",
  "/HTML/profile.html",
  "/CSS/global.css",
  "/CSS/gothic-theme.css",
  "/CSS/castle-hud.css",
  "/CSS/index.css",
  "/CSS/gallery.css",
  "/CSS/oracle.css",
  "/JS/global.js",
  "/JS/castle-hud.js",
  "/JS/castle-3d.js",
  "/JS/netherworld-state.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(CORE).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/health") return;

  const isShellAsset =
    event.request.mode === "navigate" ||
    ["document", "script", "style", "manifest"].includes(event.request.destination) ||
    /\.(html|css|js|mjs|json|webmanifest)$/i.test(url.pathname);

  if (isShellAsset) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(event.request).then((cached) => cached || caches.match("/HTML/index.html")))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {});
        }
        return response;
      });
    })
  );
});