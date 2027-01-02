import { test, expect } from "@playwright/test";
import { loginParent, openDb, seedFamily, seedLesson } from "./helpers";

test("NL-14: parent resumes from Lessons page and skips on the parent side; view as child changes nothing", async ({ page }) => {
  const db = await openDb();
  try {
    const { parent, child } = await seedFamily(db);
    const lesson = await seedLesson(db, child.id, { status: "SKIPPED" });
    const lessonStatus = async () => (await db.query("select status from lesson_instances where id=$1", [lesson])).rows[0].status;
    const skip = () => page.request.post("/api/adaptive/lessons/" + lesson + "/skip", { data: { reason: "too_hard" } });
    await loginParent(page, parent);

    await page.goto("/parent/lessons");
    await page.getByTestId("tab-skipped").click();
    await page.getByTestId("button-resume-" + lesson).first().click();
    await expect.poll(lessonStatus).toBe("READY");

    // The Lessons page has no skip button; this is the parent-side skip request.
    const skipped = await skip();
    expect(skipped.status()).toBe(200);
    expect((await skipped.json()).parentPreview).toBeUndefined();
    expect(await lessonStatus()).toBe("SKIPPED");

    expect((await page.request.post("/api/parent/impersonate/" + child.id, { data: {} })).status()).toBe(200);
    const previewResume = await page.request.post("/api/adaptive/lessons/" + lesson + "/resume", { data: {} });
    expect(await previewResume.json()).toMatchObject({ parentPreview: true });
    expect(await lessonStatus()).toBe("SKIPPED");

    await db.query("update lesson_instances set status='READY' where id=$1", [lesson]);
    const previewSkip = await skip();
    expect(await previewSkip.json()).toMatchObject({ parentPreview: true });
    expect(await lessonStatus()).toBe("READY");

    const progress = await db.query("select count(*)::int as n from lesson_attempts where child_id=$1 and answered_by='child'", [child.id]);
    expect(progress.rows[0].n).toBe(0);
  } finally {
    await db.end();
  }
});
