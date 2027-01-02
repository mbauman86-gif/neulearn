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

// Review 2, E and G: the sibling button never covers a sign or its speaker, for both
// kids, at phone, tablet and desktop sizes, including the big glowing look.
async function threeSignsInCharacter(childId: string) {
  const q = (await db.query("select id, items from daily_queues where child_id = $1", [childId])).rows[0];
  const items = q.items as any[];
  const base = items.find((i) => i.subject === "CHARACTER") ?? items[0];
  const extra = [1, 2].map((n) => ({ ...base, id: `extra-${n}-${childId.slice(0, 4)}`, subject: "CHARACTER", status: "PENDING", lessonInstanceId: undefined }));
  await db.query("update daily_queues set items = $1::json where id = $2", [JSON.stringify([...items, ...extra]), q.id]);
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1024, height: 768 }, { width: 1280, height: 800 }]) {
  for (const who of ["Elijah", "Micah"] as const) {
    for (const level of ["low", "high"] as const) {
      test(`the sibling button never covers a sign or speaker: ${who}, ${level === "high" ? "big-glowing" : "normal"}, ${viewport.width}x${viewport.height} (R8-4, R8-8)`, async ({ page, browser }) => {
        const { parent, child } = await seedFamily(db, { name: "Elijah", faithMode: "FAITH_FORWARD", subjects: ["READING", "MATH", "CHARACTER", "SCIENCE"] });
        const micah = await addSibling(parent.id, "Micah", "7");
        await db.query("update child_settings set subjects_enabled = $1::json, faith_mode = 'FAITH_FORWARD' where child_id = $2", [JSON.stringify(["READING", "MATH", "CHARACTER", "SCIENCE"]), micah.id]);
        const parentPage = await browser.newPage();
        await loginParent(parentPage, parent);
        await turnOn(parentPage, child.id, micah.id);
        await parentPage.close();
        const target = who === "Elijah" ? child : micah;
        if (level === "high") {
          await db.query(
            "insert into child_adaptation_state (child_id, competition_level) values ($1, 'high') on conflict (child_id) do update set competition_level = 'high'",
            [target.id],
          );
        }
        await page.setViewportSize(viewport);
        await openIsland(page, target);
        await page.waitForTimeout(800);
        await threeSignsInCharacter(target.id);
        await page.reload();
        await expect(page.getByTestId("v2-today-cub")).toBeVisible();
        await page.waitForTimeout(1200);
        const sibling = page.getByTestId("v2-sibling-button");
        await expect(sibling).toBeVisible();
        if (level === "high") await expect(sibling).toHaveAttribute("data-look", "big-glowing");

        const steps = viewport.width < 600 ? [0, 0.25, 0.5, 0.75, 1] : [0];
        for (const s of steps) {
          if (viewport.width < 600) {
            await page.getByTestId("v2-island-scene").evaluate((el, f) => el.scrollTo({ top: el.scrollHeight * f }), s);
            await page.waitForTimeout(400);
          }
          const sb = (await sibling.boundingBox())!;
          const others = await page
            .locator('[data-testid^="v2-queue-card-"], [data-testid^="v2-area-more-"], [data-testid$="-starter"], [data-testid="v2-quiet-hill"], [data-testid="v2-challenge-flag"], [data-testid="v2-treasure-chest-button"], [data-testid="v2-stuck-button"], [data-testid="v2-break-button"]')
            .evaluateAll((els) => els.map((el) => {
              const r = el.getBoundingClientRect().toJSON();
              // Only the visible part of the scrolling phone island can be covered.
              const scene = el.closest('[data-testid="v2-island-scene"]');
              if (scene && scene.getAttribute("data-shape") === "phone") {
                const clip = scene.getBoundingClientRect();
                const top = Math.max(r.top, clip.top);
                const bottom = Math.min(r.bottom, clip.bottom);
                r.y = top;
                r.top = top;
                r.bottom = Math.max(top, bottom);
                r.height = Math.max(0, bottom - top);
              }
              return { id: el.getAttribute("data-testid"), r };
            }));
          if (viewport.width < 600) {
            const clip = (await page.getByTestId("v2-island-scene").boundingBox())!;
            expect(rectGap(sb, clip), "phone sibling button stays outside the island").toBeGreaterThanOrEqual(0);
            const neighbors = await page.getByTestId("v2-today-cub").locator("header button").evaluateAll((els) =>
              els.map((el) => ({ id: el.getAttribute("data-testid"), r: el.getBoundingClientRect().toJSON() })));
            for (const n of neighbors) expect(rectGap(sb, n.r), "sibling vs header " + n.id).toBeGreaterThanOrEqual(0);
          }
          for (const o of others) {
            if (o.r.width === 0 || o.r.height === 0) continue;
            expect(rectGap(sb, o.r), `scroll ${s}: sibling vs ${o.id}`).toBeGreaterThanOrEqual(0);
          }
        }
      });
    }
  }
}

test("an older child with the default reading stage gets normal answer tiles, and the race has a speaker (review 2, G)", async ({ page, browser }) => {
  const { parent, child } = await seedFamily(db, { name: "Elijah" });
  const micah = await addSibling(parent.id, "Micah", "7"); // default reading stage: pre_reader
  const parentPage = await browser.newPage();
  await loginParent(parentPage, parent);
  await turnOn(parentPage, child.id, micah.id);
  await parentPage.close();

  await openIsland(page, micah);
  await page.getByTestId("v2-sibling-button").click();
  await page.getByTestId("v2-sibling-race").click();
  const question = page.getByTestId("v2-sibling-question");
  await expect(question).toBeVisible();
  const speaker = page.getByRole("button", { name: "Hear the question again" });
  await expect(speaker).toBeVisible();
  const sbox = (await speaker.boundingBox())!;
  expect(Math.min(sbox.width, sbox.height)).toBeGreaterThanOrEqual(64);
  const tiles = page.locator('[data-testid^="v2-assessment-option-"]:not([data-testid$="-speaker"])');
  expect(await tiles.count()).toBeGreaterThan(1);
  for (let i = 0; i < (await tiles.count()); i++) {
    await expect(tiles.nth(i)).toHaveAttribute("data-presentation", "default");
  }
  await expect(page.getByTestId("v2-counting-objects")).toHaveCount(0);
  const prompt = await question.innerText();
  expect(prompt).not.toMatch(/2 \+ 2|start with/);
});

test("the pre-reader race question has a speaker button to hear it again (R8-3, review 2 G)", async ({ page, browser }) => {
  const { parent, child } = await seedFamily(db, { name: "Elijah" });
  const micah = await addSibling(parent.id, "Micah", "7");
  const parentPage = await browser.newPage();
  await loginParent(parentPage, parent);
  await turnOn(parentPage, child.id, micah.id);
  await parentPage.close();
  await openIsland(page, child);
  await page.getByTestId("v2-sibling-button").click();
  await page.getByTestId("v2-sibling-race").click();
  await expect(page.getByTestId("v2-sibling-question")).toBeVisible();
  const speaker = page.getByRole("button", { name: "Hear the question again" });
  await expect(speaker).toBeVisible();
  const sbox = (await speaker.boundingBox())!;
  expect(Math.min(sbox.width, sbox.height)).toBeGreaterThanOrEqual(64);
});
