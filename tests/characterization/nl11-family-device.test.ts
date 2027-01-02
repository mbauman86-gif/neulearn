import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import { eq } from "drizzle-orm";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import { users, children, childSettings, childSessions } from "../../shared/schema";
import { seedSkills } from "../../server/seedSkills";

// NL-11 step 3: on a family device the parent may be logged in, and the kid then taps
// their picture and PIN. Kid PIN login ends the parent session, so normal kid play
// counts. Only the labeled "view as child" mode (impersonation) is left out.
describe("kid play on a family device counts as a session", () => {
  let app: any;
  beforeAll(async () => {
    app = await getTestApp();
    await seedSkills();
  });

  it("a kid who logs in with a PIN after the parent was logged in records a session", async () => {
    const tag = Math.random().toString(36).slice(2);
    const email = "nl11d-" + tag + "@example.com";
    const device = request.agent(app);
    await device.post("/api/auth/signup").send({ email, password: "password123" });
    await device.post("/api/auth/login").send({ email, password: "password123" });
    const [user] = await db.select().from(users).where(eq(users.email, email));
    const pinHash = await bcrypt.hash("1234", 4);
    const [child] = await db
      .insert(children)
      .values({ parentId: user.id, name: "Kid", grade: "1", username: "nl11d-" + tag, pinHash })
      .returning();
    await db.insert(childSettings).values({ childId: child.id });

    // Same device, kid taps picture and PIN.
    expect((await device.post("/api/auth/child/login").send({ username: "nl11d-" + tag, pin: "1234" })).status).toBe(200);
    const me = await device.get("/api/auth/me");
    expect(me.body.role).toBe("CHILD");

    const queue = (await device.get("/api/daily-queue/" + child.id)).body;
    const item = queue.items.find((i: any) => i.skillId && i.subject);
    const started = await device.post("/api/daily-queue/" + queue.id + "/items/" + item.id + "/start-lesson").send({});
    expect(started.status).toBe(200);
    const lesson = (await device.get("/api/adaptive/lessons/" + started.body.lessonInstanceId)).body;
    const q = lesson.assessment.questions[0];
    const ans = await device.post("/api/adaptive/lessons/" + lesson.id + "/attempt").send({ questionId: q.questionId, childAnswer: String(q.correctAnswer) });
    expect(ans.status).toBe(200);

    const rows = await db.select().from(childSessions).where(eq(childSessions.childId, child.id));
    expect(rows.length).toBe(1);

    // Then the parent uses "view as child" on the same device: not counted as new play,
    // and answers there are labeled as the parent's.
    await device.post("/api/auth/login").send({ email, password: "password123" });
    expect((await device.post("/api/parent/impersonate/" + child.id)).status).toBe(200);
    const before = (await db.select().from(childSessions).where(eq(childSessions.childId, child.id)))[0];
    const q2 = lesson.assessment.questions[1] ?? q;
    await device.post("/api/adaptive/lessons/" + lesson.id + "/attempt").send({ questionId: q2.questionId, childAnswer: String(q2.correctAnswer) });
    const after = (await db.select().from(childSessions).where(eq(childSessions.childId, child.id)));
    expect(after.length).toBe(1);
    expect(after[0].activityCount).toBe(before.activityCount);
  });
});
