const VARIANT = "__PWA_VARIANT__";
const BUILD_ID = "__PWA_BUILD_ID__";
const CACHE_NAME = `scav-pwa-${VARIANT || "main"}-${BUILD_ID}`;

const WORKER_DIR = new URL(".", self.location.href).pathname.replace(/\/$/, "");
const DEPLOYMENT_BASE = WORKER_DIR === "" ? "" : WORKER_DIR;
const APP_SHELL = [
  `${DEPLOYMENT_BASE}/`,
  `${DEPLOYMENT_BASE}/index.html`,
  `${DEPLOYMENT_BASE}/manifest.json`,
  `${DEPLOYMENT_BASE}/offline.html`,
  `${DEPLOYMENT_BASE}/offWork.html`,
];
const STATIC_EXTENSIONS = /\.(?:css|js|mjs|woff2?|ttf|otf|png|jpe?g|gif|svg|webp|ico|avif)$/i;

function isDynamicRequest(url) {
  let pathname = url.pathname;
  if (DEPLOYMENT_BASE && pathname.startsWith(`${DEPLOYMENT_BASE}/`)) {
    pathname = pathname.slice(DEPLOYMENT_BASE.length);
  }
  return (
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/auth/") ||
    pathname === "/auth" ||
    pathname.startsWith("/ws/") ||
    pathname === "/ws"
  );
}

function isCacheableStatic(requestUrl) {
  const pathname = requestUrl.pathname;
  const basePath = DEPLOYMENT_BASE ? `${DEPLOYMENT_BASE}/` : "/";
  const relativePath =
    DEPLOYMENT_BASE && pathname.startsWith(basePath)
      ? pathname.slice(DEPLOYMENT_BASE.length)
      : pathname;

  return (
    requestUrl.origin === self.location.origin &&
    !isDynamicRequest(requestUrl) &&
    (relativePath.startsWith("/assets/") ||
      relativePath.startsWith("/css/") ||
      relativePath.startsWith("/js/") ||
      relativePath.startsWith("/static/") ||
      STATIC_EXTENSIONS.test(relativePath))
  );
}

function notifyClients(type, extra = {}) {
  return self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
    for (const client of clients) {
      client.postMessage({ type, variant: VARIANT || "main", buildId: BUILD_ID, ...extra });
    }
  });
}

async function getNavigationFallback(request) {
  const cache = await caches.open(CACHE_NAME);
  const cachedRequest = await cache.match(request);
  if (cachedRequest) return cachedRequest;

  const fallbackUrls = [
    `${DEPLOYMENT_BASE}/offline.html`,
    `${DEPLOYMENT_BASE}/`,
    `${DEPLOYMENT_BASE}/index.html`,
  ];

  for (const url of fallbackUrls) {
    const response = await cache.match(url);
    if (response) return response;
  }

  return new Response("You are offline and no cached page is available.", {
    status: 503,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => notifyClients("SW_UPDATE_READY", { version: BUILD_ID }))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        const ownPrefix = `scav-pwa-${VARIANT || "main"}-`;
        return Promise.all(
          keys
            .filter(
              (key) => (key.startsWith(ownPrefix) && key !== CACHE_NAME) || key === "scav-pwa-v19"
            )
            .map((key) => caches.delete(key))
        );
      })
      .then(() => self.clients.claim())
      .then(() => notifyClients("SW_ACTIVATED", { version: BUILD_ID }))
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
  if (event.data?.type === "GET_SW_VERSION") {
    notifyClients("SW_VERSION", { version: BUILD_ID });
  }
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") {
    return;
  }

  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) {
    return;
  }

  if (isDynamicRequest(requestUrl)) {
    event.respondWith(fetch(event.request));
    return;
  }

  if (event.request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(event.request);
          if (response.ok) {
            const requestPath = new URL(event.request.url).pathname;
            if (
              requestPath === `${DEPLOYMENT_BASE}/` ||
              requestPath === `${DEPLOYMENT_BASE}/index.html`
            ) {
              const cache = await caches.open(CACHE_NAME);
              await cache.put(`${DEPLOYMENT_BASE}/index.html`, response.clone());
            }
            return response;
          }
        } catch {
          // Use the cached offline page when the network is unavailable.
        }

        return getNavigationFallback(event.request);
      })()
    );
    return;
  }

  if (!isCacheableStatic(requestUrl)) {
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(event.request);
        if (response.ok) {
          await cache.put(event.request, response.clone());
        } else {
          return (await cache.match(event.request)) || response;
        }
        return response;
      } catch {
        return (await cache.match(event.request)) || Response.error();
      }
    })()
  );
});
