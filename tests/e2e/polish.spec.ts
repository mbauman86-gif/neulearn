import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { test, expect, type Page, type APIRequestContext } from "@playwright/test";

/**
 * Phase 0 polish checks (see /workspace/neulearn/phase0-evidence/polish/polish-acceptance.md).
 *
 *   POL-a: after a child logs in, NO "Welcome back!" toast covers the Today cards.
 *   POL-c: Today card titles are kid-facing names, never the internal curriculum
 *          jargon ("Emergent", "Phoneme", underscores, ...).
 *   POL-b: once a child has completed a lesson, the parent journey panel reflects real
 *          progress and never says "begins their first lesson".
 *
 * Child-side checks reuse the Elijah fixture seeded by tests/setup/e2eGlobalSetup.ts
 * (device roster + child + fresh queue + pre-warmed audio cache). The parent-side check
 * signs up its own fresh parent so it does not depend on fixture internals.
 */

const FIXTURE_PATH = path.join(os.tmpdir(), "neulearn-e2e-fixture.json");

// Screenshots land next to the acceptance doc as evidence. Playwright creates the dir.
const EVIDENCE_DIR = "/workspace/neulearn/phase0-evidence/polish";

interface Fixture {
  childId: string;
  username: string;
  pin: string;
  name: string;
}

// Internal curriculum jargon that must never appear on a kid-facing Today card.
const JARGON = [
  "Emergent",
  "Cardinality",
  "Phoneme",
  "Phonological",
  "Prosody",
  "Correspondence",
  "Comprehension Strategies",
  "Multisyllabic",
  "Affixes",
];

const CARD_SECTIONS = ["core", "review", "apply", "devotional"] as const;

async function readFixture(): Promise<Fixture> {
  return JSON.parse(await fs.readFile(FIXTURE_PATH, "utf-8"));
}

async function loginAsChild(page: Page, fixture: Fixture) {
  await page.addInitScript(
    ({ id, name, username }) => {
      window.localStorage.setItem(
        "neulearn.deviceRoster",
        JSON.stringify([{ id, name, username, avatarTraits: null }]),
      );
    },
    { id: fixture.childId, name: fixture.name, username: fixture.username },
  );

  await page.goto("/child/login");
  await page.getByTestId(`button-avatar-${fixture.childId}`).click();
  for (const digit of fixture.pin.split("")) {
    await page.getByTestId(`button-pin-digit-${digit}`).click();
  }
  await page.waitForURL(/\/v2\/child\/today/);
  await expect(page.getByTestId("v2-today-cub")).toBeVisible();
}

test("POL-a + POL-c: child login shows no welcome toast and kid-facing Today titles", async ({ page }) => {
  const fixture = await readFixture();
  await loginAsChild(page, fixture);

  // Let the login-success window pass; the old success toast would have appeared and
  // persisted onto Today here. Also covers the greeting-narration timeout.
  await page.waitForTimeout(800);

  // --- POL-a: no "Welcome back!" toast, and no toast element at all, on Today ---
  await expect(page.getByText("Welcome back!")).toHaveCount(0);
  // Radix toasts render with role="status" (foreground) or role="alert". None should be
  // visible on the Today screen.
  await expect(page.locator('[role="status"]:visible, [role="alert"]:visible')).toHaveCount(0);

  await page.screenshot({ path: path.join(EVIDENCE_DIR, "a-today-after-login.png"), fullPage: true });

  // --- POL-c: every visible Today card title is a kid name, free of jargon/underscores ---
  let sawCard = false;
  for (const section of CARD_SECTIONS) {
    const card = page.getByTestId(`v2-queue-card-${section}`);
    if ((await card.count()) === 0) continue;
    sawCard = true;
    const text = ((await card.first().textContent()) ?? "").trim();
    expect(text.length, `the ${section} card should have visible title text`).toBeGreaterThan(0);
    expect(text.includes("_"), `the ${section} card title leaks an underscore: "${text}"`).toBe(false);
    for (const word of JARGON) {
      expect(
        text.toLowerCase().includes(word.toLowerCase()),
        `the ${section} card title leaks jargon "${word}": "${text}"`,
      ).toBe(false);
    }
  }
  expect(sawCard, "expected at least one Today card to render").toBe(true);

  await page.screenshot({ path: path.join(EVIDENCE_DIR, "c-today-kid-names.png"), fullPage: true });
});

async function completeOneLessonAsParent(request: APIRequestContext, childId: string) {
  const queueRes = await request.get(`/api/daily-queue/${childId}`);
  expect(queueRes.status()).toBe(200);
  const queue = await queueRes.json();
  const item = queue.items.find((i: any) => i.skillId && i.subject);
  expect(item, "expected a core queue item with a skill").toBeTruthy();

  const startRes = await request.post(`/api/daily-queue/${queue.id}/items/${item.id}/start-lesson`);
  expect(startRes.status()).toBe(200);
  const { lessonInstanceId } = await startRes.json();
  expect(lessonInstanceId).toBeTruthy();

  const completeRes = await request.post(`/api/adaptive/lessons/${lessonInstanceId}/complete`, { data: {} });
  expect(completeRes.status()).toBe(200);
}

test("POL-b: parent journey panel reflects real progress, never 'begins their first lesson'", async ({ page }) => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const email = `polish-${suffix}@example.com`;
  const childName = "Journey";
  const username = `journey-${suffix}`;

  // --- Sign up and add a child (grade K) ---
  await page.goto("/parent/login");
  await page.getByTestId("button-toggle-signup").click();
  await page.getByTestId("input-parent-email").fill(email);
  await page.getByTestId("input-parent-password").fill("polish-password-123");
  await page.getByTestId("button-parent-submit").click();
  await page.waitForURL(/\/parent\/dashboard/);

  await page.getByTestId("button-add-child").click();
  await page.getByTestId("input-child-name").fill(childName);
  await page.getByTestId("select-grade").click();
  await page.getByRole("option", { name: "Kindergarten" }).click();
  await page.getByTestId("input-username").fill(username);
  await page.getByTestId("input-pin").fill("1234");
  await page.getByTestId("radio-faith-forward").click();
  await page.getByTestId("button-save-child").click();
  await expect(page.getByTestId(`button-view-as-child-${childName}`)).toBeVisible();

  const childrenRes = await page.request.get("/api/children");
  const children = await childrenRes.json();
  const child = children.find((c: any) => c.username === username);
  expect(child, "expected the new child in /api/children").toBeTruthy();
  const childId = child.id as string;

  // --- Complete one lesson for the child (template fallback, no live OpenAI) ---
  await completeOneLessonAsParent(page.request, childId);

  // --- Dashboard journey panel now reflects real progress ---
  await page.goto("/parent/dashboard");
  const activity = page.getByTestId(`journey-activity-${childId}`);
  await expect(activity).toBeVisible();

  const activityText = ((await activity.textContent()) ?? "").toLowerCase();
  expect(activityText, "journey panel should mention today's progress").toContain("today");
  expect(activityText, "journey panel should report finished activities").toContain("finished");

  // The stale legacy copy must be gone everywhere on the page.
  await expect(page.getByText("begins their first lesson")).toHaveCount(0);

  await page.screenshot({ path: path.join(EVIDENCE_DIR, "b-parent-journey.png"), fullPage: true });
});
