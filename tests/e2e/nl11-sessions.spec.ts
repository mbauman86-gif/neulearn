import { test, expect } from "@playwright/test";

// NL-11 step 2: the parent dashboard shows each child's sessions, and play while a
// parent views as the child is not counted.
test("parent dashboard shows sessions per child, and parent-view play is not counted", async ({ page }) => {
  const suffix = Date.now() + "-" + Math.floor(Math.random() * 1e6);
  const email = "sessions-" + suffix + "@example.com";
  expect((await page.request.post("/api/auth/signup", { data: { email, password: "password123" } })).ok()).toBeTruthy();
  await page.request.post("/api/auth/login", { data: { email, password: "password123" } });

  const ids: Record<string, string> = {};
  for (const name of ["Robin", "Sage"]) {
    const res = await page.request.post("/api/children", {
      data: { name, grade: "1", username: name.toLowerCase() + "-" + suffix, pin: "1234", faithMode: "FAITH_FORWARD", learningStyle: "BALANCED" },
    });
    expect(res.ok(), "create child " + name).toBeTruthy();
    ids[name] = (await res.json()).id;
  }

  // Parent views as Robin and starts a lesson: not counted.
  expect((await page.request.post("/api/parent/impersonate/" + ids.Robin)).ok()).toBeTruthy();
  let queue = await (await page.request.get("/api/daily-queue/" + ids.Robin)).json();
  let item = queue.items.find((i: any) => i.skillId && i.subject);
  expect((await page.request.post("/api/daily-queue/" + queue.id + "/items/" + item.id + "/start-lesson")).ok()).toBeTruthy();

  // Robin logs in and plays: counted.
  await page.request.post("/api/auth/logout").catch(() => undefined);
  const robin = await page.request.post("/api/auth/child/login", { data: { username: "robin-" + suffix, pin: "1234" } });
  expect(robin.ok()).toBeTruthy();
  queue = await (await page.request.get("/api/daily-queue/" + ids.Robin)).json();
  item = queue.items.find((i: any) => i.skillId && i.subject);
  expect((await page.request.post("/api/daily-queue/" + queue.id + "/items/" + item.id + "/start-lesson")).ok()).toBeTruthy();

  await page.request.post("/api/auth/login", { data: { email, password: "password123" } });
  await page.goto("/parent/dashboard");
  const robinCard = page.getByTestId("card-kid-sessions-" + ids.Robin);
  const sageCard = page.getByTestId("card-kid-sessions-" + ids.Sage);
  await expect(robinCard).toBeVisible();
  await expect(sageCard).toBeVisible();
  await expect(page.getByTestId("text-sessions-this-week-" + ids.Robin)).toContainText("1");
  await expect(page.getByTestId("text-sessions-this-week-" + ids.Sage)).toContainText("0");
  await expect(robinCard).toContainText("Last 4 weeks");
  await expect(robinCard).not.toContainText(/streak/i);
});
