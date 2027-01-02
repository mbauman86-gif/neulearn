import { test, expect, type Page } from "@playwright/test";
import { openDb, seedFamily, seedLesson, openIsland, loginParent, useDeviceVoice, type Db } from "./helpers";

// Follow-up fix 3: on a phone the island's bottom toolbar must never hide island content.
// The scene reserves a band for the toolbar (and for the header, and for the parent preview
// bar when a parent views as the child) and scrolls, so every sign can be brought fully
// above the toolbar.

async function toolbarTop(page: Page): Promise<number> {
  const box = (await page.getByTestId("v2-island-toolbar").boundingBox())!;
  return box.y;
}

/** At every scroll position the island is clipped between its header and toolbar. */
async function signsClearToolbar(page: Page, label: string) {
  const scene = page.getByTestId("v2-island-scene");
  for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
    await scene.evaluate((el, f) => el.scrollTo({ top: (el.scrollHeight - el.clientHeight) * f, behavior: "auto" }), fraction);
    await page.waitForTimeout(150);
    const view = (await scene.boundingBox())!;
    const top = await toolbarTop(page);
    const header = (await page.getByTestId("v2-today-cub").locator("header").boundingBox())!;
    expect(view.y + view.height, label + " island bottom vs toolbar").toBeLessThanOrEqual(top + 0.5);
    expect(view.y, label + " island top vs header").toBeGreaterThanOrEqual(header.y + header.height - 0.5);
    expect(["auto", "hidden", "scroll"]).toContain(await scene.evaluate((el) => getComputedStyle(el).overflowY));
  }
  const signs = page.locator('[data-testid^="v2-area-more-"], [data-testid^="v2-queue-card-"]');
  const count = await signs.count();
  expect(count, label + " has signs").toBeGreaterThan(0);
  const top = await toolbarTop(page);
  for (let i = 0; i < count; i++) {
    const box = await signs.nth(i).boundingBox();
    if (!box) continue;
    expect(box.y + box.height, label + " sign " + i + " bottom vs toolbar top " + top).toBeLessThanOrEqual(top + 0.5);
  }
}

test("island signs are never hidden behind the bottom toolbar on a phone", async ({ page }) => {
  test.setTimeout(60_000);
  const db: Db = await openDb();
  try {
    const { child } = await seedFamily(db);
    await seedLesson(db, child.id, { subject: "MATH", skill: "Count to 10", status: "READY" });
    await seedLesson(db, child.id, { subject: "READING", skill: "Rhyming Words", status: "READY" });
    await page.setViewportSize({ width: 390, height: 844 });
    await openIsland(page, child);
    await expect(page.getByTestId("v2-island-toolbar")).toBeVisible();
    await signsClearToolbar(page, "child view");
  } finally {
    await db.end();
  }
});

test("when a parent views as the child, the island clears the preview bar and the toolbar", async ({ page }) => {
  test.setTimeout(60_000);
  const db: Db = await openDb();
  try {
    const { parent, child } = await seedFamily(db);
    await seedLesson(db, child.id, { subject: "MATH", skill: "Count to 10", status: "READY" });
    await seedLesson(db, child.id, { subject: "READING", skill: "Rhyming Words", status: "READY" });
    await page.setViewportSize({ width: 390, height: 844 });
    await loginParent(page, parent);
    await useDeviceVoice(page);
    expect((await page.request.post("/api/parent/impersonate/" + child.id)).status()).toBe(200);
    await page.goto("/v2/child/today");
    await expect(page.getByTestId("v2-today-cub")).toBeVisible();

    // The parent bar is visible and the island starts below it (never hidden behind it).
    const bar = (await page.getByTestId("parent-preview-bar").boundingBox())!;
    const island = (await page.getByTestId("v2-today-cub").boundingBox())!;
    expect(Math.abs(island.y - (bar.y + bar.height)), "island starts directly below parent bar").toBeLessThanOrEqual(1);

    await signsClearToolbar(page, "parent view");
  } finally {
    await db.end();
  }
});
