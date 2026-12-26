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
        name: "رسايلنا 💌",
        short_name: "رسايلنا",
        description: "كل يوم حاجة حلوة بينك وبين اللي بتحبه",
        lang: "ar",
        dir: "rtl",
        start_url: "/",
        id: "/",
        scope: "/",
        display: "standalone",
        background_color: "#fff7f5",
        theme_color: "#e11d48",
        // share a link from YouTube/Facebook/TikTok straight into "ابعت"
        share_target: {
          action: "/send",
          method: "GET",
          enctype: "application/x-www-form-urlencoded",
          params: { title: "title", text: "text", url: "url" },
        },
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
