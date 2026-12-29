import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import { and, eq } from "drizzle-orm";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import { users, children, childSettings, childSkillProgress, lessonInstances, lessonTemplates, type Skill } from "../../shared/schema";
import { storage } from "../../server/storage";
import { seedSkills } from "../../server/seedSkills";
import type { SkillEvidence } from "../../shared/skillEvidence";

// Honest mastery: one label per lesson template, and only the first answer to each question is scored.
let app: any;
let pinHash: string;
let math: Skill[];
const id = () => Math.random().toString(36).slice(2);
const today = () => new Date().toISOString().slice(0, 10);
const url = (c: string, s: string) => `/api/parent/children/${c}/skill-evidence/${s}`;

async function family() {
  const parent = request.agent(app);
  const email = `hm-${id()}@example.com`;
  await parent.post("/api/auth/signup").send({ email, password: "password123" });
  const [user] = await db.select().from(users).where(eq(users.email, email));
  const username = `hm-${id()}`;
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

async function template(skill: Skill) {
  const [t] = await db.insert(lessonTemplates).values({
    subject: "MATH", targetSkillId: skill.id, targetSkillName: skill.name, gradeBand: "K", objective: skill.name,
    difficultyLevels: {}, modes: {},
  } as any).returning();
  return t.id as string;
}

async function lesson(childId: string, skill: string, templateId: string | null) {
  const [l] = await db.insert(lessonInstances).values({
    childId, lessonTemplateId: templateId, difficultyUsed: "easy", modeUsed: "hands_on", subject: "MATH", title: "Practice",
    objective: skill, targetSkillName: skill, steps: [], status: "IN_PROGRESS", date: today(), assessment: { questions },
  } as any).returning();
  return l.id as string;
}

const progressOf = async (childId: string, skillId: string) =>
  (await db.select().from(childSkillProgress).where(and(eq(childSkillProgress.childId, childId), eq(childSkillProgress.skillId, skillId))))[0];

async function play(kid: any, lessonId: string, answers: [string, string][], finish = true) {
  for (const [questionId, childAnswer] of answers) {
    expect((await kid.post(`/api/adaptive/lessons/${lessonId}/attempt`).send({ questionId, childAnswer })).status).toBe(200);
  }
  if (finish) expect((await kid.post(`/api/adaptive/lessons/${lessonId}/complete`).send({})).status).toBe(200);
}

const nextDay = (childId: string) =>
  db.update(childSkillProgress).set({ lastPracticeDate: "2020-01-01" }).where(eq(childSkillProgress.childId, childId));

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

describe("honest mastery evidence", () => {
  it("counts one lesson template once, even when the lesson is finished twice", async () => {
    const f = await family();
    const skill = math[0];
    const t = await template(skill);
    const l = await lesson(f.childId, skill.name, t);
    await play(f.kid, l, [["q1", "3"], ["q2", "5"]]);
    await play(f.kid, l, [], true);
    const p = await progressOf(f.childId, skill.id);
    expect(p.contextTagsSeen).toEqual([`lesson:${t}`]);
    expect(p.contextVarietyCount).toBe(1);
    // Two first answers and one finished lesson.
    expect(p.attemptCount).toBe(3);
  });

  it("scores only the first answer to each question; retries and asked-again answers stay visible", async () => {
    const f = await family();
    const skill = math[0];
    const l = await lesson(f.childId, skill.name, await template(skill));
    await play(f.kid, l, [["q1", "7"], ["q1", "3"], ["q2", "5"], ["q2", "5"]]);
    const p = await progressOf(f.childId, skill.id);
    expect(p.attemptCount).toBe(3);
    expect(p.successCount).toBe(1);
    const ev = (await f.parent.get(url(f.childId, skill.id))).body as SkillEvidence;
    expect(ev.totals.answers).toBe(4);
    expect(ev.history[0].questions[0].rounds[0].tries).toBe(2);
    expect(ev.history[0].questions[1].rounds).toHaveLength(2);
  });

  it("a child cannot reach Practicing early from asked-again answers", async () => {
    const f = await family();
    const skill = math[1];
    // Three different lessons on day one, each question answered right and then asked again.
    for (let i = 0; i < 3; i++) {
      const l = await lesson(f.childId, skill.name, await template(skill));
      await play(f.kid, l, [["q1", "3"], ["q1", "3"]], false);
    }
    await nextDay(f.childId);
    const l = await lesson(f.childId, skill.name, await template(skill));
    await play(f.kid, l, [["q1", "3"], ["q1", "3"]], false);
    const p = await progressOf(f.childId, skill.id);
    // Old counting: 8 answers, all right. Honest: 4 first answers, short of the 5 needed.
    expect(p.attemptCount).toBe(4);
    expect(p.practiceDaysCount).toBe(2);
    expect(p.contextVarietyCount).toBe(4);
    expect(p.masteryLevel).toBe("DEVELOPING");
    const ev = (await f.parent.get(url(f.childId, skill.id))).body as SkillEvidence;
    expect(ev.verdict).toBe("learning");
  });

  it("a child cannot reach Practicing early from retries", async () => {
    const f = await family();
    const skill = math[1];
    // Three lessons: each question is missed once, then answered right on the retry.
    for (let i = 0; i < 3; i++) {
      const l = await lesson(f.childId, skill.name, await template(skill));
      await play(f.kid, l, [["q1", "7"], ["q1", "3"], ["q2", "8"], ["q2", "5"]], false);
    }
    await nextDay(f.childId);
    const p0 = await progressOf(f.childId, skill.id);
    expect(p0.attemptCount).toBe(6);
    // Honest share right is 0 of 6, so still Learning.
    expect(p0.masteryLevel).toBe("DEVELOPING");
  });

  it("corrects rows written before the fix when read, without writing, and demotes only a level the bug earned", async () => {
    const f = await family();
    const skill = math[2];
    const t = await template(skill);
    const t2 = await template(skill);
    const l = await lesson(f.childId, skill.name, t);
    await play(f.kid, l, [["q1", "3"], ["q2", "5"], ["q1", "3"], ["q2", "5"]]);
    const l2 = await lesson(f.childId, skill.name, t2);
    await play(f.kid, l2, [["q1", "3"], ["q1", "3"]], false);
    // Rewrite the row the way the old code left it: both labels for each template, and the three
    // asked-again answers counted. Old counting: 7 results. Honest: 3 first answers and 1 finished lesson.
    await db.update(childSkillProgress).set({
      masteryLevel: "PROFICIENT", attemptCount: 7, successCount: 7, evidenceCount: 7,
      contextVarietyCount: 4, contextTagsSeen: [`lesson:${t}`, t, `lesson:${t2}`, t2], practiceDaysCount: 2,
      firstProficientAt: new Date(),
    }).where(eq(childSkillProgress.childId, f.childId));
    const before = await progressOf(f.childId, skill.id);
    const ev = (await f.parent.get(url(f.childId, skill.id))).body as SkillEvidence;
    expect(ev.verdict).toBe("learning");
    expect(ev.rule.checks[0].have).toBe("4");
    expect(ev.rule.checks[3].have).toBe("2");
    expect(await progressOf(f.childId, skill.id)).toEqual(before);

    // A stored level whose own stored counts never met its gate is left as it was (shown as no verdict).
    const g = await family();
    const m = await lesson(g.childId, skill.name, t);
    await play(g.kid, m, [["q1", "3"], ["q2", "5"]]);
    await db.update(childSkillProgress).set({ masteryLevel: "FLUENT", attemptCount: 6, successCount: 6 })
      .where(eq(childSkillProgress.childId, g.childId));
    const kept = (await g.parent.get(url(g.childId, skill.id))).body as SkillEvidence;
    expect(kept.verdict).toBe("no_verdict");
  });
});
