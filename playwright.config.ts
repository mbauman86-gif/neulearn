import { defineConfig } from "@playwright/test";

// Child-path e2e (Elijah/Censabella checks) land in Slice 1/3 — see BUILD-PLAN.md.
// Slice 0 wired the harness; Slice 1 adds globalSetup, which starts a real embedded
// Postgres and seeds it directly (parent, child, one pre-built lesson, a pre-warmed
// audio cache).
//
// NOT using Playwright's built-in `webServer` option here: Playwright starts
// webServer as a plugin-setup task, which runs BEFORE globalSetup (verified by
// reading node_modules/playwright/lib/runner/index.js's createGlobalSetupTasks —
// plugin setup tasks are ordered ahead of the globalSetups array). That means a
// webServer-launched dev server would boot before our seeded DATABASE_URL exists.
// So tests/setup/e2eGlobalSetup.ts spawns and tears down the dev server itself,
// after seeding, with the right env already set — see that file for why this also
// means the Elijah path never needs a live OpenAI call. Run `npx playwright
// install` before the first e2e run; browsers aren't fetched by `npm install`.
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  globalSetup: "./tests/setup/e2eGlobalSetup.ts",
  use: {
    baseURL: "http://localhost:5000",
  },
});
