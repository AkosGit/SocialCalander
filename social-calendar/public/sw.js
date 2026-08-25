"use strict";
(() => {
  // src/domain/swPolicy.ts
  var SHELL_CACHE_PREFIX = "social-calendar-shell-";
  var CACHE_FIRST_EXACT = ["/manifest.webmanifest", "/favicon.ico"];
  var CACHE_FIRST_PREFIXES = ["/_next/static/", "/icons/"];
  function cachePolicyFor(request, scopeOrigin) {
    if (request.method !== "GET") return "never";
    let url;
    try {
      url = new URL(request.url);
    } catch {
      return "never";
    }
    if (url.origin !== scopeOrigin) return "never";
    if (url.pathname.startsWith("/api/")) return "never";
    if (url.searchParams.has("_rsc")) return "never";
    if (CACHE_FIRST_EXACT.includes(url.pathname)) return "cache-first";
    if (CACHE_FIRST_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return "cache-first";
    return request.navigate ? "network-first" : "never";
  }

  // src/sw/entry.ts
  var worker = self;
  var CACHE_NAME = `${SHELL_CACHE_PREFIX}${"a74c08287b36a2a1"}`;
  var OFFLINE_URL = "/offline";
  worker.addEventListener("install", (event) => {
    event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll([OFFLINE_URL])));
  });
  worker.addEventListener("activate", (event) => {
    event.waitUntil(
      caches.keys().then(
        (keys) => Promise.all(
          keys.filter((key) => key.startsWith(SHELL_CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
    );
  });
  worker.addEventListener("fetch", (event) => {
    const policy = cachePolicyFor(
      {
        method: event.request.method,
        url: event.request.url,
        navigate: event.request.mode === "navigate"
      },
      worker.location.origin
    );
    if (policy === "never") return;
    event.respondWith(policy === "cache-first" ? cacheFirst(event.request) : networkFirst(event.request));
  });
  async function cacheFirst(request) {
    const cache = await caches.open(CACHE_NAME);
    const hit = await cache.match(request);
    if (hit) return hit;
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  }
  async function networkFirst(request) {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    } catch {
      const hit = await cache.match(request);
      if (hit) return hit;
      const offline = await cache.match(OFFLINE_URL);
      if (offline) return offline;
      throw new Error("offline, and nothing cached for this request");
    }
  }
})();
