import { test, expect } from "@playwright/test";
import { loginParent, openDb, seedFamily, seedLesson } from "./helpers";

test("NL-14 G6: parent dashboard starts with a useful summary and no streak", async ({ page }) => {
  const db = await openDb();
  try {
    const { parent, child } = await seedFamily(db, { name: "Robin" });
    await seedLesson(db, child.id);
    await page.setViewportSize({ width: 390, height: 844 });
    await loginParent(page, parent);
    await page.goto("/parent/dashboard");

    const summary = page.getByTestId("parent-summary-" + child.id);
    await expect(summary).toBeVisible();
    await expect(page.getByTestId("summary-activity-" + child.id)).toContainText("Practiced Count to 10");
    const goalSummary = page.getByTestId("summary-goals-" + child.id);
    await expect(goalSummary).toContainText("Read little books: 0%");
    await goalSummary.getByRole("button", { name: /Show all/ }).click();
    await expect(goalSummary).toContainText("Count to 100: 0%");
    await expect(goalSummary).toContainText("Be kind and calm: 0%");
    await expect(page.getByTestId("summary-sessions-" + child.id)).toContainText("0 sessions this week");
    await expect(page.getByTestId("summary-help-" + child.id)).toContainText("Nothing to flag");
    const top = (await summary.boundingBox())!;
    expect(top.y).toBeLessThan(250);
    for (const other of ["widget-progress-overview", "skill-evidence-section", "adaptation-section"]) {
      const box = (await page.getByTestId(other).boundingBox())!;
      expect(top.y).toBeLessThan(box.y);
    }
    await expect(page.getByTestId("text-streak")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(/streak/i);
    await expect(page.getByTestId("text-points")).toBeHidden();
    await expect(page.getByTestId("text-points-Robin")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.screenshot({ path: "/workspace/neulearn/week1-evidence/batchB-phone-g6-dashboard.png" });

    await page.getByText("More details: saved points").click();
    await expect(page.getByTestId("text-points")).toBeVisible();

    await page.route("**/api/parent/children/" + child.id + "/play-summary", async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      await route.fulfill({ response, json: { ...json, stuck: { latestLessonId: "x", line: "Robin seems stuck on Count to 10. Try this: count real objects together." } } });
    });
    await page.reload();
    await expect(page.getByTestId("summary-help-" + child.id)).toContainText("Robin seems stuck on Count to 10");
    await expect(page.getByTestId("summary-help-" + child.id)).not.toContainText("Nothing to flag");
  } finally {
    await db.end();
  }
});
