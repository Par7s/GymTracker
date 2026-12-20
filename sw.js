const CACHE_NAME = "ironvital-cache-v13";

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.webmanifest",
  "./icon.svg"
];

const OPTIONAL_ASSETS = [
  "./icon-192.png",
  "./icon-512.png",
  "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"
];

self.addEventListener("install", (event) => {
  if (typeof event.addRoutes === "function" && typeof URLPattern !== "undefined") {
    try {
      event.addRoutes({
        condition: { urlPattern: new URLPattern({}) },
        source: "fetch-event"
      });
    } catch { /* ignore */ }
  }

  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(CORE_ASSETS.map((url) => cache.add(url)));
      await Promise.allSettled(OPTIONAL_ASSETS.map((url) => cache.add(url)));
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);

  // Never cache live weather API calls
  if (url.hostname.endsWith("open-meteo.com")) return;

  const isSameOrigin = url.origin === self.location.origin;

  // Network-first for HTML, CSS, JS, and Manifest
  if (
    event.request.mode === "navigate" ||
    (isSameOrigin && /\.(html|css|js|webmanifest)$/i.test(url.pathname))
  ) {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            const key = event.request.mode === "navigate" ? "./index.html" : event.request;
            caches.open(CACHE_NAME).then((cache) => cache.put(key, copy));
          }
          return res;
        })
        .catch(async () => {
          const fallbackKey = event.request.mode === "navigate" ? "./index.html" : event.request;
          const cached = await caches.match(fallbackKey);
          return cached || new Response("Offline and not cached yet.", {
            status: 503,
            headers: { "Content-Type": "text/plain" }
          });
        })
    );
    return;
  }

  // Cache-first for icons and SheetJS CDN
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request)
        .then((res) => {
          if (res && (res.status === 200 || res.type === "opaque")) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => new Response("", { status: 504 }));
    })
  );
});
