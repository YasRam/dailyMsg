/// <reference lib="webworker" />
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { NetworkFirst } from "workbox-strategies";
import { clientsClaim } from "workbox-core";

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();

// Pages (/, /archive, /sender): always try the network first so a refresh shows
// the newest version; the precached index.html is only an offline fallback.
// Registered before precacheAndRoute so it wins over the precached "/".
const pages = new NetworkFirst({ cacheName: "pages", networkTimeoutSeconds: 4 });
registerRoute(
  new NavigationRoute(async (options) => {
    try {
      const res = await pages.handle(options);
      if (res) return res;
    } catch {
      /* offline → fallback below */
    }
    return (await matchPrecache("/index.html")) ?? Response.error();
  }),
);

precacheAndRoute(self.__WB_MANIFEST);

interface PushData {
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
  image?: string;
}

self.addEventListener("push", (event) => {
  let data: PushData = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    data = { body: event.data?.text() };
  }

  event.waitUntil(
    self.registration.showNotification(data.title ?? "رسالة اليوم 💌", {
      body: data.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: data.tag,
      lang: "ar",
      dir: "rtl",
      data: { url: data.url ?? "/" },
      // big picture on Android (not in the TS lib typings yet)
      ...(data.image ? { image: data.image } : {}),
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url: string = event.notification.data?.url ?? "/";

  const target = new URL(url, self.location.origin).href;
  const isSender = (href: string) => new URL(href).pathname.startsWith("/sender");

  event.waitUntil(
    (async () => {
      // one app: reuse an open window (the old split "/" vs "/sender" check still holds: "/send" is not "/sender")
      const windows = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })) as WindowClient[];
      const client = windows.find((c) => isSender(c.url) === isSender(target));
      // focus() first: the click's permission to bring a window up expires if we wait for a navigation
      const focused = client && (await client.focus().catch(() => null));
      if (!focused) {
        await self.clients.openWindow(target);
        return;
      }
      if (focused.url !== target) {
        // navigate() only works on controlled pages; otherwise the page navigates itself
        const done = await focused.navigate(target).catch(() => null);
        if (!done) focused.postMessage({ type: "open-url", url: target });
      }
    })(),
  );
});
