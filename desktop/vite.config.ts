import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

export default defineConfig({
  base: "./",
  clearScreen: false,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  server: {
    host: "127.0.0.1",
    port: 1420,
    strictPort: true,
  },
  envPrefix: ["VITE_", "TAURI_"],
  plugins: [tailwindcss()],
  esbuild: {
    // Sin comentarios de licencia ni debugger en el bundle de producción.
    legalComments: "none",
    drop: ["debugger"],
  },
  build: {
    // WebView2 (Windows) y WebKitGTK 4.1 (Linux) entienden ES2022: sin polyfills ni transpilado extra.
    target: ["chrome105", "safari15"],
    sourcemap: false,
    minify: "esbuild",
    cssMinify: true,
    cssCodeSplit: true,
    reportCompressedSize: true,
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 560,
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // La API de Tauri va en su propio chunk estable (caché y arranque más limpios).
        manualChunks(id: string) {
          if (id.includes("node_modules/@tauri-apps/")) return "tauri-api";
          return undefined;
        },
      },
    },
  },
});
