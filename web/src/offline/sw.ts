/// <reference lib="webworker" />

// Vite-plugin-pwa injectManifest SW. Workbox owns strategies, routing, and
// expiration; the only hand-rolled piece is a plugin that posts to a
// BroadcastChannel so the OfflineModal and the index-page badges can
// reflect cache fills in real time.

import { precacheAndRoute } from "workbox-precaching";
import { registerRoute } from "workbox-routing";
import {
  CacheFirst,
  NetworkFirst,
  StaleWhileRevalidate,
} from "workbox-strategies";
import { ExpirationPlugin } from "workbox-expiration";
import type { WorkboxPlugin } from "workbox-core/types";

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

export const PROGRESS_CHANNEL = "offline-progress";

// Tiny structured logger. Full pino doesn't belong inside the SW
// (no `global`, no bundling savings) — prefix + console.log is enough
// for Application → Service Workers in DevTools.
function swLog(level: "debug" | "info" | "warn", msg: string, data?: object) {
  // eslint-disable-next-line no-console
  console[level === "warn" ? "warn" : "log"](
    `[sw] ${msg}`,
    data ? JSON.stringify(data) : "",
  );
}

const broadcast: WorkboxPlugin = {
  cacheDidUpdate: async ({ request, cacheName }) => {
    swLog("debug", "cached", { url: request.url, cache: cacheName });
    try {
      const bc = new BroadcastChannel(PROGRESS_CHANNEL);
      bc.postMessage({ type: "CACHED", url: request.url, cache: cacheName });
      bc.close();
    } catch {
      /* intentionally silent */
    }
  },
};

// 1. Tiny precache: just static icons / manifest / robots. Everything
//    else streams in through the runtime routes below so first visit
//    stays lean.
precacheAndRoute(self.__WB_MANIFEST ?? []);

// 2. Same-origin JS/CSS: lesson chunks, Monaco, compiler adapter, prism,
//    themes — everything the lazy content glob and Monaco's lazy loader
//    pull in as the user navigates.
registerRoute(
  ({ url, request }) =>
    url.origin === self.location.origin &&
    (request.destination === "script" || request.destination === "style"),
  new StaleWhileRevalidate({
    cacheName: "lesson-assets",
    plugins: [broadcast],
  }),
);

// 3. wasm: ristretto compiler + anything else binary we emit.
registerRoute(
  ({ url }) => /\.wasm(?:\?|$)/.test(url.pathname),
  new CacheFirst({
    cacheName: "wasm",
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 90,
      }),
      broadcast,
    ],
  }),
);

// 4. R2-backed bundles served via the Worker at /api/bundles/<kind>/<pin>.
//    Pin is content-addressed so CacheFirst with a long window is safe.
//    In production this returns a 302 to a presigned R2 URL — the browser
//    follows the redirect, and the final response is what the strategy
//    caches (keyed by the original /api/bundles URL).
registerRoute(
  ({ url }) => url.pathname.startsWith("/api/bundles/"),
  new CacheFirst({
    cacheName: "bundles",
    plugins: [
      new ExpirationPlugin({
        maxEntries: 20,
        maxAgeSeconds: 60 * 60 * 24 * 90,
      }),
      broadcast,
    ],
  }),
);

// 5. Images: lesson figures, PWA icons.
registerRoute(
  ({ request }) => request.destination === "image",
  new CacheFirst({
    cacheName: "images",
    plugins: [
      new ExpirationPlugin({
        maxEntries: 500,
        maxAgeSeconds: 60 * 60 * 24 * 30,
      }),
      broadcast,
    ],
  }),
);

// 6. Fonts.
registerRoute(
  ({ request }) => request.destination === "font",
  new CacheFirst({
    cacheName: "fonts",
    plugins: [
      new ExpirationPlugin({
        maxEntries: 20,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      broadcast,
    ],
  }),
);

// 7. Navigation (HTML). NetworkFirst because the app SSRs session data —
//    we want fresh output when online. Offline falls back to whatever
//    was cached from a prior visit, so a previously-visited lesson still
//    loads its route JSON HTML shell.
registerRoute(
  ({ request }) => request.mode === "navigate",
  new NetworkFirst({
    cacheName: "pages",
    plugins: [
      new ExpirationPlugin({
        maxEntries: 100,
        maxAgeSeconds: 60 * 60 * 24 * 30,
      }),
      broadcast,
    ],
  }),
);

// 8. Message handler: the main-thread prefetcher asks us to warm a batch
//    of URLs. Plain fetch() goes through the registered routes above and
//    gets cached naturally — no duplicated strategy logic.
self.addEventListener("message", (event) => {
  const data = event.data as { type?: string; urls?: string[] } | null;
  if (!data || data.type !== "PREFETCH" || !Array.isArray(data.urls)) return;
  swLog("info", "message:PREFETCH", { count: data.urls.length });
  event.waitUntil(
    Promise.all(
      data.urls.map((url) =>
        fetch(url, { credentials: "same-origin" }).catch((err) => {
          swLog("warn", "prefetch:fetch failed", { url, err: String(err) });
          return undefined;
        }),
      ),
    ),
  );
});

self.addEventListener("install", () => {
  swLog("info", "install");
  self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  swLog("info", "activate");
  event.waitUntil(self.clients.claim());
});
