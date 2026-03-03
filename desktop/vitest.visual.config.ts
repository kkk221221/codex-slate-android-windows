import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/visual/**/*.spec.ts"],
    testTimeout: 180_000,
    hookTimeout: 180_000,
    clearMocks: true,
    restoreMocks: true,
  },
});
