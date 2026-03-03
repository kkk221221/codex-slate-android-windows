import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/renderer/src/test/setup.ts"],
    include: [
      "src/renderer/src/test/**/*.test.ts",
      "src/renderer/src/test/**/*.test.tsx",
      "src/renderer/src/state/__tests__/**/*.test.ts",
      "src/renderer/src/state/__tests__/**/*.test.tsx",
      "src/renderer/src/ui/components/__tests__/**/*.test.ts",
      "src/renderer/src/ui/components/__tests__/**/*.test.tsx",
    ],
    clearMocks: true,
    restoreMocks: true,
  },
});
