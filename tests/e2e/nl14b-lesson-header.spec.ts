import { test, expect } from "@playwright/test";
import { openDb, seedFamily, seedLesson, loginChild } from "./helpers";

test("NL-14 G2: narrow lesson headers keep every progress stop clear of the Bible button", async ({ page }) => {
  const db = await openDb();
  try {
    const { child } = await seedFamily(db, { faithMode: "FULL_DISCIPLESHIP" });
    const lesson = await seedLesson(db, child.id, { status: "READY" });
    await db.query("update lesson_instances set faith_integration = $1::json where id = $2", [
      JSON.stringify({ scripture: "Proverbs 2:6", tieIn: "God gives wisdom." }), lesson,
    ]);
    await page.setViewportSize({ width: 390, height: 844 });
    await loginChild(page, child);
    await page.goto("/v2/child/lesson/" + lesson);
    await expect(page.getByTestId("v2-faith-lens-button")).toBeVisible();

    for (const stage of ["goal", "show", "try"]) {
      await expect(page.getByTestId("v2-lesson-player-cub")).toHaveAttribute("data-step", stage);
      for (const width of [320, 360, 390, 1366]) {
        await page.setViewportSize({ width, height: width === 1366 ? 900 : 844 });
        const stops = page.locator('[data-testid^="v2-progress-segment-"]');
        await expect(stops).toHaveCount(5);
        const boxes = [];
        for (let i = 0; i < 5; i++) boxes.push((await stops.nth(i).boundingBox())!);
        const bible = (await page.getByTestId("v2-faith-lens-button").boundingBox())!;
        boxes.push(bible);
        for (const [i, a] of boxes.entries()) {
          expect(a.width).toBeGreaterThanOrEqual(63.5);
          expect(a.height).toBeGreaterThanOrEqual(63.5);
          expect(a.x).toBeGreaterThanOrEqual(-0.5);
          expect(a.x + a.width).toBeLessThanOrEqual(width + 0.5);
          for (const b of boxes.slice(i + 1)) {
            const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
            const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
            expect(overlapX > 0.5 && overlapY > 0.5, stage + " header overlap at " + width).toBe(false);
          }
        }
        if (width === 390 && stage === "show") {
          await page.waitForTimeout(700);
          await page.screenshot({ path: "/workspace/neulearn/week1-evidence/batchB-phone-g2-header.png" });
        }
      }
      await page.setViewportSize({ width: 390, height: 844 });
      if (stage !== "try") await page.getByTestId("v2-ready-advance-button").click();
    }
    await page.getByTestId("v2-faith-lens-button").click();
    await expect(page.getByTestId("v2-faith-lens-panel")).toBeVisible();
  } finally {
    await db.end();
  }
});
