import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { readFileSync } from "node:fs";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import { childSettings, lessonInstances, dailyQueues } from "../../shared/schema";
import { seedSkills } from "../../server/seedSkills";
import { FAITH_OPTIONS, filterFaithContent } from "../../shared/faithFilter";

describe("NL-14 G4 Values Only", () => {
  let app: any;
  const tag = () => Math.random().toString(36).slice(2);
  beforeAll(async () => { app = await getTestApp(); await seedSkills(); });

  async function setup() {
    const parent = request.agent(app);
    await parent.post("/api/auth/signup").send({ email: "nl14-" + tag() + "@example.com", password: "password123" });
    const username = "nl14-" + tag();
    const created = await parent.post("/api/children").send({
      name: "Kid", grade: "K", username, pin: "1234", faithMode: "FAITH_FORWARD", learningStyle: "BALANCED",
    });
    expect(created.status).toBe(200);
    const childId = created.body.id as string;
    const gen = await parent.post("/api/adaptive/lessons/generate").send({ childId, subject: "MATH" });
    expect(gen.status).toBe(200);
    const lessonId = gen.body.id as string;
    await db.update(lessonInstances).set({
      teachPhase: { conceptExplanation: "Count the apples. God gives us wisdom.", workedExample: { problem: "Count to five.", steps: [], answer: "Five." } } as any,
    }).where(eq(lessonInstances.id, lessonId));
    return { parent, childId, lessonId, username };
  }

  it("removes faith from older lessons, lists, queues and devotionals after switching, without changing stored lessons", async () => {
    const f = await setup();
    const before = await f.parent.get("/api/adaptive/lessons/" + f.lessonId);
    expect(before.body.faithAllowed).toBe(true);
    expect(before.body.faithIntegration.scripture).toBeTruthy();

    const queue = await f.parent.get("/api/daily-queue/" + f.childId);
    expect(queue.status).toBe(200);
    await db.update(dailyQueues).set({
      items: [...queue.body.items, {
        id: "old-devotional", type: "DEVOTIONAL", description: "Morning verse", estimatedMinutes: 5, status: "PENDING", order: 99,
      }, {
        id: "old-faith", type: "CORE_LEARNING", skillName: "Trusting God for Wisdom", subject: "CHARACTER",
        description: "Trusting God for Wisdom", estimatedMinutes: 5, status: "PENDING", order: 100,
      }],
    }).where(eq(dailyQueues.id, queue.body.id));

    const [oldFaith] = await db.select().from(lessonInstances).where(eq(lessonInstances.id, f.lessonId));
    const { id: _id, ...copy } = oldFaith;
    const [faithLesson] = await db.insert(lessonInstances).values({
      ...copy, subject: "CHARACTER", targetSkillName: "Trusting God for Wisdom", title: "Trusting God for Wisdom",
    }).returning();

    await db.update(childSettings).set({ faithMode: "VALUES_ONLY" }).where(eq(childSettings.childId, f.childId));

    const child = request.agent(app);
    expect((await child.post("/api/auth/child/login").send({ username: f.username, pin: "1234" })).status).toBe(200);
    const viewing = f.parent;
    for (const agent of [viewing, child]) {
      const lesson = await agent.get("/api/adaptive/lessons/" + f.lessonId);
      expect(lesson.status).toBe(200);
      expect(lesson.body.faithAllowed).toBe(false);
      expect(lesson.body.faithIntegration).toEqual({});
      expect(lesson.body.teachPhase.conceptExplanation).toBe("Count the apples.");
      expect((await agent.get("/api/adaptive/lessons/" + faithLesson.id)).status).toBe(404);
      for (const url of [
        "/api/adaptive/lessons/today/" + f.childId,
        "/api/adaptive/lessons/all/" + f.childId,
        "/api/daily-queue/" + f.childId,
        "/api/world/" + f.childId,
      ]) {
        const res = await agent.get(url);
        expect(res.status, url).toBe(200);
        const text = JSON.stringify(res.body);
        expect(text, url).not.toContain("old-devotional");
        expect(text, url).not.toContain("Trusting God for Wisdom");
        expect(text, url).not.toMatch(/\b(Proverbs|Jesus)\b/);
      }
      expect((await agent.get("/api/children/" + f.childId + "/devotional")).status).toBe(404);
      expect((await agent.get("/api/world/" + f.childId + "/quiet-hill")).status).toBe(404);
      if (agent === child) expect((await agent.post("/api/audio-cache").send({ text: "Jesus loves us." })).status).toBe(404);
    }
    expect((await viewing.post("/api/parent/impersonate/" + f.childId).send({})).status).toBe(200);
    expect((await viewing.get("/api/adaptive/lessons/" + f.lessonId)).body.faithIntegration).toEqual({});
    expect((await viewing.post("/api/audio-cache").send({ text: "Jesus loves us." })).status).toBe(404);

    const [stored] = await db.select().from(lessonInstances).where(eq(lessonInstances.id, f.lessonId));
    expect(stored.faithIntegration.scripture).toBeTruthy();

    await db.update(childSettings).set({ faithMode: "FULL_DISCIPLESHIP" }).where(eq(childSettings.childId, f.childId));
    const restored = await child.get("/api/adaptive/lessons/" + f.lessonId);
    expect(restored.body.faithAllowed).toBe(true);
    expect(restored.body.faithIntegration.scripture).toBeTruthy();
  });

  it("keeps siblings separate and explains every faith option", async () => {
    const f = await setup();
    const other = await f.parent.post("/api/children").send({
      name: "Other", grade: "K", username: "nl14-" + tag(), pin: "1234", faithMode: "VALUES_ONLY", learningStyle: "BALANCED",
    });
    const gen = await f.parent.post("/api/adaptive/lessons/generate").send({ childId: other.body.id, subject: "MATH" });
    expect(gen.body.faithIntegration).toEqual({});
    const list = await f.parent.get("/api/adaptive/lessons/all/" + f.childId);
    expect(list.body[0].faithIntegration.scripture).toBeTruthy();

    expect(FAITH_OPTIONS.map((o) => o.value)).toEqual(["FULL_DISCIPLESHIP", "FAITH_FORWARD", "VALUES_ONLY"]);
    for (const o of FAITH_OPTIONS) {
      expect(o.description.length).toBeGreaterThan(40);
      expect(o.description).not.toMatch(/[\u2013\u2014]/);
    }
    expect(readFileSync("client/src/components/EditChildDialog.tsx", "utf8")).toContain("<FaithOptionDescriptions");
    const filtered = filterFaithContent({ items: [
      { type: "DEVOTIONAL", description: "Bible" },
      { type: "CORE_LEARNING", description: "Count to ten" },
    ] }, { hide: true });
    expect(filtered.items).toHaveLength(1);
  });
});
