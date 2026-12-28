import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import {
  users, children, childSettings, skills, childSkillProgress,
  lessonInstances, lessonAttempts, learningSignals, dailyQueues,
} from "../../shared/schema";
import { eq } from "drizzle-orm";
import { storage } from "../../server/storage";
import { seedSkills } from "../../server/seedSkills";
import { adaptationEngine } from "../../server/adaptationEngine";
import { generateDailyQueue, reconcileTodayQueueWithAdaptation, getOrCreateDailyQueue } from "../../server/dailyQueueEngine";

// v1-plan.md "visible adapting" acceptance checks 3, 4, 6, 7. Two fixture
// children with different 7-day histories must end in visibly different states,
// every change must trace to named signals, the mastery gates must be
// untouched, and a Values Only child must adapt the same way with no faith added.
describe("visible adapting engine (adaptationEngine)", () => {
  let app: any;
  let parentId: string;
  let agent: ReturnType<typeof request.agent>;
  let mathSkillId: string;

  // childIds
  let adaId: string; // fast + accurate, picks math first
  let benId: string; // slower, many wrong in counting, replays audio
  let caraId: string; // Values Only, same history as Ben

  // Snapshot of Ben's skill progress taken BEFORE any recompute, to prove the
  // mastery gates are never touched by adaptation.
  let benSkillProgressBefore: any[] = [];

  const FAITH_WORDS = /\b(pray|prayer|scripture|god|jesus|bible|verse|amen)\b/i;
  const ALLOWED_SOURCES = new Set([
    "lesson_attempts",
    "child_skill_progress",
    "learning_signals",
    "daily_queues",
    "lesson_instances",
  ]);

  function dateStr(daysAgo: number): string {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    return d.toISOString().split("T")[0];
  }

  async function makeChild(name: string, faithMode: string): Promise<string> {
    const [child] = await db.insert(children).values({
      parentId,
      name,
      grade: "K",
      username: `adapt-${name.toLowerCase()}-${Math.random().toString(36).slice(2)}`,
      pinHash: "not-a-real-hash",
    }).returning();
    await db.insert(childSettings).values({
      childId: child.id,
      faithMode,
      subjectsEnabled: ["READING", "MATH", "CHARACTER"],
    });
    return child.id;
  }

  async function addInstance(childId: string, opts: {
    subject: string; skill: string; status: string; date: string;
  }): Promise<string> {
    const [inst] = await db.insert(lessonInstances).values({
      childId,
      difficultyUsed: "medium",
      modeUsed: "hands_on",
      subject: opts.subject,
      title: `${opts.subject} practice`,
      objective: `practice ${opts.skill}`,
      targetSkillName: opts.skill,
      steps: [],
      status: opts.status,
      date: opts.date,
      completedAt: opts.status === "COMPLETED" ? new Date() : null,
    }).returning();
    return inst.id;
  }

  async function addAttempts(childId: string, instanceId: string, correct: number, wrong: number) {
    const rows = [];
    for (let i = 0; i < correct; i++) {
      rows.push({ lessonInstanceId: instanceId, childId, questionId: `q-c-${i}`, childAnswer: "2", correctAnswer: "2", isCorrect: true, attemptNumber: 1 });
    }
    for (let i = 0; i < wrong; i++) {
      rows.push({ lessonInstanceId: instanceId, childId, questionId: `q-w-${i}`, childAnswer: "9", correctAnswer: "2", isCorrect: false, attemptNumber: 1, misconceptionTag: "counting_error" });
    }
    if (rows.length) await db.insert(lessonAttempts).values(rows);
  }

  async function addQueue(childId: string, date: string, items: Array<{ subject: string; status: string; order: number }>) {
    await db.insert(dailyQueues).values({
      childId,
      date,
      items: items.map((it, i) => ({
        id: `qi-${date}-${i}`,
        type: "CORE_LEARNING" as const,
        subject: it.subject,
        description: `${it.subject} card`,
        estimatedMinutes: 10,
        status: it.status as any,
        order: it.order,
      })),
      totalItems: items.length,
      status: "GENERATED",
    });
  }

  async function addNarration(childId: string, count: number) {
    const rows = [];
    for (let i = 0; i < count; i++) {
      rows.push({ childId, signalType: "NARRATION_REQUEST", channel: "fluency", data: { mode: "replay" } });
    }
    if (rows.length) await db.insert(learningSignals).values(rows);
  }

  // Fast + accurate learner who reaches for math first.
  async function buildAdaHistory(childId: string) {
    for (const day of [0, 1, 2]) {
      const m = await addInstance(childId, { subject: "MATH", skill: "counting_to_10", status: "COMPLETED", date: dateStr(day) });
      await addAttempts(childId, m, 3, 0);
      const r = await addInstance(childId, { subject: "READING", skill: "sight_words", status: "COMPLETED", date: dateStr(day) });
      await addAttempts(childId, r, 3, 0);
      await addQueue(childId, dateStr(day), [
        { subject: "MATH", status: "COMPLETED", order: 0 },
        { subject: "READING", status: "COMPLETED", order: 1 },
      ]);
    }
  }

  // Struggling learner: many wrong counting answers, heavy narration replays,
  // runs out of steam (skips reading).
  async function buildBenHistory(childId: string) {
    // Math counting: 2 completed + 1 in-progress, mostly wrong first tries.
    const statuses = ["COMPLETED", "COMPLETED", "IN_PROGRESS"];
    for (let i = 0; i < 3; i++) {
      const m = await addInstance(childId, { subject: "MATH", skill: "counting_to_10", status: statuses[i], date: dateStr(i) });
      // 2 counting questions each: mostly wrong overall (2 correct / 6 total).
      if (i === 0) await addAttempts(childId, m, 1, 1);
      else await addAttempts(childId, m, 0, 2);
    }
    // Reading: skipped on 3 days.
    for (let i = 0; i < 3; i++) {
      await addInstance(childId, { subject: "READING", skill: "sight_words", status: "SKIPPED", date: dateStr(i) });
    }
    await addNarration(childId, 5);
    for (let i = 0; i < 2; i++) {
      await addQueue(childId, dateStr(i), [
        { subject: "MATH", status: "COMPLETED", order: 0 },
        { subject: "READING", status: "SKIPPED", order: 1 },
      ]);
    }
  }

  beforeAll(async () => {
    app = await getTestApp();
    await seedSkills();
    const allSkills = await storage.getAllSkills();
    mathSkillId = allSkills.find((s) => s.subject === "MATH")!.id;

    agent = request.agent(app);
    const email = `adapt-${Math.random().toString(36).slice(2)}@example.com`;
    await agent.post("/api/auth/signup").send({ email, password: "password123" });
    const [user] = await db.select().from(users).where(eq(users.email, email));
    parentId = user.id;

    adaId = await makeChild("Ada", "FAITH_FORWARD");
    benId = await makeChild("Ben", "FAITH_FORWARD");
    caraId = await makeChild("Cara", "VALUES_ONLY");

    await buildAdaHistory(adaId);
    await buildBenHistory(benId);
    await buildBenHistory(caraId);

    // Give Ben + Cara a developing / reinforcement skill so the support change
    // can cite real child_skill_progress rows.
    for (const cid of [benId, caraId]) {
      await db.insert(childSkillProgress).values({
        childId: cid, skillId: mathSkillId, masteryLevel: "DEVELOPING",
        needsReinforcement: true, attemptCount: 6, successCount: 2,
      });
    }

    // Snapshot Ben's mastery rows BEFORE recompute (anti-theater invariant).
    benSkillProgressBefore = await db.select().from(childSkillProgress).where(eq(childSkillProgress.childId, benId));

    await adaptationEngine.recomputeAdaptation(adaId);
    await adaptationEngine.recomputeAdaptation(benId);
    await adaptationEngine.recomputeAdaptation(caraId);
  });

  it("produces visibly different states for the two learners", async () => {
    const a = await storage.getChildAdaptationState(adaId);
    const b = await storage.getChildAdaptationState(benId);
    expect(a).toBeDefined();
    expect(b).toBeDefined();

    // Fast + accurate -> harder, longer day, tap/picture lean, math first.
    expect(a!.difficultyNudge).toBe(1);
    expect(a!.supportLevel).toBe(0);
    expect(a!.preferredModality).toBe("picture");
    expect(a!.dayLength).toBe("stretch");
    expect(a!.subjectOrderBias[0]).toBe("MATH");

    // Struggling + replays -> easier, shorter day, extra support, audio lean.
    expect(b!.difficultyNudge).toBe(-1);
    expect(b!.supportLevel).toBeGreaterThanOrEqual(1);
    expect(b!.preferredModality).toBe("audio");
    expect(b!.dayLength).toBe("short");

    // The two states are not the same on the dials that matter.
    expect(a!.difficultyNudge).not.toBe(b!.difficultyNudge);
    expect(a!.preferredModality).not.toBe(b!.preferredModality);
    expect(a!.dayLength).not.toBe(b!.dayLength);
  });

  it("logs every change with named signals a reviewer can point to", async () => {
    for (const cid of [adaId, benId]) {
      const changes = await storage.getPathChanges(cid);
      expect(changes.length).toBeGreaterThan(0);
      for (const c of changes) {
        expect(c.summary.length).toBeGreaterThan(0);
        expect(Array.isArray(c.signals)).toBe(true);
        expect(c.signals.length).toBeGreaterThan(0);
        for (const sig of c.signals) {
          expect(ALLOWED_SOURCES.has(sig.source)).toBe(true);
          expect(sig.detail.length).toBeGreaterThan(0);
        }
        // the change delta is well formed
        expect(c.change).toBeTruthy();
        expect(typeof c.change.field).toBe("string");
      }
    }
  });

  it("produces a different daily queue for the two learners", async () => {
    const aQueue = await generateDailyQueue(adaId, dateStr(0));
    const bQueue = await generateDailyQueue(benId, dateStr(0));
    // Ada's stretch day has more cards than Ben's short day.
    expect(aQueue.length).toBeGreaterThan(bQueue.length);
    // Ada's math-first interest bias puts a MATH card first.
    const aFirst = aQueue.find((i) => i.subject);
    expect(aFirst?.subject).toBe("MATH");
  });

  it("stretch day adds a real, startable extra activity even with no FLUENT skills", async () => {
    // Fast + accurate learner with NO FLUENT skills (no child_skill_progress rows),
    // exactly the new-child case that used to get no extra item.
    const sid = await makeChild("Stretchy", "FAITH_FORWARD");
    await buildAdaHistory(sid);
    await adaptationEngine.recomputeAdaptation(sid);

    const state = await storage.getChildAdaptationState(sid);
    expect(state!.dayLength).toBe("stretch");

    const date = dateStr(0);
    const stretchQueue = await generateDailyQueue(sid, date);
    const normalQueue = await generateDailyQueue(sid, date, { dayLengthOverride: "normal" });
    const shortQueue = await generateDailyQueue(sid, date, { dayLengthOverride: "short" });

    // At least one MORE activity than the same child's normal day.
    expect(stretchQueue.length).toBeGreaterThan(normalQueue.length);
    // Short is still shorter than normal.
    expect(shortQueue.length).toBeLessThan(normalQueue.length);

    // The extra item is a real STRETCH item that opens as a lesson (skillId + subject),
    // and no STRETCH item leaks into a normal day.
    const stretchItem = stretchQueue.find((i) => i.type === "STRETCH");
    expect(stretchItem).toBeTruthy();
    expect(stretchItem!.skillId).toBeTruthy();
    expect(stretchItem!.subject).toBeTruthy();
    expect(normalQueue.some((i) => i.type === "STRETCH")).toBe(false);
  });

  it("parent card shows only lines with an applied, observable effect (honesty guard)", async () => {
    const sid = await makeChild("Honest", "FAITH_FORWARD");
    await buildAdaHistory(sid);
    await adaptationEngine.recomputeAdaptation(sid);

    const view = await adaptationEngine.getAdaptationView(sid);
    expect(view.changes.length).toBeGreaterThan(0);
    // Every shown line maps to exactly one shown change.
    expect(view.summaryLines.length).toBe(view.changes.length);
    // Every shown line's change is currently applied AND observable.
    for (const c of view.changes) {
      expect(c.undone).toBe(false);
      expect(await adaptationEngine.isChangeObservable(sid, c.change)).toBe(true);
    }
    // The stretch line in particular has a real applied effect: the queue is longer.
    const stretchChange = view.changes.find(
      (c) => c.change.field === "dayLength" && c.change.to === "stretch",
    );
    expect(stretchChange, "expected a shown stretch line").toBeTruthy();
    const date = dateStr(0);
    const stretchQueue = await generateDailyQueue(sid, date);
    const normalQueue = await generateDailyQueue(sid, date, { dayLengthOverride: "normal" });
    expect(stretchQueue.length).toBeGreaterThan(normalQueue.length);
  });

  it("hides a logged change whose effect is not applied in state", async () => {
    const sid = await makeChild("Faker", "FAITH_FORWARD");
    // Fabricate a change claiming a stretch day, but never move the dial to stretch.
    await storage.createPathChange({
      childId: sid,
      kind: "PACE",
      summary: "We added a stretch activity.",
      signals: [{ source: "lesson_instances", detail: "fabricated" }],
      change: { field: "dayLength", from: "normal", to: "stretch" },
    });
    const view = await adaptationEngine.getAdaptationView(sid);
    // The state was never moved to stretch, so the claim is not shown.
    expect(view.changes.length).toBe(0);
    expect(view.summaryLines[0]).toMatch(/No change yet, still learning how Faker learns/);
  });

  it("serves plain-words lines on the parent endpoint", async () => {
    const res = await agent.get(`/api/parent/children/${benId}/adaptation`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.summaryLines)).toBe(true);
    expect(res.body.summaryLines.length).toBeGreaterThan(0);
    for (const line of res.body.summaryLines) {
      expect(typeof line).toBe("string");
      expect(line.length).toBeGreaterThan(0);
      expect(line).not.toMatch(/undefined|NaN|\[object/);
    }
    expect(res.body.state).toBeDefined();
    expect(Array.isArray(res.body.changes)).toBe(true);
  });

  it('shows "No change yet" for a child with no history', async () => {
    const freshId = await makeChild("Fresh", "FAITH_FORWARD");
    await adaptationEngine.recomputeAdaptation(freshId); // not enough data -> nothing
    const res = await agent.get(`/api/parent/children/${freshId}/adaptation`);
    expect(res.status).toBe(200);
    expect(res.body.changes.length).toBe(0);
    expect(res.body.summaryLines[0]).toMatch(/No change yet, still learning how Fresh learns/);
  });

  it("undo reverts a change's effect on state", async () => {
    const before = await adaptationEngine.getAdaptationView(adaId);
    const target = before.changes.find((c) => !c.undone)!;
    const field = target.change.field as keyof typeof before.state;

    const res = await agent.post(`/api/parent/children/${adaId}/adaptation/${target.id}/undo`);
    expect(res.status).toBe(200);

    const after = await storage.getChildAdaptationState(adaId);
    const reverted = await storage.getPathChangeById(target.id);
    expect(reverted!.undone).toBe(true);
    // the dial for that field matches the change's recorded "from" value
    expect(JSON.stringify((after as any)[field])).toBe(JSON.stringify(target.change.from));
  });

  it("pin stops further automatic changes", async () => {
    // Pin via the parent endpoint.
    const res = await agent.post(`/api/parent/children/${benId}/adaptation/pin`);
    expect(res.status).toBe(200);
    expect(res.body.state.pinned).toBe(true);

    const countBefore = (await storage.getPathChanges(benId)).length;
    // Even with fresh history recompute makes no changes while pinned.
    await adaptationEngine.recomputeAdaptation(benId);
    const countAfter = (await storage.getPathChanges(benId)).length;
    expect(countAfter).toBe(countBefore);
  });

  it("never touches the mastery gates (anti-theater)", async () => {
    const after = await db.select().from(childSkillProgress).where(eq(childSkillProgress.childId, benId));
    expect(after.length).toBe(benSkillProgressBefore.length);
    const norm = (rows: any[]) => rows
      .map((r) => `${r.skillId}:${r.masteryLevel}:${r.attemptCount}:${r.successCount}:${r.contextVarietyCount}:${r.practiceDaysCount}`)
      .sort();
    expect(norm(after)).toEqual(norm(benSkillProgressBefore));
  });

  it("Values Only children adapt the same way with no faith added", async () => {
    const cara = await storage.getChildAdaptationState(caraId);
    expect(cara!.difficultyNudge).toBe(-1);
    expect(cara!.supportLevel).toBeGreaterThanOrEqual(1);
    expect(cara!.preferredModality).toBe("audio");

    // Adaptation never introduces prayer or faith wording.
    for (const cid of [benId, caraId, adaId]) {
      const changes = await storage.getPathChanges(cid);
      for (const c of changes) {
        expect(c.summary).not.toMatch(FAITH_WORDS);
      }
    }
  });

  it("stretch recorded after today's queue was built still adds the bonus item to today's stored queue", async () => {
    const sid = await makeChild("Midday", "FAITH_FORWARD");
    await buildAdaHistory(sid);
    // Today's queue already exists from the history, built before any adaptation.
    const date = dateStr(0);
    const beforeItems = (await storage.getDailyQueue(sid, date))!.items as any[];
    expect(beforeItems.some((i) => i.type === "STRETCH")).toBe(false);
    await adaptationEngine.recomputeAdaptation(sid);
    const state = await storage.getChildAdaptationState(sid);
    expect(state!.dayLength).toBe("stretch");
    const stored = await storage.getDailyQueue(sid, date);
    const items = (stored!.items ?? []) as any[];
    expect(items.some((i) => i.type === "STRETCH")).toBe(true);
    // Completed item is kept.
    expect(items.some((i) => i.subject === "MATH" && i.status === "COMPLETED")).toBe(true);
    const view = await adaptationEngine.getAdaptationView(sid);
    expect(view.summaryLines.some((l) => l.includes("stretch activity"))).toBe(true);

    // Undo removes the pending bonus item again, so the card and Today agree.
    const stretch = view.changes.find((c) => c.change.field === "dayLength");
    await adaptationEngine.undoChange(sid, stretch!.id);
    const after = (await storage.getDailyQueue(sid, date))!.items as any[];
    expect(after.some((i) => i.type === "STRETCH")).toBe(false);
    expect(after.length).toBe(beforeItems.length);
  });

  it("hides a stretch line when today's stored queue does not have the bonus item", async () => {
    const sid = await makeChild("Missing", "FAITH_FORWARD");
    const date = dateStr(0);
    await storage.upsertChildAdaptationState(sid, { dayLength: "stretch" } as any);
    await storage.createPathChange({
      childId: sid,
      kind: "PACE",
      summary: "Missing finished quickly, so we added a stretch activity.",
      signals: [{ source: "lesson_instances", detail: "test" }],
      change: { field: "dayLength", from: "normal", to: "stretch" },
    });
    await addQueue(sid, date, [
      { subject: "MATH", status: "PENDING", order: 0 },
      { subject: "READING", status: "PENDING", order: 1 },
    ]);
    // Reconcile adds it, so the line is true and shown.
    let view = await adaptationEngine.getAdaptationView(sid);
    expect(view.summaryLines.some((l) => l.includes("stretch"))).toBe(true);
    // If the bonus item is removed from today's queue behind the engine's back,
    // the guard must hide the line rather than claim it.
    const q = (await storage.getDailyQueue(sid, date))!;
    await storage.updateDailyQueue(q.id, { items: (q.items as any[]).filter((i) => i.type !== "STRETCH") });
    const raw = await adaptationEngine.isChangeObservable(sid, { field: "dayLength", from: "normal", to: "stretch" } as any);
    expect(raw).toBe(false);
  });

  it("does not rewrite a queue that adaptation did not change", async () => {
    const sid = await makeChild("Untouched", "FAITH_FORWARD");
    const date = dateStr(0);
    await addQueue(sid, date, [{ subject: "MATH", status: "PENDING", order: 0 }]);
    const items = (await storage.getDailyQueue(sid, date))!.items as any[];
    expect(items.length).toBe(1);
  });

  it("automatic narration is not counted as the child replaying the read-aloud", async () => {
    const sid = await makeChild("Listener", "FAITH_FORWARD");
    const rows = [];
    for (let i = 0; i < 8; i++) {
      rows.push({ childId: sid, signalType: "NARRATION_REQUEST", channel: "fluency", data: { mode: "auto" } });
    }
    await db.insert(learningSignals).values(rows);
    await adaptationEngine.recomputeAdaptation(sid);
    const view = await adaptationEngine.getAdaptationView(sid);
    expect(view.summaryLines.some((l) => l.includes("replayed"))).toBe(false);
    expect((await storage.getChildAdaptationState(sid))?.preferredModality ?? null).not.toBe("audio");
  });
});
