import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import { eq } from "drizzle-orm";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import { users, children, childSettings, lessonInstances, lessonAttempts, plans, tasks, dailyQueues } from "../../shared/schema";

// One family can never read or change another family's child.
describe("child ownership", () => {
  type Agent = ReturnType<typeof request.agent>;
  type Method = "get" | "post" | "patch";
  let app: any;
  let pinHash: string;
  const id = () => Math.random().toString(36).slice(2);
  const today = () => new Date().toISOString().slice(0, 10);

  async function family() {
    const parent = request.agent(app);
    const email = `own-${id()}@example.com`;
    await parent.post("/api/auth/signup").send({ email, password: "password123" });
    const [user] = await db.select().from(users).where(eq(users.email, email));
    const username = `own-${id()}`;
    const [child] = await db.insert(children).values({ parentId: user.id, name: "Elijah", grade: "K", username, pinHash }).returning();
    await db.insert(childSettings).values({ childId: child.id });
    const kid = request.agent(app);
    expect((await kid.post("/api/auth/child/login").send({ username, pin: "1234" })).status).toBe(200);
    return { parent, kid, childId: child.id, email, username };
  }

  async function lessonFor(childId: string, status = "READY") {
    const [lesson] = await db.insert(lessonInstances).values({
      childId, difficultyUsed: "easy", modeUsed: "hands_on", subject: "MATH", title: "Practice",
      objective: "Count to 10", targetSkillName: "Count to 10", steps: [], status, date: today(),
      assessment: { questions: [{ questionId: "q1", prompt: "What is 2 + 1?", type: "choice", options: ["3", "7"], correctAnswer: "3" }] },
    } as any).returning();
    return lesson;
  }
  const statusOf = async (lessonId: string) => (await db.select().from(lessonInstances).where(eq(lessonInstances.id, lessonId)))[0].status;
  const call = (agent: Agent, method: Method, url: string, body: object = {}) => (agent as any)[method](url).send(body);

  let a: Awaited<ReturnType<typeof family>>;
  let b: Awaited<ReturnType<typeof family>>;

  beforeAll(async () => {
    app = await getTestApp();
    pinHash = await bcrypt.hash("1234", 4);
    a = await family();
    b = await family();
  });

  const LESSON_ACTIONS: Array<[string, string, object]> = [
    ["start", "READY", {}],
    ["attempt", "IN_PROGRESS", { questionId: "q1", childAnswer: "3", correctAnswer: "3", isCorrect: true }],
    ["complete", "IN_PROGRESS", {}],
    ["skip", "READY", { reason: "later" }],
    ["resume", "SKIPPED", {}],
  ];

  for (const [action, status, body] of LESSON_ACTIONS) {
    it(`lesson ${action}: another family gets 403 and changes nothing`, async () => {
      const lesson = await lessonFor(a.childId, status);
      const url = `/api/adaptive/lessons/${lesson.id}/${action}`;
      expect((await call(b.parent, "post", url, body)).status).toBe(403);
      expect((await call(b.kid, "post", url, body)).status).toBe(403);
      expect(await statusOf(lesson.id)).toBe(status);
      expect(await db.select().from(lessonAttempts).where(eq(lessonAttempts.lessonInstanceId, lesson.id))).toHaveLength(0);

      // The child's own family still can.
      expect((await call(a.kid, "post", url, body)).status).toBe(200);
      const again = await lessonFor(a.childId, status);
      expect((await call(a.parent, "post", `/api/adaptive/lessons/${again.id}/${action}`, body)).status).toBe(200);
    });
  }

  it("refuses another family on every other child route", async () => {
    const c = a.childId;
    const lesson = await lessonFor(c, "IN_PROGRESS");
    const [plan] = await db.insert(plans).values({ childId: c, type: "WEEKLY", startDate: today() }).returning();
    const [task] = await db.insert(tasks).values({
      planId: plan.id, childId: c, date: today(), subject: "MATH", title: "Count", objective: "Count",
      activityType: "lesson", instructionsForChild: "Count",
    }).returning();
    const [queue] = await db.insert(dailyQueues).values({ childId: c, date: today(), items: [] }).returning();

    const routes: Array<[Method, string, object?]> = [
      ["get", `/api/children/${c}`],
      ["get", `/api/children/${c}/settings`],
      ["get", `/api/children/${c}/plans`],
      ["get", `/api/plans/${plan.id}/tasks`],
      ["get", `/api/children/${c}/tasks`],
      ["get", `/api/tasks/${task.id}`],
      ["post", `/api/tasks/${task.id}/audio`],
      ["post", "/api/tasks/complete", { taskId: task.id }],
      ["post", `/api/tasks/${task.id}/outcome`, { outcome: "COMPLETED" }],
      ["get", `/api/children/${c}/rewards`],
      ["get", `/api/children/${c}/progress`],
      ["get", `/api/children/${c}/devotional`],
      ["get", `/api/children/${c}/progression`],
      ["post", `/api/children/${c}/progression/equip`],
      ["post", `/api/children/${c}/progression/mood`],
      ["patch", `/api/children/${c}/avatar/traits`],
      ["get", `/api/children/${c}/avatar/traits`],
      ["get", `/api/children/${c}/mastery`],
      ["get", `/api/children/${c}/skills/reinforcement`],
      ["get", `/api/children/${c}/skipped-lessons`],
      ["post", "/api/adaptive/lessons/generate", { childId: c }],
      ["get", `/api/adaptive/lessons/today/${c}`],
      ["get", `/api/adaptive/lessons/all/${c}`],
      ["get", `/api/adaptive/lessons/${lesson.id}`],
      ["patch", `/api/adaptive/lessons/${lesson.id}/progress`, { progressStepIndex: 1 }],
      ["post", `/api/adaptive/lessons/${lesson.id}/audio`, { stepType: "goal" }],
      ["post", `/api/adaptive/lessons/${lesson.id}/audio-with-timestamps`, { text: "hello" }],
      ["post", "/api/mastery-check/build", { childId: c, skillId: "s", skillName: "Count to 10" }],
      ["post", `/api/mastery-check/${lesson.id}/score`],
      ["get", `/api/intervention/recommend/${lesson.id}`],
      ["post", "/api/intervention/manual", { lessonId: lesson.id, request: "stuck" }],
      ["get", `/api/adaptive/journey/${c}`],
      ["patch", `/api/adaptive/profile/${c}`],
      ["get", `/api/curriculum/progression/${c}`],
      ["get", `/api/curriculum/next-skills/${c}`],
      ["post", `/api/curriculum/signals/${c}`, { signalType: "HELP_SEEKING", data: {} }],
      ["get", `/api/curriculum/learning-profile/${c}`],
      ["get", `/api/journey/${c}`],
      ["post", "/api/journey/tiles/some-tile/start", { childId: c }],
      ["post", "/api/journey/tiles/some-tile/complete", { childId: c }],
      ["get", `/api/journey/children/${c}/tools`],
      ["get", `/api/daily-queue/${c}`],
      ["patch", `/api/daily-queue/${queue.id}/items/x`, { status: "COMPLETED" }],
      ["post", `/api/daily-queue/${queue.id}/items/x/start-lesson`],
      ["post", `/api/daily-queue/${c}/regenerate`],
      ["get", `/api/parent/children/${c}/adaptation`],
      ["post", `/api/parent/children/${c}/adaptation/x/undo`],
      ["post", `/api/parent/children/${c}/adaptation/pin`, { pinned: true }],
      ["get", `/api/parent/lessons/${c}`],
      ["get", `/api/parent/children/${c}/buddies`],
      ["get", `/api/parent/children/${c}/activity`],
      ["get", `/api/parent/children/${c}/reactions`],
      ["get", `/api/parent/children/${c}/journey-preview`],
      ["post", `/api/parent/impersonate/${c}`],
    ];
    const open: string[] = [];
    for (const [method, url, body] of routes) {
      for (const [who, agent] of [["parent", b.parent], ["child", b.kid]] as const) {
        const res = await call(agent, method, url, body);
        if (res.status !== 403) open.push(`${who} ${method} ${url} -> ${res.status}`);
      }
    }
    expect(open).toEqual([]);
    expect((await db.select().from(tasks).where(eq(tasks.id, task.id)))[0].status).toBe("PENDING");

    // The owning family still gets in, without the PIN hash.
    const mine = await a.parent.get(`/api/children/${c}`);
    expect(mine.status).toBe(200);
    expect(mine.body.pinHash).toBeUndefined();
    for (const url of [`/api/children/${c}/plans`, `/api/plans/${plan.id}/tasks`, `/api/children/${c}/tasks`, `/api/tasks/${task.id}`,
      `/api/children/${c}/rewards`, `/api/children/${c}/skipped-lessons`, `/api/children/${c}/skills/reinforcement`]) {
      expect((await a.parent.get(url)).status, url).toBe(200);
      expect((await a.kid.get(url)).status, url).toBe(200);
    }
  });

  it("a missing child id is refused, and a parent login ends a child session", async () => {
    expect((await call(b.parent, "post", "/api/journey/tiles/t/start", {})).status).toBe(403);
    expect((await call(b.parent, "post", "/api/journey/tiles/t/complete", {})).status).toBe(403);

    const shared = request.agent(app);
    await shared.post("/api/auth/child/login").send({ username: a.username, pin: "1234" });
    await shared.post("/api/auth/login").send({ email: b.email, password: "password123" });
    expect((await shared.get(`/api/children/${a.childId}/progress`)).status).toBe(403);
    expect((await shared.get(`/api/children/${b.childId}/progress`)).status).toBe(200);
  });
});
