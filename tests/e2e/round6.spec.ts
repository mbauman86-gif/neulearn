import path from "node:path";
import fs from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import { handsOnQuestionsFor } from "../../shared/handsOn";
import { loginChild, loginParent, openDb, openIsland, seedFamily, seedLesson, type Db } from "./helpers";
import { solveHandsOn } from "./handsOnHelper";

const EVIDENCE = "/workspace/neulearn/play-activities-evidence";
let db: Db;
test.beforeAll(async () => {
  db = await openDb();
  await fs.mkdir(EVIDENCE, { recursive: true });
});
test.afterAll(async () => { await db.end(); });

const shot = (page: Page, name: string) => page.screenshot({ path: path.join(EVIDENCE, name + ".png") });

async function lessonWith(childId: string, subject: string, skill: string, hands: any[]) {
  const tiles = [{ questionId: "q1", prompt: subject === "MATH" ? "What is 1 + 1?" : "Which word rhymes with 'cat'?", type: "choice", options: subject === "MATH" ? ["2", "5", "7"] : ["hat", "dog", "sun"], correctAnswer: subject === "MATH" ? "2" : "hat" }];
  return seedLesson(db, childId, { status: "READY", subject, skill, questions: [...tiles, ...hands] });
}

async function openTry(page: Page, lessonId: string) {
  await page.goto("/v2/child/lesson/" + lessonId);
  await expect(page.getByTestId("v2-lesson-goal")).toBeVisible();
  await page.getByTestId("v2-ready-advance-button").click();
  await page.getByTestId("v2-ready-advance-button").click();
  // Answer the tile question first.
  await expect(page.getByTestId("v2-assessment-question")).toBeVisible();
  const right = page.locator('[data-testid^="v2-assessment-option-"]');
  const lesson = await (await page.request.get("/api/adaptive/lessons/" + lessonId)).json();
  const q = lesson.assessment.questions[0];
  const idx = q.options.findIndex((o: string) => o === String(q.correctAnswer));
  const tile = page.getByTestId("v2-assessment-option-" + idx);
  await tile.click();
  if ((await tile.getAttribute("data-state")) === "armed") await tile.click();
  await expect(page.getByTestId("v2-hands-on")).toBeVisible();
  void right;
}

async function dragMouse(page: Page, from: string, to: string, offset = { x: 0, y: 0 }) {
  const a = (await page.getByTestId(from).boundingBox())!;
  const b = (await page.getByTestId(to).boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + offset.x, b.y + b.height / 2 + offset.y, { steps: 12 });
  await page.mouse.up();
}

async function dragTouch(page: Page, from: string, to: string) {
  const a = (await page.getByTestId(from).boundingBox())!;
  const b = (await page.getByTestId(to).boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const start = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
  const end = { x: b.x + b.width / 2, y: b.y + 20 };
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
  for (let i = 1; i <= 10; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: start.x + ((end.x - start.x) * i) / 10, y: start.y + ((end.y - start.y) * i) / 10 }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

async function smallTargets(page: Page) {
  return page.locator('[data-testid^="hands-item-"], [data-testid^="hands-basket-"], [data-testid="hands-done"]').evaluateAll((els) =>
    els.filter((el) => el.getAttribute("data-testid") !== "hands-basket-count").filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.width < 64 || r.height < 64); }).map((el) => el.getAttribute("data-testid")),
  );
}

test("basket: mouse drag and finger drag both put apples in, a near miss still lands, and a wrong Done is kind", async ({ page }) => {
  const { child } = await seedFamily(db, { subjects: ["MATH"] });
  const [basket] = handsOnQuestionsFor("MATH", 0, 1);
  const lessonId = await lessonWith(child.id, "MATH", "Count to 10", [basket]);
  await page.setViewportSize({ width: 1024, height: 768 });
  await loginChild(page, child);
  await openTry(page, lessonId);
  await expect(page.getByTestId("v2-hands-on")).toHaveAttribute("data-kind", "basket");
  await page.waitForTimeout(800);
  await shot(page, "01-basket-start");
  expect(await smallTargets(page)).toEqual([]);

  // Wrong: press Done with nothing in. Kind retry, still on the same question.
  await page.getByTestId("hands-done").click();
  await expect(page.getByTestId("v2-hands-on")).toHaveAttribute("data-misses", "1");
  await shot(page, "02-basket-good-try");

  const target = (basket.activity as any).target as number;
  await dragMouse(page, "hands-item-b0", "hands-basket-basket");
  await expect(page.getByTestId("hands-basket-basket")).toHaveAttribute("data-count", "1");
  // Finger drag on a tablet.
  await dragTouch(page, "hands-item-b1", "hands-basket-basket");
  await expect(page.getByTestId("hands-basket-basket")).toHaveAttribute("data-count", "2");
  // A drop just outside the basket edge still lands in it.
  for (let i = 2; i < target; i++) await dragMouse(page, "hands-item-b" + i, "hands-basket-basket", { x: 0, y: -20 });
  await expect(page.getByTestId("hands-basket-basket")).toHaveAttribute("data-count", String(target));
  await shot(page, "03-basket-filled");
  await page.getByTestId("hands-done").click();
  await expect.poll(async () => (await db.query("select is_correct from lesson_attempts where lesson_instance_id = $1 and question_id = $2 order by timestamp", [lessonId, basket.questionId])).rows.map((r) => r.is_correct)).toEqual([false, true]);
});

test("sort and match can be finished by tapping, and fit a phone", async ({ page }) => {
  const { child } = await seedFamily(db, { subjects: ["READING", "MATH"] });
  const sort = handsOnQuestionsFor("READING", 0, 2)[1];
  const match = handsOnQuestionsFor("READING", 0, 1)[0];
  expect(sort.activity.kind).toBe("sort");
  const lessonId = await lessonWith(child.id, "READING", "Beginning Sounds", [sort, match]);
  await page.setViewportSize({ width: 390, height: 844 });
  await loginChild(page, child);
  await openTry(page, lessonId);
  await expect(page.getByTestId("v2-hands-on")).toHaveAttribute("data-kind", "sort");
  await page.waitForTimeout(800);
  expect(await smallTargets(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await shot(page, "04-sort-phone");
  await solveHandsOn(page, sort);
  await expect(page.getByTestId("v2-hands-on")).toHaveAttribute("data-kind", "match");
  await page.waitForTimeout(800);
  expect(await smallTargets(page)).toEqual([]);
  await shot(page, "05-match-phone");
  await solveHandsOn(page, match);
  const rows = (await db.query("select question_id, is_correct, shown_as from lesson_attempts where lesson_instance_id = $1 and shown_as = 'hands_on' order by timestamp", [lessonId])).rows;
  expect(rows.map((r) => r.is_correct)).toEqual([true, true]);
});

test("a parent viewing as the child sees the fresh set button when the day is done, and a fresh set sticks", async ({ page }) => {
  const { parent, child } = await seedFamily(db);
  await db.query("update daily_queue_items set status = 'COMPLETED'").catch(() => {});
  await loginParent(page, parent);
  await page.request.post("/api/parent/impersonate/" + child.id);
  const queue = await (await page.request.get("/api/daily-queue/" + child.id)).json();
  const items = queue.items.map((i: any) => ({ ...i, status: "COMPLETED" }));
  await db.query("update daily_queues set items = $1::json where id = $2", [JSON.stringify(items), queue.id]);
  await page.goto("/v2/child/today");
  const button = page.getByTestId("parent-fresh-queue");
  await expect(button).toBeVisible();
  await shot(page, "06-parent-fresh-set");
  await button.click();
  await expect.poll(async () => (await (await page.request.get("/api/daily-queue/" + child.id)).json()).id).not.toBe(queue.id);
  const fresh = await (await page.request.get("/api/daily-queue/" + child.id)).json();
  await page.reload();
  expect((await (await page.request.get("/api/daily-queue/" + child.id)).json()).id).toBe(fresh.id);
});

test("a surprise visitor comes by after real work, with no timer, and can be waved away", async ({ page }) => {
  const { child } = await seedFamily(db, { name: "Elijah" });
  await page.setViewportSize({ width: 1024, height: 768 });
  await openIsland(page, child);
  await page.evaluate((id) => {
    sessionStorage.setItem("neulearn.homecoming", JSON.stringify("MATH"));
    localStorage.setItem("neulearn.returns." + id, "0");
  }, child.id);
  await page.goto("/v2/child/today");
  const visitor = page.getByTestId("island-visitor");
  await expect(visitor).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1200);
  await expect(page.getByText(/timer|countdown|hurry/i)).toHaveCount(0);
  await shot(page, "07-surprise-visitor");
  await page.getByTestId("island-visitor-close").click();
  await expect(visitor).toHaveCount(0);
});
