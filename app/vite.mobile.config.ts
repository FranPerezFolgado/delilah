import { defineConfig, type Plugin } from "vite";
import { renameSync } from "node:fs";
import { join, resolve } from "node:path";
import react from "@vitejs/plugin-react";

// The daemon serves /m/ from `index.html`, but the entry page is `mobile.html`: rename it in the output.
const emitIndexHtml = (): Plugin => {
  let outDir = "";
  return {
    name: "mobile-emit-index-html",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      renameSync(join(outDir, "mobile.html"), join(outDir, "index.html"));
    },
  };
};

// The phone UI: a separate bundle the daemon serves under /m/.
export default defineConfig({
  plugins: [react(), emitIndexHtml()],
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
