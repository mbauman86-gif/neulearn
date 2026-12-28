import { test, expect, type Page, type APIRequestContext } from "@playwright/test";

/**
 * The Ashlee parent check (Phase 0 acceptance: P0-5, P0-7, P0-9).
 *
 * A brand-new parent signs up, adds a child in a quick flow, and lands on a clean
 * dashboard: no Community nav item, no 403s firing in the background while community
 * is off. "View as child" takes her to the narrated v2 path (not legacy /child/home),
 * /parent/community shows a calm disabled notice (no setup wizard, no 403 calls), and
 * once the child has completed a lesson the dashboard reflects real progress -- not
 * the old hard-coded 0/0 and 0%.
 *
 * Runs against the same embedded-Postgres dev server tests/setup/e2eGlobalSetup.ts
 * spins up (community disabled, fake OpenAI key => template fallback, skills seeded).
 */

const uniqueSuffix = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

// Complete one lesson for the child via API, reusing the browser's parent session
// cookies (page.request shares the context cookie jar). Fake OpenAI key => the lesson
// is built by the deterministic template fallback, so this needs no live OpenAI call.
async function completeOneLessonAsParent(request: APIRequestContext, childId: string) {
  const queueRes = await request.get(`/api/daily-queue/${childId}`);
  expect(queueRes.status()).toBe(200);
  const queue = await queueRes.json();
  const item = queue.items.find((i: any) => i.skillId && i.subject);
  expect(item, "expected a core queue item with a skill").toBeTruthy();

  const startRes = await request.post(`/api/daily-queue/${queue.id}/items/${item.id}/start-lesson`);
  expect(startRes.status(), "start-lesson must not dead-tap").toBe(200);
  const { lessonInstanceId } = await startRes.json();
  expect(lessonInstanceId).toBeTruthy();

  const completeRes = await request.post(`/api/adaptive/lessons/${lessonInstanceId}/complete`, { data: {} });
  expect(completeRes.status()).toBe(200);
}

test("Ashlee parent path: signup, add child, clean dashboard, view-as-child, community off, real progress", async ({
  page,
}: {
  page: Page;
}) => {
  // Track any 403 on the gated community/social surfaces -- the whole point of P0-9 is
  // that a disabled community never fires these.
  const forbidden: string[] = [];
  page.on("response", (res) => {
    const url = res.url();
    if (
      res.status() === 403 &&
      (url.includes("/api/community/") || url.includes("/api/parent/social/") || url.includes("/api/social/"))
    ) {
      forbidden.push(url);
    }
  });

  const email = `ashlee-${uniqueSuffix()}@example.com`;
  const password = "ashlee-password-123";
  const childName = "Scout";
  const username = `scout-${uniqueSuffix()}`;

  // --- 1. Sign up as a new parent ---
  await page.goto("/parent/login");
  await page.getByTestId("button-toggle-signup").click();
  await page.getByTestId("input-parent-email").fill(email);
  await page.getByTestId("input-parent-password").fill(password);
  await page.getByTestId("button-parent-submit").click();
  await page.waitForURL(/\/parent\/dashboard/);

  // --- 2. Add a child (name, grade K, username, 4-digit PIN, faith mode) ---
  await page.getByTestId("button-add-child").click();
  await page.getByTestId("input-child-name").fill(childName);
  await page.getByTestId("select-grade").click();
  await page.getByRole("option", { name: "Kindergarten" }).click();
  await page.getByTestId("input-username").fill(username);
  await page.getByTestId("input-pin").fill("1234");
  await page.getByTestId("radio-faith-forward").click();
  await page.getByTestId("button-save-child").click();

  // Child card appears once the create succeeds.
  await expect(page.getByTestId(`button-view-as-child-${childName}`)).toBeVisible();

  // --- 3. Dashboard is clean: sidebar rendered, but NO Community nav item ---
  await expect(page.getByTestId("nav-home")).toBeVisible();
  await expect(page.getByTestId("nav-community")).toHaveCount(0);
  // BuddyApprovalSection renders nothing while community is off.
  await expect(page.getByTestId("buddy-approval-section")).toHaveCount(0);

  // Resolve the childId for the API-driven lesson completion below.
  const childrenRes = await page.request.get("/api/children");
  expect(childrenRes.status()).toBe(200);
  const children = await childrenRes.json();
  const child = children.find((c: any) => c.username === username);
  expect(child, "expected the newly created child in /api/children").toBeTruthy();
  const childId = child.id as string;

  // --- 4. "View as child" goes to the narrated v2 path, NOT legacy /child/home ---
  await page.getByTestId(`button-view-as-child-${childName}`).click();
  await page.waitForURL(/\/v2\/child\/today/);
  expect(page.url()).not.toContain("/child/home");
  await expect(page.getByTestId("v2-today-cub")).toBeVisible();

  // Exit "view as child" back to the parent view before checking parent surfaces --
  // while impersonating, /api/auth/me returns the child, so parent routes would bounce
  // to login. This mirrors the real "stop viewing as child" control.
  const stopRes = await page.request.post("/api/parent/impersonation/stop");
  expect(stopRes.status()).toBe(200);

  // --- 5. /parent/community shows the clean disabled notice (no wizard, no 403s) ---
  await page.goto("/parent/community");
  await expect(page.getByTestId("text-community-disabled")).toBeVisible();
  await expect(page.getByText("Community is turned off")).toBeVisible();
  // The 4-step setup wizard inputs must NOT be present.
  await expect(page.getByTestId("input-first-name")).toHaveCount(0);

  // --- 6. After the child completes a lesson, the dashboard shows real progress ---
  await completeOneLessonAsParent(page.request, childId);

  await page.goto("/parent/dashboard");
  await expect(page.getByTestId("widget-progress-overview")).toBeVisible();

  // Progress Overview: todayCompleted/todayTotal must be real, not 0/0.
  const todayProgress = (await page.getByTestId("text-today-progress").textContent())?.trim() ?? "";
  expect(todayProgress, "Progress Overview should not be 0/0").not.toBe("0/0");
  const completedCount = Number(todayProgress.split("/")[0]);
  expect(completedCount, "at least one completed queue item should count").toBeGreaterThan(0);

  // ChildCard: completion percent must be real, not the hard-coded 0%.
  const childCompletion = (await page.getByTestId(`text-completion-${childName}`).textContent())?.trim() ?? "";
  expect(childCompletion, "ChildCard completion should not be hard-coded 0%").not.toBe("0% complete");
  const pct = Number(childCompletion.replace(/[^0-9]/g, ""));
  expect(pct, "ChildCard completion percent should be > 0").toBeGreaterThan(0);

  // --- No gated community/social route ever 403'd during this whole flow ---
  expect(forbidden, `unexpected 403s on gated routes: ${forbidden.join(", ")}`).toHaveLength(0);
});
