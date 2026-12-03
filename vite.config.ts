import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
export default defineConfig({
  root: "popup",
  base: "./",
  server: { host: "127.0.0.1", port: 17350, strictPort: true },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./popup/src", import.meta.url)) },
  },
  build: {
    outDir: "../extension",
    emptyOutDir: false,
    rollupOptions: {
      input: fileURLToPath(new URL("./popup/popup.html", import.meta.url)),
      output: {
        entryFileNames: "popup-assets/popup.js",
        chunkFileNames: "popup-assets/[name]-[hash].js",
        assetFileNames: "popup-assets/[name][extname]",
      },
    },
  },
});
