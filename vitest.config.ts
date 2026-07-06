import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@shared": path.resolve(import.meta.dirname, "shared"),
    },
  },
  test: {
    environment: "node",
    globals: false,
    globalSetup: ["./tests/setup/globalSetup.ts"],
    setupFiles: ["./tests/setup/testEnv.ts"],
    // Server characterization/integration tests share one real local Postgres
    // instance (see tests/setup/globalSetup.ts) — they must not run concurrently
    // against it, so file parallelism is off. Individual tests within a file
    // still run sequentially by default.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
    include: ["tests/**/*.test.ts", "server/**/*.test.ts"],
  },
});
