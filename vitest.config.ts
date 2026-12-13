import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["apps/**/src/**/*.test.ts", "packages/**/src/**/*.test.ts", "tests/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/dist/**", "**/.next/**"],
    globalSetup: ["tests/global-setup.ts"],
    testTimeout: 60_000,
    hookTimeout: 120_000,
    coverage: {
      provider: "v8",
      include: ["packages/core/src/policy/**", "packages/core/src/machines.ts", "packages/core/src/backoff.ts"],
      // The £1,000 rule and its helpers must be fully exercised.
      thresholds: { branches: 100, functions: 100, lines: 100, statements: 100 },
    },
  },
});
