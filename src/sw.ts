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

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if ("focus" in client) {
          await (client as WindowClient).navigate(url).catch(() => undefined);
          return (client as WindowClient).focus();
        }
      }
      return self.clients.openWindow(url);
    })(),
  );
});
