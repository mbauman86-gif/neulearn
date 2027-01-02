import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import { eq } from "drizzle-orm";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import { users, children, childSettings, childSkillProgress, lessonInstances, lessonAttempts, type Skill } from "../../shared/schema";
import { storage } from "../../server/storage";
import { seedSkills } from "../../server/seedSkills";
import { progressionEngine } from "../../server/progressionEngine";
import type { SkillEvidence, SkillList } from "../../shared/skillEvidence";

let app: any;
let pinHash: string;
let math: Skill[];
const id = () => Math.random().toString(36).slice(2);
const today = () => new Date().toISOString().slice(0, 10);
const url = (c: string, s?: string) => `/api/parent/children/${c}/skill-evidence${s ? "/" + s : ""}`;

async function family() {
  const parent = request.agent(app);
  const email = `ev-${id()}@example.com`;
  await parent.post("/api/auth/signup").send({ email, password: "password123" });
  const [user] = await db.select().from(users).where(eq(users.email, email));
  const username = `ev-${id()}`;
  const [child] = await db.insert(children).values({ parentId: user.id, name: "Elijah", grade: "K", username, pinHash }).returning();
  await db.insert(childSettings).values({ childId: child.id });
  const kid = request.agent(app);
  expect((await kid.post("/api/auth/child/login").send({ username, pin: "1234" })).status).toBe(200);
  return { parent, kid, childId: child.id };
}

const questions = [
  { questionId: "q1", prompt: "What is 2 + 1?", type: "choice", options: ["3", "7"], correctAnswer: "3" },
  { questionId: "q2", prompt: "What is 3 + 2?", type: "choice", options: ["5", "8"], correctAnswer: "5" },
];

async function lesson(childId: string, skill: string, status = "IN_PROGRESS") {
  const [l] = await db.insert(lessonInstances).values({
    childId, difficultyUsed: "easy", modeUsed: "hands_on", subject: "MATH", title: "Practice",
    objective: skill, targetSkillName: skill, steps: [], status, date: today(), assessment: { questions },
  } as any).returning();
  return l.id as string;
}

beforeAll(async () => {
  app = await getTestApp();
  pinHash = await bcrypt.hash("1234", 4);
  for (let i = 0; i < 100; i++) {
    math = (await storage.getAllSkills()).filter((s) => s.subject === "MATH" && s.gradeLevel === "K");
    if (math.length >= 3) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  if (math.length < 3) {
    await seedSkills();
    math = (await storage.getAllSkills()).filter((s) => s.subject === "MATH" && s.gradeLevel === "K");
  }
});

describe("parent mastery evidence", () => {
  it("a new child has every skill not started and an honest empty skill", async () => {
    const f = await family();
    const list = (await f.parent.get(url(f.childId))).body as SkillList;
    expect(list.skills.length).toBeGreaterThan(10);
    expect(list.skills.every((s) => s.verdict === "not_started" && s.lessons === 0)).toBe(true);
    expect(list.skills.some((s) => s.subject === "SCIENCE")).toBe(false);
    const one = (await f.parent.get(url(f.childId, math[0].id))).body as SkillEvidence;
    expect(one.sentence).toBe("Elijah has not started this skill yet, so there is nothing to judge.");
    expect(one.history).toEqual([]);
    expect(one.rule.checks.every((c) => !c.met)).toBe(true);
  });

  it("shows exactly what the child did through the real lesson routes", async () => {
    const f = await family();
    const skill = math[0];
    const l = await lesson(f.childId, skill.name);
    const answer = (questionId: string, childAnswer: string) =>
      f.kid.post(`/api/adaptive/lessons/${l}/attempt`).send({ questionId, childAnswer });
    await answer("q1", "7");
    await answer("q1", "3");
    await answer("q2", "5");
    await answer("q2", "5");
    expect((await f.kid.post(`/api/adaptive/lessons/${l}/complete`).send({})).status).toBe(200);
    await lesson(f.childId, skill.name, "READY");

    const before = await db.select().from(childSkillProgress).where(eq(childSkillProgress.childId, f.childId));
    const list = (await f.parent.get(url(f.childId))).body as SkillList;
    expect(list.skills[0]).toMatchObject({ id: skill.id, verdict: "learning", lessons: 1 });

    const ev = (await f.parent.get(url(f.childId, skill.id))).body as SkillEvidence;
    expect(ev.totals).toEqual({ lessons: 1, questions: 2, answers: 4, firstTryRight: 1, firstTryTotal: 2 });
    const [q1, q2] = ev.history[0].questions;
    expect(q1.prompt).toBe("What is 2 + 1?");
    expect(q1.rounds).toEqual([{ tries: 2, firstAnswer: "7", firstRight: false, gotIt: true, skipped: false }]);
    expect(q2.rounds.map((r) => r.tries)).toEqual([1, 1]);
    expect(ev.history[0].finished).toBe(true);
    // Two first answers plus the finished lesson. The retry and the asked-again answer are not scored.
    expect(ev.sentence).toBe("Elijah is still learning this skill. Elijah got 1 of 2 questions right on the first try. Finished lessons: 1. Practice days: 1.");
    expect(ev.breakdown).toMatchObject({ finishedLessons: 1, finishedRight: 0, laterAnswers: 2, parentAnswers: 0, levelTotal: 3, levelRight: 1, levelDays: 1 });
    expect(ev.breakdown!.days).toHaveLength(1);
    expect(ev.rule.checks[1].have).toBe("1 of 3 (33%)");
    expect(ev.rule.checks[0]).toMatchObject({ have: "3", met: false });
    expect(ev.rule.checks[0].help).toContain("Retries and questions asked again");
    expect(ev.rule.checks[3]).toMatchObject({ have: "1" });
    // Retries stay visible in the lesson history.
    expect(ev.totals.answers).toBe(4);
    expect(ev.rule.checks[2]).toMatchObject({ have: "1", met: false });

    const after = await db.select().from(childSkillProgress).where(eq(childSkillProgress.childId, f.childId));
    expect(after).toEqual(before);
  });

  it("the checklist matches the engine's real promotion gates", async () => {
    const f = await family();
    const skill = math[1];
    const where = eq(childSkillProgress.childId, f.childId);
    const hit = (tag: string) => progressionEngine.updateChildMastery(f.childId, skill.id, { isCorrect: true, contextTag: tag });
    for (const t of ["a", "b", "c", "a"]) await hit(t);
    let ev = (await f.parent.get(url(f.childId, skill.id))).body as SkillEvidence;
    expect(ev.verdict).toBe("learning");
    expect(ev.rule.checks.map((c) => c.met)).toEqual([false, true, false, true]);

    await db.update(childSkillProgress).set({ lastPracticeDate: "2020-01-01" }).where(where);
    await hit("a");
    ev = (await f.parent.get(url(f.childId, skill.id))).body as SkillEvidence;
    expect(ev.verdict).toBe("practicing");
    expect(ev.rule.heading).toBe("What it takes to reach Mastered");

    await db.update(childSkillProgress).set({
      lastPracticeDate: "2020-01-02", practiceDaysCount: 3, firstProficientAt: new Date(Date.now() - 4 * 86_400_000),
    }).where(where);
    await hit("d");
    await hit("d");
    ev = (await f.parent.get(url(f.childId, skill.id))).body as SkillEvidence;
    expect(ev.verdict).toBe("mastered");
    expect(ev.rule.checks.every((c) => c.met)).toBe(true);
  });

  it("never claims mastery without the evidence fields behind it", async () => {
    const f = await family();
    await db.insert(childSkillProgress).values({ childId: f.childId, skillId: math[2].id, masteryLevel: "FLUENT", attemptCount: 6, successCount: 6 });
    const ev = (await f.parent.get(url(f.childId, math[2].id))).body as SkillEvidence;
    expect(ev.verdict).toBe("no_verdict");
  });

  it("keeps activities that are not linked to a skill, with no verdict", async () => {
    const f = await family();
    const l = await lesson(f.childId, "Counting dinosaurs", "COMPLETED");
    await db.insert(lessonAttempts).values({ lessonInstanceId: l, childId: f.childId, questionId: "q1", childAnswer: "3", correctAnswer: "3", isCorrect: true });
    const list = (await f.parent.get(url(f.childId))).body as SkillList;
    expect(list.skills[0]).toMatchObject({ name: "Counting dinosaurs", verdict: "no_verdict" });
    const ev = (await f.parent.get(url(f.childId, list.skills[0].id))).body as SkillEvidence;
    expect(ev.sentence).toMatch(/not linked/);
  });

  it("only the child's own parent can read it", async () => {
    const a = await family();
    const b = await family();
    for (const u of [url(a.childId), url(a.childId, math[0].id)]) {
      expect((await b.parent.get(u)).status).toBe(403);
      expect((await a.kid.get(u)).status).toBe(403);
      expect((await request(app).get(u)).status).toBe(401);
    }
    expect((await a.parent.get(url(a.childId, "missing"))).status).toBe(404);
  });
});
