const CACHE_NAME = "silent-voice-v21";
const OFFLINE_ASSETS = [
  "/",
  "/translator",
  "/pictograms",
  "/learning",
  "/video-studio",
  "/about",
  "/features",
  "/contact",
  "/offline",
  "/manifest.json",
  "/static/css/styles.css",
  "/static/js/app.js",
  "/static/js/i18n.js",
  "/static/js/animations3d.js",
  "/static/js/voice-assistant.js",
  "/static/js/sign-svg.js",
  "/static/js/sign-planner.js",
  "/static/js/sign-avatar.js",
  "/static/js/learning.js",
  "/static/js/sign-classifier.js",
  "/static/js/pictograms.js",
  "/static/js/video-studio.js",
  "/static/data/assistant_rules.json",
  "/static/js/assistant.js",
  "/static/icons/icon-192.png",
  "/static/icons/icon-512.png",
  "https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css",
  "https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js",
  "https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css",
  "https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js",
  "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.20.0/dist/tf.min.js",
  "https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/hands.js",
  "https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(OFFLINE_ASSETS.map((asset) => cache.add(asset)));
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
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/auth/google") ||
    url.pathname === "/auth/link-google" ||
    url.pathname === "/logout"
  ) {
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (
          response &&
          response.status === 200 &&
          url.origin === self.location.origin &&
          url.pathname !== "/dashboard" &&
          url.pathname !== "/auth"
        ) {
          const cloned = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, cloned));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === "navigate") {
          return (await caches.match("/pictograms")) || (await caches.match("/offline"));
        }
        return new Response("Offline", { status: 503, statusText: "Offline" });
      })
  );
});
