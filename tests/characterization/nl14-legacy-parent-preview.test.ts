import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { getTestApp } from "../setup/testApp";
import { pool } from "../../server/db";
import { storage } from "../../server/storage";
import { seedSkills } from "../../server/seedSkills";

// NL-14 G1 follow-up: legacy write paths must not score while a parent views as the child.
describe("NL-14 G1 legacy parent preview paths", () => {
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
    const taskRows = await pool.query("select row_to_json(t) as row from tasks t where child_id=$1", [childId]);
    out.tasks = taskRows.rows.map((r) => JSON.stringify(r.row)).sort();
    return out;
  }

  it("legacy task, mastery check, skip, resume and journey writes leave the child unchanged in parent view", async () => {
    const tag = Math.random().toString(36).slice(2);
    const parent = request.agent(app);
    await parent.post("/api/auth/signup").send({ email: "legacy-" + tag + "@example.com", password: "password123" });
    const username = "legacy-" + tag;
    const created = await parent.post("/api/children").send({
      name: "Legacy Kid", grade: "K", username, pin: "1234", faithMode: "VALUES_ONLY", learningStyle: "BALANCED",
    });
    expect(created.status).toBe(200);
    const childId = created.body.id as string;

    const plan = await pool.query(
      "insert into plans (child_id, type, start_date) values ($1, 'DAILY', $2) returning id",
      [childId, new Date().toISOString().slice(0, 10)],
    );
    const taskIds: string[] = [];
    for (const title of ["Count apples", "Count blocks", "Count shells"]) {
      const t = await pool.query(
        "insert into tasks (plan_id, child_id, date, subject, title, objective, activity_type, instructions_for_child) values ($1, $2, $3, 'MATH', $4, 'Count', 'PRACTICE', 'Count them') returning id",
        [plan.rows[0].id, childId, new Date().toISOString().slice(0, 10), title],
      );
      taskIds.push(t.rows[0].id);
    }

    const mkLesson = async (status: string, kind = "PRACTICE") => (await pool.query(
      "insert into lesson_instances (child_id, difficulty_used, mode_used, subject, title, objective, target_skill_name, steps, assessment, status, date, kind) values ($1, 'easy', 'hands_on', 'MATH', 'Count to 10', 'Count to 10', 'Count to 10', '[]'::json, $2::json, $3, $4, $5) returning id",
      [childId, JSON.stringify({ questions: [{ questionId: "q1", prompt: "Which is bigger?", type: "choice", options: ["2", "9"], correctAnswer: "9" }] }), status, new Date().toISOString().slice(0, 10), kind],
    )).rows[0].id as string;
    const readyLesson = await mkLesson("READY");
    const skippedLesson = await mkLesson("SKIPPED");
    const checkLesson = await mkLesson("IN_PROGRESS", "MASTERY_CHECK");
    await pool.query(
      "insert into lesson_attempts (lesson_instance_id, child_id, question_id, child_answer, correct_answer, is_correct, attempt_number, answered_by) values ($1, $2, 'q1', '9', '9', true, 1, 'parent')",
      [checkLesson, childId],
    );

    expect((await parent.post("/api/parent/impersonate/" + childId).send({})).status).toBe(200);
    const before = await snapshot(childId);

    const c1 = await parent.post("/api/tasks/complete").send({ taskId: taskIds[0] });
    expect(c1.status).toBe(200);
    expect(c1.body).toMatchObject({ parentPreview: true, scored: false, pointsEarned: 0 });
    const c2 = await parent.post("/api/tasks/" + taskIds[1] + "/outcome").send({ quizAnswers: [] });
    expect(c2.status).toBe(200);
    expect(c2.body).toMatchObject({ parentPreview: true, scored: false });

    const score = await parent.post("/api/mastery-check/" + checkLesson + "/score").send({});
    expect(score.status).toBe(200);
    expect(score.body).toMatchObject({ parentPreview: true, scored: false, totalCount: 0 });

    expect((await parent.post("/api/adaptive/lessons/" + readyLesson + "/skip").send({ reason: "later" })).body.parentPreview).toBe(true);
    expect((await parent.post("/api/adaptive/lessons/" + skippedLesson + "/resume").send({})).body.parentPreview).toBe(true);

    expect(await snapshot(childId)).toEqual(before);
    expect((await storage.getLessonInstanceById(readyLesson))?.status).toBe("READY");
    expect((await storage.getLessonInstanceById(skippedLesson))?.status).toBe("SKIPPED");

    // The child, signed in directly, still completes a task and earns points.
    await parent.post("/api/parent/impersonation/stop").send({});
    const child = request.agent(app);
    const login = await child.post("/api/auth/child/login").send({ username, pin: "1234" });
    expect(login.status).toBe(200);
    const done = await child.post("/api/tasks/complete").send({ taskId: taskIds[2] });
    expect(done.status).toBe(200);
    expect(done.body.parentPreview).toBeUndefined();
    expect(done.body.pointsEarned).toBeGreaterThan(0);
    expect((await child.post("/api/adaptive/lessons/" + readyLesson + "/skip").send({ reason: "later" })).status).toBe(200);
    expect((await storage.getLessonInstanceById(readyLesson))?.status).toBe("SKIPPED");
  });

  it("a parent recording a task outcome from the parent side still works", async () => {
    const tag = Math.random().toString(36).slice(2);
    const parent = request.agent(app);
    await parent.post("/api/auth/signup").send({ email: "outcome-" + tag + "@example.com", password: "password123" });
    const created = await parent.post("/api/children").send({
      name: "Outcome Kid", grade: "K", username: "outcome-" + tag, pin: "1234", faithMode: "VALUES_ONLY", learningStyle: "BALANCED",
    });
    const childId = created.body.id as string;
    const plan = await pool.query(
      "insert into plans (child_id, type, start_date) values ($1, 'DAILY', $2) returning id",
      [childId, new Date().toISOString().slice(0, 10)],
    );
    const t = await pool.query(
      "insert into tasks (plan_id, child_id, date, subject, title, objective, activity_type, instructions_for_child) values ($1, $2, $3, 'MATH', 'Count', 'Count', 'PRACTICE', 'Count') returning id",
      [plan.rows[0].id, childId, new Date().toISOString().slice(0, 10)],
    );
    const r = await parent.post("/api/tasks/" + t.rows[0].id + "/outcome").send({ parentFeedback: "JUST_RIGHT" });
    expect(r.status).toBe(200);
    expect(r.body.parentPreview).toBeUndefined();
    expect(r.body.pointsEarned).toBeGreaterThan(0);
  });
});
