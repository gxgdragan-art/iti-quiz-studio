const prefix = "iti-quiz-";
const cacheName = prefix + "2";
const shell = ["./", "./index.html", "./manifest.webmanifest", "./src/main.js", "./src/core.js",
  "./src/data.js", "./src/style.css", "./public/icon-192.png", "./public/icon-512.png", "./public/excel-range.png"];
const urls = new Set(shell.map(path => new URL(path, self.registration.scope).href));
self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)));
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  url.search = "";
  if (!urls.has(url.href)) return;
  event.respondWith(caches.open(cacheName).then(async cache =>
    await cache.match(url.href) || fetch(event.request)));
});
