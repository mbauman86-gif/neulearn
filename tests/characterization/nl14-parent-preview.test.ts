import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { getTestApp } from "../setup/testApp";
import { db, pool } from "../../server/db";
import { children, lessonInstances, lessonAttempts, dailyQueues } from "../../shared/schema";
import { storage } from "../../server/storage";
import { seedSkills } from "../../server/seedSkills";

describe("NL-14 G1 parent preview", () => {
  let app: any;
  beforeAll(async () => { app = await getTestApp(); await seedSkills(); });

  async function snapshot(childId: string) {
    const tables = await pool.query(
      "select c.table_name from information_schema.columns c join information_schema.tables t on t.table_name=c.table_name and t.table_schema=c.table_schema where c.table_schema='public' and c.column_name='child_id' and t.table_type='BASE TABLE' order by c.table_name",
    );
    const out: Record<string, unknown> = {};
    for (const { table_name } of tables.rows) {
      if (["lesson_attempts", "child_data_access_log"].includes(table_name)) continue;
      const rows = await pool.query('select row_to_json(t) as row from "' + table_name + '" t where child_id=$1', [childId]);
      out[table_name] = rows.rows.map((r) => JSON.stringify(r.row)).sort();
    }
    return out;
  }

  it("labels parent answers, records no progress, and leaves the lesson for the child", async () => {
    const tag = Math.random().toString(36).slice(2);
    const parent = request.agent(app);
    await parent.post("/api/auth/signup").send({ email: "preview-" + tag + "@example.com", password: "password123" });
    const username = "preview-" + tag;
    const created = await parent.post("/api/children").send({
      name: "Preview Kid", grade: "K", username, pin: "1234", faithMode: "VALUES_ONLY", learningStyle: "BALANCED",
    });
    expect(created.status).toBe(200);
    const childId = created.body.id as string;
    const skill = (await storage.getAllSkills()).find((s) => s.name === "Count to 10")!;
    const gen = await parent.post("/api/adaptive/lessons/generate").send({ childId, subject: "MATH", skillId: skill.id });
    expect(gen.status).toBe(200);
    const lessonId = gen.body.id as string;
    const questions = [
      { questionId: "q1", prompt: "Which is bigger?", type: "choice", options: ["2", "9"], correctAnswer: "9", hint: "Count up." },
      { questionId: "q2", prompt: "Which is smaller?", type: "choice", options: ["1", "8"], correctAnswer: "1", hint: "Count up." },
    ];
    await db.update(lessonInstances).set({ assessment: { questions } as any }).where(eq(lessonInstances.id, lessonId));

    const qr = await parent.get("/api/daily-queue/" + childId);
    const queue = qr.body;
    await db.update(dailyQueues).set({
      items: [{ id: "preview-item", type: "CORE_LEARNING", skillId: skill.id, subject: "MATH", description: "Count to 10",
        estimatedMinutes: 5, status: "PENDING", order: 1, lessonInstanceId: lessonId }],
    }).where(eq(dailyQueues.id, queue.id));

    expect((await parent.post("/api/parent/impersonate/" + childId).send({})).status).toBe(200);
    const before = await snapshot(childId);

    expect((await parent.post("/api/adaptive/lessons/" + lessonId + "/start").send({})).status).toBe(200);
    for (const [questionId, childAnswer] of [["q1", "2"], ["q2", "1"]]) {
      const a = await parent.post("/api/adaptive/lessons/" + lessonId + "/attempt").send({ questionId, childAnswer });
      expect(a.status).toBe(200);
      expect(a.body).toMatchObject({ answeredBy: "parent", scored: false });
    }
    const skipped = await parent.post("/api/adaptive/lessons/" + lessonId + "/attempt")
      .send({ questionId: "q1", childAnswer: "", skipForParent: true });
    expect(skipped.body).toMatchObject({ answeredBy: "parent", scored: false });
    expect((await parent.post("/api/intervention/manual").send({ lessonId, request: "stuck" })).status).toBe(200);
    expect((await parent.patch("/api/adaptive/lessons/" + lessonId + "/progress")
      .send({ progressStepIndex: 1, progressState: { currentPhase: "try" } })).status).toBe(200);

    const done = await parent.post("/api/adaptive/lessons/" + lessonId + "/complete").send({});
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ parentPreview: true, completedBy: "parent", scored: false, pointsEarned: 0, treasures: [] });
    expect((await parent.patch("/api/daily-queue/" + queue.id + "/items/preview-item").send({ status: "COMPLETED" })).status).toBe(200);

    expect(await snapshot(childId)).toEqual(before);
    const attempts = await db.select().from(lessonAttempts).where(eq(lessonAttempts.lessonInstanceId, lessonId));
    expect(attempts).toHaveLength(3);
    expect(attempts.every((a) => a.answeredBy === "parent")).toBe(true);

    await parent.post("/api/parent/impersonation/stop").send({});
    const evidence = await parent.get("/api/parent/children/" + childId + "/skill-evidence/" + skill.id);
    expect(evidence.status).toBe(200);
    // G5: parent answers are listed separately and add no practice day.
    expect(evidence.body.breakdown).toMatchObject({ finishedLessons: 0, parentAnswers: 3, levelTotal: 0, levelRight: 0, levelDays: 0, days: [] });
    expect(JSON.stringify(evidence.body)).toContain('"byParent":true');

    const [kid] = await db.select().from(children).where(eq(children.id, childId));
    const child = request.agent(app);
    expect((await child.post("/api/auth/child/login").send({ username: kid.username, pin: "1234" })).status).toBe(200);
    const answer = await child.post("/api/adaptive/lessons/" + lessonId + "/attempt").send({ questionId: "q1", childAnswer: "9" });
    expect(answer.body).toMatchObject({ answeredBy: "child", scored: true, attemptNumber: 1, isCorrect: true });
    const finished = await child.post("/api/adaptive/lessons/" + lessonId + "/complete").send({});
    expect(finished.status).toBe(200);
    expect(finished.body.parentPreview).toBeUndefined();
    expect((await storage.getLessonInstanceById(lessonId))?.status).toBe("COMPLETED");
    expect((await storage.getChildSkillProgress(childId)).some((p) => p.skillId === skill.id && p.attemptCount > 0)).toBe(true);
  });
});
