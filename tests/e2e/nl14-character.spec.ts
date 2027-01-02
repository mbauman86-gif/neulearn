import { test, expect } from "@playwright/test";
import { loginChild, openDb, seedFamily, seedLesson } from "./helpers";

test("NL-14 G7: pre-reader character answers have icons and explain two taps once", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const db = await openDb();
  try {
    const { child } = await seedFamily(db, { subjects: ["CHARACTER"], readingStage: "pre_reader" });
    const questions = [
      { questionId: "c1", prompt: "Your friend drops their crayons. What is the kind thing to do?", type: "choice", options: ["Help pick them up", "Walk away", "Laugh at them"], correctAnswer: "Help pick them up" },
      { questionId: "c2", prompt: "Your friend feels sad. What is kind?", type: "choice", options: ["Sit with them", "Run away", "Laugh"], correctAnswer: "Sit with them" },
    ];
    const lesson = await seedLesson(db, child.id, { status: "READY", subject: "CHARACTER", skill: "Sharing with Others", questions });
    await page.addInitScript(() => {
      const w = window as any;
      w.__spoken = [];
      window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
        w.__spoken.push(u.text);
        setTimeout(() => u.onend?.(new Event("end") as SpeechSynthesisEvent), 10);
      };
      window.speechSynthesis.cancel = () => {};
    });
    await loginChild(page, child);
    await page.goto("/v2/child/lesson/" + lesson);
    await expect(page.getByTestId("v2-lesson-goal")).toBeVisible();
    await page.getByTestId("v2-ready-advance-button").click();
    await page.getByTestId("v2-ready-advance-button").click();
    const hint = "Look at the pictures. Tap once to hear, tap again to choose.";
    const spoken = (): Promise<string[]> => page.evaluate(() => (window as any).__spoken);
    await expect(page.getByTestId("character-tap-hint")).toBeVisible();
    await expect(page.getByTestId("character-answer-icon")).toHaveCount(3);
    const icons = await page.getByTestId("character-answer-icon").evaluateAll((els) => els.map((e) => e.getAttribute("data-icon")));
    expect(new Set(icons).size).toBe(3);
    await expect.poll(spoken).toContain(hint);
    await expect.poll(spoken).toContain("Laugh at them");

    const first = page.getByTestId("v2-assessment-option-0");
    await page.evaluate(() => { (window as any).__spoken = []; });
    await first.click();
    await expect(first).toHaveAttribute("data-state", "armed");
    await expect.poll(spoken).toContain("Help pick them up");
    expect((await db.query("select id from lesson_attempts where lesson_instance_id=$1", [lesson])).rows).toHaveLength(0);
    await first.click();
    await expect(page.getByText("Your friend feels sad. What is kind?", { exact: true })).toBeVisible();
    await expect(page.getByTestId("character-answer-icon")).toHaveCount(3);
    await expect(page.getByTestId("character-tap-hint")).toHaveCount(0);
    await expect.poll(spoken).toContain("Your friend feels sad. What is kind?");
    expect((await spoken()).filter((s) => s === hint)).toHaveLength(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  } finally {
    await db.end();
  }
});

test("NL-14 G7: fluent readers keep the usual character answer tiles", async ({ page }) => {
  const db = await openDb();
  try {
    const { child } = await seedFamily(db, { grade: "3", readingStage: "fluent_for_grade" });
    const lesson = await seedLesson(db, child.id, { status: "READY", subject: "CHARACTER", skill: "Sharing with Others", questions: [
      { questionId: "c1", prompt: "What is kind?", type: "choice", options: ["Help pick them up", "Walk away"], correctAnswer: "Help pick them up" },
    ] });
    await loginChild(page, child);
    await page.goto("/v2/child/lesson/" + lesson);
    await expect(page.getByTestId("v2-lesson-goal")).toBeVisible();
    await page.getByTestId("v2-ready-advance-button").click();
    await page.getByTestId("v2-ready-advance-button").click();
    await expect(page.getByTestId("v2-assessment-question")).toBeVisible();
    await expect(page.getByTestId("character-answer-icon")).toHaveCount(0);
  } finally {
    await db.end();
  }
});
