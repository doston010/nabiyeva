/* Nabiyeva AI — Service Worker (offline cache, PWA) */
const CACHE = "nabiyeva-ai-v1.1.2";
const CORE = [
  "./",
  "./index.html",
  "./app.js",
  "./styles.css",
  "./manifest.json",
  "./favicon.ico",
  "./apple-touch-icon.png",
  "./README.html",
  "./katex/katex.min.css",
  "./katex/katex.min.js",
  "./katex/contrib/auto-render.min.js",
  "./katex/fonts/KaTeX_Main-Regular.woff2",
  "./katex/fonts/KaTeX_Main-Bold.woff2",
  "./katex/fonts/KaTeX_Main-Italic.woff2",
  "./katex/fonts/KaTeX_Math-Italic.woff2",
  "./katex/fonts/KaTeX_Size1-Regular.woff2",
  "./katex/fonts/KaTeX_Size2-Regular.woff2",
  "./katex/fonts/KaTeX_AMS-Regular.woff2",
  "./katex/fonts/KaTeX_Caligraphic-Regular.woff2",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  /* Gemini API so'rovlari hech qachon cache qilinmaydi */
  if (url.hostname.includes("googleapis.com")) return;

  /* API and dynamic endpoints are never cached */
  if (url.origin === location.origin && url.pathname.startsWith("/api/")) return;

  /* navigatsiya: network-first, offline bo'lsa cached index.html */
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put("./index.html", copy));
        return res;
      }).catch(() => caches.match("./index.html"))
    );
    return;
  }

  /* statik fayllar: cache-first, keyin yangilash */
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) {
        fetch(req).then((res) => {
          if (res && res.ok) caches.open(CACHE).then((c) => c.put(req, res));
        }).catch(() => {});
        return hit;
      }
      return fetch(req).then((res) => {
        if (res && res.ok && (url.origin === location.origin)) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => caches.match("./index.html"));
    })
  );
});
