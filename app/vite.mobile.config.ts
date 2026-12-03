import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The phone UI: a separate bundle the daemon serves under /m/.
export default defineConfig({
  plugins: [react()],
  base: "/m/",
  // manifest, icons and sw.js sit at the bundle root, so they are served at /m/ (the worker's scope).
  publicDir: "public/m",
  clearScreen: false,
  build: {
    outDir: "dist-mobile",
    emptyOutDir: true,
    rollupOptions: { input: "mobile.html" },
  },
});
