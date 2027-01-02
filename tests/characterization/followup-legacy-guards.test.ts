import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { getTestApp } from "../setup/testApp";
import { pool } from "../../server/db";
import { storage } from "../../server/storage";
import { seedSkills } from "../../server/seedSkills";

// Follow-up fix 5: move the older lesson-start, progress, manual-intervention and
// daily-queue-status routes onto the shared isParentViewingAsChild helper. A parent viewing
// as the child previews without writing; an ordinary parent keeps working but its action is
// never recorded as the child's activity; the child acts and is recorded. Resume must keep
// working from the parent side.
describe("follow-up: legacy child-activity guards use isParentViewingAsChild", () => {
  let app: any;
  beforeAll(async () => { app = await getTestApp(); await seedSkills(); });

  async function family() {
    const tag = Math.random().toString(36).slice(2);
    const parent = request.agent(app);
    await parent.post("/api/auth/signup").send({ email: "legacy-" + tag + "@example.com", password: "password123" });
    const username = "legacy-" + tag;
    const created = await parent.post("/api/children").send({
      name: "Legacy Kid", grade: "K", username, pin: "1234", faithMode: "VALUES_ONLY", learningStyle: "BALANCED",
    });
    expect(created.status).toBe(200);
    const childId = created.body.id as string;
    const today = new Date().toISOString().slice(0, 10);
    const lesson = async (status: string) => (await pool.query(
      "insert into lesson_instances (child_id, difficulty_used, mode_used, subject, title, objective, target_skill_name, steps, assessment, status, date) values ($1, 'easy', 'hands_on', 'MATH', 'Count to 10', 'Count to 10', 'Count to 10', '[]'::json, '{\"questions\":[]}'::json, $2, $3) returning id",
      [childId, status, today],
    )).rows[0].id as string;
    const child = request.agent(app);
    expect((await child.post("/api/auth/child/login").send({ username, pin: "1234" })).status).toBe(200);
    return { parent, child, childId, username, lesson };
  }

  const impersonate = (p: request.SuperAgentTest, childId: string) => p.post("/api/parent/impersonate/" + childId).send({});
  const stop = (p: request.SuperAgentTest) => p.post("/api/parent/impersonation/stop").send({});
  const status = async (id: string) => (await storage.getLessonInstanceById(id))?.status;
  const sessions = async (childId: string) => Number((await pool.query("select count(*)::int c from child_sessions where child_id=$1", [childId])).rows[0].c);
  const signals = async (childId: string, type: string) => Number((await pool.query("select count(*)::int c from learning_signals where child_id=$1 and signal_type=$2", [childId, type])).rows[0].c);

  it("lesson start: preview no-op, parent records nothing, child starts and is recorded", async () => {
    const f = await family();
    const l = await f.lesson("READY");

    expect((await impersonate(f.parent, f.childId)).status).toBe(200);
    expect((await f.parent.post("/api/adaptive/lessons/" + l + "/start").send({})).status).toBe(200);
    expect(await status(l)).toBe("READY"); // preview did not start it
    expect(await sessions(f.childId)).toBe(0);
    expect((await stop(f.parent)).status).toBe(200);

    expect((await f.parent.post("/api/adaptive/lessons/" + l + "/start").send({})).status).toBe(200);
    expect(await status(l)).toBe("READY"); // ordinary parent also leaves the child's lesson unchanged
    expect(await sessions(f.childId)).toBe(0);

    // The child starts their own lesson: it advances and a session is recorded.
    expect((await f.child.post("/api/adaptive/lessons/" + l + "/start").send({})).status).toBe(200);
    expect(await status(l)).toBe("IN_PROGRESS");
    expect(await sessions(f.childId)).toBe(1);
  });

  it("manual intervention: no signal for a parent (preview or ordinary), one for the child", async () => {
    const f = await family();
    const l = await f.lesson("IN_PROGRESS");

    expect((await impersonate(f.parent, f.childId)).status).toBe(200);
    expect((await f.parent.post("/api/intervention/manual").send({ lessonId: l, request: "stuck" })).status).toBe(200);
    expect(await signals(f.childId, "MANUAL_STUCK")).toBe(0);
    expect((await stop(f.parent)).status).toBe(200);

    // Ordinary parent gets the kind action back, but nothing is recorded as the child's.
    expect((await f.parent.post("/api/intervention/manual").send({ lessonId: l, request: "stuck" })).status).toBe(200);
    expect(await signals(f.childId, "MANUAL_STUCK")).toBe(0);

    expect((await f.child.post("/api/intervention/manual").send({ lessonId: l, request: "stuck" })).status).toBe(200);
    expect(await signals(f.childId, "MANUAL_STUCK")).toBe(1);
  });

  it("daily-queue status: neither parent advances the child's queue; the child does", async () => {
    const f = await family();
    const queue = (await f.child.get("/api/daily-queue/" + f.childId)).body;
    expect(queue.items.length).toBeGreaterThan(0);
    const item = queue.items[0];
    const patch = (agent: request.SuperAgentTest) =>
      agent.patch("/api/daily-queue/" + queue.id + "/items/" + item.id).send({ status: "COMPLETED" });
    const itemStatus = async () => {
      const q = await storage.getDailyQueueById(queue.id);
      return q!.items.find((i: any) => i.id === item.id)!.status;
    };

    expect((await impersonate(f.parent, f.childId)).status).toBe(200);
    expect((await patch(f.parent)).status).toBe(200);
    expect(await itemStatus()).not.toBe("COMPLETED");
    expect((await stop(f.parent)).status).toBe(200);

    expect((await patch(f.parent)).status).toBe(200); // ordinary parent: also a no-op
    expect(await itemStatus()).not.toBe("COMPLETED");

    expect((await patch(f.child)).status).toBe(200);
    expect(await itemStatus()).toBe("COMPLETED");
  });

  it("lesson progress: preview does not save the child's resume point; the child's does", async () => {
    const f = await family();
    const l = await f.lesson("IN_PROGRESS");
    const body = { progressStepIndex: 3, progressState: { currentPhase: "question" } };

    expect((await impersonate(f.parent, f.childId)).status).toBe(200);
    expect((await f.parent.patch("/api/adaptive/lessons/" + l + "/progress").send(body)).status).toBe(200);
    expect((await storage.getLessonInstanceById(l))?.progressStepIndex ?? 0).toBe(0);
    expect((await stop(f.parent)).status).toBe(200);

    const before = await storage.getLessonInstanceById(l);
    expect((await f.parent.patch("/api/adaptive/lessons/" + l + "/progress").send(body)).status).toBe(200);
    const after = await storage.getLessonInstanceById(l);
    expect(after?.progressStepIndex).toEqual(before?.progressStepIndex);
    expect(after?.progressState).toEqual(before?.progressState);

    expect((await f.child.patch("/api/adaptive/lessons/" + l + "/progress").send(body)).status).toBe(200);
    expect((await storage.getLessonInstanceById(l))?.progressStepIndex).toBe(3);
  });

  it("resume still works from the parent side and is a preview while viewing as the child", async () => {
    const f = await family();
    const l = await f.lesson("SKIPPED");

    expect((await impersonate(f.parent, f.childId)).status).toBe(200);
    const preview = await f.parent.post("/api/adaptive/lessons/" + l + "/resume").send({});
    expect(preview.status).toBe(200);
    expect(preview.body.parentPreview).toBe(true);
    expect(await status(l)).toBe("SKIPPED");
    expect((await stop(f.parent)).status).toBe(200);

    const real = await f.parent.post("/api/adaptive/lessons/" + l + "/resume").send({});
    expect(real.status).toBe(200);
    expect(real.body.parentPreview).toBeUndefined();
    expect(await status(l)).toBe("READY");
  });

  it("another family's parent cannot reach these routes", async () => {
    const f = await family();
    const other = await family();
    const l = await f.lesson("READY");
    expect((await other.parent.post("/api/adaptive/lessons/" + l + "/start").send({})).status).toBe(403);
    expect((await other.parent.patch("/api/adaptive/lessons/" + l + "/progress").send({ progressStepIndex: 1, progressState: { currentPhase: "practice" } })).status).toBe(403);
    expect((await other.parent.post("/api/intervention/manual").send({ lessonId: l, request: "stuck" })).status).toBe(403);
    expect(await status(l)).toBe("READY");
  });
});
