import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import pg from "pg";

/**
 * The Elijah check (BUILD-PLAN.md Slice 1, ARCHITECTURE.md "Acceptance").
 *
 * A pre-reader taps his avatar, enters his PIN, reaches home, and completes one
 * narrated math activity end to end -- zero typing, zero required reading, zero
 * adult help anywhere on the path. This asserts:
 *   (a) no text <input> is ever focusable on the child path,
 *   (b) a narration call fires on every screen (login, home, activity), and
 *   (c) the activity records a real mastery-channel attempt -- child_skill_progress
 *       actually moves, not just a completion flag.
 *
 * Fixture (child, lesson, pre-warmed audio cache) is seeded once for the whole
 * run by tests/setup/e2eGlobalSetup.ts; see that file for why no live OpenAI
 * call happens anywhere in this path.
 */

const FIXTURE_PATH = path.join(os.tmpdir(), "neulearn-e2e-fixture.json");

interface Fixture {
  childId: string;
  username: string;
  pin: string;
  name: string;
  skillId: string;
  databaseUrl: string;
  narratedStrings: string[];
}

async function readFixture(): Promise<Fixture> {
  const raw = await fs.readFile(FIXTURE_PATH, "utf-8");
  return JSON.parse(raw);
}

async function assertNoFocusableTextInput(page: Page, screenName: string) {
  const count = await page.locator('input[type="text"]:visible').count();
  expect(count, `expected zero visible text <input> on ${screenName}`).toBe(0);
}

test("Elijah path: tap avatar, PIN, narrated math activity, real mastery signal", async ({ page }) => {
  const fixture = await readFixture();

  // Seed the device roster BEFORE any page script runs, so ChildLogin's first
  // render already has an avatar to show -- this simulates a parent having
  // already set up this family's tablet (see client/src/lib/deviceRoster.ts).
  await page.addInitScript(
    ({ id, name, username }) => {
      window.localStorage.setItem(
        "neulearn.deviceRoster",
        JSON.stringify([{ id, name, username, avatarTraits: null }]),
      );
    },
    { id: fixture.childId, name: fixture.name, username: fixture.username },
  );

  const narrationRequests: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST" && req.url().includes("/api/audio-cache")) {
      try {
        const body = JSON.parse(req.postData() ?? "{}");
        if (typeof body.text === "string") narrationRequests.push(body.text);
      } catch {
        // ignore unparsable bodies
      }
    }
  });

  // --- Screen 1: login (avatar + PIN, zero typing) ---
  await page.goto("/child/login");
  await assertNoFocusableTextInput(page, "login (avatar step)");

  await page.getByTestId(`button-avatar-${fixture.childId}`).click();
  await assertNoFocusableTextInput(page, "login (PIN step)");

  for (const digit of fixture.pin.split("")) {
    await page.getByTestId(`button-pin-digit-${digit}`).click();
  }

  await page.waitForURL(/\/v2\/child\/today/);

  // --- Screen 2: home (Today) ---
  await assertNoFocusableTextInput(page, "home");
  await expect(page.getByTestId("v2-today-cub")).toBeVisible();
  // The greeting narration fires on a 400ms delayed timeout (TodayPage.tsx); its
  // effect cleanup cancels the pending timeout on unmount, so navigating away too
  // fast would cancel it before the audio-cache request ever goes out.
  await page.waitForTimeout(700);

  await page.getByTestId("v2-queue-card-core").click();
  await page.waitForURL(/\/v2\/child\/lesson\//);

  // --- Screen 3: activity (goal -> show -> try -> check -> done) ---
  await assertNoFocusableTextInput(page, "lesson goal step");
  await expect(page.getByTestId("v2-lesson-player-cub")).toBeVisible();
  // Goal narration fires on a 350ms delayed timeout (LessonPlayerCub/index.tsx);
  // its effect cleanup cancels the pending timeout on step change, same reasoning
  // as the home-screen wait above.
  await page.waitForTimeout(600);

  await page.getByTestId("v2-ready-advance-button").click(); // goal -> show
  await assertNoFocusableTextInput(page, "lesson show step");

  await page.getByTestId("v2-ready-advance-button").click(); // show -> try
  await assertNoFocusableTextInput(page, "lesson try step");
  await expect(page.getByTestId("v2-assessment-question")).toBeVisible();
  // Question-prompt narration fires on a 250ms delayed timeout (AssessmentQuestion.tsx).
  await page.waitForTimeout(500);

  // "How much is 2 plus 1?" -- correctAnswer "3", number-tile options are
  // ["0","1",...,"10"], so "3" is tile index 3.
  await page.getByTestId("v2-assessment-option-3").click(); // try step answer
  await page.waitForTimeout(1100); // 900ms auto-advance to check step

  await assertNoFocusableTextInput(page, "lesson check step");
  await page.waitForTimeout(500); // let the re-rendered prompt narrate again
  await page.getByTestId("v2-assessment-option-3").click(); // check step answer
  await page.waitForTimeout(1100); // 900ms auto-advance to done step

  await assertNoFocusableTextInput(page, "lesson done step");
  await page.getByTestId("v2-ready-advance-button").click(); // done -> complete

  await page.waitForURL(/\/v2\/child\/today/);
  await assertNoFocusableTextInput(page, "home after completion");

  // --- Narration fired on every screen ---
  expect(narrationRequests, "no narration attempted anywhere").not.toHaveLength(0);
  const narratedLogin = narrationRequests.some((t) => fixture.narratedStrings.slice(0, 2).includes(t));
  const narratedHome = narrationRequests.includes(fixture.narratedStrings[2]);
  const narratedActivity =
    narrationRequests.includes(fixture.narratedStrings[3]) || narrationRequests.includes(fixture.narratedStrings[4]);
  expect(narratedLogin, "expected narration on the login screen").toBe(true);
  expect(narratedHome, "expected narration on the home screen").toBe(true);
  expect(narratedActivity, "expected narration during the activity").toBe(true);

  // --- Real mastery signal: child_skill_progress actually moved ---
  const client = new pg.Client({ connectionString: fixture.databaseUrl });
  await client.connect();
  try {
    const result = await client.query(
      `select mastery_level, attempt_count, evidence_count from child_skill_progress where child_id = $1 and skill_id = $2`,
      [fixture.childId, fixture.skillId],
    );
    expect(result.rows.length, "expected a child_skill_progress row for Elijah's math skill").toBe(1);
    const row = result.rows[0];
    expect(row.attempt_count, "expected real attempts recorded, not just a completion flag").toBeGreaterThanOrEqual(2);
    expect(row.mastery_level).not.toBe("NOT_STARTED");
  } finally {
    await client.end();
  }
});
