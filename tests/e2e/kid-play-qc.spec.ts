import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { questionOptions, optionAnswerMatches } from "../../shared/answerMatch";
import { INTERVENTIONS, TAP_YOUR_PICTURE, HOME_HELP, CHEST_OPEN, RESTING } from "../../client/src/lib/childCopy";
import { dayOf, loginChild, loginParent, openDb, openIsland, seedFamily, seedLesson, seedLessons, seedProgress, useDeviceVoice, type Db } from "./helpers";

/** The Elijah and Ashlee checks that need listening and a close look. */
const EVIDENCE = "/workspace/neulearn/kid-play-evidence";
let db: Db;
test.use({ viewport: { width: 1024, height: 768 } });
test.describe.configure({ timeout: 120_000 });
test.beforeAll(async () => { db = await openDb(); });
test.afterAll(() => db.end());

/** Listen to every line Ari asks to say, and let each one end at once. */
async function listen(page: Page) {
  const heard: string[] = [];
  await page.route("**/api/audio-cache", (route) => {
    heard.push(route.request().postDataJSON().text);
    return route.fulfill({ status: 503, body: "{}" });
  });
  await page.addInitScript(() => {
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.speak = (u: SpeechSynthesisUtterance) => { setTimeout(() => u.onend?.(new Event("end") as SpeechSynthesisEvent), 20); };
  });
  return heard;
}
const hears = (heard: string[], line: string) => expect.poll(() => heard.some((h) => h.includes(line)), { timeout: 15_000, message: `heard "${line}" in ${heard.join(" | ")}` }).toBe(true);
const noTyping = async (page: Page) => expect(await page.locator("input:visible, textarea:visible, [contenteditable=true]").count()).toBe(0);

test("Elijah hears every screen, the hint and Ari's help, and never types", async ({ page }) => {
  const { child } = await seedFamily(db, { name: "Elijah" });
  await seedLessons(db, child.id, "READING", 2, { skill: "Rhyming Words" });
  await useDeviceVoice(page);
  const heard = await listen(page);
  await page.addInitScript((c) => localStorage.setItem("neulearn.deviceRoster", JSON.stringify([{ id: c.id, name: c.name, username: c.username, avatarTraits: null }])), child);
  await page.goto("/child/login");
  await hears(heard, TAP_YOUR_PICTURE);
  await noTyping(page);
  await page.getByTestId(`button-avatar-${child.id}`).click();
  await hears(heard, "tap your secret numbers");
  await noTyping(page);
  for (const d of child.pin) await page.getByTestId(`button-pin-digit-${d}`).click();
  await expect(page.getByTestId("v2-today-cub")).toBeVisible();
  await hears(heard, "Elijah.");
  await noTyping(page);

  await page.getByTestId("v2-stuck-button").click();
  await hears(heard, HOME_HELP[0]);
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.getByTestId("v2-today-cub")).toBeVisible();
  await page.getByTestId("v2-treasure-chest-button").click();
  await hears(heard, CHEST_OPEN);
  await page.getByTestId("v2-treasure-chest-close").click();
  await page.getByTestId("v2-challenge-flag").click();
  await hears(heard, "Want to play a star game?");
  await page.getByTestId("v2-challenge-not-now").click();
  await page.getByTestId("v2-break-button").click();
  await hears(heard, RESTING);
  await page.getByTestId("v2-rest-wake").click();

  await page.getByTestId("v2-area-math").click({ position: { x: 24, y: 200 } });
  await page.waitForURL(/\/v2\/child\/lesson\//);
  await expect(page.getByTestId("v2-lesson-goal")).toBeVisible();
  const id = new URL(page.url()).pathname.split("/").pop()!;
  const lesson = await (await page.request.get(`/api/adaptive/lessons/${id}`)).json();
  await hears(heard, (lesson.goal ?? lesson.objective).slice(0, 20));
  await noTyping(page);

  const mark = heard.length;
  await page.getByTestId("v2-ready-advance-button").click();
  await expect(page.getByTestId("v2-lesson-show")).toBeVisible();
  await expect.poll(() => heard.length - mark, { timeout: 20_000 }).toBeGreaterThan(0);
  const step: string | undefined = lesson.teachPhase?.workedExample?.steps?.[0]?.instruction;
  if (step) await hears(heard, step.slice(0, 20));

  await page.getByTestId("v2-ready-advance-button").click();
  const q = lesson.assessment.questions[0];
  await hears(heard, q.prompt);
  await noTyping(page);
  const options = questionOptions(q);
  const miss = page.getByTestId(`v2-assessment-option-${options.findIndex((o) => !optionAnswerMatches(o, q.correctAnswer, options))}`);
  await miss.click();
  if ((await miss.getAttribute("data-state")) === "armed") await miss.click();
  await expect(miss).toHaveAttribute("data-state", "missed");
  if (q.hint) await hears(heard, q.hint);

  await page.getByTestId("v2-stuck-button").click();
  await expect(page.getByTestId("v2-intervention-dismiss")).toBeVisible();
  await expect.poll(() => Object.values(INTERVENTIONS).some((l) => heard.includes(l)), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(EVIDENCE, "19-lesson-help.png") });
});

test("three days away changes nothing on the island, and a place up close", async ({ page }) => {
  const { child } = await seedFamily(db, { name: "Elijah" });
  await seedLessons(db, child.id, "MATH", 8);
  await seedLessons(db, child.id, "READING", 6, { skill: "Rhyming Words" });
  await seedLessons(db, child.id, "CHARACTER", 4, { skill: "Sharing" });
  await seedProgress(db, child.id, "MATH", ["FLUENT", "PROFICIENT", "DEVELOPING"]);
  await openIsland(page, child);
  await page.waitForTimeout(800);
  const box = (await page.getByTestId("v2-place-math").boundingBox())!;
  await page.screenshot({ path: path.join(EVIDENCE, "20-place-number-hills.png"), clip: { x: Math.max(0, box.x - 20), y: box.y - 20, width: box.width + 40, height: box.height + 50 } });
  const before = await (await page.request.get(`/api/world/${child.id}`)).json();

  await db.query("update lesson_instances set created_at = created_at - interval '3 days', completed_at = completed_at - interval '3 days', date = to_char(date::date - 3, 'YYYY-MM-DD') where child_id = $1", [child.id]);
  const after = await (await page.request.get(`/api/world/${child.id}`)).json();
  expect(before.treasures.earned.length).toBeGreaterThan(0);
  expect(after.places).toEqual(before.places);
  expect(after.treasures.earned).toEqual(before.treasures.earned);
});

test("Ashlee sees where Elijah is racing ahead", async ({ page }) => {
  const { parent, child } = await seedFamily(db, { name: "Elijah" });
  const items = [];
  for (let i = 0; i < 3; i++) {
    const lessonInstanceId = await seedLesson(db, child.id, { minutes: -90 - i });
    items.push({ id: `x${i}`, type: "CORE_LEARNING", subject: "MATH", description: "", estimatedMinutes: 5, status: "COMPLETED", order: i, lessonInstanceId, chosenByChild: true, startedBy: "child" });
  }
  await db.query("insert into daily_queues (child_id, date, items) values ($1, $2, $3::json)", [child.id, dayOf(), JSON.stringify(items)]);
  await seedLesson(db, child.id, { subject: "READING", skill: "Rhyming Words", daysAgo: 2, right: 0 });
  await seedLesson(db, child.id, { subject: "READING", skill: "Rhyming Words", daysAgo: 1, right: 1 });
  await loginParent(page, parent);
  await page.goto("/parent/dashboard");
  const card = page.getByTestId(`adaptation-card-${child.id}`);
  await expect(page.getByTestId(`play-racing-${child.id}-math`)).toContainText("Elijah is racing ahead in math: 3 extra activities.");
  await expect(page.getByTestId(`play-stuck-${child.id}`)).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(EVIDENCE, "21-parent-racing-and-stuck.png") });
});

test("Quiet Hill is there for a faith family with no devotional, spoken and tappable", async ({ page }) => {
  const { child } = await seedFamily(db, { name: "Elijah", faithMode: "FAITH_FORWARD" });
  await loginChild(page, child);
  const heard = await listen(page);
  await page.goto("/v2/child/today");
  await expect(page.getByTestId("v2-quiet-hill")).toBeVisible();
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(EVIDENCE, "22-island-quiet-hill.png") });
  const day = await (await page.request.get(`/api/world/${child.id}/quiet-hill`)).json();
  await page.getByTestId("v2-quiet-hill").click();
  const panel = page.getByTestId("v2-quiet-hill-panel");
  await expect(panel).toHaveAttribute("data-source", "built-in");
  await hears(heard, day.scriptureText);
  await hears(heard, day.activity.prompt);
  await noTyping(page);
  for (const [i, line] of (day.activity.taps as string[]).entries()) {
    const tap = page.getByTestId(`v2-quiet-hill-tap-${i}`);
    expect((await tap.boundingBox())!.width).toBeGreaterThanOrEqual(64);
    await tap.click();
    await hears(heard, line);
    if (i === 1) {
      await page.waitForTimeout(600);
      await page.screenshot({ path: path.join(EVIDENCE, "23-quiet-hill-verse.png") });
    }
  }
  await expect(page.getByTestId("v2-quiet-hill-activity")).toHaveAttribute("data-lit", "3");
  await hears(heard, day.prayerPrompt);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(EVIDENCE, "24-quiet-hill-phone.png") });
  const box = (await page.getByTestId("v2-quiet-hill-done").boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(844);
  await page.getByTestId("v2-quiet-hill-done").click();
  await expect(panel).toHaveCount(0);
  // Faith is not scored and earns nothing.
  expect((await (await page.request.get(`/api/world/${child.id}`)).json()).treasures.earned).toHaveLength(0);
});

test("a busy place stays roomy and opens all its signs in one panel", async ({ page }) => {
  const { child } = await seedFamily(db, { name: "Elijah", subjects: ["MATH", "READING"] });
  await loginChild(page, child);
  const queue = await (await page.request.get(`/api/daily-queue/${child.id}`)).json();
  const { rows } = await db.query("select id, name from skills where subject = 'MATH' and grade_level = 'K' order by name limit 5");
  const items = [
    ...rows.map((s, i) => ({ id: `m${i}`, type: i < 3 ? "CORE_LEARNING" : "SPIRAL_REVIEW", skillId: s.id, skillName: s.name, subject: "MATH", description: s.name, estimatedMinutes: 5, status: "PENDING", order: i })),
    ...queue.items.filter((i: any) => i.subject === "READING"),
  ];
  await db.query("update daily_queues set items = $1::json where id = $2", [JSON.stringify(items), queue.id]);
  for (const viewport of [{ width: 1024, height: 768 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/v2/child/today");
    const place = page.getByTestId("v2-place-math");
    await expect(place.locator("[data-item-id]")).toHaveCount(2);
    const speakers = await place.locator('[data-testid$="-speaker"]').all();
    for (const s of speakers) {
      const b = (await s.boundingBox())!;
      expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(63.5);
    }
    if (viewport.width === 1024) {
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(EVIDENCE, "25-busy-place.png") });
    }
    await page.getByTestId("v2-place-all-math").click();
    const panel = page.getByTestId("v2-place-all-panel");
    await expect(panel.locator("[data-item-id]")).toHaveCount(rows.length);
    if (viewport.width === 1024) {
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(EVIDENCE, "26-busy-place-all.png") });
    }
    if (viewport.width !== 390) {
      await page.getByTestId("v2-place-all-close").click();
      await expect(panel).toHaveCount(0);
    } else {
      await panel.locator("[data-item-id]").last().click();
      await page.waitForURL(/\/v2\/child\/lesson\//);
    }
  }
});
