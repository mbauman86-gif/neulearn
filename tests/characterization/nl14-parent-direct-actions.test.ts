import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { getTestApp } from "../setup/testApp";
import { pool } from "../../server/db";
import { storage } from "../../server/storage";
import { seedSkills } from "../../server/seedSkills";
import { isParentViewingAsChild } from "../../server/core/auth/parentPreview";

describe("NL-14 ordinary parent actions versus view as child", () => {
  let app: any;
  beforeAll(async () => { app = await getTestApp(); await seedSkills(); });

  async function family() {
    const tag = Math.random().toString(36).slice(2);
    const parent = request.agent(app);
    await parent.post("/api/auth/signup").send({ email: "direct-" + tag + "@example.com", password: "password123" });
    const username = "direct-" + tag;
    const created = await parent.post("/api/children").send({
      name: "Direct Kid", grade: "K", username, pin: "1234", faithMode: "VALUES_ONLY", learningStyle: "BALANCED",
    });
    expect(created.status).toBe(200);
    const childId = created.body.id as string;
    const today = new Date().toISOString().slice(0, 10);
    const lesson = async (status: string, kind = "PRACTICE") => (await pool.query(
      "insert into lesson_instances (child_id, difficulty_used, mode_used, subject, title, objective, target_skill_name, steps, assessment, status, date, kind) values ($1, 'easy', 'hands_on', 'MATH', 'Count to 10', 'Count to 10', 'Count to 10', '[]'::json, '{\"questions\":[]}'::json, $2, $3, $4) returning id",
      [childId, status, today, kind],
    )).rows[0].id as string;
    const world = await pool.query(
      'insert into world_definitions (slug, name, description, "order", theme_color) values ($1, $1, $1, 99, $2) returning id',
      ["world-" + tag, "green"],
    );
    const tile = async (n: number) => (await pool.query(
      "insert into journey_tiles (child_id, world_id, tile_number, subject, status) values ($1, $2, $3, 'MATH', 'CURRENT') returning id",
      [childId, world.rows[0].id, n],
    )).rows[0].id as string;
    return {
      parent, childId, username,
      ready: await lesson("READY"),
      skipped: await lesson("SKIPPED"),
      check: await lesson("IN_PROGRESS", "MASTERY_CHECK"),
      tile1: await tile(1),
      tile2: await tile(2),
    };
  }

  async function attempts(childId: string, lessonId: string, rows: [string, boolean][]) {
    for (const [by, correct] of rows) {
      await pool.query(
        "insert into lesson_attempts (lesson_instance_id, child_id, question_id, child_answer, correct_answer, is_correct, attempt_number, answered_by) values ($1, $2, 'q1', '9', '9', $3, 1, $4)",
        [lessonId, childId, correct, by],
      );
    }
  }
  const status = async (id: string) => (await storage.getLessonInstanceById(id))?.status;
  const tileStatus = async (id: string) => (await storage.getJourneyTileById(id))?.status;

  it("identifies only a parent who is viewing as the child", () => {
    expect(isParentViewingAsChild({ session: { userId: "p", impersonation: { childId: "c" } } })).toBe(true);
    expect(isParentViewingAsChild({ session: { userId: "p" } })).toBe(false);
    expect(isParentViewingAsChild({ session: {} })).toBe(false);
    expect(isParentViewingAsChild({})).toBe(false);
  });

  it("never scores or changes progress in view as child", async () => {
    const f = await family();
    await attempts(f.childId, f.check, [["child", true], ["parent", false]]);
    expect((await f.parent.post("/api/parent/impersonate/" + f.childId).send({})).status).toBe(200);

    const skip = await f.parent.post("/api/adaptive/lessons/" + f.ready + "/skip").send({ reason: "later" });
    const resume = await f.parent.post("/api/adaptive/lessons/" + f.skipped + "/resume").send({});
    const score = await f.parent.post("/api/mastery-check/" + f.check + "/score").send({});
    const tile = await f.parent.post("/api/journey/tiles/" + f.tile1 + "/complete").send({ childId: f.childId });
    for (const r of [skip, resume, score, tile]) {
      expect(r.status).toBe(200);
      expect(r.body.parentPreview).toBe(true);
    }
    expect(score.body).toMatchObject({ scored: false, totalCount: 1, correctCount: 1 });
    expect(await status(f.ready)).toBe("READY");
    expect(await status(f.skipped)).toBe("SKIPPED");
    expect(await tileStatus(f.tile1)).toBe("CURRENT");
    expect(await storage.getChildSkillProgress(f.childId)).toEqual([]);
    const rewards = await storage.getRewardsByChildId(f.childId);
    expect(rewards?.points ?? 0).toBe(0);

    // Returning to the parent side restores ordinary parent actions.
    expect((await f.parent.post("/api/parent/impersonation/stop").send({})).status).toBe(200);
    const after = await f.parent.post("/api/adaptive/lessons/" + f.skipped + "/resume").send({});
    expect(after.status).toBe(200);
    expect(after.body.parentPreview).toBeUndefined();
    expect(await status(f.skipped)).toBe("READY");
  });

  it("allows ordinary parent actions from the parent side", async () => {
    const f = await family();
    const skip = await f.parent.post("/api/adaptive/lessons/" + f.ready + "/skip").send({ reason: "later" });
    expect(skip.status).toBe(200);
    expect(skip.body.parentPreview).toBeUndefined();
    expect(await status(f.ready)).toBe("SKIPPED");

    for (const id of [f.ready, f.skipped]) {
      const resume = await f.parent.post("/api/adaptive/lessons/" + id + "/resume").send({});
      expect(resume.status).toBe(200);
      expect(resume.body.parentPreview).toBeUndefined();
      expect(await status(id)).toBe("READY");
    }

    await attempts(f.childId, f.check, [["child", true], ["parent", false]]);
    const score = await f.parent.post("/api/mastery-check/" + f.check + "/score").send({});
    expect(score.status).toBe(200);
    expect(score.body.parentPreview).toBeUndefined();
    expect(score.body).toMatchObject({ passed: true, totalCount: 1, correctCount: 1 });
    expect((await storage.getChildSkillProgress(f.childId)).some((p) => p.attemptCount > 0)).toBe(true);

    const tile = await f.parent.post("/api/journey/tiles/" + f.tile1 + "/complete").send({ childId: f.childId });
    expect(tile.status).toBe(200);
    expect(tile.body.parentPreview).toBeUndefined();
    expect(await tileStatus(f.tile1)).toBe("COMPLETED");

    // Another family's parent still cannot act on this child's lessons.
    const other = await family();
    expect((await other.parent.post("/api/adaptive/lessons/" + f.ready + "/skip").send({})).status).toBe(403);
    expect(await status(f.ready)).toBe("READY");

    const child = request.agent(app);
    expect((await child.post("/api/auth/child/login").send({ username: f.username, pin: "1234" })).status).toBe(200);
    expect((await child.post("/api/adaptive/lessons/" + f.ready + "/skip").send({ reason: "later" })).status).toBe(200);
    expect(await status(f.ready)).toBe("SKIPPED");
    expect((await child.post("/api/adaptive/lessons/" + f.ready + "/resume").send({})).status).toBe(200);
    expect(await status(f.ready)).toBe("READY");
    expect((await child.post("/api/journey/tiles/" + f.tile2 + "/complete").send({ childId: f.childId })).status).toBe(200);
    expect(await tileStatus(f.tile2)).toBe("COMPLETED");
  });
});
