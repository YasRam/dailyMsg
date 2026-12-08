import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import App from "./App";
import "./index.css";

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
