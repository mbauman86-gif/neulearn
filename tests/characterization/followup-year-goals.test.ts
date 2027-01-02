import { KID_GOAL_NAMES, kidGoalName } from "../../shared/kidGoalNames";
import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import { eq, and } from "drizzle-orm";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import { users, children, childSettings, skills, yearEndGoals } from "../../shared/schema";
import { seedSkills } from "../../server/seedSkills";
import { isFaithOnlySkill } from "../../shared/middleSchoolCurriculum";

// Follow-up fix 1: the parent dashboard Year-end goals line must show each goal's own
// meaningful, distinct title (not a bare repeated subject label), and must never reveal a
// faith goal to a Values Only child.
describe("follow-up: year-end goals on the parent summary", () => {
  let app: any;
  let pinHash: string;
  const tag = () => Math.random().toString(36).slice(2);

  async function family(grade: string, faithMode?: string) {
    const t = tag();
    const email = "fug-" + t + "@example.com";
    await request.agent(app).post("/api/auth/signup").send({ email, password: "password123" });
    const [user] = await db.select().from(users).where(eq(users.email, email));
    const [child] = await db
      .insert(children)
      .values({ parentId: user.id, name: "Kid", grade, username: "fug-" + t, pinHash })
      .returning();
    await db.insert(childSettings).values({ childId: child.id, ...(faithMode ? { faithMode } : {}) });
    const parent = request.agent(app);
    await parent.post("/api/auth/login").send({ email, password: "password123" });
    return { id: child.id, parent };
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

  it("each grade's goals have meaningful, distinct titles", async () => {
    for (const grade of ["4", "5", "7"]) {
      const goals = await db.select().from(yearEndGoals).where(eq(yearEndGoals.grade, grade));
      const titles = goals.map((g) => g.title);
      expect(titles.length, "grade " + grade).toBeGreaterThan(1);
      for (const t of titles) expect(t.trim().length, grade).toBeGreaterThan(0);
      // Distinct: no two goals share a title (the old line showed repeated subject labels).
      expect(new Set(titles).size, "grade " + grade + " distinct").toBe(titles.length);
    }
  });

  it("a faith-only goal is hidden for Values Only and shown for a faith child", async () => {
    const all = await db.select().from(skills);
    const faithSkills = all.filter((s) => isFaithOnlySkill(s) && s.gradeLevel === "7");
    expect(faithSkills.length).toBeGreaterThan(0);

    // A goal whose required skills are all faith-only: a faith goal.
    await db.insert(yearEndGoals).values({
      subject: "CHARACTER",
      grade: "7",
      title: "Grow in faith",
      description: "A faith-only goal for this test",
      orderInSubject: 99,
      requiredSkillIds: faithSkills.map((s) => s.id),
    });

    const values = await family("7", "VALUES_ONLY");
    const faith = await family("7", "FAITH_FORWARD");

    const vBody = (await values.parent.get("/api/curriculum/progression/" + values.id)).body;
    const fBody = (await faith.parent.get("/api/curriculum/progression/" + faith.id)).body;

    const vTitles = vBody.yearGoalProgress.map((g: any) => g.goalTitle);
    const fTitles = fBody.yearGoalProgress.map((g: any) => g.goalTitle);
    expect(vTitles).not.toContain("Grow in faith");
    expect(fTitles).toContain("Grow in faith");
  });

  it("Values Only excludes faith-only skills from a goal's denominator", async () => {
    const all = await db.select().from(skills);
    const faithSkill = all.find((s) => isFaithOnlySkill(s) && s.gradeLevel === "7")!;
    const mathSkills = all.filter((s) => s.subject === "MATH" && s.gradeLevel === "7").slice(0, 3);
    expect(mathSkills.length).toBe(3);

    // A mixed goal: 3 math skills + 1 faith-only skill.
    const [goal] = await db
      .insert(yearEndGoals)
      .values({
        subject: "MATH",
        grade: "7",
        title: "Mixed goal for denominator test",
        description: "mixed",
        orderInSubject: 98,
        requiredSkillIds: [...mathSkills.map((s) => s.id), faithSkill.id],
      })
      .returning();

    const values = await family("7", "VALUES_ONLY");
    const faith = await family("7", "FAITH_FORWARD");

    const vRow = (await values.parent.get("/api/curriculum/progression/" + values.id)).body.yearGoalProgress.find(
      (g: any) => g.goalTitle === goal.title,
    );
    const fRow = (await faith.parent.get("/api/curriculum/progression/" + faith.id)).body.yearGoalProgress.find(
      (g: any) => g.goalTitle === goal.title,
    );
    // Values Only counts 3 skills; the faith child counts all 4.
    expect(vRow.skillsRemaining).toBe(3);
    expect(fRow.skillsRemaining).toBe(4);
  });
  it("every seeded goal has a short, distinct kid-friendly name", async () => {
    const all = await db.select().from(yearEndGoals);
    for (const grade of ["K", "1", "2", "3", "4", "5", "6", "7", "8"]) {
      const seeded = all.filter((g) => g.grade === grade && g.title !== "Grow in faith" && g.title !== "Mixed goal for denominator test");
      const shown = seeded.map((g) => kidGoalName(g.title));
      for (const g of seeded) expect(KID_GOAL_NAMES[g.title], g.grade + " " + g.title).toBeTruthy();
      expect(new Set(shown).size).toBe(shown.length);
      for (const name of shown) {
        expect(name.length).toBeLessThanOrEqual(40);
        expect(name).not.toMatch(/emergent|fluently|_/i);
      }
    }
    expect(kidGoalName("Count to 100 fluently")).toBe("Count to 100");
  });
});
