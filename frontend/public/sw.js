/*
 * The offline shell.
 *
 * Without a worker the site is a tab: no install, and a lost connection shows
 * the browser's dinosaur. This caches the shell (the offline page and the icons)
 * and answers a navigation with it when the network is gone, so the app opens
 * even with no signal and says so in Arabic instead of failing silently.
 *
 * It never caches API responses: a task's money, a code, or a message must be
 * the server's answer, never yesterday's.
 */
const SHELL_CACHE = "3lmashy-shell-v1";
const SHELL = ["/offline", "/icon-192.png", "/icon-512.png", "/icon-maskable-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== SHELL_CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  //: The API is never cached. A stale answer about money is worse than no answer.
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match("/offline").then((cached) => cached || new Response("", { status: 503 })),
      ),
    );
    return;
  }

  if (SHELL.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request)),
    );
  }
});
