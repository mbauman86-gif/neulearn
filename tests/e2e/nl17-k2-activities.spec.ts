import { test, expect, type Page } from "@playwright/test";
import { newHandsOnQuestionsFor } from "../../shared/handsOn";
import { loginChild, openDb, seedFamily, seedLesson } from "./helpers";

async function speechSpy(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    w.__spoken = [];
    window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
      w.__spoken.push(u.text);
      setTimeout(() => u.onend?.(new Event("end") as SpeechSynthesisEvent), 10);
    };
    window.speechSynthesis.cancel = () => {};
  });
}
const spoken = (page: Page): Promise<string[]> => page.evaluate(() => (window as any).__spoken);

async function openQuestion(page: Page, lesson: string) {
  await page.goto("/v2/child/lesson/" + lesson);
  await expect(page.getByTestId("v2-lesson-goal")).toBeVisible();
  await page.getByTestId("v2-ready-advance-button").click();
  await page.getByTestId("v2-ready-advance-button").click();
  await expect(page.getByTestId("v2-hands-on")).toBeVisible();
}

async function minSide(page: Page, testId: string) {
  const box = await page.getByTestId(testId).boundingBox();
  return Math.min(box?.width ?? 0, box?.height ?? 0);
}

for (const vp of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  for (const kind of ["tens", "sound", "pattern"] as const) {
    test(`NL-17 ${kind} activity works for a pre-reader at ${vp.width}px`, async ({ page }) => {
      await page.setViewportSize(vp);
      const db = await openDb();
      try {
        const subject = kind === "tens" ? "MATH" : kind === "sound" ? "READING" : "CHARACTER";
        const { child } = await seedFamily(db, { subjects: [subject] });
        const pool = kind === "pattern" ? newHandsOnQuestionsFor("CHARACTER", 0, 1) : newHandsOnQuestionsFor(subject, 0, 1);
        const q = pool.find((x) => x.activity.kind === kind)!;
        expect(q).toBeTruthy();
        const lesson = await seedLesson(db, child.id, { status: "READY", subject, skill: kind === "tens" ? "Tens and Ones" : "Beginning Sounds", questions: [q] });
        await speechSpy(page);
        await loginChild(page, child);
        await openQuestion(page, lesson);
        await expect(page.getByTestId("v2-hands-on")).toHaveAttribute("data-kind", kind);

        // Spoken prompt and replay speaker.
        await expect.poll(() => spoken(page)).toContainEqual(expect.any(String));
        expect(await minSide(page, "v2-assessment-prompt-replay")).toBeGreaterThanOrEqual(64);

        if (kind === "tens") {
          expect(await minSide(page, "hands-ten-piece")).toBeGreaterThanOrEqual(64);
          expect(await minSide(page, "hands-one-piece")).toBeGreaterThanOrEqual(64);
          await expect.poll(() => spoken(page)).toContain("Done. When you are finished, tap the green check mark.");
          expect(await minSide(page, "hands-done-speaker")).toBeGreaterThanOrEqual(64);
          // A wrong Done is a kind retry.
          await page.getByTestId("hands-done").click();
          await expect(page.getByTestId("v2-hands-on")).toHaveAttribute("data-misses", "1");
          const a = q.activity as any;
          for (let i = 0; i < Math.floor(a.target / 10); i++) {
            await page.getByTestId("hands-ten-piece").click();
            await page.getByTestId("hands-tens-mats").click();
          }
          for (let i = 0; i < a.target % 10; i++) {
            await page.getByTestId("hands-one-piece").click();
            await page.getByTestId("hands-tens-mats").click();
          }
          await expect(page.getByTestId("hands-tens-total")).toHaveText(String(a.target));
          await page.getByTestId("hands-done").click();
        } else {
          const a = q.activity as any;
          for (const it of a.items) expect(await minSide(page, "hands-item-" + it.id)).toBeGreaterThanOrEqual(64);
          const wrong = a.items.find((it: any) => it.id !== a.answerId);
          await page.getByTestId("hands-item-" + wrong.id).click();
          await expect(page.getByTestId("v2-hands-on")).toHaveAttribute("data-misses", "1");
          await page.waitForTimeout(900);
          await page.getByTestId("hands-item-" + a.answerId).click();
        }
        await page.waitForTimeout(1500);
        const rows = (await db.query("select is_correct from lesson_attempts where lesson_instance_id=$1 order by timestamp", [lesson])).rows;
        expect(rows.length).toBeGreaterThanOrEqual(2);
        expect(rows[0].is_correct).toBe(false);
        expect(rows[rows.length - 1].is_correct).toBe(true);
      } finally {
        await db.end?.();
      }
    });
  }
}
