import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { getTestApp } from "../setup/testApp";
import { storage } from "../../server/storage";
import { seedSkills } from "../../server/seedSkills";

// Phase 0 acceptance (P0-2 template fallback, P0-7 real progress). The test DB env
// (tests/setup/globalSetup.ts) sets a FAKE OpenAI key, so every AI call here fails
// fast with a 401 and the server must fall back cleanly to deterministic, kid-friendly
// content and HTTP 200 -- never a dead tap, never a 401/500 bubbling to the child.
describe("Phase 0 fallbacks + real progress (fake OpenAI key)", () => {
  let app: any;
  let mathSkillId: string;

  beforeAll(async () => {
    app = await getTestApp();
    // The vitest DB is schema-only; lessons/queues need the real skill catalog.
    await seedSkills();
    const skills = await storage.getAllSkills();
    const mathSkill = skills.find((s) => s.subject === "MATH" && s.gradeLevel === "K");
    if (!mathSkill) {
      throw new Error("expected seedSkills() to create at least one MATH/K skill");
    }
    mathSkillId = mathSkill.id;
  });

  function uniqueEmail() {
    return `p0-${Math.random().toString(36).slice(2)}@example.com`;
  }

  async function signedInParent() {
    const agent = request.agent(app);
    await agent.post("/api/auth/signup").send({ email: uniqueEmail(), password: "password123" });
    return agent;
  }

  async function createChild(
    agent: ReturnType<typeof request.agent>,
    faithMode: "FAITH_FORWARD" | "VALUES_ONLY" | "FULL_DISCIPLESHIP",
  ) {
    const res = await agent.post("/api/children").send({
      name: "Fallback Kid",
      grade: "K",
      username: `kid-${Math.random().toString(36).slice(2)}`,
      pin: "1234",
      faithMode,
      learningStyle: "BALANCED",
    });
    expect(res.status).toBe(200);
    return res.body.id as string;
  }

  // A fallback lesson is valid only if a pre-reader could finish it: real teach text,
  // a practice phase, and tappable (never free-text) assessment questions.
  function assertValidTappableLesson(lesson: any) {
    expect(typeof lesson.goal).toBe("string");
    expect(lesson.goal.length).toBeGreaterThan(0);
    expect(lesson.teachPhase?.conceptExplanation?.length ?? 0).toBeGreaterThan(0);
    expect(lesson.practicePhase).toBeTruthy();

    const questions = lesson.assessment?.questions ?? [];
    expect(questions.length).toBeGreaterThan(0);
    for (const q of questions) {
      expect(q.prompt?.length ?? 0).toBeGreaterThan(0);
      // "text" is the only keyboard-input type; a Cub-tier fallback must never emit it.
      expect(q.type, `question "${q.prompt}" must be tappable, not free-text`).not.toBe("text");
    }

    // The Faith Lens is always populated regardless of mode (P0-2).
    expect(lesson.faithIntegration?.scripture?.length ?? 0).toBeGreaterThan(0);
  }

  it("P0-2: start-lesson on a fresh queue item returns a valid fallback lesson (HTTP 200)", async () => {
    const parent = await signedInParent();
    const childId = await createChild(parent, "FAITH_FORWARD");

    // Fresh daily queue (no pre-linked lessonInstanceId on any item).
    const queueRes = await parent.get(`/api/daily-queue/${childId}`);
    expect(queueRes.status).toBe(200);
    const queue = queueRes.body;
    const item = queue.items.find((i: any) => i.skillId && i.subject);
    expect(item, "expected a core queue item with a skill to start").toBeTruthy();
    expect(item.lessonInstanceId, "queue item must start un-linked (fresh)").toBeFalsy();

    const startRes = await parent
      .post(`/api/daily-queue/${queue.id}/items/${item.id}/start-lesson`)
      .send({});
    expect(startRes.status).toBe(200);
    expect(startRes.body.lessonInstanceId).toBeTruthy();

    const lessonRes = await parent.get(`/api/adaptive/lessons/${startRes.body.lessonInstanceId}`);
    expect(lessonRes.status).toBe(200);
    assertValidTappableLesson(lessonRes.body);
  });

  it("P0-2: POST /api/adaptive/lessons/generate returns a valid fallback lesson (HTTP 200)", async () => {
    const parent = await signedInParent();
    const childId = await createChild(parent, "FAITH_FORWARD");

    const res = await parent
      .post("/api/adaptive/lessons/generate")
      .send({ childId, subject: "MATH", skillId: mathSkillId });
    expect(res.status).toBe(200);
    assertValidTappableLesson(res.body);
    // FAITH_FORWARD keeps the gentle optional prayer in the Faith Lens.
    expect(res.body.faithIntegration?.optionalPrayer?.length ?? 0).toBeGreaterThan(0);
  });

  it("P0-2 Values Only: fallback lesson omits optionalPrayer but keeps scripture + tieIn", async () => {
    const parent = await signedInParent();
    const childId = await createChild(parent, "VALUES_ONLY");

    const res = await parent
      .post("/api/adaptive/lessons/generate")
      .send({ childId, subject: "MATH", skillId: mathSkillId });
    expect(res.status).toBe(200);
    assertValidTappableLesson(res.body);

    const faith = res.body.faithIntegration;
    expect(faith.scripture?.length ?? 0).toBeGreaterThan(0);
    expect(faith.tieIn?.length ?? 0).toBeGreaterThan(0);
    // Values Only surfaces faith only via the opt-in Faith Lens -- no explicit prayer.
    expect(faith.optionalPrayer ?? null, "Values Only must omit optionalPrayer").toBeFalsy();
  });

  it("P0-2 Values Only: devotional falls back to a virtue-focused scripture devotional, no prayer", async () => {
    const parent = await signedInParent();
    const childId = await createChild(parent, "VALUES_ONLY");

    const res = await parent.get(`/api/children/${childId}/devotional`);
    expect(res.status).toBe(200);
    expect(res.body.scriptureText?.length ?? 0).toBeGreaterThan(0);
    expect(res.body.title?.length ?? 0).toBeGreaterThan(0);
    // Virtue-first: the built-in Values Only devotional carries scripture but no prayer.
    expect(res.body.prayerPrompt ?? "", "Values Only devotional must not include a prayer").toBe("");
  });

  it("P0-2 Faith Forward / Full Discipleship: devotional falls back to a built-in scripture devotional (not 401/500)", async () => {
    for (const faithMode of ["FAITH_FORWARD", "FULL_DISCIPLESHIP"] as const) {
      const parent = await signedInParent();
      const childId = await createChild(parent, faithMode);

      const res = await parent.get(`/api/children/${childId}/devotional`);
      expect(res.status, `${faithMode} devotional should be 200, never 401/500`).toBe(200);
      expect(res.body.scriptureReference?.length ?? 0).toBeGreaterThan(0);
      expect(res.body.scriptureText?.length ?? 0).toBeGreaterThan(0);
      // These modes keep an explicit, gentle prayer in the devotional.
      expect(res.body.prayerPrompt?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it("P0-7: progress-summary reflects real completed queue work, not 0/0", async () => {
    const parent = await signedInParent();
    const childId = await createChild(parent, "FAITH_FORWARD");

    // Child gets a real daily queue, starts a lesson from it (fallback), and completes it.
    const queueRes = await parent.get(`/api/daily-queue/${childId}`);
    expect(queueRes.status).toBe(200);
    const queue = queueRes.body;
    const item = queue.items.find((i: any) => i.skillId && i.subject);
    expect(item).toBeTruthy();

    const startRes = await parent
      .post(`/api/daily-queue/${queue.id}/items/${item.id}/start-lesson`)
      .send({});
    expect(startRes.status).toBe(200);
    const lessonId = startRes.body.lessonInstanceId;

    const completeRes = await parent.post(`/api/adaptive/lessons/${lessonId}/complete`).send({});
    expect(completeRes.status).toBe(200);

    const summaryRes = await parent.get("/api/children/progress-summary");
    expect(summaryRes.status).toBe(200);
    const summary = summaryRes.body.find((s: any) => s.childId === childId);
    expect(summary, "expected a progress-summary row for this child").toBeTruthy();
    expect(summary.todayTotal, "todayTotal must count the real daily queue").toBeGreaterThan(0);
    expect(summary.todayCompleted, "todayCompleted must count the completed lesson").toBeGreaterThan(0);
    expect(summary.completionPercent, "completionPercent must be real, not hard-coded 0").toBeGreaterThan(0);
  });
});
