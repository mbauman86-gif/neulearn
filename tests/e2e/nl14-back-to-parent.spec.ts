import { test, expect } from "@playwright/test";
import { loginChild, loginParent, openDb, seedFamily, seedLesson, useDeviceVoice } from "./helpers";

for (const viewport of [{ width: 390, height: 844 }, { width: 1366, height: 900 }]) {
  test("NL-14 G13: parent returns from island and lesson through the interface at " + viewport.width, async ({ page }) => {
    await page.setViewportSize(viewport);
    const db = await openDb();
    try {
      const { parent, child } = await seedFamily(db);
      const lesson = await seedLesson(db, child.id, { status: "READY", subject: "CHARACTER", skill: "Sharing with Others", questions: [
        { questionId: "c1", prompt: "What is kind?", type: "choice", options: ["Help pick them up", "Walk away", "Laugh at them", "Take a crayon"], correctAnswer: "Help pick them up" },
      ] });
      await loginParent(page, parent);
      await useDeviceVoice(page);

      for (const from of ["island", "lesson"] as const) {
        await page.goto("/parent/dashboard");
        await page.getByTestId("button-view-as-child-" + child.name).click();
        await expect(page.getByTestId("v2-today-cub")).toBeVisible();
        if (from === "lesson") {
          await page.goto("/v2/child/lesson/" + lesson);
          await expect(page.getByTestId("v2-lesson-goal")).toBeVisible();
          await page.getByTestId("v2-ready-advance-button").click();
          await page.getByTestId("v2-ready-advance-button").click();
          await expect(page.getByTestId("v2-assessment-question")).toBeVisible();
        }
        const back = page.getByRole("button", { name: "Back to parent", exact: true });
        await expect(back).toBeVisible();
        const box = (await back.boundingBox())!;
        const bar = (await page.getByTestId("parent-preview-bar").boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(48);
        expect(box.width).toBeGreaterThanOrEqual(160);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
        const screen = (await page.getByTestId(from === "island" ? "v2-today-cub" : "v2-lesson-player-cub").boundingBox())!;
        expect(screen.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
        if (from === "island") expect(screen.y + screen.height).toBeLessThanOrEqual(viewport.height + 1);
        if (viewport.width === 390) {
          await page.screenshot({ path: "/workspace/neulearn/week1-evidence/batchA-phone-parent-" + from + ".png" });
        }
        await back.click();
        await expect(page).toHaveURL(/\/parent\/dashboard$/);
        await expect(page.getByTestId("button-view-as-child-" + child.name)).toBeVisible();
        await expect(page.getByTestId("back-to-parent")).toHaveCount(0);
        expect((await (await page.request.get("/api/auth/me")).json()).role).toBe("PARENT");
      }
    } finally {
      await db.end();
    }
  });
}

test("NL-14 G13: a child signed in directly does not see the parent return control", async ({ page }) => {
  const db = await openDb();
  try {
    const { child } = await seedFamily(db);
    await loginChild(page, child);
    await page.goto("/v2/child/today");
    await expect(page.getByTestId("v2-today-cub")).toBeVisible();
    await expect(page.getByTestId("back-to-parent")).toHaveCount(0);
  } finally {
    await db.end();
  }
});
