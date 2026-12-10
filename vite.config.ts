import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // custom service worker (src/sw.ts) so we can handle `push` events
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      registerType: "autoUpdate",
      injectRegister: null, // registered manually in main.tsx (update checks)
      manifest: {
        name: "لسارة 💌",
        short_name: "لسارة",
        description: "كل يوم رسالة جديدة مستخبية تحت كارت تخربشه",
        lang: "ar",
        dir: "rtl",
        start_url: "/",
        id: "/",
        scope: "/",
        display: "standalone",
        background_color: "#fff7f5",
        theme_color: "#e11d48",
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      // no service worker in e2e tests (they mock navigator.serviceWorker)
      devOptions: { enabled: mode !== "test", type: "module" },
    }),
  ],
}));
