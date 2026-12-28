import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import pg from "pg";

/**
 * The parent "How NeuLearn is adapting" check (v1-plan.md acceptance 1 and 5,
 * round2-acceptance A5).
 *
 * A parent signs up, a child with real adaptation history (two logged, applied,
 * observable changes) is seeded straight into the same embedded Postgres the dev
 * server uses, and the parent dashboard shows the card in plain words. Undo removes
 * the latest line and reverts the dial in the database; Pin persists across a reload.
 *
 * The child's two changes are both observable by the honesty guard:
 *   - MODALITY audio (preferred_modality = audio)
 *   - SUPPORT level 1 (support_level = 1, the newest change, so Undo targets it)
 * so the guard shows both lines. After undoing SUPPORT the state reverts to 0 and
 * only the MODALITY line remains.
 *
 * Runs against the server tests/setup/e2eGlobalSetup.ts spins up; that setup runs
 * `drizzle-kit push --force`, which creates child_adaptation_state and path_changes
 * along with the rest of the schema, so no extra migration step is needed here.
 */

const FIXTURE_PATH = path.join(os.tmpdir(), "neulearn-e2e-fixture.json");
const SCREENSHOT_DIR = path.resolve(
  import.meta.dirname,
  "../../../../neulearn/phase0-evidence/adapting",
);

const SUPPORT_SUMMARY =
  "Because counting is tricky right now, we added a quick warm-up review and a simpler worked example before each counting question.";
const MODALITY_SUMMARY =
  "Journey replayed the read-aloud 5 times this week, so lessons now lean on spoken prompts and story framing with narration kept front and center.";
// A short fragment unique to the support line, used to assert it appears/disappears.
const SUPPORT_FRAGMENT = "warm-up review";

async function readDatabaseUrl(): Promise<string> {
  const raw = await fs.readFile(FIXTURE_PATH, "utf-8");
  return JSON.parse(raw).databaseUrl as string;
}

test("Ashlee adapting card: plain lines, Undo reverts, Pin persists", async ({ page }: { page: Page }) => {
  await fs.mkdir(SCREENSHOT_DIR, { recursive: true });
  const client = new pg.Client({ connectionString: await readDatabaseUrl() });
  await client.connect();

  const email = `adapt-parent-${Date.now()}@example.com`;
  const password = "adapt-parent-123";

  try {
    // --- 1. Sign up as a new parent via the UI ---
    await page.goto("/parent/login");
    await page.getByTestId("button-toggle-signup").click();
    await page.getByTestId("input-parent-email").fill(email);
    await page.getByTestId("input-parent-password").fill(password);
    await page.getByTestId("button-parent-submit").click();
    await page.waitForURL(/\/parent\/dashboard/);

    // --- 2. Seed a child + adaptation history under this parent, straight to the DB ---
    const { rows: userRows } = await client.query("select id from users where email = $1", [email]);
    const parentId = userRows[0].id as string;

    const username = `adapt-child-${Date.now()}`;
    const { rows: childRows } = await client.query(
      `insert into children (parent_id, name, grade, username, pin_hash)
       values ($1, 'Journey', 'K', $2, 'not-a-real-hash') returning id`,
      [parentId, username],
    );
    const childId = childRows[0].id as string;
    await client.query(`insert into child_settings (child_id) values ($1)`, [childId]);

    // Applied dials: audio lean + one level of extra support. Both observable.
    await client.query(
      `insert into child_adaptation_state (child_id, difficulty_nudge, support_level, preferred_modality, day_length, pinned)
       values ($1, 0, 1, 'audio', 'normal', false)`,
      [childId],
    );

    // Two logged changes. SUPPORT is newest (desc createdAt => the Undo target).
    await client.query(
      `insert into path_changes (child_id, created_at, kind, summary, signals, change, undone) values
       ($1, '2026-12-20T10:00:00Z', 'MODALITY', $2, $3::json, $4::json, false),
       ($1, '2026-12-21T10:00:00Z', 'SUPPORT',  $5, $6::json, $7::json, false)`,
      [
        childId,
        MODALITY_SUMMARY,
        JSON.stringify([{ source: "learning_signals", detail: "5 narration replays" }]),
        JSON.stringify({ field: "preferredModality", from: null, to: "audio" }),
        SUPPORT_SUMMARY,
        JSON.stringify([{ source: "lesson_attempts", detail: "counting first-try: 2 of 6 correct" }]),
        JSON.stringify({ field: "supportLevel", from: 0, to: 1 }),
      ],
    );

    // --- 3. Reload the dashboard so the new child + card render ---
    await page.goto("/parent/dashboard");
    const card = page.getByTestId(`adaptation-card-${childId}`);
    await expect(card).toBeVisible();

    // --- 4. The card shows two plain lines ---
    await expect(page.getByTestId(`adaptation-line-${childId}-0`)).toBeVisible();
    await expect(page.getByTestId(`adaptation-line-${childId}-1`)).toBeVisible();
    await expect(card).toContainText(SUPPORT_FRAGMENT);
    await expect(card).toContainText("spoken prompts");

    await card.screenshot({ path: path.join(SCREENSHOT_DIR, "parent-card-before-undo.png") });

    // --- 5. Undo the latest change (SUPPORT): its line disappears, the dial reverts ---
    await page.getByTestId(`adaptation-undo-${childId}`).click();
    await expect(card).not.toContainText(SUPPORT_FRAGMENT);
    // Only one line remains (the modality line).
    await expect(page.getByTestId(`adaptation-line-${childId}-1`)).toHaveCount(0);
    await expect(page.getByTestId(`adaptation-line-${childId}-0`)).toBeVisible();

    await card.screenshot({ path: path.join(SCREENSHOT_DIR, "parent-card-after-undo.png") });

    // State really reverted in the database.
    const { rows: stateAfterUndo } = await client.query(
      "select support_level from child_adaptation_state where child_id = $1",
      [childId],
    );
    expect(Number(stateAfterUndo[0].support_level)).toBe(0);

    // --- 6. Toggle Pin, reload, confirm it persisted ---
    await page.getByTestId(`adaptation-pin-${childId}`).click();
    await page.reload();
    await expect(page.getByTestId(`adaptation-pin-${childId}`)).toBeChecked();

    const { rows: pinRows } = await client.query(
      "select pinned from child_adaptation_state where child_id = $1",
      [childId],
    );
    expect(pinRows[0].pinned).toBe(true);

    await card.screenshot({ path: path.join(SCREENSHOT_DIR, "parent-card-pinned.png") });
  } finally {
    await client.end();
  }
});
