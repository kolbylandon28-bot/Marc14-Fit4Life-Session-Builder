const CACHE_NAME = "fit4life-shell-2026-12-15-v265-alerts";
const ASSET_VERSION = "20261215-v265-alerts";
const SHELL = [
  "/",
  "/index.html",
  "/vendor/supabase-js-2.110.9.js?v=" + ASSET_VERSION,
  "/vendor/fonts/inter-100-900.woff2",
  "/vendor/fonts/barlowcondensed-500.woff2",
  "/vendor/fonts/barlowcondensed-600.woff2",
  "/vendor/fonts/barlowcondensed-700.woff2",
  "/vendor/fonts/barlowcondensed-800.woff2",
  "/vendor/fonts/ibmplexmono-400.woff2",
  "/vendor/fonts/ibmplexmono-500.woff2",
  "/vendor/fonts/ibmplexmono-600.woff2",
  "/cloud-sync.js?v=" + ASSET_VERSION,
  "/styles.css?v=" + ASSET_VERSION,
  "/js/app/client-consultation.js?v=" + ASSET_VERSION,
  "/js/app/role-governance.js?v=" + ASSET_VERSION,
  "/js/app/action-calendar.js?v=" + ASSET_VERSION,
  "/js/app/trainer-audits.js?v=" + ASSET_VERSION,
  "/js/app/area-art.js?v=" + ASSET_VERSION,
  "/js/app/training-locations.js?v=" + ASSET_VERSION,
  "/js/app/branch-identity.js?v=" + ASSET_VERSION,
  "/js/app/branch-switcher.js?v=" + ASSET_VERSION,
  "/js/app/work-areas.js?v=" + ASSET_VERSION,
  "/js/app/area-tools.js?v=" + ASSET_VERSION,
  "/js/app/walkthrough.js?v=" + ASSET_VERSION,
  "/js/app/router.js?v=" + ASSET_VERSION,
  "/js/app/workout-feedback-reports.js?v=" + ASSET_VERSION,
  // Every script index.html loads, in load order. These were served network-first and
  // cached only after a successful online fetch, so a cold start straight after a deploy
  // had nothing at the new ?v= URL and the offline promise broke.
  "/js/engine/exercise-library.js?v=" + ASSET_VERSION,
  "/js/engine/movement-index.js?v=" + ASSET_VERSION,
  "/js/engine/session-engine.js?v=" + ASSET_VERSION,
  "/js/engine/programming-context.js?v=" + ASSET_VERSION,
  "/js/engine/session-builders.js?v=" + ASSET_VERSION,
  "/js/engine/personalization.js?v=" + ASSET_VERSION,
  "/js/engine/booking-import.js?v=" + ASSET_VERSION,
  "/js/app/navigation.js?v=" + ASSET_VERSION,
  "/js/app/program-app.js?v=" + ASSET_VERSION,
  "/js/app/client-insights.js?v=" + ASSET_VERSION,
  "/js/app/calendar-feeds.js?v=" + ASSET_VERSION,
  "/js/app/forms.js?v=" + ASSET_VERSION,
  "/js/engine/generation.js?v=" + ASSET_VERSION,
  "/js/app/rendering.js?v=" + ASSET_VERSION,
  "/js/app/calculations-timers.js?v=" + ASSET_VERSION,
  "/js/engine/multiweek-programs.js?v=" + ASSET_VERSION,
  "/js/app/readiness-progress.js?v=" + ASSET_VERSION,
  "/js/trainer/client-phase-track.js?v=" + ASSET_VERSION,
  "/js/trainer/trainer-hub.js?v=" + ASSET_VERSION,
  "/js/trainer/coaching-support.js?v=" + ASSET_VERSION,
  "/js/trainer/week-planner.js?v=" + ASSET_VERSION,
  "/js/app/booking-import-ui.js?v=" + ASSET_VERSION,
  "/js/app/intro-video.js?v=" + ASSET_VERSION,
  "/js/app/exercise-video.js?v=" + ASSET_VERSION,
  "/js/app/push-alerts.js?v=" + ASSET_VERSION,
  "/js/init.js?v=" + ASSET_VERSION,
  "/dark-rock-background-v2.jpg",
  "/theme-assets/journey-wordmark.png",
  "/theme-assets/oom-wordmark.png",
  "/theme-assets/oom-logo-watermark.jpg",
  "/theme-assets/oom-mark-512.png",
  "/theme-assets/oom-mark-192.png",
  "/theme-assets/oom-mark-maskable-512.png",
  "/theme-assets/halloween-scene.jpg",
  "/theme-assets/thanksgiving-scene.jpg",
  "/theme-assets/christmas-scene.jpg",
  "/theme-assets/valentine-scene.jpg",
  "/theme-assets/new-year-scene.jpg",
  "/theme-assets/independence-scene.jpg",
  "/manifest.webmanifest",
  "/fit4life-icon.svg",
  "/fit4life-icon-maskable.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function canCache(response) {
  return response && response.ok && response.type === "basic";
}

// Message alerts carry no text: the message stays in the app.
self.addEventListener("push", (event) => {
  let note = {};
  try { note = event.data ? event.data.json() : {}; } catch (_) { note = {}; }
  const kind = /^[a-z]{1,20}$/.test(note.kind || "") ? note.kind : "message";
  const title = typeof note.title === "string" && note.title ? note.title.slice(0, 60) : "New message";
  const body = typeof note.body === "string" && note.body ? note.body.slice(0, 140) : "Open the app to read it.";
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: "/theme-assets/oom-mark-192.png",
    badge: "/theme-assets/oom-mark-192.png",
    tag: "alert-" + kind,
    renotify: true,
    requireInteraction: kind === "pain",
    data: { url: "/" },
  }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((open) => {
    const mine = open.find((c) => new URL(c.url).origin === self.location.origin);
    return mine ? mine.focus() : self.clients.openWindow("/");
  }));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  // Video streams with Range requests; the Cache API cannot store a 206 response.
  if (request.destination === "video" || request.destination === "audio" || request.headers.has("range")
    || /\.(mp4|m4v|webm|mov)$/i.test(url.pathname)) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (canCache(response)) { const copy = response.clone(); caches.open(CACHE_NAME).then((cache) => cache.put("/", copy)); }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match("/")))
    );
    return;
  }

  const needsFreshAppCode = request.destination === "script"
    || request.destination === "style"
    || request.destination === "manifest"
    || url.pathname === "/cloud-sync.js";
  if (needsFreshAppCode) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (canCache(response)) { const copy = response.clone(); caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)); }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      if (canCache(response)) { const copy = response.clone(); caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)); }
      return response;
    }))
  );
});
