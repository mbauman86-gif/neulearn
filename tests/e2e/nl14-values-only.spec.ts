import { test, expect } from "@playwright/test";
import { openDb, seedFamily, seedLesson, loginParent, useDeviceVoice } from "./helpers";
import { FAITH_OPTIONS } from "../../shared/faithFilter";

for (const viewport of [{ width: 390, height: 844 }, { width: 1366, height: 900 }]) {
  test("NL-14 G4: Values Only hides faith and parent settings explain every option at " + viewport.width, async ({ page }) => {
    await page.setViewportSize(viewport);
    const db = await openDb();
    try {
      const { parent, child } = await seedFamily(db, { faithMode: "FAITH_FORWARD" });
      const lesson = await seedLesson(db, child.id, { status: "READY" });
      await db.query("update lesson_instances set faith_integration = $1::json where id = $2", [
        JSON.stringify({ scripture: "Proverbs 2:6", tieIn: "God gives wisdom.", optionalPrayer: "Dear God, thank you." }), lesson,
      ]);
      await loginParent(page, parent);
      await useDeviceVoice(page);
      await page.goto("/parent/dashboard");
      await page.getByTestId("button-edit-child-" + child.name).click();
      const descriptions = page.getByTestId("faith-option-descriptions");
      await expect(descriptions).toBeVisible();
      for (const o of FAITH_OPTIONS) await expect(descriptions).toContainText(o.description);

      expect((await page.request.post("/api/parent/impersonate/" + child.id)).status()).toBe(200);
      await page.goto("/v2/child/lesson/" + lesson);
      await expect(page.getByTestId("v2-lesson-player-cub")).toBeVisible();
      await expect(page.getByTestId("v2-faith-lens-button")).toBeVisible();

      await db.query("update child_settings set faith_mode = 'VALUES_ONLY' where child_id = $1", [child.id]);
      await page.reload();
      await expect(page.getByTestId("v2-lesson-player-cub")).toBeVisible();
      await expect(page.getByTestId("v2-faith-lens-button")).toHaveCount(0);
      await expect(page.locator("body")).not.toContainText(/Proverbs|God gives wisdom/);

      await page.goto("/v2/child/today");
      await expect(page.getByTestId("v2-today-cub")).toBeVisible();
      await expect(page.getByTestId("v2-faith-lens")).toHaveCount(0);
      await expect(page.getByTestId("v2-quiet-hill")).toHaveCount(0);
      await expect(page.getByTestId("v2-queue-card-devotional")).toHaveCount(0);
    } finally {
      await db.end();
    }
  });
}
