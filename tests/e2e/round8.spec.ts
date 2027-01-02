import { randomUUID } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import bcrypt from "bcrypt";
import { loginParent, openDb, openIsland, seedFamily, seedLesson, type Child, type Db } from "./helpers";

/**
 * Round 8 (kid-play-design.md): the older kid's island, the sibling button's own spot,
 * the light grown-up touch, and picture-first sibling answers for a pre-reader.
 */

let db: Db;
test.describe.configure({ timeout: 90_000 });
test.beforeAll(async () => {
  db = await openDb();
});
test.afterAll(() => db.end());

async function addSibling(parentId: string, name: string, grade: string): Promise<Child> {
  const username = "r8-" + randomUUID().slice(0, 8);
  const row = (await db.query("insert into children (parent_id, name, grade, username, pin_hash) values ($1, $2, $3, $4, $5) returning id", [
    parentId, name, grade, username, await bcrypt.hash("1234", 4),
  ])).rows[0];
  await db.query("insert into child_settings (child_id, faith_mode) values ($1, 'VALUES_ONLY')", [row.id]);
  return { id: row.id, name, username, pin: "1234" };
}

async function turnOn(page: Page, a: string, b: string) {
  const res = await page.request.patch("/api/parent/sibling-challenges/pair", { data: { childAId: a, childBId: b, enabled: true } });
  expect(res.status()).toBe(200);
}

/** Smallest side of every bounding box in a locator set, in px. */
async function smallestSide(page: Page, selector: string): Promise<number> {
  const boxes = await page.locator(selector).evaluateAll((els) => els.map((el) => el.getBoundingClientRect()));
  return Math.min(...boxes.map((b) => Math.min(b.width, b.height)));
}

/** Gap (px) between two rects: negative when they actually overlap. */
function rectGap(a: { x: number; y: number; width: number; height: number }, b: typeof a): number {
  const dx = Math.max(a.x, b.x) - Math.min(a.x + a.width, b.x + b.width);
  const dy = Math.max(a.y, b.y) - Math.min(a.y + a.height, b.y + b.height);
  if (dx < 0 && dy < 0) return -Math.min(-dx, -dy);
  if (dx < 0) return dy;
  if (dy < 0) return dx;
  return Math.sqrt(dx * dx + dy * dy);
}

test("grade 7 child (Micah) gets a real, non-empty island before any daily set (R8-5)", async ({ page }) => {
  const { child } = await seedFamily(db, { name: "Micah", grade: "7" });
  await openIsland(page, child);
  for (const subject of ["math", "reading", "character"]) {
    await expect(page.getByTestId(`v2-area-${subject}`)).toBeVisible();
  }
  const queue = await (await page.request.get(`/api/daily-queue/${child.id}`)).json();
  expect(queue.items.length).toBeGreaterThan(0);
});

test("an empty place shows an inviting open starter sign, and tapping it opens a real lesson (R8-5, R8-6)", async ({ page }) => {
  const { child } = await seedFamily(db, { name: "Micah", grade: "7" });
  await openIsland(page, child);
  const queue = await (await page.request.get(`/api/daily-queue/${child.id}`)).json();
  const characterItems = queue.items.filter((i: any) => i.subject === "CHARACTER");
  expect(characterItems.length, "seedSkills reaches CHARACTER up to grade 2, so the clamp should still queue one").toBeGreaterThan(0);
  const otherBefore = queue.items.filter((i: any) => i.subject !== "CHARACTER").map((i: any) => [i.id, i.status]);
  for (const item of characterItems) {
    expect((await page.request.patch(`/api/daily-queue/${queue.id}/items/${item.id}`, { data: { status: "COMPLETED" } })).status()).toBe(200);
  }

  await page.reload();
  const starter = page.getByTestId("v2-area-more-character");
  await expect(starter).toBeVisible();
  const box = (await starter.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(64);
  await expect(starter).toHaveAttribute("aria-label", "Find something new in Kindness Garden.");

  await starter.click();
  await page.waitForURL(/\/v2\/child\/lesson\//);
  await expect(page.getByTestId("v2-lesson-goal")).toBeVisible();
  const lessonId = new URL(page.url()).pathname.split("/").pop();
  const lesson = await (await page.request.get(`/api/adaptive/lessons/${lessonId}`)).json();
  expect(lesson.subject).toBe("CHARACTER");

  // Going further in Character leaves every other place's items untouched.
  const after = await (await page.request.get(`/api/daily-queue/${child.id}`)).json();
  const otherAfter = after.items.filter((i: any) => i.subject !== "CHARACTER").map((i: any) => [i.id, i.status]);
  expect(otherAfter).toEqual(otherBefore);
});

test("the light grown-up touch shows for grade 5 and up, and leaves a little one unchanged (R8-7)", async ({ page, browser }) => {
  const elijah = await seedFamily(db, { name: "Elijah", grade: "K" });
  const micahPage = await browser.newPage();
  const { child: micah } = await seedFamily(db, { name: "Micah", grade: "7" });

  await openIsland(page, elijah.child);
  await expect(page.getByTestId("v2-ari-line")).toBeVisible();
  await expect(page.getByTestId("v2-ari-line")).not.toContainText("Where do you want to start?");
  await expect(page.getByTestId("v2-explorer-detail")).toHaveCount(0);

  await openIsland(micahPage, micah);
  await expect(micahPage.getByTestId("v2-ari-line")).toContainText("Where do you want to start?");
  await expect(micahPage.getByTestId("v2-explorer-detail")).toBeVisible();
  await micahPage.close();
});

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  test(`the sibling button never crowds the flag, chest, Help or Rest at ${viewport.width}x${viewport.height} (R8-8)`, async ({ page, browser }) => {
    const { parent, child } = await seedFamily(db, { name: "Elijah" });
    const micah = await addSibling(parent.id, "Micah", "7");
    await seedLesson(db, child.id); // so the challenge flag is not hidden
    const parentPage = await browser.newPage();
    await loginParent(parentPage, parent);
    await turnOn(parentPage, child.id, micah.id);
    await parentPage.close();

    await page.setViewportSize(viewport);
    await openIsland(page, child);
    const sibling = page.getByTestId("v2-sibling-button");
    await expect(sibling).toBeVisible();
    const siblingBox = (await sibling.boundingBox())!;
    expect(Math.min(siblingBox.width, siblingBox.height)).toBeGreaterThanOrEqual(64);

    for (const other of ["v2-challenge-flag", "v2-treasure-chest-button", "v2-stuck-button", "v2-break-button"]) {
      const otherBox = await page.getByTestId(other).boundingBox();
      expect(otherBox, other).toBeTruthy();
      expect(rectGap(siblingBox, otherBox!), `sibling button vs ${other}`).toBeGreaterThanOrEqual(8);
    }
  });
}

test("sibling race answers are picture-first for a pre-reader: dots, countables, and pictures only when every option has one (R8-2, R8-3, R8-4)", async ({ page, browser }) => {
  const { parent, child } = await seedFamily(db, { name: "Elijah" }); // default reading stage: pre_reader
  const micah = await addSibling(parent.id, "Micah", "7");
  const parentPage = await browser.newPage();
  await loginParent(parentPage, parent);
  await turnOn(parentPage, child.id, micah.id);
  await parentPage.close();

  // A finished lesson whose questions are fully under our control. The server's
  // question pool is [practiced..., builtin...], and a pair's very first race counts
  // itself (already saved) before picking, so it starts 5 in -- 5 filler questions here
  // put our 3 real ones exactly at the race's first three slots.
  await seedLesson(db, child.id, {
    questions: [
      ...Array.from({ length: 5 }, (_, i) => ({
        questionId: `filler-${i}`, prompt: `Filler question ${i}.`, type: "choice" as const, options: ["yes", "no"], correctAnswer: "yes",
      })),
      { questionId: "sum", prompt: "What is 2 + 1?", type: "choice", options: ["3", "7"], correctAnswer: "3" },
      { questionId: "pic", prompt: "Which word rhymes with 'hop'?", type: "choice", options: ["mop", "fish", "bed"], correctAnswer: "mop" },
      { questionId: "mixed", prompt: "Which word goes with 'hat'?", type: "choice", options: ["hat", "igloo", "sun"], correctAnswer: "hat" },
    ],
  });

  await openIsland(page, child);
  await page.getByTestId("v2-sibling-button").click();
  await page.getByTestId("v2-sibling-race").click();
  const question = page.getByTestId("v2-sibling-question");
  await expect(question).toBeVisible();

  // Question 1: a small sum shows its countable objects, and number tiles show dots.
  await expect(question).toHaveAttribute("data-index", "0");
  await expect(page.getByTestId("v2-counting-objects")).toBeVisible();
  expect(await smallestSide(page, '[data-testid="v2-counting-objects"]')).toBeGreaterThanOrEqual(64);
  await expect(page.getByTestId("v2-assessment-option-0")).toHaveAttribute("data-presentation", "picture");
  await page.getByTestId("v2-assessment-option-0").click(); // "3", one tap

  // Question 2: every option has a drawing, so every tile is picture-first and one tap.
  await expect(question).toHaveAttribute("data-index", "1");
  for (let i = 0; i < 3; i++) {
    const tile = page.getByTestId(`v2-assessment-option-${i}`);
    await expect(tile).toHaveAttribute("data-presentation", "picture");
    const box = (await tile.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(64);
  }
  await page.getByTestId("v2-assessment-option-0").click(); // "mop", one tap

  // Question 3: "igloo" has no drawing, so no tile shows a picture -- consistent hear-then-pick.
  await expect(question).toHaveAttribute("data-index", "2");
  for (let i = 0; i < 3; i++) {
    await expect(page.getByTestId(`v2-assessment-option-${i}`)).toHaveAttribute("data-presentation", "default");
  }
});
