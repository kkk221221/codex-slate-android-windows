import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./tests/setup-state.ts"],
    include: [
      "src/logic/state/__tests__/**/*.test.ts",
      "src/logic/state/__tests__/**/*.test.tsx",
      "src/renderer/**/__tests__/**/*.test.ts",
      "src/renderer/**/__tests__/**/*.test.tsx",
    ],
    clearMocks: true,
    restoreMocks: true,
  },
});
