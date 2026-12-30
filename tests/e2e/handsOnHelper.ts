import type { Page } from "@playwright/test";

/** Finish the hands-on question on screen by tapping: tap an item, then tap its basket. */
export async function solveHandsOn(page: Page, q: any) {
  const a = q.activity;
  const tap = async (item: string, basket: string) => {
    await page.getByTestId("hands-item-" + item).click();
    await page.getByTestId("hands-basket-" + basket).click();
  };
  if (a.kind === "basket") {
    for (let i = 0; i < a.target; i++) await tap("b" + i, "basket");
    await page.getByTestId("hands-done").click();
  } else if (a.kind === "sort") {
    for (const it of a.items) await tap(it.id, it.group);
    await page.getByTestId("hands-done").click();
  } else {
    await tap(a.answerId, "basket");
  }
  await page.waitForTimeout(1500);
}

/** Answer whatever question is on screen, tile or hands-on. */
export async function answerCurrent(page: Page, q: any, tile: () => Promise<void>) {
  if (q.activity) await solveHandsOn(page, q);
  else await tile();
}
