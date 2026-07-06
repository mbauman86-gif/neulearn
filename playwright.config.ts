import { defineConfig } from "@playwright/test";

// Child-path e2e (Elijah/Censabella checks) land in Slice 1/3 — see BUILD-PLAN.md.
// Slice 0 only wires the harness so those slices don't have to. Run `npx playwright
// install` before the first e2e run; browsers aren't fetched by `npm install`.
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  webServer: {
    command: "npm run dev",
    port: 5000,
    reuseExistingServer: !process.env.CI,
  },
  use: {
    baseURL: "http://localhost:5000",
  },
});
