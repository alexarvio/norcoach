// Norcoach's service worker: shows push notifications while the app is
// closed, and opens the app when one is tapped (asking an open window first,
// so a call in it isn't dropped). Nothing else: no caching, so the app
// behaves exactly as it does without it. See app/lib/push.ts.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    message = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(message.title || "Norcoach", {
      body: message.body || "",
      icon: "/icon.png",
      badge: "/icon.png",
      tag: message.tag || undefined,
      data: { url: message.url || "/client" },
    })
  );
});

// The open window is asked first (3 Dec review, docs/calls-plan.md "Nothing reloads the app during a call"): a window in
// a call keeps the push and opens it once the call is over (app/components/FreshBuild.tsx answers `held`), since the
// navigate below is a full load and would drop the call. No answer within 400ms (a page from before this), or not held:
// the window goes to the push's page as it always did.
const heldByPage = (w, url) =>
  new Promise((resolve) => {
    const ch = new MessageChannel();
    const t = setTimeout(() => resolve(false), 400);
    ch.port1.onmessage = (e) => {
      clearTimeout(t);
      resolve(!!(e.data && e.data.held));
    };
    try {
      w.postMessage({ type: "norcoach:open", url }, [ch.port2]);
    } catch {
      clearTimeout(t);
      resolve(false);
    }
  });

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/client", self.location.origin).href;
  event.waitUntil(
    (async () => {
      // Bring an open Norcoach window forward rather than opening another.
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of windows) {
        if (new URL(w.url).origin === self.location.origin) {
          await w.focus();
          if (await heldByPage(w, url)) return;
          if ("navigate" in w) await w.navigate(url).catch(() => {});
          return;
        }
      }
      await self.clients.openWindow(url);
    })()
  );
});
