import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { registerSW } from "virtual:pwa-register";
import App from "./App";
import "./index.css";

// Service worker: check for a new version on start, every 30 min, and whenever
// the app comes back to the foreground; autoUpdate reloads into it right away.
registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    const check = () => registration.update().catch(() => undefined);
    check();
    setInterval(check, 30 * 60 * 1000);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") check();
    });
  },
});

// When a new service worker takes over, reload once so the new version shows now.
if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloaded) return;
    reloaded = true;
    location.reload();
  });
}

// A tapped notification asks an already-open page to go to the card it is about.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", (event) => {
    const data = event.data as { type?: string; url?: string } | null;
    if (data?.type === "open-url" && data.url && new URL(data.url).origin === location.origin) {
      location.assign(data.url);
    }
  });
}

// The sender page installs as its own app that opens on /sender.
if (location.pathname.startsWith("/sender")) {
  document.querySelector('link[rel="manifest"]')?.setAttribute("href", "/manifest-sender.webmanifest");
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: true, // opening the app next morning → fresh "today"
      retry: 1,
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
      <Toaster position="top-center" dir="rtl" richColors />
    </QueryClientProvider>
  </StrictMode>,
);
