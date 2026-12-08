const CACHE_PREFIX = "guardian-app-shell-";
const CACHE_NAME = `${CACHE_PREFIX}v1`;
const APP_SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icons/guardian-192.png",
  "/icons/guardian-512.png",
];
const PUBLIC_SHELL_PATHS = new Set(APP_SHELL);

async function precacheAppShell() {
  const cache = await caches.open(CACHE_NAME);
  await cache.addAll(APP_SHELL);
  const indexResponse = await fetch("/index.html", { cache: "no-store" });
  if (!indexResponse.ok) throw new Error("APP_SHELL_INDEX_UNAVAILABLE");
  const indexHtml = await indexResponse.clone().text();
  const bundledAssets = [...new Set([...indexHtml.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1]))];
  await cache.put("/index.html", indexResponse);
  await cache.addAll(bundledAssets);
}

self.addEventListener("install", (event) => {
  event.waitUntil(precacheAppShell());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

function isBundledStaticAsset(request, url) {
  return url.pathname.startsWith("/assets/")
    && ["script", "style", "font", "image"].includes(request.destination);
}

async function serveNavigation(request) {
  try {
    const response = await fetch(request);
    const contentType = response.headers.get("content-type") || "";
    if (response.ok && contentType.includes("text/html")) {
      const cache = await caches.open(CACHE_NAME);
      await cache.put("/index.html", response.clone());
    }
    return response;
  } catch {
    const cache = await caches.open(CACHE_NAME);
    return (await cache.match("/index.html")) || cache.match("/");
  }
}

async function serveStatic(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type === "basic") {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(serveNavigation(request));
    return;
  }
  if (PUBLIC_SHELL_PATHS.has(url.pathname) || isBundledStaticAsset(request, url)) {
    event.respondWith(serveStatic(request));
  }
});
