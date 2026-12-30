import { solveHandsOn } from "./handsOnHelper";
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
 * adult help anywhere on the path. Critically, he starts from a FRESH daily-queue
 * item with NO pre-linked lessonInstanceId: tapping the card must call
 * POST /api/daily-queue/:queueId/items/:itemId/start-lesson, which creates a real
 * lesson via the deterministic template fallback (no live OpenAI call) and opens it.
 * This asserts:
 *   (a) tapping the card starts a lesson (HTTP 200, never a 400 dead tap) and
 *       navigates into /v2/child/lesson/:id,
 *   (b) no text <input> is ever focusable on the child path,
 *   (c) a narration call fires on every screen (login, home, activity),
 *   (d) the activity records a real mastery-channel signal -- child_skill_progress
 *       actually moves (attempt_count >= 2, mastery_level != NOT_STARTED), and
 *   (e) the completed item disappears from Today.
 *
 * Fixture (child, FRESH queue, pre-warmed audio cache) is seeded once for the whole
 * run by tests/setup/e2eGlobalSetup.ts; see that file for why no live OpenAI call
 * happens anywhere in this path.
 */

const FIXTURE_PATH = path.join(os.tmpdir(), "neulearn-e2e-fixture.json");

interface FixtureQuestion {
  prompt: string;
  type: "number" | "text" | "choice" | "yes_no";
  options: string[] | null;
  correctAnswer: string;
}

interface Fixture {
  childId: string;
  username: string;
  pin: string;
  name: string;
  skillId: string;
  databaseUrl: string;
  queueItemId: string;
  narratedStrings: string[];
  questions: FixtureQuestion[];
}

async function readFixture(): Promise<Fixture> {
  const raw = await fs.readFile(FIXTURE_PATH, "utf-8");
  return JSON.parse(raw);
}

async function assertNoFocusableTextInput(page: Page, screenName: string) {
  const count = await page.locator('input[type="text"]:visible').count();
  expect(count, `expected zero visible text <input> on ${screenName}`).toBe(0);
}

/**
 * Which option tile the correct answer maps to, mirroring AssessmentQuestion's own
 * option-list construction (yes_no -> [Yes,No]; number without options -> 0..10;
 * otherwise the question's options). Lets the spec drive whatever questions the
 * deterministic fallback produced, without hard-coding this lesson's content.
 */
function correctOptionIndex(q: FixtureQuestion): number {
  if (q.type === "yes_no") {
    return q.correctAnswer.trim().toLowerCase() === "yes" ? 0 : 1;
  }
  if (q.type === "number" && !q.options) {
    return Number(q.correctAnswer);
  }
  const options = q.options ?? [];
  const idx = options.findIndex(
    (o) => o.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase(),
  );
  if (idx < 0) {
    throw new Error(`correct answer "${q.correctAnswer}" not among options ${JSON.stringify(options)}`);
  }
  return idx;
}

// Answer every question on the current (try/check) step. The LessonPage auto-advances
// ~1300ms after each correct answer: within a step it moves to the next question, then
// from "try" to "check", and from "check" to "done". Number tiles answer in one tap.
async function answerAllQuestions(page: Page, questions: FixtureQuestion[], stepName: string) {
  for (let i = 0; i < questions.length; i++) {
    await expect(
      page.getByTestId((questions[i] as any).activity ? "v2-hands-on" : "v2-assessment-question"),
      `assessment question ${i} should be visible on ${stepName}`,
    ).toBeVisible();
    // Prompt narration fires on a 250ms delayed timeout (AssessmentQuestion.tsx).
    await page.waitForTimeout(500);
    if ((questions[i] as any).activity) {
      await solveHandsOn(page, questions[i]);
      continue;
    }
    const index = correctOptionIndex(questions[i]);
    await page.getByTestId(`v2-assessment-option-${index}`).click();
    await page.waitForTimeout(1500); // 1300ms auto-advance + margin
  }
}

test("Elijah path: fresh queue, tap creates lesson, narrated math activity, real mastery signal", async ({ page }) => {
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

  // Capture the start-lesson call so we can prove the card tap created a real lesson
  // (HTTP 200) rather than dead-tapping with a 400.
  const startLessonStatuses: number[] = [];
  page.on("response", (res) => {
    if (res.url().includes("/start-lesson") && res.request().method() === "POST") {
      startLessonStatuses.push(res.status());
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

  // Tap the fresh core card -> start-lesson creates a real lesson via template
  // fallback and navigates into it.
  await page.getByTestId("v2-queue-card-core").click();
  await page.waitForURL(/\/v2\/child\/lesson\//);

  // The tap must have created the lesson server-side: a 200, never a 400 dead tap.
  expect(startLessonStatuses, "expected a start-lesson request on card tap").not.toHaveLength(0);
  expect(startLessonStatuses, "start-lesson must not 400 on a fresh queue item").not.toContain(400);
  expect(startLessonStatuses).toContain(200);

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

  // Try step: answer every fallback question. Last correct answer auto-advances to check.
  const lessonId = new URL(page.url()).pathname.split("/").pop()!;
  const liveQuestions = (await (await page.request.get(`/api/adaptive/lessons/${lessonId}`)).json()).assessment.questions;
  await answerAllQuestions(page, liveQuestions, "try step");

  // Check step: the same questions render again; last correct answer advances to done.
  await assertNoFocusableTextInput(page, "lesson check step");
  await answerAllQuestions(page, liveQuestions, "check step");

  await assertNoFocusableTextInput(page, "lesson done step");
  // Every finish is celebrated, and a real finish earns a treasure.
  await expect(page.getByTestId("v2-celebration")).toBeVisible();
  await page.getByTestId("v2-celebration").click(); // tap to skip
  await expect(page.getByTestId("v2-treasure-reveal")).toBeVisible();
  await page.getByTestId("v2-ready-advance-button").click(); // done -> back to the island

  await page.waitForURL(/\/v2\/child\/today/);
  await assertNoFocusableTextInput(page, "home after completion");

  // --- The completed item left Today (no core card remains) ---
  await expect(page.getByTestId("v2-today-cub")).toBeVisible();
  await expect(page.getByTestId("v2-queue-card-core")).toHaveCount(0);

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
