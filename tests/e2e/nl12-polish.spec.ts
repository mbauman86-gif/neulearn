import { test, expect } from "@playwright/test";
import { openDb, seedFamily, seedLesson, loginChild } from "./helpers";

test.use({ viewport: { width: 390, height: 844 } });

test("NL-12: phone parent login notice stays in the header and can be dismissed", async ({ page }) => {
  const db = await openDb();
  let parent;
  try {
    ({ parent } = await seedFamily(db));
  } finally {
    await db.end();
  }
  async function login() {
    await page.goto("/parent/login");
    await page.locator('input[type="email"]').fill(parent!.email);
    await page.locator('input[type="password"]').fill(parent!.password);
    await page.getByTestId("button-parent-submit").click();
    await page.waitForURL("**/parent/dashboard");
  }
  await login();
  const notice = page.getByTestId("parent-login-notice");
  await expect(notice).toBeVisible();
  await expect(page.locator("header").getByTestId("parent-login-notice")).toHaveCount(1);
  const n = (await notice.boundingBox())!;
  const main = (await page.locator("main").boundingBox())!;
  expect(n.y + n.height).toBeLessThanOrEqual(main.y + 1);
  expect(n.x + n.width).toBeLessThanOrEqual(390);
  await notice.getByRole("button", { name: "Dismiss notification" }).click();
  await expect(notice).toHaveCount(0);
  await expect(page.getByText("Welcome back!")).toHaveCount(0);

  await page.context().clearCookies();
  await login();
  await expect(notice).toBeVisible();
  await expect(notice).toHaveCount(0, { timeout: 6000 });
});

for (const grade of ["K", "3", "5", "7"]) {
  test("NL-12: grade " + grade + " lesson intro shows the right visual", async ({ page }) => {
    const db = await openDb();
    let child, lesson: string;
    try {
      ({ child } = await seedFamily(db, grade === "K" ? { grade } : { grade, readingStage: "early_reader" }));
      lesson = await seedLesson(db, child.id, {
        subject: "MATH",
        skill: grade === "7" ? "Two-Step Equations and Inequalities" : "Addition within 5",
        status: "READY",
      });
    } finally {
      await db.end();
    }
    await loginChild(page, child);
    await page.goto("/v2/child/lesson/" + lesson);
    const goal = page.getByTestId("v2-lesson-goal");
    await expect(goal).toBeVisible();
    const visual = page.getByTestId("v2-older-lesson-visual");
    if (grade === "5" || grade === "7") {
      await expect(visual).toBeVisible();
      await expect(visual).toHaveAttribute("data-visual", "equation");
      const box = (await visual.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    } else {
      await expect(visual).toHaveCount(0);
      await expect(goal.locator(".rounded-full.bg-kp-cream")).toHaveCount(1);
    }
    await page.waitForTimeout(800);
  });
}
