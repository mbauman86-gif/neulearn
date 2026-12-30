import path from "node:path";
import fs from "node:fs/promises";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { questionOptions, optionAnswerMatches } from "../../shared/answerMatch";
import {
  dayOf, loginChild, loginParent, openDb, openIsland, seedFamily, seedLesson, seedLessons, seedProgress, seedSignals,
  seedState, useDeviceVoice, type Child, type Db,
} from "./helpers";

/**
 * Ari's Island (kid-play-design.md, acceptance checks): the world and how it grows, going
 * further, treasures, beat your best, the parent's say over competition, the motivation
 * read, and the stuck nudge. Each test seeds its own family.
 *
 * Evidence screenshots are saved at 1024 by 768 for a person to look at.
 */

const EVIDENCE = "/workspace/neulearn/kid-play-evidence";
const TABLET = { width: 1024, height: 768 };

let db: Db;
test.use({ viewport: TABLET });
test.describe.configure({ timeout: 90_000 });
test.beforeAll(async () => {
  await fs.mkdir(EVIDENCE, { recursive: true });
  db = await openDb();
});
test.afterAll(() => db.end());

async function evidence(page: Page, name: string, settleMs = 700) {
  await page.waitForTimeout(settleMs); // Let the picture come to rest.
  await page.screenshot({ path: path.join(EVIDENCE, `${name}.png`) });
}

/** Words that must never be on a kid screen (acceptance check 18). */
async function expectKindScreen(page: Page) {
  const text = (await page.locator("body").innerText()).toLowerCase();
  for (const word of [
    "swap", "save for later", "later shelf", "streak", "leaderboard", "time left", "hurry", "~", " min",
    "depth", "comeback", "wrong", "failed", "behind", "you lost", "score", "rank",
  ]) {
    expect(text.includes(word), `"${word}" must not be on a kid screen: ${text}`).toBe(false);
  }
}

/** Every control is at least 64px, apart from the grown up's lock link. */
async function expectBigTargets(page: Page) {
  const small = await page.locator("button:visible").evaluateAll((buttons) =>
    buttons.flatMap((b) => {
      const { width, height } = b.getBoundingClientRect();
      const id = b.getAttribute("data-testid") ?? b.textContent ?? "";
      const least = /^button-switch-to-parent$/.test(id) ? 48 : 64;
      return width < least - 0.5 || height < least - 0.5 ? [`${id} ${Math.round(width)}x${Math.round(height)}`] : [];
    }),
  );
  expect(small, "controls too small for a small hand").toEqual([]);
}

/** Nothing cut off at the edges, and signs, gates and names do not sit on each other. */
async function expectTidyIsland(page: Page) {
  const problems = await page.getByTestId("v2-island-scene").evaluate((scene) => {
    const box = scene.getBoundingClientRect();
    const out: string[] = [];
    if (scene.scrollWidth > scene.clientWidth + 1) out.push("scrolls sideways");
    const pieces = Array.from(scene.querySelectorAll<HTMLElement>('[data-testid^="v2-queue-card-"], [data-testid^="v2-area-more-"], [data-testid^="v2-place-all-"]')).filter(
      (el) => !el.dataset.testid!.endsWith("-speaker"),
    );
    const rects = pieces.map((el) => ({ id: el.dataset.testid!, r: el.getBoundingClientRect() }));
    for (const { id, r } of rects) if (r.left < box.left - 1 || r.right > box.right + 1) out.push(`${id} is cut off`);
    rects.forEach((a, i) =>
      rects.slice(i + 1).forEach((b) => {
        if (a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 1 && b.r.top < a.r.bottom - 1) out.push(`${a.id} overlaps ${b.id}`);
      }),
    );
    return out;
  });
  expect(problems).toEqual([]);
}

const flowers = (page: Page, place: string) => page.getByTestId(`v2-flowers-${place}`);
const finishedIn = async (child: Child, subject: string) =>
  Number((await db.query("select count(*) from lesson_instances where child_id = $1 and subject = $2 and status = 'COMPLETED'", [child.id, subject])).rows[0].count);

type Question = { questionId: string; prompt: string; type: string; options?: string[]; correctAnswer: string | number };

const lessonOnScreen = async (page: Page) => {
  const id = new URL(page.url()).pathname.split("/").pop()!;
  return (await page.request.get(`/api/adaptive/lessons/${id}`)).json();
};

/** Tap a tile. Word tiles read themselves first and answer on the second tap. */
async function answer(tile: Locator) {
  await tile.click();
  if ((await tile.getAttribute("data-state")) === "armed") await tile.click();
}

const tileFor = (page: Page, q: Question, right: boolean) => {
  const options = questionOptions(q);
  return page.getByTestId(`v2-assessment-option-${options.findIndex((o) => optionAnswerMatches(o, q.correctAnswer, options) === right)}`);
};

/** From the goal to the end, everything right. Leaves the celebration on screen. */
import { solveHandsOn } from "./handsOnHelper";

async function playLesson(page: Page) {
  await expect(page.getByTestId("v2-lesson-goal")).toBeVisible();
  const { assessment } = await lessonOnScreen(page);
  await page.getByTestId("v2-ready-advance-button").click();
  await page.getByTestId("v2-ready-advance-button").click();
  for (const step of ["try", "check"]) {
    await expect(page.getByTestId("v2-lesson-player-cub")).toHaveAttribute("data-step", step);
    for (const q of assessment.questions as any[]) {
      if (q.activity) {
        if (q.activity.kind === "match") {
          await expect(page.getByTestId("hands-prompt")).toHaveText("Listen and find it");
        } else {
          await expect(page.getByTestId("v2-hands-on")).toContainText(q.prompt);
        }
        await solveHandsOn(page, q);
        continue;
      }
      await expect(page.getByTestId("v2-assessment-question")).toContainText(q.prompt);
      await answer(tileFor(page, q, true));
    }
  }
  await expect(page.getByTestId("v2-celebration")).toBeVisible();
}

test("a new child logs in by picture and lands on a friendly island", async ({ page }) => {
  const { child } = await seedFamily(db, { name: "Elijah" });
  await useDeviceVoice(page);
  await page.addInitScript(
    (c) => localStorage.setItem("neulearn.deviceRoster", JSON.stringify([{ id: c.id, name: c.name, username: c.username, avatarTraits: null }])),
    child,
  );

  await page.goto("/child/login");
  await expectBigTargets(page);
  await evidence(page, "01-login");
  await page.getByTestId(`button-avatar-${child.id}`).click();
  // A mix-up is only a wiggle: no toast, no red, and the pad is ready again.
  for (const digit of "9999") await page.getByTestId(`button-pin-digit-${digit}`).click();
  await page.waitForTimeout(600);
  await expect(page.locator('[role="status"]:visible, [role="alert"]:visible')).toHaveCount(0);
  await page.getByTestId("button-pin-digit-1").click();
  await page.getByTestId("button-pin-digit-2").click();
  await expectBigTargets(page);
  await evidence(page, "02-pin");
  await page.getByTestId("button-pin-digit-3").click();
  await page.getByTestId("button-pin-digit-4").click();
  await page.waitForURL(/\/v2\/child\/today/);
  await expect(page.getByTestId("v2-today-cub")).toBeVisible();

  // One place per subject, and the signs are exactly what is waiting today.
  for (const place of ["math", "reading", "character"]) await expect(page.getByTestId(`v2-area-${place}`)).toBeVisible();
  await expect(page.getByTestId("v2-area-science")).toHaveCount(0);
  const queue = await (await page.request.get(`/api/daily-queue/${child.id}`)).json();
  const waiting = queue.items.filter((i: any) => i.status === "PENDING").map((i: any) => i.id);
  const signs = await page.locator("[data-item-id]").evaluateAll((els) => els.map((el) => el.getAttribute("data-item-id")));
  expect(signs.sort()).toEqual(waiting.sort());

  // Brand new: no invitation, no challenge yet, no faith places for Values Only.
  await expect(page.locator('[data-testid^="v2-invitation-"]')).toHaveCount(0);
  await expect(page.getByTestId("v2-challenge-flag")).toHaveCount(0);
  await expect(page.getByTestId("v2-quiet-hill")).toHaveCount(0);
  await expect(page.getByTestId("v2-faith-lens")).toHaveCount(0);

  await expectKindScreen(page);
  await expectBigTargets(page);
  await expectTidyIsland(page);
  // The whole island fits without scrolling.
  const scene = page.getByTestId("v2-island-scene");
  expect(await scene.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
  await evidence(page, "03-island-new");

  // Help is spoken, and the words show for the grown up.
  await page.getByTestId("v2-stuck-button").click();
  await expect(page.getByTestId("v2-ari-line")).toContainText("Tap a round picture");

  // Rest is kind, and the door lets someone else play.
  await page.getByTestId("v2-break-button").click();
  await expect(page.getByTestId("v2-rest-screen")).toBeVisible();
  await expectBigTargets(page);
  await evidence(page, "18-rest");
  await page.getByTestId("v2-rest-wake").click();
  await expect(page.getByTestId("v2-rest-screen")).toHaveCount(0);
  await page.getByTestId("v2-break-button").click();
  await page.getByTestId("v2-rest-door").click();
  await page.waitForURL(/\/child\/login/);
});

test("a lesson: see, count, miss kindly, try again, celebrate, and the island grows", async ({ page }) => {
  const { child } = await seedFamily(db, { name: "Elijah" });
  await openIsland(page, child);
  await expect(flowers(page, "math")).toHaveAttribute("data-count", "0");
  const before = await (await page.request.get(`/api/daily-queue/${child.id}`)).json();

  // Tapping anywhere in a place opens what is waiting there.
  await page.getByTestId("v2-area-math").click({ position: { x: 24, y: 200 } });
  await page.waitForURL(/\/v2\/child\/lesson\//);
  await expect(page.getByTestId("v2-lesson-goal")).toBeVisible();
  await expectBigTargets(page);
  await expectKindScreen(page);
  await evidence(page, "05-lesson-goal", 1200);
  const lesson = await lessonOnScreen(page);
  const [first, second] = lesson.assessment.questions as Question[];

  // Show plays by itself: the steps light up one at a time.
  await page.getByTestId("v2-ready-advance-button").click();
  await expect.poll(async () => Number(await page.getByTestId("v2-lesson-show").getAttribute("data-active")), { timeout: 40_000 }).toBeGreaterThanOrEqual(0);
  await evidence(page, "06-lesson-show", 500);
  await page.getByTestId("v2-ready-advance-button").click();

  // Try: tiles, something to count, and no arrow to skip past the question by accident.
  await expect(page.getByTestId("v2-assessment-question")).toContainText(first.prompt);
  await expect(page.getByTestId("v2-ready-advance-button")).toHaveCount(0);
  await expectBigTargets(page);
  await evidence(page, "07-lesson-question");
  const counting = page.getByTestId("v2-counting-objects");
  await counting.locator("[data-object]").first().click();
  await counting.locator("[data-object]").nth(1).click();
  await expect(counting).toHaveAttribute("data-counted", "2");
  await evidence(page, "08-lesson-counting");

  // A miss fades, and the child picks again.
  const miss = tileFor(page, first, false);
  await answer(miss);
  await expect(miss).toHaveAttribute("data-state", "missed");
  await expect(miss).toBeDisabled();
  await expectKindScreen(page);
  await evidence(page, "09-lesson-miss");
  await answer(tileFor(page, first, true));
  await expect(page.getByTestId("v2-assessment-question")).toContainText(second.prompt);
  await answer(tileFor(page, second, true));
  for (const q of (lesson.assessment.questions as any[]).slice(2)) await solveHandsOn(page, q);

  // Check: counting stays away until it is needed.
  await expect(page.getByTestId("v2-lesson-player-cub")).toHaveAttribute("data-step", "check");
  await expect(page.getByTestId("v2-counting-objects")).toHaveCount(0);
  await answer(tileFor(page, first, true));
  await expect(page.getByTestId("v2-assessment-question")).toContainText(second.prompt);
  await answer(tileFor(page, second, true));
  for (const q of (lesson.assessment.questions as any[]).slice(2)) await solveHandsOn(page, q);

  // The praise names what really happened.
  await expect(page.getByTestId("v2-celebration")).toContainText("You kept trying");
  await evidence(page, "10-celebration", 2900);
  await expect(page.getByTestId("v2-treasure-reveal")).toBeVisible();
  await expect(page.getByTestId("v2-new-treasure-kite")).toBeVisible();
  await evidence(page, "11-treasure-reveal", 1200);
  await page.getByTestId("v2-ready-advance-button").click();
  await page.waitForURL(/\/v2\/child\/today/);

  // Exactly one new flower, the same as the database, and still there after a reload.
  await expect(flowers(page, "math")).toHaveAttribute("data-count", "1");
  expect(await finishedIn(child, "MATH")).toBe(1);
  await page.reload();
  await expect(flowers(page, "math")).toHaveAttribute("data-count", "1");

  // The first try is what counts: one of two questions was right first time.
  const { rows: tries } = await db.query("select question_id, is_correct from lesson_attempts where lesson_instance_id = $1 order by timestamp", [lesson.id]);
  expect(tries[0]).toEqual({ question_id: first.questionId, is_correct: false });

  // The gate opens a different math skill and leaves the other places as they were.
  await page.getByTestId("v2-area-more-math").click();
  await page.waitForURL(/\/v2\/child\/lesson\//);
  await expect(page.getByTestId("v2-lesson-goal")).toBeVisible();
  const next = await lessonOnScreen(page);
  expect(next.subject).toBe("MATH");
  expect(next.targetSkillName).not.toBe(lesson.targetSkillName);
  const after = await (await page.request.get(`/api/daily-queue/${child.id}`)).json();
  const others = (q: any) => q.items.filter((i: any) => i.subject !== "MATH").map((i: any) => [i.id, i.status]);
  expect(others(after)).toEqual(others(before));

  // Two finishes in a row are celebrated in different ways.
  const last = await page.evaluate(() => localStorage.getItem("neulearn.lastCelebration"));
  await playLesson(page);
  expect(JSON.stringify(await page.getByTestId("v2-celebration").getAttribute("data-kind"))).not.toBe(last);
});

test("when one tile is left Ari helps, and that tap is not saved as an answer", async ({ page }) => {
  const { child } = await seedFamily(db, { subjects: ["MATH"] });
  await openIsland(page, child);
  await page.getByTestId("v2-queue-card-core").first().click();
  await page.waitForURL(/\/v2\/child\/lesson\//);
  await expect(page.getByTestId("v2-lesson-goal")).toBeVisible();
  const lesson = await lessonOnScreen(page);
  const question = lesson.assessment.questions[0] as Question;
  await page.getByTestId("v2-ready-advance-button").click();
  await page.getByTestId("v2-ready-advance-button").click();
  await expect(page.getByTestId("v2-assessment-question")).toBeVisible();

  const wrong = questionOptions(question).map((o, i) => ({ o, i })).filter(({ o }) => !optionAnswerMatches(o, question.correctAnswer, questionOptions(question)));
  for (const { i } of wrong) await answer(page.getByTestId(`v2-assessment-option-${i}`));

  // The help engine may show the example again. Going on returns to the same question.
  const okay = page.getByTestId("v2-intervention-dismiss");
  if (await okay.waitFor({ state: "visible", timeout: 5000 }).then(() => true, () => false)) {
    await okay.click();
    if ((await page.getByTestId("v2-lesson-player-cub").getAttribute("data-step")) === "show") await page.getByTestId("v2-ready-advance-button").click();
  }
  const glowing = tileFor(page, question, true);
  await expect(glowing).toHaveAttribute("data-state", "together");
  await glowing.click();
  await expect(page.getByTestId("v2-assessment-question")).toContainText((lesson.assessment.questions[1] as Question).prompt);
  const { rows } = await db.query("select is_correct from lesson_attempts where lesson_instance_id = $1", [lesson.id]);
  expect(rows).toHaveLength(wrong.length);
  expect(rows.every((r) => !r.is_correct)).toBe(true);
});

test("a grown island shows real history on every screen size, and treasures can be placed", async ({ page }) => {
  const { child } = await seedFamily(db, { name: "Elijah", faithMode: "FAITH_FORWARD", subjects: ["MATH", "READING", "CHARACTER", "SCIENCE"] });
  await seedLessons(db, child.id, "MATH", 23);
  await seedLessons(db, child.id, "READING", 12, { skill: "Rhyming Words" });
  await seedLessons(db, child.id, "CHARACTER", 8, { skill: "Sharing" });
  await seedLessons(db, child.id, "SCIENCE", 5, { skill: "Plants" });
  await seedProgress(db, child.id, "MATH", ["TRANSFER", "FLUENT", "FLUENT", "PROFICIENT", "DEVELOPING"]);
  await seedProgress(db, child.id, "READING", ["FLUENT", "PROFICIENT", "DEVELOPING"]);
  await seedProgress(db, child.id, "CHARACTER", ["PROFICIENT", "DEVELOPING"]);
  await db.query(
    `insert into devotionals (child_id, date, grade, faith_mode, scripture_reference, scripture_text, title, explanation, reflection)
     values ($1, $2, 'K', 'FAITH_FORWARD', 'Psalm 118:24', 'This is the day the Lord has made.', 'A good day', 'Every day is a gift.', 'What made you smile today?')`,
    [child.id, dayOf()],
  );
  await openIsland(page, child);

  // Up to 20 flowers are drawn, one tree per practiced skill.
  await expect(flowers(page, "math")).toHaveAttribute("data-count", "20");
  await expect(flowers(page, "reading")).toHaveAttribute("data-count", "12");
  await expect(page.getByTestId("v2-trees-math")).toHaveAttribute("data-count", "5");
  await expect(page.getByTestId("v2-faith-lens")).toBeVisible();

  // The chest already holds what was earned before treasures existed.
  await page.getByTestId("v2-treasure-chest-button").click();
  await expect(page.getByTestId("v2-treasure-chest")).toBeVisible();
  for (const id of ["windmill", "fountain", "rainbow", "kite", "boat", "bunny", "turtle", "swing"]) {
    await page.getByTestId(`v2-treasure-${id}`).click();
    await expect(page.getByTestId(`v2-treasure-${id}`)).toHaveAttribute("aria-pressed", "true");
  }
  // One can go back in the chest. One not found yet stays a surprise.
  await page.getByTestId("v2-treasure-swing").click();
  await expect(page.getByTestId("v2-treasure-swing")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("v2-treasure-trophy")).toHaveAttribute("data-earned", "false");
  await expectBigTargets(page);
  await evidence(page, "12-treasure-chest");
  await page.getByTestId("v2-treasure-chest-close").click();
  await expect(page.getByTestId("v2-placed-treasure-windmill")).toBeVisible();

  await page.reload();
  await expect(page.getByTestId("v2-placed-treasure-windmill")).toBeVisible();
  await expect(page.getByTestId("v2-placed-treasure-swing")).toHaveCount(0);
  await expectTidyIsland(page);
  await evidence(page, "04-island-grown", 1500);

  await page.setViewportSize({ width: 768, height: 1024 });
  await expect(page.getByTestId("v2-island-scene")).toHaveAttribute("data-shape", "portrait");
  await expectTidyIsland(page);
  await expectBigTargets(page);
  await evidence(page, "17-island-portrait");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId("v2-island-scene")).toHaveAttribute("data-shape", "phone");
  await expectTidyIsland(page);
  await expectBigTargets(page);
  await evidence(page, "17-island-phone");
  await page.setViewportSize(TABLET);

  // Quiet Hill opens and speaks. It is not scored and earns nothing.
  await page.getByTestId("v2-queue-card-devotional").click();
  await expect(page.getByTestId("v2-quiet-hill-panel")).toContainText("A good day");
  await page.getByTestId("v2-quiet-hill-done").click();
  await expect(page.getByTestId("v2-queue-card-devotional")).toHaveCount(0);
  await expect(page.getByTestId("v2-quiet-hill")).toBeVisible();
});

test("a place not seen lately gets one invitation, and none after a reload", async ({ page }) => {
  const { child } = await seedFamily(db, { subjects: ["MATH", "READING"] });
  await seedLesson(db, child.id, { daysAgo: 1 });
  await seedLesson(db, child.id, { daysAgo: 2 });
  const shown = page.waitForResponse((r) => r.url().includes("/motivation-event"));
  await openIsland(page, child);
  await expect(page.getByTestId("v2-invitation-reading")).toBeVisible();
  await expect(page.getByTestId("v2-ari-line")).toContainText("Story Woods has something new. Want to peek?", { timeout: 20_000 });
  await shown;
  await page.reload();
  await expect(page.getByTestId("v2-today-cub")).toBeVisible();
  await expect(page.locator('[data-testid^="v2-invitation-"]')).toHaveCount(0);
});

/** Play a round, with this many right answers first. */
async function playRound(page: Page, start: () => Promise<void>, right: number, beforeLast?: () => Promise<void>) {
  const started = page.waitForResponse((r) => /\/challenge$/.test(new URL(r.url()).pathname) && r.request().method() === "POST");
  await start();
  const round = await (await started).json();
  for (const [i, q] of (round.questions as Question[]).entries()) {
    await expect(page.getByTestId("v2-challenge-question")).toHaveAttribute("data-index", String(i));
    if (i === round.questions.length - 1) await beforeLast?.();
    await answer(tileFor(page, q, i < right));
  }
  await expect(page.getByTestId("v2-challenge-result")).toBeVisible();
  return round;
}

test("beat your best: the child chooses, wins and tries both earn, and no words sting", async ({ page }) => {
  const { child } = await seedFamily(db, { name: "Elijah" });
  await seedLessons(db, child.id, "MATH", 3);
  await seedProgress(db, child.id, "MATH", ["PROFICIENT", "DEVELOPING"]);
  await openIsland(page, child);

  // Not now is always fine.
  await page.getByTestId("v2-challenge-flag").click();
  await expect(page.getByTestId("v2-challenge-ask")).toBeVisible();
  await expectBigTargets(page);
  await page.getByTestId("v2-challenge-not-now").click();
  await expect(page.getByTestId("v2-challenge-ask")).toHaveCount(0);

  // A first round with some stars is a new best.
  await page.getByTestId("v2-challenge-flag").click();
  await playRound(page, () => page.getByTestId("v2-challenge-start").click(), 3);
  await expect(page.getByTestId("v2-challenge-result")).toHaveAttribute("data-result", "beat");
  await expect(page.getByTestId("v2-challenge-result")).toContainText("You beat your best!");
  await expect(page.getByTestId("v2-new-treasure-trophy")).toBeVisible();
  await page.getByTestId("v2-challenge-done").click();

  // The flag now stands at three stars. Fewer stars still earns something, kindly.
  await page.getByTestId("v2-challenge-flag").click();
  await playRound(page, () => page.getByTestId("v2-challenge-start").click(), 2);
  await expect(page.getByTestId("v2-star-row")).toHaveAttribute("data-best", "3");
  await expect(page.getByTestId("v2-challenge-result")).toHaveAttribute("data-result", "played");
  await expect(page.getByTestId("v2-challenge-result")).toContainText("Great try! You earned this for playing.");
  await expect(page.locator('[data-testid^="v2-new-treasure-"]')).toHaveCount(1);
  await expectKindScreen(page);
  await page.getByTestId("v2-challenge-done").click();

  // Four beats three.
  await page.getByTestId("v2-challenge-flag").click();
  await playRound(page, () => page.getByTestId("v2-challenge-start").click(), 4, async () => {
    await expect(page.getByTestId("v2-best-flag")).toBeVisible();
    await expect(page.getByTestId("v2-star-row")).toHaveAttribute("data-filled", "4");
    await expectKindScreen(page);
    await expectBigTargets(page);
    await evidence(page, "13-challenge", 500);
  });
  await expect(page.getByTestId("v2-challenge-result")).toHaveAttribute("data-result", "beat");
  await evidence(page, "14-challenge-result", 3000);

  // Playing never touches mastery.
  const { rows } = await db.query("select mastery_level, attempt_count from child_skill_progress where child_id = $1 order by mastery_level", [child.id]);
  expect(rows).toEqual([{ mastery_level: "DEVELOPING", attempt_count: 6 }, { mastery_level: "PROFICIENT", attempt_count: 6 }]);
});

test("the parent turns competition off, a little or lots, and the island follows", async ({ page, browser }) => {
  const { parent, child } = await seedFamily(db, { name: "Elijah" });
  const other = await seedFamily(db, { name: "Noah" });
  await seedLessons(db, child.id, "MATH", 2);
  const kid = await (await browser.newContext({ viewport: TABLET, baseURL: "http://localhost:5000" })).newPage();
  await openIsland(kid, child);
  await expect(kid.getByTestId("v2-challenge-flag")).toHaveAttribute("data-flag", "normal");

  await loginParent(page, parent);
  await page.goto("/parent/dashboard");
  const control = page.getByTestId(`competition-${child.id}`);
  await expect(control).toHaveAttribute("data-level", "low");
  const choose = async (level: string) => {
    const saved = page.waitForResponse((r) => r.url().endsWith("/competition") && r.status() === 200);
    await page.getByTestId(`competition-${level}-${child.id}`).click();
    await saved;
    await expect(control).toHaveAttribute("data-level", level);
  };

  await choose("off");
  await page.reload();
  await expect(control).toHaveAttribute("data-level", "off");
  await kid.reload();
  await expect(kid.getByTestId("v2-today-cub")).toBeVisible();
  await expect(kid.getByTestId("v2-challenge-flag")).toHaveCount(0);
  await expect(kid.getByTestId("v2-challenge-ask")).toHaveCount(0);
  expect((await kid.request.post(`/api/world/${child.id}/challenge`, { data: {} })).status()).toBe(403);
  // Treasures still come from finishing things.
  await expect(kid.getByTestId("v2-treasure-chest-button")).toBeVisible();

  await choose("high");
  await kid.reload();
  await expect(kid.getByTestId("v2-challenge-flag")).toHaveAttribute("data-flag", "big-glowing");

  // Another family's parent can neither look nor change.
  await loginParent(page, other.parent);
  expect((await page.request.get(`/api/parent/children/${child.id}/play-summary`)).status()).toBe(403);
  expect((await page.request.patch(`/api/parent/children/${child.id}/competition`, { data: { level: "off" } })).status()).toBe(403);
  await kid.context().close();
});

test("with Lots, Ari offers a game after an activity", async ({ page }) => {
  const { child } = await seedFamily(db, { subjects: ["MATH"] });
  await seedLessons(db, child.id, "MATH", 2);
  await seedState(db, child.id, { competition_level: "high" });
  await openIsland(page, child);
  await page.getByTestId("v2-queue-card-core").first().click();
  await page.waitForURL(/\/v2\/child\/lesson\//);
  await playLesson(page);
  await page.getByTestId("v2-celebration").click();
  await page.getByTestId("v2-ready-advance-button").click();
  await page.waitForURL(/\/v2\/child\/today/);
  await expect(page.getByTestId("v2-challenge-ask")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("v2-challenge-not-now").click();
  const { rows } = await db.query("select signal_type from learning_signals where child_id = $1 and signal_type like 'CHALLENGE%' order by created_at", [child.id]);
  expect(rows.map((r) => r.signal_type)).toContain("CHALLENGE_OFFERED");
  await expect
    .poll(async () => (await db.query("select 1 from learning_signals where child_id = $1 and signal_type = 'CHALLENGE_DECLINED'", [child.id])).rowCount)
    .toBe(1);
});

test("a child who loves challenges: the island leans in, the parent sees why, and Undo reverts it", async ({ page, browser }) => {
  const { parent, child } = await seedFamily(db, { name: "Elijah" });
  await seedLessons(db, child.id, "MATH", 3);
  const kid = await (await browser.newContext({ viewport: TABLET, baseURL: "http://localhost:5000" })).newPage();
  await openIsland(kid, child);
  await expect(kid.getByTestId("v2-challenge-flag")).toHaveAttribute("data-flag", "normal");

  // Four offers, all taken. Any motivation moment then lets the read catch up.
  await seedSignals(db, child.id, "CHALLENGE_OFFERED", 4);
  await seedSignals(db, child.id, "CHALLENGE_ACCEPTED", 4, { source: "offer" });
  await kid.getByTestId("v2-treasure-chest-button").click();
  await kid.getByTestId("v2-treasure-chest-close").click();
  await expect(kid.getByTestId("v2-challenge-flag")).toHaveAttribute("data-flag", "glowing");

  await loginParent(page, parent);
  await page.goto("/parent/dashboard");
  const card = page.getByTestId(`adaptation-card-${child.id}`);
  await expect(card).toContainText("Elijah lights up with challenges");
  await expect(card).toContainText("Elijah picked Number Hills (math) 3 times.");
  await card.scrollIntoViewIfNeeded();
  await evidence(page, "16-parent-motivation");

  // Ari offers at most once a day.
  await kid.reload();
  await expect(kid.getByTestId("v2-challenge-ask")).toBeVisible({ timeout: 25_000 });
  await kid.getByTestId("v2-challenge-not-now").click();
  await expect
    .poll(async () => (await (await kid.request.get(`/api/world/${child.id}`)).json()).play.challenge.offersLeftToday)
    .toBe(0);

  await page.getByTestId(`adaptation-undo-${child.id}`).click();
  await expect(card).not.toContainText("lights up with challenges");
  const { rows } = await db.query("select motivation_style from child_adaptation_state where child_id = $1", [child.id]);
  expect(rows[0].motivation_style).toBeNull();
  await kid.reload();
  await expect(kid.getByTestId("v2-challenge-flag")).toHaveAttribute("data-flag", "normal");
  await kid.context().close();
});

test("a stuck skill gives the parent one thing to try, and Got it puts it away", async ({ page }) => {
  const { parent, child } = await seedFamily(db, { name: "Elijah" });
  const card = page.getByTestId(`adaptation-card-${child.id}`);
  const nudge = page.getByTestId(`play-stuck-${child.id}`);
  await loginParent(page, parent);

  // Quiet until something has been opened.
  await page.goto("/parent/dashboard");
  await expect(card).toContainText("Still getting to know what Elijah loves");

  // One hard lesson is not stuck. Two are.
  await seedLesson(db, child.id, { daysAgo: 2, right: 0 });
  await page.reload();
  await expect(card).toContainText("Elijah picked Number Hills (math) once.");
  await expect(nudge).toHaveCount(0);
  await seedLesson(db, child.id, { daysAgo: 1, right: 1 });
  for (let i = 0; i < 3; i++) await seedLesson(db, child.id, { subject: "READING", skill: "Rhyming Words", daysAgo: 1, minutes: -200 - i });
  await page.reload();
  await expect(nudge).toContainText("Elijah seems stuck on Count to 10. Try this: put 5 crackers on the table and count them together, touching each one.");
  await nudge.scrollIntoViewIfNeeded();
  await evidence(page, "15-parent-nudge");

  await page.getByTestId(`play-stuck-dismiss-${child.id}`).click();
  await expect(nudge).toHaveCount(0);
  await page.reload();
  await expect(card).toContainText("Story Woods (reading) 3 times");
  await expect(nudge).toHaveCount(0);

  // A newer hard lesson brings it back. A newer good one clears it.
  await seedLesson(db, child.id, { minutes: -30, right: 0 });
  await page.reload();
  await expect(nudge).toBeVisible();
  await seedLesson(db, child.id, { minutes: -5, right: 2 });
  await page.reload();
  await expect(card).toContainText("Number Hills (math) 4 times");
  await expect(nudge).toHaveCount(0);
});

test("when something does not load there is always a way on", async ({ page }) => {
  const { child } = await seedFamily(db);
  await loginChild(page, child);

  // No world: places still come from the queue.
  await page.route("**/api/world/*", (route) => route.fulfill({ status: 500, body: "{}" }));
  await page.goto("/v2/child/today");
  await expect(page.getByTestId("v2-area-math")).toBeVisible();
  await expect(page.getByTestId("v2-queue-card-core").first()).toBeVisible();

  // A lesson that will not open: Ari asks to try again.
  await page.route("**/start-lesson", (route) => route.fulfill({ status: 500, body: "{}" }));
  await page.getByTestId("v2-queue-card-core").first().click();
  await expect(page.getByTestId("v2-lesson-start-error")).toBeVisible();
  await page.unroute("**/start-lesson");
  await page.getByTestId("v2-lesson-start-retry").click();
  await page.waitForURL(/\/v2\/child\/lesson\//);

  // No queue: one big button.
  await page.route("**/api/daily-queue/*", (route) => route.fulfill({ status: 500, body: "{}" }));
  await page.goto("/v2/child/today");
  await expect(page.getByTestId("v2-home-retry")).toBeVisible();
  await page.unroute("**/api/daily-queue/*");
  await page.getByTestId("v2-home-retry").click();
  await expect(page.getByTestId("v2-today-cub")).toBeVisible();
});

test("with reduced motion nothing flies or bounces, and growth still shows", async ({ page }) => {
  const { child } = await seedFamily(db, { subjects: ["MATH", "READING"] });
  await seedLessons(db, child.id, "MATH", 4);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openIsland(page, child);
  await expect(flowers(page, "math")).toHaveAttribute("data-count", "4");
  const moving = await page.getByTestId("v2-today-cub").evaluate((root) =>
    root.getAnimations({ subtree: true }).flatMap((a) => (a instanceof CSSAnimation && a.animationName !== "kp-fade" ? [a.animationName] : [])),
  );
  expect(moving).toEqual([]);
});

const BIG_SUM = {
  questionId: "h1", prompt: "What is 12 + 7?", type: "choice", options: ["19", "18", "20"], correctAnswer: "19", hint: "Start at 12 and count up 7.",
};
const KIND_CHOICES = {
  questionId: "h2", prompt: "You spill some water by accident. What is a good thing to do?", type: "choice",
  options: ["Hide it", "Blame a friend", "Tell someone and help clean up", "Leave it there"], correctAnswer: "Tell someone and help clean up", hint: "Pick the choice that is honest.",
};

/** Nothing sticks out sideways, of the screen or of its own box. Signs have their own check
 * (expectTidyIsland): the bonus star sits on their rim on purpose. */
async function expectFits(page: Page, where: string) {
  const out = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return Array.from(document.querySelectorAll<HTMLElement>("button:not([data-item-id]), p, h1, h2")).flatMap((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0) return [];
      const cut = r.left < -1 || r.right > width + 1 || el.scrollWidth > el.clientWidth + 2;
      return cut && !el.classList.contains("sr-only") ? [`${el.tagName} ${el.dataset.testid ?? el.textContent?.slice(0, 30)}`] : [];
    });
  });
  expect(out, `cut off on ${where}`).toEqual([]);
}

for (const [shape, viewport] of [["phone", { width: 390, height: 844 }], ["portrait", { width: 768, height: 1024 }]] as const) {
  test(`lessons, the chest and the star game fit a ${shape} screen`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    const { child } = await seedFamily(db);
    await seedLessons(db, child.id, "MATH", 9);
    const look = async (name: string) => {
      await expectFits(page, name);
      await expectBigTargets(page);
      await page.waitForTimeout(500);
      await page.screenshot({ path: testInfo.outputPath(`${shape}-${name}.png`), fullPage: true });
    };
    const lessonId = await seedLesson(db, child.id, { status: "READY", questions: [BIG_SUM, KIND_CHOICES] });
    await loginChild(page, child);

    await page.goto(`/v2/child/lesson/${lessonId}`);
    await expect(page.getByTestId("v2-lesson-goal")).toBeVisible();
    await look("goal");
    await page.getByTestId("v2-ready-advance-button").click();
    await page.getByTestId("v2-ready-advance-button").click();
    await expect(page.getByTestId("v2-counting-objects")).toBeVisible();
    await look("big-sum");
    await answer(page.getByTestId("v2-assessment-option-0"));
    await expect(page.getByTestId("v2-assessment-question")).toContainText("You spill");
    // Words only: the first tap reads the tile, it does not answer.
    await page.getByTestId("v2-assessment-option-0").click();
    await expect(page.getByTestId("v2-assessment-option-0")).toHaveAttribute("data-state", "armed");
    await look("sentences");

    await page.goto("/v2/child/today");
    await expect(page.getByTestId("v2-today-cub")).toBeVisible();
    await page.getByTestId("v2-treasure-chest-button").click();
    await look("chest");
    await page.getByTestId("v2-treasure-chest-close").click();
    await page.getByTestId("v2-challenge-flag").click();
    await look("ask");
    await playRound(page, () => page.getByTestId("v2-challenge-start").click(), 2, () => look("challenge"));
    await look("result");
    await page.getByTestId("v2-challenge-done").click();
    await page.getByTestId("v2-break-button").click();
    await look("rest");
  });
}

test("picture, tap and audio leans still change what the child gets", async ({ page }) => {
  const shown: Record<string, { presentation: string | null; height: number; drawn: number }> = {};
  for (const lean of [null, "picture", "tap", "audio"]) {
    const { child } = await seedFamily(db, { subjects: ["READING"] });
    if (lean) await seedState(db, child.id, { preferred_modality: lean });
    const lessonId = await seedLesson(db, child.id, { status: "READY", subject: "READING", skill: "Rhyming Words" });
    await loginChild(page, child);
    await page.goto(`/v2/child/lesson/${lessonId}`);
    await page.getByTestId("v2-ready-advance-button").click();
    await page.getByTestId("v2-ready-advance-button").click();
    const tile = page.getByTestId("v2-assessment-option-0");
    await expect(tile).toBeVisible();
    if (lean === "audio") {
      // Each option lights up as it is read, without a tap.
      await expect(tile).toHaveClass(/ring-kp-sun/, { timeout: 15_000 });
      await expect(tile).toHaveAttribute("data-state", "idle");
    }
    shown[lean ?? "none"] = {
      presentation: await tile.getAttribute("data-presentation"),
      height: (await tile.boundingBox())!.height,
      drawn: await tile.locator('svg[viewBox="0 0 100 100"]').count(),
    };
  }
  expect(shown.none).toMatchObject({ presentation: "default", drawn: 0 });
  expect(shown.picture).toMatchObject({ presentation: "picture", drawn: 1 });
  expect(shown.tap.height).toBeGreaterThan(shown.none.height);
});
