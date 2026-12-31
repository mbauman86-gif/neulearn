import { describe, it, expect, beforeAll, afterEach } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import { eq } from "drizzle-orm";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import { users, children, childSettings, lessonInstances, lessonAttempts } from "../../shared/schema";
import { seedSkills } from "../../server/seedSkills";
import { storage } from "../../server/storage";
import { canFriendChallenge } from "../../server/playEngine";
import { canSiblingChallenge } from "../../server/siblingEngine";
import { raceOutcomeFor, siblingButtonLook } from "../../shared/sibling";

// Round 7: sibling challenges in the same family, through the real routes and a real database.
describe("sibling challenges", () => {
  type Agent = ReturnType<typeof request.agent>;
  let app: any;
  let pinHash: string;
  const id = () => Math.random().toString(36).slice(2);

  async function signUp(): Promise<{ agent: Agent; userId: string }> {
    const agent = request.agent(app);
    const email = `sib-${id()}@example.com`;
    await agent.post("/api/auth/signup").send({ email, password: "password123" });
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return { agent, userId: user.id };
  }

  async function makeChild(parentId: string, name: string, grade = "K") {
    const username = `sib-${id()}`;
    const [child] = await db.insert(children).values({ parentId, name, grade, username, pinHash }).returning();
    await db.insert(childSettings).values({ childId: child.id });
    const agent = request.agent(app);
    expect((await agent.post("/api/auth/child/login").send({ username, pin: "1234" })).status).toBe(200);
    return { id: child.id, agent, name };
  }

  const QUESTIONS = [
    { questionId: "q1", prompt: "Which word rhymes with 'cat'?", type: "choice" as const, options: ["hat", "cot", "sun"], correctAnswer: "hat" },
    { questionId: "q2", prompt: "What is 2 + 1?", type: "choice" as const, options: ["3", "7"], correctAnswer: "3" },
  ];

  async function finishLesson(childId: string, when = new Date()) {
    const [lesson] = await db.insert(lessonInstances).values({
      childId, difficultyUsed: "easy", modeUsed: "hands_on", subject: "MATH", title: "Practice",
      objective: "Count to 10", targetSkillName: "Count to 10", steps: [], assessment: { questions: QUESTIONS },
      status: "COMPLETED", date: when.toISOString().slice(0, 10), createdAt: when, completedAt: when,
    }).returning();
    await db.insert(lessonAttempts).values(QUESTIONS.map((q) => ({
      lessonInstanceId: lesson.id, childId, questionId: q.questionId, childAnswer: "x", correctAnswer: "y", isCorrect: true, attemptNumber: 1,
    })));
  }

  async function family() {
    const { agent: parent, userId } = await signUp();
    const a = await makeChild(userId, "Elijah");
    const b = await makeChild(userId, "Micah", "7");
    await finishLesson(a.id, new Date(Date.now() - 3600_000));
    await finishLesson(b.id, new Date(Date.now() - 3600_000));
    return { parent, userId, a, b };
  }

  const turnOn = (parent: Agent, a: string, b: string, enabled = true) =>
    parent.patch("/api/parent/sibling-challenges/pair").send({ childAId: a, childBId: b, enabled });

  async function playAll(child: { id: string; agent: Agent }, challengeId: string, right: number) {
    const round = await child.agent.post(`/api/siblings/${child.id}/challenges/${challengeId}/play`).send({});
    expect(round.status).toBe(200);
    const answers = round.body.questions.map((q: any, i: number) => ({
      questionId: q.questionId,
      answer: i < right ? String(q.correctAnswer) : String(q.options.find((o: string) => o !== String(q.correctAnswer))),
    }));
    const done = await child.agent.post(`/api/siblings/${child.id}/challenges/${challengeId}/finish`).send({ answers });
    expect(done.status).toBe(200);
    return done.body;
  }

  beforeAll(async () => {
    app = await getTestApp();
    await seedSkills();
    pinHash = await bcrypt.hash("1234", 4);
  });

  afterEach(() => {
    delete process.env.COMMUNITY_ENABLED;
  });

  it("compares each child with their own best", () => {
    // A younger child scoring 3 against a best of 1 (+2) beats an older child scoring 5 against a best of 5 (0).
    expect(raceOutcomeFor({ score: 3, best: 1 }, { score: 5, best: 5 })).toBe("won");
    expect(raceOutcomeFor({ score: 5, best: 5 }, { score: 3, best: 1 })).toBe("other-ahead");
    expect(raceOutcomeFor({ score: 2, best: 1 }, { score: 4, best: 3 })).toBe("tie");
  });

  it("honors the competition setting on the button", () => {
    expect(siblingButtonLook("off", "challenge", true)).toBe("hidden");
    expect(siblingButtonLook("low", null, false)).toBe("hidden");
    expect(siblingButtonLook("high", "calm", true)).toBe("big-glowing");
    expect(siblingButtonLook("low", "challenge", true)).toBe("glowing");
    expect(siblingButtonLook("low", "calm", true)).toBe("quiet");
  });

  it("pairs are off by default, and the parent can turn them on and off", async () => {
    const { parent, a, b } = await family();
    const view = await parent.get("/api/parent/sibling-challenges");
    expect(view.status).toBe(200);
    expect(view.body.pairs).toHaveLength(1);
    expect(view.body.pairs[0].enabled).toBe(false);
    expect((await a.agent.get(`/api/siblings/${a.id}`)).body.available).toBe(false);
    expect((await a.agent.post(`/api/siblings/${a.id}/challenges`).send({ siblingId: b.id, kind: "race" })).status).toBe(403);

    expect((await turnOn(parent, a.id, b.id)).body.pairs[0].enabled).toBe(true);
    expect((await a.agent.get(`/api/siblings/${a.id}`)).body.available).toBe(true);
    expect((await b.agent.get(`/api/siblings/${b.id}`)).body.siblings[0].name).toBe("Elijah");

    await turnOn(parent, b.id, a.id, false);
    expect((await a.agent.get(`/api/siblings/${a.id}`)).body.available).toBe(false);
  });

  it("refuses cross-family pairs and challenges", async () => {
    const one = await family();
    const two = await family();
    expect((await turnOn(one.parent, one.a.id, two.a.id)).status).toBe(403);
    expect((await turnOn(two.parent, one.a.id, two.a.id)).status).toBe(403);
    await turnOn(one.parent, one.a.id, one.b.id);
    expect((await one.a.agent.post(`/api/siblings/${one.a.id}/challenges`).send({ siblingId: two.a.id, kind: "race" })).status).toBe(403);
    expect(await canSiblingChallenge(one.a.id, two.a.id)).toBe(false);
    // Another family's parent cannot read this family's pairs.
    const other = await two.parent.get("/api/parent/sibling-challenges");
    expect(JSON.stringify(other.body)).not.toContain(one.a.id);

    // Friend challenges across families stay refused even with community on and an approved link.
    const { buddyLinks } = await import("../../shared/schema");
    await db.insert(buddyLinks).values({ requesterId: one.a.id, receiverId: two.a.id, status: "ACTIVE" });
    process.env.COMMUNITY_ENABLED = "true";
    expect(await canFriendChallenge(one.a.id, two.a.id)).toBe(false);
  });

  it("hides sibling challenges when either child is Off", async () => {
    const { parent, a, b } = await family();
    await turnOn(parent, a.id, b.id);
    await storage.upsertChildAdaptationState(b.id, { competitionLevel: "off" });
    expect((await a.agent.get(`/api/siblings/${a.id}`)).body.available).toBe(false);
    expect((await b.agent.get(`/api/siblings/${b.id}`)).body.available).toBe(false);
    expect((await a.agent.post(`/api/siblings/${a.id}/challenges`).send({ siblingId: b.id, kind: "race" })).status).toBe(403);
  });

  it("plays a race at each child's own level and picks the winner by improvement", async () => {
    const { parent, a, b } = await family();
    await turnOn(parent, a.id, b.id);
    const start = await a.agent.post(`/api/siblings/${a.id}/challenges`).send({ siblingId: b.id, kind: "race" });
    expect(start.status).toBe(200);
    const cid = start.body.id;
    // Starting again returns the same open challenge.
    expect((await b.agent.post(`/api/siblings/${b.id}/challenges`).send({ siblingId: a.id, kind: "team" })).body.id).toBe(cid);

    const invite = (await b.agent.get(`/api/siblings/${b.id}`)).body.current;
    expect(invite).toMatchObject({ id: cid, state: "invite", siblingName: "Elijah" });

    const first = await playAll(a, cid, 5);
    expect(first.outcome).toBe("pending");
    expect((await a.agent.get(`/api/siblings/${a.id}`)).body.current.state).toBe("waiting");

    const second = await playAll(b, cid, 0);
    expect(second.status).toBe("FINISHED");
    expect(second.outcome).toBe("other-ahead");
    expect(second.treasures.length).toBe(1);
    const winner = (await a.agent.get(`/api/siblings/${a.id}/challenges/${cid}`)).body;
    expect(winner.outcome).toBe("won");
    expect(winner.treasures.length).toBe(2);
    expect(winner.me.score).toBe(5);

    // Treasures show up in the chest.
    const world = (await a.agent.get(`/api/world/${a.id}`)).body;
    expect(world.treasures.earned.length).toBeGreaterThanOrEqual(2);

    // Cheers: preset only.
    expect((await b.agent.post(`/api/siblings/${b.id}/challenges/${cid}/cheer`).send({ cheer: "hello there" })).status).toBe(400);
    expect((await b.agent.post(`/api/siblings/${b.id}/challenges/${cid}/cheer`).send({ cheer: "heart", text: "hi" })).status).toBe(400);
    expect((await b.agent.post(`/api/siblings/${b.id}/challenges/${cid}/cheer`).send({ cheer: "heart" })).status).toBe(200);
    const seen = (await a.agent.get(`/api/siblings/${a.id}/challenges/${cid}`)).body;
    expect(seen.cheersFromSibling).toEqual(["heart"]);

    const history = (await parent.get("/api/parent/sibling-challenges")).body.pairs[0].history;
    expect(history).toHaveLength(1);
    expect(history[0].result).toContain("Elijah improved more");
    expect(history[0].sides.find((s: any) => s.name === "Micah").cheer).toBe("heart");
  });

  it("keeps a child out of a sibling's side and out of other families' challenges", async () => {
    const { parent, a, b } = await family();
    const other = await family();
    await turnOn(parent, a.id, b.id);
    const cid = (await a.agent.post(`/api/siblings/${a.id}/challenges`).send({ siblingId: b.id, kind: "race" })).body.id;
    expect((await a.agent.get(`/api/siblings/${b.id}/challenges/${cid}`)).status).toBe(403);
    expect((await other.a.agent.get(`/api/siblings/${other.a.id}/challenges/${cid}`)).status).toBe(403);
    expect((await other.a.agent.post(`/api/siblings/${other.a.id}/challenges/${cid}/play`).send({})).status).toBe(403);
    expect((await request(app).get(`/api/siblings/${a.id}`)).status).toBe(401);
    expect((await a.agent.get("/api/parent/sibling-challenges")).status).toBe(403);
  });

  it("fills a team goal from both children's finished activities", async () => {
    const { parent, a, b } = await family();
    await turnOn(parent, a.id, b.id);
    const start = await a.agent.post(`/api/siblings/${a.id}/challenges`).send({ siblingId: b.id, kind: "team" });
    const cid = start.body.id;
    expect((await a.agent.get(`/api/siblings/${a.id}/challenges/${cid}`)).body.team.total).toBe(0);
    await finishLesson(a.id);
    await finishLesson(b.id);
    await finishLesson(b.id);
    let view = (await b.agent.get(`/api/siblings/${b.id}/challenges/${cid}`)).body;
    expect(view.team).toMatchObject({ goal: 4, total: 3, mine: 2, theirs: 1 });
    expect(view.outcome).toBe("pending");
    await finishLesson(a.id);
    view = (await b.agent.get(`/api/siblings/${b.id}/challenges/${cid}`)).body;
    expect(view.outcome).toBe("team-done");
    expect(view.treasures.length).toBe(1);
    const history = (await parent.get("/api/parent/sibling-challenges")).body.pairs[0].history;
    expect(history[0].result).toBe("Team goal reached: 4 of 4 activities.");
  });

  it("does not pick a winner when a parent was viewing", async () => {
    const { parent, a, b } = await family();
    await turnOn(parent, a.id, b.id);
    const cid = (await a.agent.post(`/api/siblings/${a.id}/challenges`).send({ siblingId: b.id, kind: "race" })).body.id;
    await playAll(b, cid, 1);
    // The parent views as Elijah.
    const round = await parent.post(`/api/siblings/${a.id}/challenges/${cid}/play`).send({});
    const answers = round.body.questions.map((q: any) => ({ questionId: q.questionId, answer: String(q.correctAnswer) }));
    const done = await parent.post(`/api/siblings/${a.id}/challenges/${cid}/finish`).send({ answers });
    expect(done.body.outcome).toBe("parent-played");
    expect(done.body.treasures).toEqual([]);
    expect((await parent.post(`/api/siblings/${a.id}/challenges/${cid}/cheer`).send({ cheer: "star" })).status).toBe(403);
    const history = (await parent.get("/api/parent/sibling-challenges")).body.pairs[0].history;
    expect(history[0].result).toContain("parent was viewing");
  });
});
