import { beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import pg from "pg";
import { getTestApp } from "../setup/testApp";
import { storage } from "../../server/storage";
import { seedSkills } from "../../server/seedSkills";
import { progressionEngine } from "../../server/progressionEngine";

describe("NL-14 batch B redundant queries", () => {
  let app: any;
  beforeAll(async () => { app = await getTestApp(); await seedSkills(); });

  async function family(grade = "K") {
    const tag = Math.random().toString(36).slice(2);
    const parent = request.agent(app);
    await parent.post("/api/auth/signup").send({ email: "queries-" + tag + "@example.com", password: "password123" });
    const created = await parent.post("/api/children").send({
      name: "Query Kid", grade, username: "queries-" + tag, pin: "1234", faithMode: "VALUES_ONLY", learningStyle: "BALANCED",
    });
    expect(created.status).toBe(200);
    return { parent, childId: created.body.id as string, username: "queries-" + tag };
  }

  it("G18: calculates progression without the unused skill count", async () => {
    const f = await family();
    const queries: string[] = [];
    const original = pg.Client.prototype.query;
    const spy = vi.spyOn(pg.Client.prototype, "query").mockImplementation(function (this: any, ...args: any[]) {
      const q = args[0];
      queries.push(typeof q === "string" ? q : q?.text ?? "");
      return (original as any).apply(this, args);
    } as any);
    try {
      const context = await progressionEngine.getProgressionContext(f.childId, "K");
      expect(context.childId).toBe(f.childId);
      expect(context.currentStrands.length).toBeGreaterThan(0);
      expect(context.currentStrands.every((s) => s.progressPercent >= 0 && s.progressPercent <= 100)).toBe(true);
    } finally {
      spy.mockRestore();
    }
    expect(queries.some((q) => q.includes('from "skills"'))).toBe(true);
    expect(queries.filter((q) => /^select count\(\*\) from "skills"/i.test(q))).toEqual([]);
  });

  it("G19: opening a lesson reuses the child loaded for authorization", async () => {
    const f = await family("5");
    const other = await family();
    const skill = (await storage.getAllSkills()).find((s) => s.subject === "MATH")!;
    const gen = await f.parent.post("/api/adaptive/lessons/generate").send({ childId: f.childId, subject: "MATH", skillId: skill.id });
    expect(gen.status).toBe(200);
    const url = "/api/adaptive/lessons/" + gen.body.id;
    const spy = vi.spyOn(storage, "getChildById");
    try {
      const parentRead = await f.parent.get(url);
      expect(parentRead.status).toBe(200);
      expect(parentRead.body.olderKidVisual).toBe(true);
      // The parent is checking the lesson outside View as Child, so the response filter
      // does its own query; storage should load this child only once.
      expect(spy.mock.calls.filter(([id]) => id === f.childId)).toHaveLength(1);

      spy.mockClear();
      expect((await other.parent.get(url)).status).toBe(403);

      const kid = request.agent(app);
      expect((await kid.post("/api/auth/child/login").send({ username: f.username, pin: "1234" })).status).toBe(200);
      spy.mockClear();
      const childRead = await kid.get(url);
      expect(childRead.status).toBe(200);
      expect(childRead.body.olderKidVisual).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });
});
