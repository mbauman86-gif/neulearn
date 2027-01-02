import { test, expect } from "@playwright/test";
import { loginParent, openDb, seedFamily, seedState } from "./helpers";

test("NL-14 G9: dashboard explains Pin, Undo and how to make a fresh set", async ({ page }) => {
  const db = await openDb();
  try {
    const { parent, child } = await seedFamily(db, { name: "Robin" });
    await page.setViewportSize({ width: 390, height: 844 });
    await loginParent(page, parent);
    await page.goto("/parent/dashboard");
    const pinHelp = page.getByTestId("adaptation-pin-help-" + child.id);
    const undoHelp = page.getByTestId("adaptation-undo-help-" + child.id);
    await expect(pinHelp).toBeVisible();
    await expect(pinHelp).toContainText("keep this setup and stop automatic changes");
    await expect(undoHelp).toContainText("there are no changes to undo");
    const fresh = page.getByTestId("adaptation-fresh-help-" + child.id);
    await expect(fresh).toBeVisible();
    await expect(fresh).toContainText("View as Child");
    await expect(fresh).toContainText("Make a fresh set for today");

    await seedState(db, child.id, { support_level: 1 });
    const summary = "We added extra support while Robin practices counting.";
    await db.query(
      "insert into path_changes (child_id, kind, summary, signals, change, undone) values ($1, 'SUPPORT', $2, '[]'::json, $3::json, false)",
      [child.id, summary, JSON.stringify({ field: "supportLevel", from: 0, to: 1 })],
    );
    await page.reload();
    await expect(undoHelp).toBeVisible();
    await expect(undoHelp).toContainText(summary);
    const pin = page.getByTestId("adaptation-pin-" + child.id);
    expect((await pin.locator("xpath=..").boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.getByTestId("adaptation-card-" + child.id).screenshot({ path: "/workspace/neulearn/week1-evidence/batchB-phone-g9-adaptation.png" });
    await pin.click();
    await expect(pin).toBeChecked();
    await page.getByTestId("adaptation-undo-" + child.id).click();
    await expect(undoHelp).toContainText("there are no changes to undo");
    const state = (await db.query("select support_level, pinned from child_adaptation_state where child_id=$1", [child.id])).rows[0];
    expect(state).toMatchObject({ support_level: 0, pinned: true });
  } finally {
    await db.end();
  }
});
