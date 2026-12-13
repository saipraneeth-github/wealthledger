import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { fileURLToPath } from "node:url";

export default defineConfig({
  base: "./",
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/node_modules\/(victory-vendor|d3-[^/]+|internmap)\//.test(id))
            return "chart-math";
        },
      },
    },
  },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  plugins: [
    react(),
    tailwind(),
    VitePWA({
      manifestFilename: "manifest.json",
      registerType: "autoUpdate",
      manifest: {
        name: "WealthLedger",
        short_name: "WealthLedger",
        description:
          "Plan expenses, reconcile bank statements and track investments in Indian rupees.",
        lang: "en-IN",
        categories: ["finance", "productivity"],
        start_url: "./",
        scope: "./",
        display: "standalone",
        background_color: "#f6f8fa",
        theme_color: "#102e35",
        icons: [192, 512].map((size) => ({
          src: "icon-" + size + ".png",
          sizes: size + "x" + size,
          type: "image/png",
          purpose: "any maskable",
        })),
      },
      workbox: { globPatterns: ["**/*.{js,mjs,css,html,svg,png,woff2,json}"] },
    }),
  ],
});
