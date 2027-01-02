import { test, expect, type Page } from "@playwright/test";
import { questionOptions, optionAnswerMatches } from "../../shared/answerMatch";
import { handsOnQuestionsFor } from "../../shared/handsOn";
import { openDb, seedFamily, seedLesson, loginParent, useDeviceVoice } from "./helpers";
import { solveHandsOn } from "./handsOnHelper";

async function withinWidth(page: Page, selectors: string[]) {
  const width = page.viewportSize()!.width;
  const sizes = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect(sizes.page, "page width at " + width).toBeLessThanOrEqual(width + 1);
  expect(sizes.body, "body width at " + width).toBeLessThanOrEqual(width + 1);
  for (const selector of selectors) {
    const elements = page.locator(selector);
    expect(await elements.count()).toBeGreaterThan(0);
    for (let i = 0; i < await elements.count(); i++) {
      const box = (await elements.nth(i).boundingBox())!;
      expect(box.x, selector + " left at " + width).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, selector + " right at " + width).toBeLessThanOrEqual(width + 0.5);
    }
  }
}

test("NL-14 G3: celebration and treasure reveal fit phone and desktop screens", async ({ page }) => {
  test.setTimeout(60_000);
  const db = await openDb();
  try {
    const { parent, child } = await seedFamily(db);
    const hands = handsOnQuestionsFor("MATH", 0, 3).find((x: any) => x.activity.kind === "basket")!;
    const choice = { questionId: "q1", prompt: "What is 1 + 1?", type: "choice", options: ["2", "3", "4"], correctAnswer: "2", hint: "Count one more." };
    const lesson = await seedLesson(db, child.id, { status: "READY", questions: [hands, choice] });
    await page.setViewportSize({ width: 390, height: 844 });
    await loginParent(page, parent);
    await useDeviceVoice(page);
    // Parent plays are not scored, so show the real ending screens with test treasure data.
    await page.route("**/api/adaptive/lessons/" + lesson + "/complete", async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      await route.fulfill({ response, json: { ...json, treasures: [{ id: "bridge", name: "Bridge", isSparkle: false }] } });
    });
    expect((await page.request.post("/api/parent/impersonate/" + child.id)).status()).toBe(200);
    await page.goto("/v2/child/lesson/" + lesson);
    await expect(page.getByTestId("v2-lesson-goal")).toBeVisible();
    await page.getByTestId("v2-ready-advance-button").click();
    await page.getByTestId("v2-ready-advance-button").click();
    for (const step of ["try", "check"]) {
      await expect(page.getByTestId("v2-lesson-player-cub")).toHaveAttribute("data-step", step);
      await expect(page.getByTestId("v2-hands-on")).toBeVisible();
      await withinWidth(page, ['[data-testid="hands-done"]']);
      await solveHandsOn(page, hands);
      await expect(page.getByTestId("v2-assessment-question")).toContainText(choice.prompt);
      const options = questionOptions(choice as any);
      const tile = page.getByTestId("v2-assessment-option-" + options.findIndex((o) => optionAnswerMatches(o, choice.correctAnswer, options)));
      await tile.click();
      if ((await tile.getAttribute("data-state")) === "armed") await tile.click();
    }
    await expect(page.getByTestId("v2-celebration")).toBeVisible();
    await withinWidth(page, ['[data-testid="v2-celebration"]', '[data-testid="v2-celebration"] > span']);
    await page.getByTestId("v2-celebration").click();
    const reveal = page.getByTestId("v2-treasure-reveal");
    await expect(reveal).toBeVisible();
    await page.waitForTimeout(1200);
    for (const width of [320, 360, 390, 1366]) {
      await page.setViewportSize({ width, height: width === 1366 ? 900 : 844 });
      await withinWidth(page, [
        '[data-testid="v2-treasure-reveal"]',
        '[data-testid^="v2-new-treasure-"]',
        '[data-testid="v2-treasure-reveal"] > p',
        '[data-testid="v2-treasure-actions"] svg',
        '[data-testid="v2-treasure-chest"]',
        '[data-testid="v2-ready-advance-button"]',
      ]);
      const button = page.getByTestId("v2-ready-advance-button");
      const box = (await button.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(64);
      expect(box.height).toBeGreaterThanOrEqual(64);
      expect(box.x).toBeGreaterThanOrEqual(12);
      expect(box.x + box.width).toBeLessThanOrEqual(width - 12);
      if (width === 390) {
        expect(box.y + box.height).toBeLessThanOrEqual(845);
        await page.screenshot({ path: "/workspace/neulearn/week1-evidence/batchB-phone-g3-treasure.png" });
      }
    }
    await page.getByTestId("v2-ready-advance-button").click();
    await expect(page).toHaveURL(/\/v2\/child\/today/);
  } finally {
    await db.end();
  }
});
