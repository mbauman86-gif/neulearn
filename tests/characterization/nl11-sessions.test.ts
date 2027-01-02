import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import { eq } from "drizzle-orm";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import { users, children, childSettings, childSessions, skills, yearEndGoals, childSkillProgress } from "../../shared/schema";
import { seedSkills } from "../../server/seedSkills";
import { recordKidActivity, sessionSummary } from "../../server/sessionTracker";
import { MIDDLE_SCHOOL_SKILLS } from "../../shared/middleSchoolCurriculum";
import { playEngine } from "../../server/playEngine";

describe("kid sessions (NL-11 step 2)", () => {
  let app: any;
  let pinHash: string;
  const tag = () => Math.random().toString(36).slice(2);

  async function family(grade = "1") {
    const t = tag();
    const email = "nl11s-" + t + "@example.com";
    const parent = request.agent(app);
    await parent.post("/api/auth/signup").send({ email, password: "password123" });
    await parent.post("/api/auth/login").send({ email, password: "password123" });
    const [user] = await db.select().from(users).where(eq(users.email, email));
    const [child] = await db
      .insert(children)
      .values({ parentId: user.id, name: "Kid", grade, username: "nl11s-" + t, pinHash })
      .returning();
    await db.insert(childSettings).values({ childId: child.id });
    const agent = request.agent(app);
    expect((await agent.post("/api/auth/child/login").send({ username: "nl11s-" + t, pin: "1234" })).status).toBe(200);
    return { parent, agent, id: child.id, email };
  }

  const sessionsOf = (childId: string) => db.select().from(childSessions).where(eq(childSessions.childId, childId));

  async function openLesson(agent: any, childId: string) {
    const queue = (await agent.get("/api/daily-queue/" + childId)).body;
    const item = queue.items.find((i: any) => i.skillId && i.subject);
    const started = await agent.post("/api/daily-queue/" + queue.id + "/items/" + item.id + "/start-lesson").send({});
    expect(started.status).toBe(200);
    const lesson = (await agent.get("/api/adaptive/lessons/" + started.body.lessonInstanceId)).body;
    return lesson;
  }

  beforeAll(async () => {
    app = await getTestApp();
    await seedSkills();
    const { seedCurriculumProgressions } = await import("../../server/seedCurriculum");
    await seedCurriculumProgressions();
    const { seedMiddleSchoolCurriculum } = await import("../../server/seedMiddleSchool");
    await seedMiddleSchoolCurriculum();
    pinHash = await bcrypt.hash("1234", 4);
  });

  it("a child starting and answering a lesson records one session", async () => {
    const kid = await family();
    const lesson = await openLesson(kid.agent, kid.id);
    const q = lesson.assessment.questions[0];
    await kid.agent.post("/api/adaptive/lessons/" + lesson.id + "/attempt").send({ questionId: q.questionId, childAnswer: String(q.correctAnswer) });
    const rows = await sessionsOf(kid.id);
    expect(rows.length).toBe(1);
    expect(rows[0].activityCount).toBeGreaterThanOrEqual(2);
  });

  it("answers and starts while a parent views as the child do not count", async () => {
    const kid = await family();
    expect((await kid.parent.post("/api/parent/impersonate/" + kid.id)).status).toBe(200);
    const lesson = await openLesson(kid.parent, kid.id);
    const q = lesson.assessment.questions[0];
    const ans = await kid.parent.post("/api/adaptive/lessons/" + lesson.id + "/attempt").send({ questionId: q.questionId, childAnswer: String(q.correctAnswer) });
    expect(ans.status).toBe(200);
    await kid.parent.post("/api/adaptive/lessons/" + lesson.id + "/start").send({});
    expect((await sessionsOf(kid.id)).length).toBe(0);
  });

  it("splits sessions after more than 30 minutes idle, and not at exactly 30", async () => {
    const kid = await family();
    const t0 = new Date("2026-12-30T15:00:00Z");
    const plus = (min: number) => new Date(t0.getTime() + min * 60_000);
    await recordKidActivity(kid.id, "child", t0);
    await recordKidActivity(kid.id, "child", plus(10));
    await recordKidActivity(kid.id, "child", plus(40)); // 30 after the last play: same session
    expect((await sessionsOf(kid.id)).length).toBe(1);
    await recordKidActivity(kid.id, "child", plus(71)); // 31 idle: new session
    expect((await sessionsOf(kid.id)).length).toBe(2);
    await recordKidActivity(kid.id, "parent", plus(200)); // parent play never counts
    expect((await sessionsOf(kid.id)).length).toBe(2);
  });

  it("the dashboard summary counts this week and the last 4 weeks", async () => {
    const kid = await family();
    const now = new Date();
    await recordKidActivity(kid.id, "child", new Date(now.getTime() - 8 * 86_400_000));
    await recordKidActivity(kid.id, "child", now);
    const summary = await sessionSummary(kid.id, now);
    expect(summary.weeks.length).toBe(4);
    expect(summary.weeks[3].current).toBe(true);
    expect(summary.weeks.reduce((s, w) => s + w.sessions, 0)).toBe(2);
    expect(summary.sessionsThisWeek).toBeGreaterThanOrEqual(1);

    const res = await kid.parent.get("/api/parent/children/" + kid.id + "/sessions");
    expect(res.status).toBe(200);
    expect(res.body.sessionsThisWeek).toBe(summary.sessionsThisWeek);
    expect(res.body.weeks.length).toBe(4);
    expect(res.body.gapMinutes).toBe(30);
  });

  it("only the parent who owns the child can see sessions", async () => {
    const kid = await family();
    const other = await family();
    expect((await other.parent.get("/api/parent/children/" + kid.id + "/sessions")).status).toBe(403);
    expect((await kid.agent.get("/api/parent/children/" + kid.id + "/sessions")).status).toBe(403);
    expect((await request.agent(app).get("/api/parent/children/" + kid.id + "/sessions")).status).toBe(401);
    expect((await kid.parent.get("/api/parent/children/" + kid.id + "/sessions")).status).toBe(200);
  });

  it("K to 3 goals link to real skills and show progress after mastery", async () => {
    const all = await db.select().from(skills);
    const ids = new Set(all.map((s) => s.id));
    for (const grade of ["K", "1", "2", "3"]) {
      const goals = await db.select().from(yearEndGoals).where(eq(yearEndGoals.grade, grade));
      expect(goals.length, "grade " + grade).toBeGreaterThan(0);
      for (const g of goals) {
        expect((g.requiredSkillIds ?? []).length, grade + " " + g.title).toBeGreaterThan(0);
        for (const id of g.requiredSkillIds) expect(ids.has(id)).toBe(true);
      }
    }
    const kid = await family("1");
    const [goal] = (await db.select().from(yearEndGoals).where(eq(yearEndGoals.grade, "1"))).filter((g) => g.subject === "MATH");
    for (const id of goal.requiredSkillIds) {
      await db.insert(childSkillProgress).values({ childId: kid.id, skillId: id, masteryLevel: "FLUENT" });
    }
    const res = await kid.parent.get("/api/curriculum/progression/" + kid.id);
    const row = res.body.yearGoalProgress.find((g: any) => g.goalTitle === goal.title);
    expect(row.progressPercent).toBe(100);
    expect(row.skillsRemaining).toBe(0);
  });

  it("sibling race questions for a grade 7 child come from grade 7 skills", async () => {
    const kid = await family("7");
    const middleIds = new Set(MIDDLE_SCHOOL_SKILLS.filter((s) => s.gradeLevel === "7").map((s) => s.key));
    const qs = await playEngine.siblingQuestions(kid.id, 0);
    expect(qs.length).toBeGreaterThan(0);
    for (const q of qs) {
      const key = String(q.questionId);
      expect(key.startsWith("challenge-")).toBe(true);
    }
    const prompts = new Set(MIDDLE_SCHOOL_SKILLS.filter((s) => s.gradeLevel === "7").flatMap((s) => ["easy", "medium", "hard"].flatMap((l) => s.questions[l as "easy"].map((q) => q.prompt))));
    for (const q of qs) expect(prompts.has(q.prompt), q.prompt).toBe(true);
    expect(middleIds.size).toBeGreaterThan(0);
  });

  it("Values Only grade 7 races never use faith skill questions; faith mode races may", async () => {
    const faithPrompts = new Set(
      MIDDLE_SCHOOL_SKILLS.filter((s) => s.faithOnly && s.gradeLevel === "7").flatMap((s) =>
        ["easy", "medium", "hard"].flatMap((l) => s.questions[l as "easy"].map((q) => q.prompt)),
      ),
    );
    expect(faithPrompts.size).toBeGreaterThan(0);
    const values = await family("7");
    await db.update(childSettings).set({ faithMode: "VALUES_ONLY" }).where(eq(childSettings.childId, values.id));
    for (let round = 0; round < 40; round++) {
      const qs = await playEngine.siblingQuestions(values.id, round);
      for (const q of qs) expect(faithPrompts.has(q.prompt), q.prompt).toBe(false);
    }
  });
});
