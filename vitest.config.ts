import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    exclude: ["test/e2e/**"],
    testTimeout: 15_000,
    // `npm run coverage` (also in CI) fails below these thresholds; raise them when coverage grows.
    coverage: {
      provider: "v8",
      include: ["src/**"],
      reporter: ["text-summary", "text"],
      thresholds: { statements: 88, branches: 75, functions: 88, lines: 90 },
    },
  },
});
