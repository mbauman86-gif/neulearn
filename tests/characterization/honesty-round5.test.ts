import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import { users, children, childSettings, lessonInstances, lessonAttempts, pathChanges, devotionals } from "../../shared/schema";
import { adaptationEngine, honestModalitySummary, pictureLeanSummary } from "../../server/adaptationEngine";
import { publicDomainStoredScripture, quietHillForToday, withPublicDomainScripture } from "../../server/devotionalService";
import { storage } from "../../server/storage";
import { QUIET_HILL_VERSES, quietHillVerseFor } from "../../shared/quietHill";

let app: any;
const id = () => Math.random().toString(36).slice(2);
const today = () => new Date().toISOString().slice(0, 10);
const OLD = "Elijah answers fastest and most accurately with tap-and-picture questions, so lessons now lean that way.";

async function family(faithMode = "FAITH_FORWARD") {
  const parent = request.agent(app);
  const email = `h5-${id()}@example.com`;
  await parent.post("/api/auth/signup").send({ email, password: "password123" });
  const [user] = await db.select().from(users).where(eq(users.email, email));
  const [child] = await db.insert(children).values({ parentId: user.id, name: "Elijah", grade: "K", username: `h5-${id()}`, pinHash: "x" }).returning();
  await db.insert(childSettings).values({ childId: child.id, faithMode });
  return { parent, childId: child.id };
}

beforeAll(async () => { app = await getTestApp(); });

describe("honesty: the picture-lean line on the parent card", () => {
  it("says the first-try count that was measured and never claims speed", async () => {
    const f = await family();
    const [inst] = await db.insert(lessonInstances).values({
      childId: f.childId, difficultyUsed: "medium", modeUsed: "hands_on", subject: "MATH", title: "Practice",
      objective: "Count to 10", targetSkillName: "Count to 10", steps: [], status: "COMPLETED", date: today(), completedAt: new Date(),
    } as any).returning();
    await db.insert(lessonAttempts).values(Array.from({ length: 10 }, (_, i) => ({
      lessonInstanceId: inst.id, childId: f.childId, questionId: `q${i}`, childAnswer: "2", correctAnswer: "2", isCorrect: i < 9, attemptNumber: 1,
    })));
    await adaptationEngine.recomputeAdaptation(f.childId);
    const change = (await storage.getPathChanges(f.childId)).find((c) => c.kind === "MODALITY");
    expect(change?.summary).toBe(pictureLeanSummary("Elijah", 9, 10));
    expect(change?.summary).toContain("9 of 10");
    expect(change?.summary).not.toMatch(/fast|quick|speed|most accurately/i);
  });

  it("rewords an old stored line from its logged signal", async () => {
    const f = await family();
    await db.insert(pathChanges).values({
      childId: f.childId, kind: "MODALITY", summary: OLD,
      signals: [{ source: "lesson_attempts", detail: "12 tap answers, 92% right first try" }],
      change: { field: "preferredModality", from: null, to: "picture" },
    } as any);
    await storage.upsertChildAdaptationState(f.childId, { preferredModality: "picture" });
    const view = await adaptationEngine.getAdaptationView(f.childId);
    expect(view.summaryLines).toContain(pictureLeanSummary("Elijah", 11, 12));
    expect(honestModalitySummary(OLD, [])).not.toMatch(/fast/i);
    expect(honestModalitySummary("Elijah picked Number Hills (math) once.")).toBe("Elijah picked Number Hills (math) once.");
  });
});

describe("stored devotionals stay consistent with their verse", () => {
  const stray = {
    grade: "K", scriptureReference: "Psalm 100:1", scriptureText: "Shout for joy to the LORD, all the earth.",
    title: "Shout for Joy", explanation: "Shouting is fun.", reflection: "When do you shout?",
    prayerPrompt: "Dear God, hear my shout.", deeperContext: "Shout loudly today.",
  };

  it("replaces every field with that day's Quiet Hill devotional on both routes", async () => {
    const f = await family();
    await db.insert(devotionals).values({ ...stray, childId: f.childId, date: today(), faithMode: "FAITH_FORWARD" });
    const day = quietHillVerseFor(today());
    const res = await f.parent.get(`/api/children/${f.childId}/devotional`);
    expect(res.status).toBe(200);
    const hill = await quietHillForToday(f.childId);
    for (const shown of [res.body, hill!]) {
      for (const k of ["scriptureReference", "scriptureText", "title", "explanation", "reflection", "prayerPrompt"] as const) {
        expect(shown[k], k).toBe(day[k]);
      }
    }
    expect(res.body.deeperContext).toContain(day.scriptureReference);
    expect(hill!.activity).toEqual(day.activity);
  });

  it("keeps prayer off for Values Only", () => {
    const row = { ...stray, date: today(), faithMode: "VALUES_ONLY" };
    expect(publicDomainStoredScripture(row).prayerPrompt).toBe("");
    expect(publicDomainStoredScripture({ ...row, faithMode: "FAITH_FORWARD" }, "VALUES_ONLY").prayerPrompt).toBe("");
  });

  it("gives a new fallback a deeper context about the same verse and fixes older ones", () => {
    const child = { name: "Elijah", grade: "K", settings: { faithMode: "FAITH_FORWARD" } } as any;
    const out = withPublicDomainScripture(stray, child, today());
    const day = quietHillVerseFor(today());
    expect(out.deeperContext).toContain(day.scriptureReference);
    const old = { ...out, date: today(), deeperContext: "Remember this verse today: God delights in you. You can carry that truth with you wherever you go." };
    expect(publicDomainStoredScripture(old).deeperContext).toBe(out.deeperContext);
  });

  it("lines up a wrong reference with the verse whose text matched", () => {
    const v = QUIET_HILL_VERSES[0];
    const out = publicDomainStoredScripture({ ...stray, date: today(), scriptureText: v.scriptureText });
    expect(out.scriptureReference).toBe(v.scriptureReference);
    expect(out.title).toBe(stray.title);
  });
});
