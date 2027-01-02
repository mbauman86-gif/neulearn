import { test, expect } from "@playwright/test";
import { handsOnQuestionsFor } from "../../shared/handsOn";
import { loginChild, openDb, seedFamily, seedLesson } from "./helpers";

for (const kind of ["basket", "sort"] as const) {
  test("NL-14 G10: " + kind + " Done button is labeled and can be read aloud", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const db = await openDb();
    try {
      const subject = kind === "basket" ? "MATH" : "READING";
      const { child } = await seedFamily(db, { subjects: [subject] });
      const q = handsOnQuestionsFor(subject, 0, 3).find((x: any) => x.activity.kind === kind)!;
      expect(q).toBeTruthy();
      const lesson = await seedLesson(db, child.id, { status: "READY", subject, skill: kind === "basket" ? "Count to 10" : "Beginning Sounds", questions: [q] });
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
      const done = page.getByTestId("hands-done");
      await expect(done).toHaveAccessibleName("Done. Check my answer");
      const label = "Done. When you are finished, tap the green check mark.";
      const spoken = (): Promise<string[]> => page.evaluate(() => (window as any).__spoken);
      await expect.poll(spoken).toContain(label);
      await page.evaluate(() => { (window as any).__spoken = []; });
      await page.getByRole("button", { name: "Hear what the Done button does" }).click();
      await expect.poll(spoken).toContain(label);
      await expect(page.getByTestId("v2-hands-on")).toHaveAttribute("data-misses", "0");
      expect((await db.query("select id from lesson_attempts where lesson_instance_id=$1", [lesson])).rows).toHaveLength(0);
      await done.click();
      await expect(page.getByTestId("v2-hands-on")).toHaveAttribute("data-misses", "1");
    } finally {
      await db.end();
    }
  });
}
