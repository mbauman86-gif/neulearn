import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import { eq } from "drizzle-orm";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import { users, children, childSettings, lessonInstances } from "../../shared/schema";
import { seedSkills } from "../../server/seedSkills";
import { adaptiveEngine } from "../../server/adaptiveEngine";
import { playEngine } from "../../server/playEngine";
import { fallbackCheckForDifficulty, FALLBACK_SETS } from "../../server/difficultyQuestions";

// Round 8, review 2 B: grade 5 and up with default settings start at hard, and the
// built-in hard sets for older kids go beyond 20, so they never see "What is 2 + 2?".
describe("older kids start at hard on the server (review 2, B)", () => {
  let app: any;
  let pinHash: string;

  async function makeChild(grade: string, settings: Record<string, string> = {}) {
    const tag = Math.random().toString(36).slice(2);
    const email = `r8b-${tag}@example.com`;
    await request.agent(app).post("/api/auth/signup").send({ email, password: "password123" });
    const [user] = await db.select().from(users).where(eq(users.email, email));
    const [child] = await db
      .insert(children)
      .values({ parentId: user.id, name: "Kid", grade, username: `r8b-${tag}`, pinHash })
      .returning();
    await db.insert(childSettings).values({ childId: child.id, ...settings });
    const agent = request.agent(app);
    expect((await agent.post("/api/auth/child/login").send({ username: `r8b-${tag}`, pin: "1234" })).status).toBe(200);
    return { id: child.id, agent };
  }

  beforeAll(async () => {
    app = await getTestApp();
    await seedSkills();
    const { seedCurriculumProgressions } = await import("../../server/seedCurriculum");
    await seedCurriculumProgressions();
    pinHash = await bcrypt.hash("1234", 4);
  });

  it("grade 5 and 7 with default stages are hard in math and reading; K stays easy", async () => {
    for (const grade of ["5", "7"]) {
      const kid = await makeChild(grade);
      expect((await adaptiveEngine.previewDifficulty(kid.id, "MATH")).base, grade).toBe("hard");
      expect((await adaptiveEngine.previewDifficulty(kid.id, "READING")).base, grade).toBe("hard");
    }
    const little = await makeChild("K");
    expect((await adaptiveEngine.previewDifficulty(little.id, "MATH")).base).toBe("easy");
    expect((await adaptiveEngine.previewDifficulty(little.id, "READING")).base).toBe("easy");
  });

  it("a parent-chosen stage is respected for an older kid", async () => {
    const kid = await makeChild("7", { mathStage: "within_10" });
    expect((await adaptiveEngine.previewDifficulty(kid.id, "MATH")).base).toBe("medium");
  });

  it("older built-in hard math goes beyond 20 and reading is not letter sounds", () => {
    for (let set = 0; set < FALLBACK_SETS; set++) {
      for (const q of fallbackCheckForDifficulty("MATH", "", "hard", set, true).questions) {
        const nums = (q.prompt.match(/\d+/g) ?? []).map(Number);
        expect(Math.max(...nums), q.prompt).toBeGreaterThanOrEqual(7);
        expect(q.prompt).not.toMatch(/What is [0-5] \+ [0-5]\?/);
      }
      for (const q of fallbackCheckForDifficulty("READING", "", "hard", set, true).questions) {
        expect(q.prompt).not.toMatch(/letter|start with/i);
      }
    }
    // Younger kids keep the same hard sets as before.
    expect(fallbackCheckForDifficulty("MATH", "", "hard", 0, false).questions[0].prompt).toBe("What is 12 + 7?");
  });

  it("a new grade 7 child's sibling race never asks kindergarten questions", async () => {
    const kid = await makeChild("7");
    const prompts: string[] = [];
    for (let round = 0; round < 4; round++) {
      const qs = await playEngine.siblingQuestions(kid.id, round);
      expect(qs.length).toBeGreaterThan(0);
      prompts.push(...qs.map((q) => q.prompt));
    }
    expect(prompts.join(" | ")).not.toMatch(/2 \+ 2|start with|makes the .* sound/);
    expect(prompts.some((p) => /x|\/|of 24|\d{2} [+-] \d{2}/.test(p) || /synonym|prefix|root|opposite|means|example of/i.test(p))).toBe(true);
  });

  it("a new grade 7 child's math and reading lessons are built at hard with older questions", async () => {
    const kid = await makeChild("7");
    const queue = (await kid.agent.get(`/api/daily-queue/${kid.id}`)).body;
    for (const subject of ["MATH", "READING"]) {
      for (const item of queue.items.filter((i: any) => i.subject === subject)) {
        await kid.agent.patch(`/api/daily-queue/${queue.id}/items/${item.id}`).send({ status: "COMPLETED" });
      }
      const next = await kid.agent.post(`/api/daily-queue/${queue.id}/areas/${subject}/next`).send({});
      expect(next.status, subject).toBe(200);
      const [lesson] = await db.select().from(lessonInstances).where(eq(lessonInstances.id, next.body.lessonInstanceId));
      expect(lesson.difficultyUsed, subject).toBe("hard");
      const prompts = ((lesson.assessment as any)?.questions ?? []).map((q: any) => q.prompt).join(" | ");
      expect(prompts.length, subject).toBeGreaterThan(0);
      expect(prompts, subject).not.toMatch(/2 \+ 2|2 \+ 1|start with|makes the .* sound/);
    }
  });
});
