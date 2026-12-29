import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { questionOptions, optionAnswerMatches } from "../../shared/answerMatch";
import { INTERVENTIONS, TAP_YOUR_PICTURE, HOME_HELP, CHEST_OPEN, RESTING } from "../../client/src/lib/childCopy";
import { dayOf, loginParent, openDb, openIsland, seedFamily, seedLesson, seedLessons, seedProgress, useDeviceVoice, type Db } from "./helpers";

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
