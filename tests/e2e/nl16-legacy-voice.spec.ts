import { test, expect, type Page } from "@playwright/test";
import { openDb, seedFamily, seedLesson, loginChild } from "./helpers";

async function recordSpeech(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    w.__spoken = [];
    w.__utterance = null;
    class Utterance {
      text: string;
      rate = 1;
      onend: null | (() => void) = null;
      onerror: null | ((e: any) => void) = null;
      onboundary: null | ((e: any) => void) = null;
      constructor(text: string) { this.text = text; }
    }
    let speaking = false;
    const synth = {
      get speaking() { return speaking; },
      speak(u: Utterance) {
        w.__spoken.push({ text: u.text, rate: u.rate });
        w.__utterance = u;
        speaking = true;
      },
      cancel() { speaking = false; },
      getVoices() { return []; },
      addEventListener() {},
      removeEventListener() {},
    };
    Object.defineProperty(window, "SpeechSynthesisUtterance", { configurable: true, value: Utterance });
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: synth });
  });
}

const spoken = (page: Page): Promise<{ text: string; rate: number }[]> => page.evaluate(() => (window as any).__spoken);

test("NL-16 older lesson screens use browser voice when AI voice is off", async ({ page }) => {
  test.setTimeout(60_000);
  page.setDefaultTimeout(10_000);
  const db = await openDb();
  try {
    const { child } = await seedFamily(db, { faithMode: "VALUES_ONLY" });
    const lesson = await seedLesson(db, child.id, { status: "READY" });
    const teach = {
      conceptExplanation: "Count three red apples on the table.",
      workedExample: { problem: "Look at two blue birds.", steps: [], answer: "There are two blue birds." },
    };
    await db.query("update lesson_instances set teach_phase = $1::json where id = $2", [JSON.stringify(teach), lesson]);
    await recordSpeech(page);
    await loginChild(page, child);

    const direct = await page.request.post("/api/adaptive/lessons/" + lesson + "/audio", { data: { stepType: "worked_example" } });
    expect(direct.status()).toBe(200);
    const body = await direct.json();
    expect(body.fallback).toBe("browser");
    expect(body.text).toContain("Look at two blue birds.");

    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto("/child/lesson/" + lesson);
    await expect(page.getByText(teach.conceptExplanation).first()).toBeVisible();
    await page.evaluate(() => { (window as any).__spoken = []; });

    // ReadAloudSection: timestamped lesson audio.
    await page.getByTestId("button-read-play").first().click();
    await expect.poll(async () => (await spoken(page)).map((s) => s.text)).toEqual([teach.conceptExplanation]);
    expect((await spoken(page))[0].rate).toBe(0.85);
    await page.getByTestId("button-read-stop").click();
    await expect(page.getByTestId("button-read-replay")).toBeVisible();

    // Replay speaks the same passage again, and the end of speech restores the button.
    await page.getByTestId("button-read-replay").click();
    await expect.poll(async () => (await spoken(page)).length).toBe(2);
    await page.evaluate(() => { (window as any).__utterance.onend(); });
    await expect(page.getByTestId("button-read-replay")).toBeVisible();

    // AdaptiveLessonReadAloudButton: the whole script comes from the lesson audio endpoint.
    await page.getByTestId("button-next-step").click();
    await expect(page.getByText(teach.workedExample.problem).first()).toBeVisible();
    await page.getByTestId("button-read-aloud").first().click();
    await expect.poll(async () => (await spoken(page)).length).toBe(3);
    expect((await spoken(page))[2].text).toContain(teach.workedExample.problem);
    await page.getByTestId("button-read-stop").click();
    await expect(page.getByTestId("button-read-replay")).toBeVisible();
    await page.getByTestId("button-read-replay").click();
    await expect.poll(async () => (await spoken(page)).length).toBe(4);
    await page.getByTestId("button-read-stop").click();

    // LionTeacher: its response is spoken by the same browser voice.
    await page.route("**/api/ai-teacher/message", (route) => route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ sessionId: "nl16", assistantMessage: { id: "m1", content: "Birds like to sit in trees." } }),
    }));
    await page.getByPlaceholder("Talk to me...").fill("Where do birds sit?");
    await page.getByRole("button", { name: "→" }).click();
    await expect.poll(async () => (await spoken(page)).map((s) => s.text)).toContain("Birds like to sit in trees.");
    await page.getByTestId("button-lion-audio-toggle").click();
    await expect.poll(() => page.evaluate(() => window.speechSynthesis.speaking)).toBe(false);
  } finally {
    await db.end();
  }
});

test("NL-16 older lesson browser voice respects denied audio and handles service failures", async ({ page }) => {
  test.setTimeout(60_000);
  page.setDefaultTimeout(10_000);
  const db = await openDb();
  try {
    const { child } = await seedFamily(db, { faithMode: "VALUES_ONLY" });
    const lesson = await seedLesson(db, child.id, { status: "READY" });
    const text = "Count four green leaves in the garden.";
    await db.query("update lesson_instances set teach_phase = $1::json where id = $2", [JSON.stringify({ conceptExplanation: text }), lesson]);
    await recordSpeech(page);
    await loginChild(page, child);
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto("/child/lesson/" + lesson);
    await expect(page.getByText(text).first()).toBeVisible();

    const other = await seedFamily(db);
    const otherLesson = await seedLesson(db, other.child.id, { status: "READY" });
    const denied = await page.request.post("/api/adaptive/lessons/" + otherLesson + "/audio", { data: { stepType: "full" } });
    expect(denied.status()).toBe(403);
    expect(await denied.json()).toEqual({ error: "Access denied" });

    const url = "**/api/adaptive/lessons/" + lesson + "/audio-with-timestamps";
    await page.route(url, (route) => route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "This audio is not available." }) }));
    await page.evaluate(() => { (window as any).__spoken = []; });
    await page.getByTestId("button-read-play").first().click();
    await expect(page.getByText("Couldn't load the audio. Please try again!")).toBeVisible();
    expect(await spoken(page)).toEqual([]);

    await page.unroute(url);
    await page.route(url, (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Audio is temporarily unavailable." }) }));
    await page.getByTestId("button-read-play").first().click();
    await expect.poll(async () => (await spoken(page)).map((s) => s.text)).toEqual([text]);

    // Moving to the next step stops the older screen's browser narration.
    await page.getByTestId("button-next-step").first().click();
    await expect.poll(() => page.evaluate(() => window.speechSynthesis.speaking)).toBe(false);
  } finally {
    await db.end();
  }
});
