import { displayPushOnce, pushReceipts } from "./push-policy.js";
import { ASSETS, CACHE_NAME } from "./asset-manifest.js";
import { publicAssetRequest, cacheableResponse } from "./cache-policy.js";
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // Credentials omitted: these are public immutable artifacts, never API data.
      await Promise.all(
        ASSETS.map(async (path) => {
          const response = await fetch(
            new Request(path, {
              credentials: "omit",
              cache: "reload",
              redirect: "error",
            }),
          );
          if (!cacheableResponse(response))
            throw new Error("Public shell asset unavailable: " + path);
          await cache.put(path, response);
        }),
      );
      // Wait for old app windows to close. Never force an update during a mutation.
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith("pp-studio-shell-") && name !== CACHE_NAME)
          await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    request.headers.has("authorization") ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/__/")
  )
    return;
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const fallback = await (
          await caches.open(CACHE_NAME)
        ).match("/offline.html");
        return (
          fallback ||
          new Response("Reconnect to verify administrator access.", {
            status: 503,
            headers: {
              "Content-Type": "text/plain",
              "Cache-Control": "no-store",
              "Content-Security-Policy": "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
              "X-Content-Type-Options": "nosniff",
              "Referrer-Policy": "no-referrer",
              "X-Frame-Options": "DENY",
            },
          })
        );
      }),
    );
    return; // Navigation responses are never stored.
  }
  if (!publicAssetRequest(request, self.location.origin, ASSETS)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const hit = await cache.match(url.pathname);
      if (hit) return hit;
      // No runtime cache.put: only install-time public build artifacts are stored.
      return fetch(request);
    })(),
  );
});

// Data-only FCM Web Push. Generic lock-screen content; details require fresh admin authorization.
self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let data;
      try {
        data = event.data.json().data;
      } catch {
        return;
      }
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(data?.eventId || "")) return;
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      if (windows.some((client) => client.visibilityState === "visible"))
        return; // live shared inbox handles foreground
      await displayPushOnce(data.eventId, () =>
        self.registration.showNotification("PurvaPhalguni Studio", {
          body: "An administrative update is available. Sign in to review.",
          tag: data.eventId,
          renotify: false,
          data: { url: "/#/notifications" },
        }),
      );
    })(),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const url = new URL("/#/notifications", self.location.origin).href;
      for (const client of await self.clients.matchAll({ type: "window" })) {
        if (new URL(client.url).origin === self.location.origin) {
          await client.navigate(url);
          await client.focus();
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (
    event.data?.type === "studio-push-state" &&
    typeof event.data.enabled === "boolean"
  )
    event.waitUntil(pushReceipts.setEnabled(event.data.enabled));
});
