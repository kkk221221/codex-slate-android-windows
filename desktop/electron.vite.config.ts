import { defineConfig } from "electron-vite";
import { resolve } from "node:path";

export default defineConfig({
  main: {
    build: {
      outDir: "dist/main",
      rollupOptions: {
        input: resolve(__dirname, "src/main/index.ts"),
      },
    },
  },
  preload: {
    build: {
      outDir: "dist/preload",
      rollupOptions: {
        input: resolve(__dirname, "src/preload/index.ts"),
        output: {
          // Preload runs as CommonJS in Electron sandbox; avoid ESM (.mjs) output.
          format: "cjs",
          entryFileNames: "index.cjs",
        },
      },
    },
  },
});
