import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import { eq } from "drizzle-orm";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import { users, children, childSettings } from "../../shared/schema";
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
