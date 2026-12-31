import path from "node:path";
import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import bcrypt from "bcrypt";
import { optionAnswerMatches, questionOptions } from "../../shared/answerMatch";
import { loginParent, openDb, openIsland, seedFamily, seedLessons, type Child, type Db } from "./helpers";

const EVIDENCE = "/workspace/neulearn/sibling-challenge-evidence";
test.setTimeout(120_000);
let db: Db;
test.beforeAll(async () => {
  db = await openDb();
  await fs.mkdir(EVIDENCE, { recursive: true });
});
test.afterAll(async () => { await db.end(); });

const shot = (page: Page, name: string) => page.screenshot({ path: path.join(EVIDENCE, name + ".png") });

async function addSibling(parentId: string, name = "Micah"): Promise<Child> {
  const username = "sib-" + randomUUID().slice(0, 8);
  const row = (await db.query("insert into children (parent_id, name, grade, username, pin_hash) values ($1, $2, '7', $3, $4) returning id", [
    parentId, name, username, await bcrypt.hash("1234", 4),
  ])).rows[0];
  await db.query("insert into child_settings (child_id, faith_mode) values ($1, 'VALUES_ONLY')", [row.id]);
  return { id: row.id, name, username, pin: "1234" };
}

async function turnOn(page: Page, a: string, b: string, enabled = true) {
  const res = await page.request.patch("/api/parent/sibling-challenges/pair", { data: { childAId: a, childBId: b, enabled } });
  expect(res.status()).toBe(200);
}

async function tapTile(page: Page, q: any, right: boolean) {
  const options = questionOptions(q);
  const tile = page.getByTestId("v2-assessment-option-" + options.findIndex((o) => optionAnswerMatches(o, q.correctAnswer, options) === right));
  await tile.click();
  if ((await tile.getAttribute("data-state")) === "armed") await tile.click();
}

async function playSiblingRound(page: Page, right: number) {
  const started = page.waitForResponse((r) => /\/play$/.test(new URL(r.url()).pathname) && r.request().method() === "POST");
  const round = await (await started).json();
  for (const [i, q] of round.questions.entries()) {
    await expect(page.getByTestId("v2-sibling-question")).toHaveAttribute("data-index", String(i));
    await tapTile(page, q, i < right);
  }
  await expect(page.getByTestId("v2-sibling-result")).toBeVisible();
}

async function expectBig(page: Page, selector: string) {
  const items = page.locator(selector);
  for (let i = 0; i < (await items.count()); i++) {
    const box = await items.nth(i).boundingBox();
    if (box) expect(Math.min(box.width, box.height), selector + " " + i).toBeGreaterThanOrEqual(64);
  }
}

async function expectNoPressure(page: Page) {
  const text = (await page.locator("body").innerText()).toLowerCase();
  for (const word of ["leaderboard", "timer", "countdown", "seconds left", "you lost", "loser", "streak"]) {
    expect(text, word).not.toContain(word);
  }
}

test("siblings: Elijah accepts a race by picture, plays, sees a kind result and sends a cheer", async ({ page, browser }) => {
  const { parent, child } = await seedFamily(db, { name: "Elijah" });
  const micah = await addSibling(parent.id);
  await seedLessons(db, child.id, "MATH", 3);
  await seedLessons(db, micah.id, "MATH", 3);

  // Off by default.
  await openIsland(page, child);
  await expect(page.getByTestId("v2-sibling-button")).toHaveCount(0);

  const parentPage = await browser.newPage();
  await loginParent(parentPage, parent);
  await parentPage.goto("/parent/dashboard");
  const card = parentPage.getByTestId("sibling-challenges-card");
  await expect(card).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  await expect(card.getByText("No sibling challenges yet.")).toBeVisible();
  await parentPage.waitForTimeout(700); await shot(parentPage, "01-parent-pair-off");
  await card.getByRole("switch").click();
  await expect(card.locator("[data-enabled]")).toHaveAttribute("data-enabled", "true");

  await page.reload();
  const button = page.getByTestId("v2-sibling-button");
  await expect(button).toBeVisible();
  await page.waitForTimeout(700); await shot(page, "02-elijah-island-sibling-button");
  await button.click();
  await expect(page.getByTestId("v2-sibling-menu")).toBeVisible();
  await expectBig(page, '[data-testid="v2-sibling-race"], [data-testid="v2-sibling-team"], [data-testid="v2-sibling-not-now"]');
  await page.waitForTimeout(700); await shot(page, "03-elijah-pick-race-or-team");

  const raceStart = playSiblingRound(page, 5);
  await page.getByTestId("v2-sibling-race").click();
  await expect(page.getByTestId("v2-sibling-question")).toBeVisible();
  await page.waitForTimeout(700); await shot(page, "04-elijah-race-question");
  await raceStart;
  await expect(page.getByTestId("v2-sibling-result")).toHaveAttribute("data-outcome", "pending");
  await expect(page.getByTestId("v2-sibling-result-line")).toContainText("Micah can play when they are ready");
  await page.waitForTimeout(700); await shot(page, "05-elijah-waiting-for-micah");
  await expectNoPressure(page);

  // Micah plays on his own device and gets fewer right.
  const micahPage = await browser.newPage();
  await openIsland(micahPage, micah);
  await expect(micahPage.getByTestId("v2-sibling-badge")).toBeVisible();
  await micahPage.waitForTimeout(700); await shot(micahPage, "06-micah-invitation-badge");
  await micahPage.getByTestId("v2-sibling-button").click();
  await expect(micahPage.getByTestId("v2-sibling-menu")).toBeVisible();
  await micahPage.waitForTimeout(700); await shot(micahPage, "07-micah-invitation");
  const micahRound = playSiblingRound(micahPage, 1);
  await micahPage.getByTestId("v2-sibling-accept").click();
  await micahRound;
  await expect(micahPage.getByTestId("v2-sibling-result")).toHaveAttribute("data-outcome", "other-ahead");
  await expect(micahPage.getByTestId("v2-sibling-result-line")).toContainText("You earned a treasure for playing");
  await expect(micahPage.locator('[data-testid^="v2-sibling-treasure-"]')).toHaveCount(1);
  await expectBig(micahPage, '[data-testid^="v2-sibling-cheer-"]');
  await micahPage.waitForTimeout(700); await shot(micahPage, "08-micah-kind-result");
  await expectNoPressure(micahPage);
  await micahPage.getByTestId("v2-sibling-cheer-high-five").click();
  await expect(micahPage.getByTestId("v2-sibling-cheer-high-five")).toBeDisabled();

  // Elijah comes back and sees the result and the cheer.
  await page.getByTestId("v2-sibling-done").click();
  await page.reload();
  await page.getByTestId("v2-sibling-button").click();
  await expect(page.getByTestId("v2-sibling-result")).toHaveAttribute("data-outcome", "won");
  await expect(page.locator('[data-testid^="v2-sibling-treasure-"]')).toHaveCount(2);
  await expect(page.getByTestId("v2-sibling-cheer-received-high-five")).toBeVisible();
  await page.waitForTimeout(700); await shot(page, "09-elijah-result-with-cheer");
  await expectNoPressure(page);

  // Parent history is honest.
  await parentPage.reload();
  await card.scrollIntoViewIfNeeded();
  await expect(card.getByText("Elijah improved more compared with their own best")).toBeVisible();
  await expect(card.getByText("Sent a cheer: High five")).toBeVisible();
  await parentPage.waitForTimeout(700); await shot(parentPage, "10-parent-history");

  // Turning the pair off hides it for both.
  await card.getByRole("switch").click();
  await expect(card.locator("[data-enabled]")).toHaveAttribute("data-enabled", "false");
  await page.goto("/v2/child/today");
  await expect(page.getByTestId("v2-today-cub")).toBeVisible();
  await expect(page.getByTestId("v2-sibling-button")).toHaveCount(0);
  await parentPage.close();
  await micahPage.close();
});

test("siblings: a team goal fills from both children's activities, and Off hides it", async ({ page, browser }) => {
  const { parent, child } = await seedFamily(db, { name: "Elijah" });
  const micah = await addSibling(parent.id);
  await seedLessons(db, child.id, "MATH", 2);
  await seedLessons(db, micah.id, "READING", 2);
  const parentPage = await browser.newPage();
  await loginParent(parentPage, parent);
  await turnOn(parentPage, child.id, micah.id);

  await openIsland(page, child);
  await page.getByTestId("v2-sibling-button").click();
  await page.getByTestId("v2-sibling-team").click();
  const goal = page.getByTestId("v2-sibling-team-goal");
  await expect(goal).toHaveAttribute("data-total", "0");
  await page.waitForTimeout(700); await shot(page, "11-team-start");

  const later = new Date(Date.now() + 26 * 3600_000);
  for (const cid of [child.id, micah.id, micah.id]) {
    const lesson = (await db.query(
      "insert into lesson_instances (child_id, difficulty_used, mode_used, subject, title, objective, target_skill_name, steps, assessment, status, date, created_at, completed_at) values ($1, 'easy', 'hands_on', 'MATH', 'Practice', 'Practice', 'Count to 10', '[]'::json, $2::json, 'COMPLETED', $3, $4, $4) returning id",
      [cid, JSON.stringify({ questions: [{ questionId: "q1", prompt: "What is 1 + 1?", type: "choice", options: ["2", "3"], correctAnswer: "2" }, { questionId: "q2", prompt: "What is 2 + 1?", type: "choice", options: ["3", "5"], correctAnswer: "3" }] }), later.toISOString().slice(0, 10), later],
    )).rows[0].id;
    for (const q of ["q1", "q2"]) {
      await db.query("insert into lesson_attempts (lesson_instance_id, child_id, question_id, child_answer, correct_answer, is_correct, attempt_number, timestamp) values ($1, $2, $3, 'x', 'y', true, 1, $4)", [lesson, cid, q, later]);
    }
  }
  await page.reload();
  await page.getByTestId("v2-sibling-button").click();
  await expect(goal).toHaveAttribute("data-total", "3");
  await page.waitForTimeout(700); await shot(page, "12-team-three-of-four");

  // Competition Off for Micah hides sibling challenges for both.
  await parentPage.request.patch("/api/parent/children/" + micah.id + "/competition", { data: { level: "off" } });
  await page.goto("/v2/child/today");
  await expect(page.getByTestId("v2-today-cub")).toBeVisible();
  await expect(page.getByTestId("v2-sibling-button")).toHaveCount(0);
  await parentPage.goto("/parent/dashboard");
  await expect(parentPage.getByText("Hidden for now because friendly challenges are set to Off for Micah.")).toBeVisible();
  await parentPage.getByTestId("sibling-challenges-card").scrollIntoViewIfNeeded();
  await parentPage.waitForTimeout(700); await shot(parentPage, "13-parent-off-note");
  await parentPage.close();
});

test("siblings: phone width keeps big targets", async ({ page, browser }) => {
  const { parent, child } = await seedFamily(db, { name: "Elijah" });
  const micah = await addSibling(parent.id);
  await seedLessons(db, child.id, "MATH", 2);
  const parentPage = await browser.newPage();
  await loginParent(parentPage, parent);
  await turnOn(parentPage, child.id, micah.id);
  await parentPage.close();
  await page.setViewportSize({ width: 390, height: 844 });
  await openIsland(page, child);
  await expect(page.getByTestId("v2-sibling-button")).toBeVisible();
  await page.waitForTimeout(700); await shot(page, "14-phone-island");
  await page.getByTestId("v2-sibling-button").click();
  await expect(page.getByTestId("v2-sibling-menu")).toBeVisible();
  await expectBig(page, '[data-testid="v2-sibling-race"], [data-testid="v2-sibling-team"], [data-testid="v2-sibling-not-now"]');
  await page.waitForTimeout(700); await shot(page, "15-phone-menu");
});
