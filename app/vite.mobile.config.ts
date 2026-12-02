import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The phone UI: a separate bundle the daemon serves under /m/.
export default defineConfig({
  plugins: [react()],
  base: "/m/",
  clearScreen: false,
  build: {
    outDir: "dist-mobile",
    emptyOutDir: true,
    rollupOptions: { input: "mobile.html" },
  },
});
