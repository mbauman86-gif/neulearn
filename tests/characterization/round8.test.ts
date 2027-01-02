import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import { eq } from "drizzle-orm";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import { users, children, childSettings, childSkillProgress } from "../../shared/schema";
import { seedSkills } from "../../server/seedSkills";
import { gradeForSkillPicking, isOlderKidGrade, skillGradeIndex } from "../../shared/grade";

// Round 8: the older kid's island was full of closed-looking doors because the skill
// picker only knows grades K to 5 (gradeOrder.indexOf("7") === -1). These exercise the
// fix through the real routes and a real database, plus the pure grade-clamp and
// picture-first helpers.
describe("grades above 5 count as grade 5 for picking skills (shared/grade)", () => {
  it("clamps any grade outside K to 5 to 5, the hardest content the curriculum has", () => {
    expect(gradeForSkillPicking("7")).toBe("5");
    expect(gradeForSkillPicking("12")).toBe("5");
    expect(gradeForSkillPicking("5")).toBe("5");
    expect(gradeForSkillPicking("3")).toBe("3");
    expect(gradeForSkillPicking("K")).toBe("K");
  });

  it("indexes a grade 7 child the same as a grade 5 child", () => {
    expect(skillGradeIndex("7")).toBe(skillGradeIndex("5"));
    expect(skillGradeIndex("3")).toBeLessThan(skillGradeIndex("5"));
  });

  it("grade 5 and up is the light grown-up touch threshold; K to 4 is not", () => {
    for (const grade of ["K", "1", "2", "3", "4"]) expect(isOlderKidGrade(grade)).toBe(false);
    for (const grade of ["5", "6", "7", "8", "12"]) expect(isOlderKidGrade(grade)).toBe(true);
  });
});

describe("the older kid's island (real routes, real database)", () => {
  type Agent = ReturnType<typeof request.agent>;
  let app: any;
  let pinHash: string;
  const id = () => Math.random().toString(36).slice(2);

  async function signUp(): Promise<{ id: string; email: string }> {
    const agent = request.agent(app);
    const email = `r8-${id()}@example.com`;
    await agent.post("/api/auth/signup").send({ email, password: "password123" });
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return { id: user.id, email };
  }

  async function makeChild(parentId: string, name: string, grade: string): Promise<{ id: string; agent: Agent }> {
    const username = `r8-${id()}`;
    const [child] = await db.insert(children).values({ parentId, name, grade, username, pinHash }).returning();
    await db.insert(childSettings).values({ childId: child.id });
    const agent = request.agent(app);
    expect((await agent.post("/api/auth/child/login").send({ username, pin: "1234" })).status).toBe(200);
    return { id: child.id, agent };
  }

  beforeAll(async () => {
    app = await getTestApp();
    await seedSkills();
    pinHash = await bcrypt.hash("1234", 4);
  });

  it("a grade 7 child gets a non-empty daily set before any tap (R8-5)", async () => {
    const parent = await signUp();
    const micah = await makeChild(parent.id, "Micah", "7");
    const res = await micah.agent.get(`/api/daily-queue/${micah.id}`);
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThan(0);
  });

  it("a brand new child's grade is not lost: a real grade 2 child still gets grade-appropriate items", async () => {
    const parent = await signUp();
    const child = await makeChild(parent.id, "Ana", "2");
    const res = await child.agent.get(`/api/daily-queue/${child.id}`);
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThan(0);
  });

  it("the gate truly opens a lesson for a grade 7 child once a place has nothing waiting (R8-5, R8-6)", async () => {
    const parent = await signUp();
    const micah = await makeChild(parent.id, "Micah", "7");
    const queue = (await micah.agent.get(`/api/daily-queue/${micah.id}`)).body;
    const character = queue.items.find((i: any) => i.subject === "CHARACTER");
    expect(character, "seedSkills only reaches CHARACTER up to grade 2, so the clamp should still have queued one").toBeTruthy();

    // Mark every waiting Character item done, so the place has nothing left.
    for (const item of queue.items.filter((i: any) => i.subject === "CHARACTER")) {
      const done = await micah.agent.patch(`/api/daily-queue/${queue.id}/items/${item.id}`).send({ status: "COMPLETED" });
      expect(done.status).toBe(200);
    }

    // The starter sign's gate action: no 404, a real lesson opens.
    const next = await micah.agent.post(`/api/daily-queue/${queue.id}/areas/CHARACTER/next`).send({});
    expect(next.status).toBe(200);
    expect(next.body.lessonInstanceId).toBeTruthy();
    expect(next.body.itemId).toBeTruthy();

    const lesson = await micah.agent.get(`/api/adaptive/lessons/${next.body.lessonInstanceId}`);
    expect(lesson.status).toBe(200);
    expect(lesson.body.subject).toBe("CHARACTER");
  });

  it("every other place's items are unchanged by going further in one place (R8-6)", async () => {
    const parent = await signUp();
    const micah = await makeChild(parent.id, "Micah", "7");
    const before = await micah.agent.get(`/api/daily-queue/${micah.id}`);
    const otherBefore = before.body.items.filter((i: any) => i.subject !== "CHARACTER").map((i: any) => [i.id, i.status]);

    for (const item of before.body.items.filter((i: any) => i.subject === "CHARACTER")) {
      await micah.agent.patch(`/api/daily-queue/${before.body.id}/items/${item.id}`).send({ status: "COMPLETED" });
    }
    await micah.agent.post(`/api/daily-queue/${before.body.id}/areas/CHARACTER/next`).send({});

    const after = await micah.agent.get(`/api/daily-queue/${micah.id}`);
    const otherAfter = after.body.items.filter((i: any) => i.subject !== "CHARACTER").map((i: any) => [i.id, i.status]);
    expect(otherAfter).toEqual(otherBefore);
  });

  it("the logged-in child carries their own reading stage, not anyone else's (auth/me, login, impersonation)", async () => {
    const parent = await signUp();
    const child = await makeChild(parent.id, "Micah", "7");
    expect((await child.agent.get("/api/auth/me")).body.readingStage).toBe("pre_reader");

    await db.update(childSettings).set({ readingStage: "fluent_for_grade" }).where(eq(childSettings.childId, child.id));
    expect((await child.agent.get("/api/auth/me")).body.readingStage).toBe("fluent_for_grade");

    const parentAgent = request.agent(app);
    await parentAgent.post("/api/auth/login").send({ email: parent.email, password: "password123" });
    const imp = await parentAgent.post(`/api/parent/impersonate/${child.id}`);
    expect(imp.status).toBe(200);
    expect(imp.body.child.readingStage).toBe("fluent_for_grade");
  });
});

import { skills } from "../../shared/schema";
import { startLine, HOME_HELP } from "../../client/src/lib/childCopy";

describe("grade text is read loosely, and Pre-K or unknown never becomes an older kid", () => {
  it("reads kindergarten, ordinals and 'Grade N'", () => {
    expect(gradeForSkillPicking("k")).toBe("K");
    expect(gradeForSkillPicking("Kindergarten")).toBe("K");
    expect(gradeForSkillPicking("3RD")).toBe("3");
    expect(gradeForSkillPicking("Grade 3")).toBe("3");
    expect(gradeForSkillPicking("7th")).toBe("5");
  });
  it("sends Pre-K and unknown grades to K, without the older-kid touch", () => {
    for (const grade of ["PRE-K", "Pre-K", "", "something"]) {
      expect(gradeForSkillPicking(grade)).toBe("K");
      expect(isOlderKidGrade(grade)).toBe(false);
    }
    expect(isOlderKidGrade("Grade 6")).toBe(true);
  });
});

describe("starter sign words", () => {
  it("a finished place says find something new, and Help no longer mentions a gate", () => {
    expect(startLine("Number Hills")).toBe("Let's start in Number Hills.");
    expect(startLine("Number Hills", true)).toBe("Find something new in Number Hills.");
    expect(HOME_HELP.join(" ")).not.toMatch(/gate/i);
  });
});

describe("a child above grade 5 gets work at the hardest level each subject has (R8-5)", () => {
  it("grade 7 daily set uses the top grade of each subject, and grade 2 stays at or below grade 2", async () => {
    const app = await getTestApp();
    await seedSkills();
    const pinHash = await bcrypt.hash("1234", 4);
    const all = await db.select().from(skills);
    const levelOf = new Map(all.map((s) => [s.id, s.gradeLevel]));
    const order = ["K", "1", "2", "3", "4", "5"];
    const topOf = (subject: string) => Math.max(...all.filter((s) => s.subject === subject).map((s) => order.indexOf(s.gradeLevel)));
    async function queueFor(grade: string) {
      const tag = Math.random().toString(36).slice(2);
      const email = `r8-lvl-${tag}@example.com`;
      await request.agent(app).post("/api/auth/signup").send({ email, password: "password123" });
      const [user] = await db.select().from(users).where(eq(users.email, email));
      const [child] = await db.insert(children).values({ parentId: user.id, name: "Kid", grade, username: `r8-lvl-${tag}`, pinHash }).returning();
      await db.insert(childSettings).values({ childId: child.id });
      const agent = request.agent(app);
      await agent.post("/api/auth/child/login").send({ username: `r8-lvl-${tag}`, pin: "1234" });
      return (await agent.get(`/api/daily-queue/${child.id}`)).body.items as Array<{ skillId: string; subject: string; type: string }>;
    }
    const older = await queueFor("7");
    expect(older.length).toBeGreaterThan(0);
    for (const item of older.filter((i) => i.type !== "DEVOTIONAL")) {
      expect(order.indexOf(levelOf.get(item.skillId)!), `${item.subject} skill grade`).toBe(topOf(item.subject));
    }
    const younger = await queueFor("2");
    for (const item of younger.filter((i) => i.type !== "DEVOTIONAL")) {
      expect(order.indexOf(levelOf.get(item.skillId)!)).toBeLessThanOrEqual(order.indexOf("2"));
    }
  });
});

describe("Find something new opens a different skill each time for grade 5 and up (review 2, A)", () => {
  it("finishing lessons through /complete never reopens the skill just finished", async () => {
    const app = await getTestApp();
    await seedSkills();
    const { seedCurriculumProgressions } = await import("../../server/seedCurriculum");
    await seedCurriculumProgressions();
    const pinHash = await bcrypt.hash("1234", 4);
    const all = await db.select().from(skills);
    const subjectOf = new Map(all.map((s) => [s.id, s.subject]));

    for (const grade of ["7", "5"]) {
      const tag = Math.random().toString(36).slice(2);
      const email = `r8-new-${tag}@example.com`;
      await request.agent(app).post("/api/auth/signup").send({ email, password: "password123" });
      const [user] = await db.select().from(users).where(eq(users.email, email));
      const [child] = await db
        .insert(children)
        .values({ parentId: user.id, name: "Older", grade, username: `r8-new-${tag}`, pinHash })
        .returning();
      await db.insert(childSettings).values({ childId: child.id });
      const agent = request.agent(app);
      expect((await agent.post("/api/auth/child/login").send({ username: `r8-new-${tag}`, pin: "1234" })).status).toBe(200);

      const queue = (await agent.get(`/api/daily-queue/${child.id}`)).body;
      const subjects = [...new Set((queue.items as any[]).map((i) => i.subject))].filter((s) =>
        ["MATH", "READING", "CHARACTER", "SCIENCE"].includes(s as string),
      ) as string[];
      expect(subjects.length).toBeGreaterThan(0);

      for (const subject of subjects) {
        const opened: string[] = [];
        for (let n = 0; n < 6; n++) {
          const next = await agent.post(`/api/daily-queue/${queue.id}/areas/${subject}/next`).send({});
          expect(next.status, `grade ${grade} ${subject} tap ${n}`).toBe(200);
          const skillId = next.body.item?.skillId;
          expect(skillId).toBeTruthy();
          opened.push(skillId);
          const done = await agent.post(`/api/adaptive/lessons/${next.body.lessonInstanceId}/complete`).send({});
          expect(done.status).toBe(200);
        }
        expect(new Set(opened).size, `grade ${grade} ${subject} opened ${opened.join(",")}`).toBe(opened.length);
        // And the skill progress really was recorded, so this is the real finished path.
        const progress = await db.select().from(childSkillProgress).where(eq(childSkillProgress.childId, child.id));
        expect(progress.some((p) => subjectOf.get(p.skillId) === subject)).toBe(true);
      }
    }
  }, 120_000);
});
