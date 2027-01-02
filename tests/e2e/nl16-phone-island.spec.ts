import path from "node:path";
import fs from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import { openDb, seedFamily, loginChild, loginParent, useDeviceVoice } from "./helpers";

const SIZES = [
  { width: 390, height: 844 },
  { width: 375, height: 667 },
  { width: 412, height: 915 },
];
const SUBJECTS = ["READING", "MATH", "CHARACTER", "SCIENCE"];
const EVIDENCE = process.env.ISLAND_EVIDENCE_DIR;

async function expectWholeIsland(page: Page, label: string, parentView: boolean) {
  await expect(page.getByTestId("v2-island-scene")).toHaveAttribute("data-shape", "phone");
  for (const subject of SUBJECTS) await expect(page.getByTestId("v2-place-" + subject.toLowerCase())).toBeVisible();
  await expect(page.locator('[data-testid="v2-quiet-hill"], [data-testid="v2-queue-card-devotional"]')).toBeVisible();

  await expect.poll(async () => page.evaluate(({ parentView }) => {
    const problems: string[] = [];
    const root = document.querySelector<HTMLElement>('[data-testid="v2-today-cub"]')!;
    const scene = root.querySelector<HTMLElement>('[data-testid="v2-island-scene"]')!;
    const header = root.querySelector<HTMLElement>(":scope > header")!.getBoundingClientRect();
    const footer = root.querySelector<HTMLElement>(":scope > footer")!.getBoundingClientRect();
    const view = scene.getBoundingClientRect();
    const top = header.bottom;
    const bottom = footer.top;

    if (Math.abs(view.top - top) > 1) problems.push("gap or overlap at header: " + (view.top - top));
    if (Math.abs(view.bottom - bottom) > 1) problems.push("gap or overlap at toolbar: " + (bottom - view.bottom));
    if (scene.scrollTop !== 0 || scene.scrollHeight > scene.clientHeight + 1) problems.push("island needs scrolling");
    if (scene.scrollWidth > scene.clientWidth + 1) problems.push("island scrolls sideways");
    if (parentView) {
      const bar = document.querySelector<HTMLElement>('[data-testid="parent-preview-bar"]')?.getBoundingClientRect();
      if (!bar || Math.abs(bar.height - 72) > 1) problems.push("parent bar missing or wrong height");
      else if (Math.abs(root.getBoundingClientRect().top - bar.bottom) > 1) problems.push("island does not start below parent bar");
    }

    const controls = Array.from(scene.querySelectorAll<HTMLElement>("button"));
    const rects = controls.map((el) => ({ el, id: el.dataset.testid ?? el.getAttribute("aria-label") ?? "button", r: el.getBoundingClientRect() }));
    if (!controls.some((el) => el.dataset.testid?.endsWith("-speaker"))) problems.push("no speakers");
    for (const { el, id, r } of rects) {
      if (r.top < top - 0.5 || r.top < view.top - 0.5) problems.push(id + " above visible island");
      if (r.bottom > bottom + 0.5 || r.bottom > view.bottom + 0.5) problems.push(id + " below visible island");
      if (r.left < Math.max(0, view.left) - 0.5 || r.right > Math.min(window.innerWidth, view.right) + 0.5) problems.push(id + " outside screen sides");
      if (r.width < 63.5 || r.height < 63.5) problems.push(id + " smaller than 64px: " + r.width + "x" + r.height);
      // The background of a place naturally sits behind the picture signs in that place.
      // Check its name label; for every other control check the center.
      const label = /^v2-area-[a-z]+$/.test(id) ? el.querySelector("span") : null;
      const target = label ? label.getBoundingClientRect() : r;
      const hit = document.elementFromPoint(target.left + target.width / 2, target.top + target.height / 2);
      if (!hit || !(hit === el || el.contains(hit))) problems.push(id + " is covered by " + (hit?.getAttribute("data-testid") ?? hit?.tagName ?? "nothing"));
    }

    const small = rects.filter(({ id }) => !/^v2-area-[a-z]+$/.test(id));
    small.forEach((a, i) => small.slice(i + 1).forEach((b) => {
      const overlapW = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const overlapH = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (overlapW > 1 && overlapH > 1) problems.push(a.id + " overlaps " + b.id);
    }));
    const ari = scene.querySelector<HTMLElement>('[data-testid="v2-island-ari"]')!.getBoundingClientRect();
    if (ari.top < top - 0.5 || ari.bottom > bottom + 0.5 || ari.left < -0.5 || ari.right > window.innerWidth + 0.5) problems.push("Ari is outside visible island");
    return problems;
  }, { parentView }), { message: label, timeout: 8000 }).toEqual([]);
}

for (const view of ["child", "parent"] as const) {
  for (const size of SIZES) {
    test("NL-16 whole island fits at " + size.width + "x" + size.height + " in " + view + " view", async ({ page }) => {
      test.setTimeout(90_000);
      const db = await openDb();
      try {
        const { parent, child } = await seedFamily(db, {
          name: "Elijah", faithMode: "FAITH_FORWARD", subjects: SUBJECTS, readingStage: "pre_reader",
        });
        if (view === "parent") {
          await loginParent(page, parent);
          await useDeviceVoice(page);
          expect((await page.request.post("/api/parent/impersonate/" + child.id)).status()).toBe(200);
        } else {
          await loginChild(page, child);
        }
        await page.setViewportSize(size);
        const queue = await (await page.request.get("/api/daily-queue/" + child.id)).json();

        const setQueue = async (counts: number[]) => {
          const items: any[] = [];
          for (let i = 0; i < SUBJECTS.length; i++) {
            const subject = SUBJECTS[i];
            const { rows } = await db.query("select id, name from skills where subject = $1 order by name limit 5", [subject]);
            for (let j = 0; j < counts[i]; j++) {
              const skill = rows[j % Math.max(1, rows.length)];
              items.push({
                id: "nl16-" + subject + "-" + j, type: "CORE_LEARNING",
                skillId: skill?.id ?? null, skillName: skill?.name ?? subject, subject,
                description: skill?.name ?? subject, estimatedMinutes: 5, status: "PENDING", order: items.length,
              });
            }
          }
          items.push(...queue.items.filter((i: any) => i.type === "DEVOTIONAL").map((i: any) => ({ ...i, order: items.length })));
          await db.query("update daily_queues set items = $1::json where id = $2", [JSON.stringify(items), queue.id]);
          await page.goto("/v2/child/today");
        };

        // The live island has one reading choice, two character choices and a starter.
        await setQueue([1, 0, 2, 0]);
        const label = view + " " + size.width + "x" + size.height;
        await expectWholeIsland(page, label, view === "parent");
        if (EVIDENCE) {
          await fs.mkdir(EVIDENCE, { recursive: true });
          await page.waitForTimeout(500);
          await page.screenshot({ path: path.join(EVIDENCE, "local-" + view + "-" + size.width + ".png") });
        }

        // Three choices in one place and a busy place whose remaining choices open in a panel.
        await setQueue([3, 5, 1, 1]);
        await expectWholeIsland(page, label + " busy", view === "parent");
        await page.getByTestId("v2-place-all-math").click();
        await expect(page.getByTestId("v2-place-all-panel").locator("[data-item-id]")).toHaveCount(5);
        await page.getByTestId("v2-place-all-close").click();

        // Every place is busy, including the smallest parent view.
        await setQueue([5, 5, 5, 5]);
        await expectWholeIsland(page, label + " every place busy", view === "parent");
        if (EVIDENCE && view === "parent" && size.width === 375) {
          await page.screenshot({ path: path.join(EVIDENCE, "local-parent-375-busy.png") });
        }
        for (const subject of SUBJECTS) {
          const more = page.getByTestId("v2-place-all-" + subject.toLowerCase());
          if (await more.count()) {
            await more.click();
            await expect(page.getByTestId("v2-place-all-panel").locator("[data-item-id]")).toHaveCount(5);
            await page.getByTestId("v2-place-all-close").click();
          }
        }

        // Every place can still be a starter after the day's choices are finished.
        await setQueue([0, 0, 0, 0]);
        await expectWholeIsland(page, label + " starters", view === "parent");
      } finally {
        await db.end();
      }
    });
  }
}

test("NL-16 small phone Values Only island shows every place and no faith controls", async ({ page }) => {
  const db = await openDb();
  try {
    const { child } = await seedFamily(db, { faithMode: "VALUES_ONLY", subjects: SUBJECTS, readingStage: "pre_reader" });
    await loginChild(page, child);
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/v2/child/today");
    for (const subject of SUBJECTS) await expect(page.getByTestId("v2-area-" + subject.toLowerCase())).toBeVisible();
    await expect(page.getByTestId("v2-quiet-hill")).toHaveCount(0);
    await expect(page.getByTestId("v2-queue-card-devotional")).toHaveCount(0);
    await expect(page.getByTestId("v2-faith-lens")).toHaveCount(0);
    const scene = page.getByTestId("v2-island-scene");
    await expect.poll(() => scene.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    const footer = (await page.getByTestId("v2-island-toolbar").boundingBox())!;
    for (const button of await scene.locator("button").all()) {
      const b = (await button.boundingBox())!;
      expect(b.y + b.height).toBeLessThanOrEqual(footer.y + 0.5);
      expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(63.5);
    }
  } finally {
    await db.end();
  }
});
