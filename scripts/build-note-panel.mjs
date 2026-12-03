import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
await build({
  configFile: false,
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("../popup/src", import.meta.url)) },
  },
  build: {
    outDir: "extension",
    emptyOutDir: false,
    lib: {
      entry: "extension/note-panel-entry.tsx",
      name: "PNANotePanel",
      formats: ["iife"],
      fileName: () => "note-panel.js",
    },
  },
});
