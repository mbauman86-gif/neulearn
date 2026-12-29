import { describe, it, expect, beforeAll, afterEach } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import { and, eq } from "drizzle-orm";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import {
  users, children, childSettings, childSkillProgress, skills, skillEdges, buddyLinks,
  lessonInstances, lessonAttempts, learningSignals, dailyQueues, devotionals,
} from "../../shared/schema";
import { storage } from "../../server/storage";
import { seedSkills } from "../../server/seedSkills";
import { adaptationEngine, deriveSignals } from "../../server/adaptationEngine";
import { reconcileTodayQueueWithAdaptation } from "../../server/dailyQueueEngine";
import { canFriendChallenge } from "../../server/playEngine";
import { QUIET_HILL_VERSES, quietHillVerseFor } from "../../shared/quietHill";

// Kid play slice, server half: islands, going further, treasures, challenges,
// motivation and the parent summary, through the real routes and a real database.
describe("kid play routes", () => {
  type Agent = ReturnType<typeof request.agent>;
  let app: any;
  let parentId: string;
  let parent: Agent;
  let otherParent: Agent;
  let pinHash: string;

  const id = () => Math.random().toString(36).slice(2);
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
  const day = (n = 0) => daysAgo(n).toISOString().slice(0, 10);

  async function signUp(): Promise<{ agent: Agent; userId: string }> {
    const agent = request.agent(app);
    const email = `play-${id()}@example.com`;
    await agent.post("/api/auth/signup").send({ email, password: "password123" });
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return { agent, userId: user.id };
  }

  async function makeChild(name = "Elijah", settings: Partial<typeof childSettings.$inferInsert> = {}) {
    const username = `play-${id()}`;
    const [child] = await db.insert(children).values({ parentId, name, grade: "K", username, pinHash }).returning();
    await db.insert(childSettings).values({ childId: child.id, ...settings });
    const agent = request.agent(app);
    const login = await agent.post("/api/auth/child/login").send({ username, pin: "1234" });
    expect(login.status).toBe(200);
    return { id: child.id, agent };
  }

  const QUESTIONS = [
    { questionId: "q1", prompt: "Which word rhymes with 'cat'?", type: "choice" as const, options: ["hat", "cot", "sun"], correctAnswer: "hat" },
    { questionId: "q2", prompt: "What is 2 + 1?", type: "choice" as const, options: ["3", "7"], correctAnswer: "3" },
  ];

  async function addLesson(childId: string, over: Partial<typeof lessonInstances.$inferInsert> = {}) {
    const { date = day(), status = "COMPLETED", ...rest } = over;
    const when = new Date(`${date}T12:00:00Z`);
    const [lesson] = await db.insert(lessonInstances).values({
      childId, difficultyUsed: "easy", modeUsed: "hands_on", subject: "MATH", title: "Practice",
      objective: "Count to 10", targetSkillName: "Count to 10", steps: [], assessment: { questions: QUESTIONS },
      status, date, createdAt: when, completedAt: status === "COMPLETED" ? when : null, ...rest,
    }).returning();
    return lesson;
  }

  async function addTries(childId: string, lessonId: string, results: boolean[]) {
    await db.insert(lessonAttempts).values(results.map((isCorrect, i) => ({
      lessonInstanceId: lessonId, childId, questionId: `q${i + 1}`, childAnswer: "x", correctAnswer: "y", isCorrect, attemptNumber: 1,
    })));
  }

  async function addSignals(childId: string, signalType: string, count: number, data = {}) {
    for (let i = 0; i < count; i++) {
      await storage.createLearningSignal({ childId, signalType, channel: "disposition", data, createdAt: daysAgo(i) });
    }
  }

  const world = async (child: { id: string; agent: Agent }) => {
    const res = await child.agent.get(`/api/world/${child.id}`);
    expect(res.status).toBe(200);
    return res.body;
  };
  const queueOf = async (child: { id: string; agent: Agent }) => (await child.agent.get(`/api/daily-queue/${child.id}`)).body;
  const next = (child: { agent: Agent }, queueId: string, subject: string) =>
    child.agent.post(`/api/daily-queue/${queueId}/areas/${subject}/next`).send({});

  beforeAll(async () => {
    app = await getTestApp();
    await seedSkills();
    pinHash = await bcrypt.hash("1234", 4);
    ({ agent: parent, userId: parentId } = await signUp());
    ({ agent: otherParent } = await signUp());
  });

  afterEach(() => {
    delete process.env.COMMUNITY_ENABLED;
  });

  it("guards every new route: signed out 401, other family 403, sibling 403", async () => {
    const child = await makeChild();
    const sibling = await makeChild("Noah");
    const queue = await queueOf(child);
    const kidRoutes: Array<["get" | "post", string, object]> = [
      ["get", `/api/world/${child.id}`, {}],
      ["get", `/api/world/${child.id}/quiet-hill`, {}],
      ["post", `/api/daily-queue/${queue.id}/areas/MATH/next`, {}],
      ["post", `/api/world/${child.id}/treasures/kite/place`, { placed: true }],
      ["post", `/api/world/${child.id}/challenge`, {}],
      ["post", `/api/world/${child.id}/challenge/some-id/finish`, { answers: [{ questionId: "a", answer: "b" }] }],
      ["post", `/api/world/${child.id}/motivation-event`, { type: "CHEST_OPENED" }],
    ];
    const parentRoutes: Array<["get" | "patch", string, object]> = [
      ["get", `/api/parent/children/${child.id}/play-summary`, {}],
      ["patch", `/api/parent/children/${child.id}/competition`, { level: "off" }],
    ];
    for (const [method, url, body] of [...kidRoutes, ...parentRoutes]) {
      expect((await (request(app) as any)[method](url).send(body)).status, url).toBe(401);
      expect((await (otherParent as any)[method](url).send(body)).status, url).toBe(403);
      expect((await (sibling.agent as any)[method](url).send(body)).status, url).toBe(403);
    }
    // The child cannot reach the parent routes, not even about themselves.
    for (const [method, url, body] of parentRoutes) {
      expect((await (child.agent as any)[method](url).send(body)).status, url).toBe(403);
    }
    expect((await parent.get(`/api/world/${child.id}`)).status).toBe(200);
  });

  describe("server truth", () => {
    it("fixes the doubled word on read and on create", async () => {
      const child = await makeChild();
      const objective = "Learn to share toys and materials with friends";
      // The child hears the kid-facing skill name, not the curriculum description.
      const fixed = "Today you will practice sharing with friends.";
      const stored = await addLesson(child.id, {
        objective, targetSkillName: "Sharing with Others", goal: `Today you will learn ${objective.toLowerCase()}.`,
      });
      expect((await child.agent.get(`/api/adaptive/lessons/${stored.id}`)).body.goal).toBe(fixed);
      expect((await child.agent.get(`/api/adaptive/lessons/today/${child.id}`)).body[0].goal).toBe(fixed);
      expect((await child.agent.get(`/api/adaptive/lessons/all/${child.id}`)).body[0].goal).toBe(fixed);

      const sharing = (await storage.getAllSkills()).find((s) => s.description === objective)!;
      const made = await child.agent.post("/api/adaptive/lessons/generate")
        .send({ childId: child.id, subject: "CHARACTER", skillId: sharing.id });
      expect(made.body.goal).toBe(fixed);
      expect((await child.agent.get(`/api/adaptive/lessons/${made.body.id}`)).body.goal).toBe(fixed);
    });

    it("never saves a wrong tile as right, on any try", async () => {
      const child = await makeChild();
      const lesson = await addLesson(child.id, { status: "IN_PROGRESS" });
      const answer = async (questionId: string, childAnswer: string) =>
        (await child.agent.post(`/api/adaptive/lessons/${lesson.id}/attempt`).send({ questionId, childAnswer })).body.isCorrect;
      // "cot" is one letter from "hat" plus one, and retries used to loosen further.
      for (let i = 0; i < 4; i++) expect(await answer("q1", "cot")).toBe(false);
      expect(await answer("q1", "hat")).toBe(true);
      expect(await answer("q2", "3")).toBe(true);

      const done = await child.agent.post(`/api/adaptive/lessons/${lesson.id}/complete`).send({});
      // One of two questions right on the first try. The later right answer does not count.
      expect(done.body.accuracy).toBe(50);
    });

    it("adds countables to an older lesson", async () => {
      const child = await makeChild();
      const lesson = await addLesson(child.id);
      const { questions } = (await child.agent.get(`/api/adaptive/lessons/${lesson.id}`)).body.assessment;
      expect(questions[0].countables).toBeUndefined();
      expect(questions[1].countables.groups).toEqual([2, 1]);
    });

    it("counts the first lesson opened as the first pick, not the first card", async () => {
      const child = await makeChild();
      const reading = await addLesson(child.id, { subject: "READING", createdAt: new Date(`${day()}T09:00:00Z`) });
      const math = await addLesson(child.id, { subject: "MATH", createdAt: new Date(`${day()}T08:00:00Z`) });
      const card = (subject: string, order: number, lessonInstanceId: string, startedBy?: "parent") => ({
        id: id(), type: "CORE_LEARNING" as const, subject, description: "", estimatedMinutes: 5, status: "COMPLETED" as const, order, lessonInstanceId, startedBy,
      });
      const picks = (startedBy?: "parent") => deriveSignals({
        attempts: [], signals: [], skillProgress: [], enabledSubjects: ["MATH", "READING"], instances: [reading, math],
        queues: [{ items: [card("READING", 0, reading.id), card("MATH", 1, math.id, startedBy)] } as any],
      }).firstPickCounts;
      expect(picks()).toEqual({ MATH: 1 });
      // A lesson opened while a parent was viewing is not the child's pick.
      expect(picks("parent")).toEqual({ READING: 1 });
    });

    it("gives a returning child a new question set", async () => {
      const child = await makeChild("Setty", { subjectsEnabled: ["SCIENCE"] });
      const skill = (await storage.getAllSkills()).find((s) => s.subject === "SCIENCE")!;
      const prompts = async () => {
        const res = await child.agent.post("/api/adaptive/lessons/generate").send({ childId: child.id, subject: "SCIENCE", skillId: skill.id });
        return res.body.assessment.questions.map((q: any) => q.prompt);
      };
      const first = await prompts();
      await addLesson(child.id, { subject: "SCIENCE" });
      expect(await prompts()).not.toEqual(first);
    });
  });

  describe("places and growth", () => {
    it("shows one place per enabled subject, and grows by exactly one flower per finish", async () => {
      const child = await makeChild("Mia", { subjectsEnabled: ["MATH", "READING", "LATIN"] });
      let view = await world(child);
      expect(view.places.map((p: any) => p.subject)).toEqual(["MATH", "READING"]);
      expect(view.places[0]).toMatchObject({ name: "Number Hills", flowers: 0, trees: [], visited: false });
      expect(view.invitation).toBeNull();

      const queue = await queueOf(child);
      const opened = await next(child, queue.id, "MATH");
      expect(opened.status).toBe(200);
      const done = await child.agent.post(`/api/adaptive/lessons/${opened.body.lessonInstanceId}/complete`).send({});
      expect(done.status).toBe(200);
      view = await world(child);
      expect(view.places.map((p: any) => p.flowers)).toEqual([1, 0]);
      expect(view.places[0].flowers).toBe(await storage.countFinishedLessons(child.id, "MATH"));
      // The finish updates mastery, so the skill now stands as a sprout.
      expect(view.places[0].trees).toHaveLength(1);
      expect(view.places[0].trees[0].stage).toBe("sprout");
    });

    it("always shows Quiet Hill in faith modes and never to Values Only", async () => {
      for (const [faithMode, shows] of [["FAITH_FORWARD", true], ["FULL_DISCIPLESHIP", true], ["VALUES_ONLY", false]] as const) {
        const child = await makeChild("Faye", { faithMode });
        expect((await world(child)).faith.showQuietHill).toBe(shows);
        await queueOf(child);
        expect((await world(child)).faith).toEqual({ showQuietHill: shows, showLensOnHome: shows });
        const hill = await child.agent.get(`/api/world/${child.id}/quiet-hill`);
        if (!shows) {
          expect(hill.status).toBe(404);
          continue;
        }
        expect(hill.status).toBe(200);
        expect(hill.body).toMatchObject({ source: "built-in", translation: "BSB", scriptureText: quietHillVerseFor(day()).scriptureText });
        expect(hill.body.activity.taps).toHaveLength(3);
        // Opening it writes nothing and calls no AI.
        expect(await db.select().from(devotionals).where(eq(devotionals.childId, child.id))).toHaveLength(0);

        await db.insert(devotionals).values({
          childId: child.id, date: day(), grade: "K", faithMode, scriptureReference: QUIET_HILL_VERSES[0].scriptureReference, scriptureText: QUIET_HILL_VERSES[0].scriptureText,
          title: "c", explanation: "d", reflection: "e",
        } as any);
        expect((await child.agent.get(`/api/world/${child.id}/quiet-hill`)).body).toMatchObject({ source: "devotional", title: "c" });
      }
    });

    it("walks through every built-in verse", () => {
      const seen = new Set(QUIET_HILL_VERSES.map((_, i) => quietHillVerseFor(day(i)).scriptureReference));
      expect(seen.size).toBe(QUIET_HILL_VERSES.length);
    });

    it("invites once to a quiet place, and not again after it was shown", async () => {
      const child = await makeChild("Ivy", { subjectsEnabled: ["MATH", "READING"] });
      await addLesson(child.id, { date: day(1) });
      await addLesson(child.id, { date: day(2) });
      expect((await world(child)).invitation).toEqual({ subject: "READING", placeName: "Story Woods" });
      const shown = await child.agent.post(`/api/world/${child.id}/motivation-event`).send({ type: "INVITATION_SHOWN", subject: "READING" });
      expect(shown.body.recorded).toBe(true);
      expect((await world(child)).invitation).toBeNull();
    });
  });

  describe("going further in a place", () => {
    it("opens what is waiting first, then a different skill, and a double tap makes one lesson", async () => {
      const child = await makeChild("Leo");
      const queue = await queueOf(child);
      const waiting = queue.items.filter((i: any) => i.subject === "MATH");
      const seenSkills = new Set<string>();
      for (const _ of waiting) {
        const res = await next(child, queue.id, "MATH");
        expect(res.body.reason).toBe("open");
        // The same tap again returns the same open lesson.
        expect((await next(child, queue.id, "MATH")).body.lessonInstanceId).toBe(res.body.lessonInstanceId);
        seenSkills.add(res.body.item.skillId);
        await child.agent.post(`/api/adaptive/lessons/${res.body.lessonInstanceId}/complete`).send({});
      }

      const [a, b] = await Promise.all([next(child, queue.id, "MATH"), next(child, queue.id, "MATH")]);
      expect(a.body.reason).toBe("ready");
      expect(b.body.lessonInstanceId).toBe(a.body.lessonInstanceId);
      expect(seenSkills.has(a.body.item.skillId)).toBe(false);
      expect(a.body.item).toMatchObject({ chosenByChild: true, startedBy: "child", status: "IN_PROGRESS", subject: "MATH" });

      const stored = (await storage.getDailyQueue(child.id, day()))!;
      expect(stored.items.filter((i) => i.chosenByChild)).toHaveLength(1);
      // Every other place kept its items.
      const others = (items: any[]) => items.filter((i) => i.subject !== "MATH").map((i) => [i.id, i.status]);
      expect(others(stored.items)).toEqual(others(queue.items));
    });

    it("on a short day, brings back the set aside item and leaves other places alone", async () => {
      const child = await makeChild("Shay");
      const all = await storage.getAllSkills();
      const card = (subject: string, order: number, extra = {}) => {
        const skill = all.filter((s) => s.subject === subject && s.gradeLevel === "K")[order];
        return { id: `${subject}-${order}`, type: "CORE_LEARNING" as const, skillId: skill.id, skillName: skill.name, subject, description: "", estimatedMinutes: 5, status: "PENDING" as const, order, ...extra };
      };
      await storage.upsertChildAdaptationState(child.id, { dayLength: "short" });
      const queue = await storage.createDailyQueue({
        childId: child.id, date: day(), totalItems: 3,
        items: [card("READING", 0), card("CHARACTER", 1), card("MATH", 2, { status: "SKIPPED", heldByShort: true })],
      });
      const res = await next(child, queue.id, "MATH");
      expect(res.body).toMatchObject({ reason: "set-aside", itemId: "MATH-2" });
      expect(res.body.item.heldByShort).toBeUndefined();
      await child.agent.post(`/api/adaptive/lessons/${res.body.lessonInstanceId}/complete`).send({});
      expect((await next(child, queue.id, "MATH")).body.reason).toBe("ready");

      await reconcileTodayQueueWithAdaptation(child.id, day());
      const items = (await storage.getDailyQueueById(queue.id))!.items;
      expect(items.filter((i) => i.subject !== "MATH").map((i) => i.status)).toEqual(["PENDING", "PENDING"]);
    });

    it("respects what comes first, moves up one grade, then practices what is known", async () => {
      const child = await makeChild("Una", { subjectsEnabled: ["SCIENCE"] });
      const science = (await storage.getAllSkills()).filter((s) => s.subject === "SCIENCE");
      const know = (skillId: string, masteryLevel: string) =>
        db.insert(childSkillProgress).values({ childId: child.id, skillId, masteryLevel, lastPracticeDate: day(3) });
      for (const s of science.filter((s) => s.gradeLevel === "K")) await know(s.id, "FLUENT");
      const queue = await storage.createDailyQueue({ childId: child.id, date: day(), items: [], totalItems: 0 });

      const [blocked, blocker] = science.filter((s) => s.gradeLevel === "1");
      const [edge] = await db.insert(skillEdges).values({ prerequisiteSkillId: blocker.id, dependentSkillId: blocked.id, weight: 2 } as any).returning();
      const up = await next(child, queue.id, "SCIENCE");
      expect(up.body.reason).toBe("next-grade");
      expect(up.body.item.skillId).not.toBe(blocked.id);
      await db.delete(skillEdges).where(eq(skillEdges.id, edge.id));

      for (const s of science.filter((s) => s.gradeLevel === "1")) await know(s.id, "FLUENT");
      await child.agent.post(`/api/adaptive/lessons/${up.body.lessonInstanceId}/complete`).send({});
      const known = await next(child, queue.id, "SCIENCE");
      expect(known.body.reason).toBe("practice");
      expect(known.body.item.type).toBe("SPIRAL_REVIEW");
    });

    it("refuses an unknown subject, a closed place and an unknown queue", async () => {
      const child = await makeChild("Odd", { subjectsEnabled: ["MATH"] });
      const queue = await queueOf(child);
      expect((await next(child, queue.id, "LATIN")).status).toBe(400);
      expect((await next(child, queue.id, "READING")).status).toBe(404);
      expect((await next(child, "nope", "MATH")).status).toBe(404);
    });
  });

  describe("treasures", () => {
    it("rewards a worked activity, not a skipped one, and only once", async () => {
      const child = await makeChild("Tess");
      const finish = async (answers: string[]) => {
        const lesson = await addLesson(child.id, { status: "IN_PROGRESS" });
        for (const [i, childAnswer] of Array.from(answers.entries())) {
          await child.agent.post(`/api/adaptive/lessons/${lesson.id}/attempt`).send({ questionId: `q${i + 1}`, childAnswer });
        }
        const first = await child.agent.post(`/api/adaptive/lessons/${lesson.id}/complete`).send({});
        const again = await child.agent.post(`/api/adaptive/lessons/${lesson.id}/complete`).send({});
        expect(again.body.treasures).toEqual([]);
        return first.body.treasures;
      };
      expect(await finish([])).toEqual([]);
      expect(await finish(["hat"])).toEqual([]);
      // Effort counts, right or not.
      expect(await finish(["sun", "7"])).toMatchObject([{ id: "kite", isSparkle: false }]);
      expect(await finish(["hat", "3"])).toMatchObject([{ id: "swing" }]);
      expect((await world(child)).treasures.earned.map((t: any) => t.id)).toEqual(["kite", "swing"]);
    });

    it("gives a character for a promoted skill, and announces it on that finish", async () => {
      const child = await makeChild("Prue");
      const skill = (await storage.getAllSkills()).find((s) => s.subject === "MATH")!;
      const lesson = await addLesson(child.id, { status: "IN_PROGRESS", targetSkillName: skill.name, createdAt: daysAgo(0.01) });
      await db.insert(childSkillProgress).values({
        childId: child.id, skillId: skill.id, masteryLevel: "PROFICIENT", firstProficientAt: new Date(),
      });
      const done = await child.agent.post(`/api/adaptive/lessons/${lesson.id}/complete`).send({});
      expect(done.body.treasures).toMatchObject([{ id: "bunny", source: "mastery" }]);
    });

    it("places only earned treasures, and remembers where", async () => {
      const child = await makeChild("Pia");
      const lesson = await addLesson(child.id);
      await addTries(child.id, lesson.id, [true, true]);
      const place = (treasure: string, body: object) => child.agent.post(`/api/world/${child.id}/treasures/${treasure}/place`).send(body);
      expect((await place("kite", { placed: true, x: 20, y: 30 })).body.placed).toEqual([{ id: "kite", x: 20, y: 30 }]);
      expect((await world(child)).treasures.earned[0]).toMatchObject({ id: "kite", placed: true, x: 20, y: 30 });
      expect((await place("boat", { placed: true })).status).toBe(409);
      expect((await place("rocket", { placed: true })).status).toBe(404);
      for (const bad of [{}, { placed: "yes" }, { placed: true, x: 5 }, { placed: true, x: 500, y: 1 }]) {
        expect((await place("kite", bad)).status).toBe(400);
      }
      expect((await place("kite", { placed: false })).body.placed).toEqual([]);
      expect(await storage.getLearningSignalsByType(child.id, "TREASURE_PLACED")).toHaveLength(1);
    });
  });

  describe("beat your best", () => {
    const start = (child: { id: string; agent: Agent }, agent = child.agent) => agent.post(`/api/world/${child.id}/challenge`).send({});
    const finish = (child: { id: string; agent: Agent }, round: any, right: number, agent = child.agent) =>
      agent.post(`/api/world/${child.id}/challenge/${round.id}/finish`).send({
        answers: round.questions.map((q: any, i: number) => ({
          questionId: q.questionId,
          answer: i < right ? String(q.correctAnswer) : q.options.find((o: string) => o !== String(q.correctAnswer)),
        })),
      });

    it("waits for one finished activity, then scores on the server and always rewards", async () => {
      const child = await makeChild("Bea");
      expect((await world(child)).play.challenge.available).toBe(false);
      expect((await start(child)).status).toBe(409);

      await addLesson(child.id);
      const before = await db.select().from(childSkillProgress).where(eq(childSkillProgress.childId, child.id));
      const round = (await start(child)).body;
      expect(round.questions).toHaveLength(5);
      expect(round.best).toBe(0);
      // A second tap returns the same open round.
      expect((await start(child)).body.id).toBe(round.id);

      const url = `/api/world/${child.id}/challenge/${round.id}/finish`;
      expect((await child.agent.post(url).send({ score: 5 })).status).toBe(400);
      expect((await child.agent.post(url).send({ answers: [{ questionId: "challenge-1", answer: "x" }] })).status).toBe(400);

      const first = (await finish(child, round, 3)).body;
      expect(first).toMatchObject({ score: 3, total: 5, previousBest: 0, best: 3, result: "beat" });
      expect(first.treasures).toMatchObject([{ id: "trophy" }]);
      // Sending it again with better answers changes nothing.
      expect((await finish(child, round, 5)).body).toEqual(first);

      const second = (await finish(child, (await start(child)).body, 2)).body;
      expect(second).toMatchObject({ score: 2, best: 3, result: "played" });
      expect(second.treasures).toMatchObject([{ id: "pinwheel" }]);

      expect((await finish(child, (await start(child)).body, 5)).body.result).toBe("beat");
      expect((await finish(child, (await start(child)).body, 5)).body.result).toBe("matched-perfect");
      expect((await world(child)).play.challenge.best).toBe(5);

      // Challenge answers never touch mastery.
      const after = await db.select().from(childSkillProgress).where(eq(childSkillProgress.childId, child.id));
      expect(after).toEqual(before);
    });

    it("lets a parent try it without changing the child's best or treasures", async () => {
      const child = await makeChild("Pax");
      await addLesson(child.id);
      const round = (await start(child, parent)).body;
      expect(round.countsForChild).toBe(false);
      expect((await finish(child, round, 5, parent)).body.treasures).toEqual([]);
      const view = await world(child);
      expect(view.play.challenge.best).toBe(0);
      expect(view.treasures.earned).toEqual([]);
    });

    it("does not open one child's round for another", async () => {
      const [a, b] = [await makeChild("Ann"), await makeChild("Ben")];
      await addLesson(a.id);
      const round = (await start(a)).body;
      expect((await finish(b, round, 5)).status).toBe(404);
    });
  });

  describe("competition setting", () => {
    it("Off hides every challenge control, sticks, and rejects anything else", async () => {
      const child = await makeChild("Cam");
      await addLesson(child.id);
      expect((await world(child)).play).toMatchObject({ competitionLevel: "low", effects: { flag: "normal" } });
      const set = (level: unknown) => parent.patch(`/api/parent/children/${child.id}/competition`).send({ level });
      expect((await set("off")).body).toMatchObject({ competitionLevel: "off", challenge: { available: false, offersLeftToday: 0 } });
      expect((await child.agent.post(`/api/world/${child.id}/challenge`).send({})).status).toBe(403);
      expect((await world(child)).play.effects.flag).toBe("hidden");
      expect((await set("extreme")).status).toBe(400);
      expect((await set("high")).body.challenge.offersLeftToday).toBe(3);
      expect((await parent.get(`/api/parent/children/${child.id}/adaptation`)).body.state.competitionLevel).toBe("high");
    });

    it("counts offers against the daily limit", async () => {
      const child = await makeChild("Oli");
      await addLesson(child.id);
      await storage.upsertChildAdaptationState(child.id, { competitionLevel: "high" });
      const offer = () => child.agent.post(`/api/world/${child.id}/motivation-event`).send({ type: "CHALLENGE_OFFERED" });
      for (const left of [2, 1, 0]) {
        const res = await offer();
        expect(res.body.recorded).toBe(true);
        expect(res.body.play.challenge.offersLeftToday).toBe(left);
      }
      expect((await offer()).body.recorded).toBe(false);
    });
  });

  describe("motivation", () => {
    const view = async (childId: string) => (await parent.get(`/api/parent/children/${childId}/adaptation`)).body;
    const motivationLine = (v: any) => v.changes.find((c: any) => c.kind === "MOTIVATION");

    async function challengeLover(name = "Elijah") {
      const child = await makeChild(name);
      await addLesson(child.id);
      await addSignals(child.id, "CHALLENGE_ACCEPTED", 4, { source: "flag" });
      await adaptationEngine.recomputeAdaptation(child.id);
      return child;
    }

    it("reads a challenge lover, tells the parent, changes home, and Undo holds", async () => {
      const child = await challengeLover();
      const line = motivationLine(await view(child.id));
      expect(line.summary).toBe("Elijah lights up with challenges, so Ari offers them more often.");
      expect(line.signals.length).toBeGreaterThan(0);
      expect((await world(child)).play).toMatchObject({ motivationStyle: "challenge", effects: { flag: "glowing", offersPerDay: 1 } });

      const undone = (await parent.post(`/api/parent/children/${child.id}/adaptation/${line.id}/undo`)).body;
      expect(undone.state.motivationStyle).toBeNull();
      expect(motivationLine(undone)).toBeUndefined();
      expect((await world(child)).play.effects.flag).toBe("normal");

      // Even on another day the same signals do not bring it straight back.
      const { pathChanges } = await import("../../shared/schema");
      await db.update(pathChanges).set({ createdAt: daysAgo(2) }).where(eq(pathChanges.id, line.id));
      await adaptationEngine.recomputeMotivation(child.id);
      expect((await storage.getChildAdaptationState(child.id))!.motivationStyle).toBeNull();
    });

    it("shows the line only while it is true (honesty guard)", async () => {
      const child = await challengeLover();
      const set = (level: string) => parent.patch(`/api/parent/children/${child.id}/competition`).send({ level });
      await set("off");
      expect(motivationLine(await view(child.id))).toBeUndefined();
      await set("low");
      expect(motivationLine(await view(child.id))).toBeTruthy();

      // With challenges off, a challenge style is never recorded in the first place.
      const off = await makeChild("Quinn");
      await addLesson(off.id);
      await storage.upsertChildAdaptationState(off.id, { competitionLevel: "off" });
      await addSignals(off.id, "CHALLENGE_ACCEPTED", 4, { source: "flag" });
      await adaptationEngine.recomputeAdaptation(off.id);
      expect((await storage.getPathChanges(off.id)).filter((c) => c.kind === "MOTIVATION")).toEqual([]);
    });

    it("Pin holds the read in place", async () => {
      const child = await makeChild("Pin");
      await addLesson(child.id);
      await parent.post(`/api/parent/children/${child.id}/adaptation/pin`);
      await addSignals(child.id, "CHALLENGE_ACCEPTED", 4, { source: "flag" });
      await adaptationEngine.recomputeAdaptation(child.id);
      await adaptationEngine.recomputeMotivation(child.id);
      expect((await storage.getChildAdaptationState(child.id))!.motivationStyle).toBeNull();
    });

    it("reads a calm explorer", async () => {
      const child = await makeChild("Cal");
      for (const d of [0, 1, 2]) await addLesson(child.id, { date: day(d) });
      await addSignals(child.id, "CHALLENGE_DECLINED", 3);
      await adaptationEngine.recomputeAdaptation(child.id);
      expect(motivationLine(await view(child.id)).summary).toMatch(/calm exploring/);
      expect((await world(child)).play.effects).toMatchObject({ flag: "quiet", offersPerDay: 0, treasureReveal: "soft" });
    });

    it("accepts only listed events, from the child only, and not through the general route", async () => {
      const child = await makeChild("Val");
      const send = (agent: Agent, body: object) => agent.post(`/api/world/${child.id}/motivation-event`).send(body);
      expect((await send(child.agent, { type: "CHALLENGE_ACCEPTED" })).status).toBe(400);
      expect((await send(child.agent, { type: "CHEST_OPENED" })).body.recorded).toBe(true);
      expect((await send(child.agent, { type: "CHEST_OPENED" })).body.recorded).toBe(false);
      expect((await send(parent, { type: "INVITATION_SHOWN", subject: "MATH" })).body.recorded).toBe(false);
      const forged = await child.agent.post(`/api/curriculum/signals/${child.id}`)
        .send({ signalType: "CHALLENGE_ROUND", data: { status: "FINISHED", score: 5, startedBy: "child" } });
      expect(forged.status).toBe(400);
      const saved = await db.select().from(learningSignals).where(eq(learningSignals.childId, child.id));
      expect(saved.map((s) => [s.signalType, s.channel])).toEqual([["CHEST_OPENED", "disposition"]]);
    });
  });

  describe("parent play summary", () => {
    const summary = async (childId: string) => {
      const res = await parent.get(`/api/parent/children/${childId}/play-summary`);
      expect(res.status).toBe(200);
      return res.body;
    };

    it("starts quiet", async () => {
      const child = await makeChild();
      expect(await summary(child.id)).toMatchObject({
        chosen: { line: "Still getting to know what Elijah loves", counts: [] }, racingAhead: [], stuck: null,
      });
    });

    it("counts what the child opened, not what a parent opened", async () => {
      const child = await makeChild();
      for (let i = 0; i < 5; i++) await addLesson(child.id, { date: day(i) });
      await addLesson(child.id, { subject: "READING" });
      const viewed = await addLesson(child.id, { subject: "CHARACTER" });
      await db.insert(dailyQueues).values({
        childId: child.id, date: day(),
        items: [{ id: "p", type: "CORE_LEARNING", subject: "CHARACTER", description: "", estimatedMinutes: 5, status: "COMPLETED", order: 0, lessonInstanceId: viewed.id, startedBy: "parent" }],
      });
      expect((await summary(child.id)).chosen.line).toBe("Elijah picked Number Hills (math) 5 times and Story Woods (reading) once.");
    });

    it("says racing ahead only with enough extra, accurate work", async () => {
      const child = await makeChild();
      const items: any[] = [];
      const extra = async (results: boolean[]) => {
        const lesson = await addLesson(child.id);
        await addTries(child.id, lesson.id, results);
        items.push({ id: id(), type: "CORE_LEARNING", subject: "MATH", description: "", estimatedMinutes: 5, status: "COMPLETED", order: 0, lessonInstanceId: lesson.id, chosenByChild: true, startedBy: "child" });
        await db.delete(dailyQueues).where(and(eq(dailyQueues.childId, child.id), eq(dailyQueues.date, day())));
        await db.insert(dailyQueues).values({ childId: child.id, date: day(), items });
        return (await summary(child.id)).racingAhead;
      };
      expect(await extra([true, true])).toEqual([]);
      expect(await extra([true, true])).toEqual([]); // only 4 first tries
      expect(await extra([true, true])).toMatchObject([
        { subject: "MATH", extraActivities: 3, firstTryPercent: 100, line: "Elijah is racing ahead in math: 3 extra activities." },
      ]);
      expect(await extra([false, false])).toEqual([]); // 6 of 8 is under 80 percent
    });

    it("shows stuck after two hard lessons, and clears on a better one", async () => {
      const child = await makeChild();
      const lesson = async (d: number, results: boolean[]) => {
        const l = await addLesson(child.id, { date: day(d) });
        await addTries(child.id, l.id, results);
        return l;
      };
      await lesson(4, [false, false]);
      expect((await summary(child.id)).stuck).toBeNull();
      const second = await lesson(3, [true, false]);
      const { stuck } = await summary(child.id);
      expect(stuck.latestLessonId).toBe(second.id);
      expect(stuck.line).toBe("Elijah seems stuck on Count to 10. Try this: put 5 crackers on the table and count them together, touching each one.");
      await lesson(2, [true]); // one first try is too little to tell
      expect((await summary(child.id)).stuck).not.toBeNull();
      await lesson(1, [true, true]);
      expect((await summary(child.id)).stuck).toBeNull();
    });
  });

  it("refuses friend challenges unless community, both settings and an approved link allow it", async () => {
    const [a, b] = [await makeChild("Amy"), await makeChild("Bo")];
    const [link] = await db.insert(buddyLinks).values({ requesterId: a.id, receiverId: b.id, status: "ACTIVE" }).returning();
    expect(await canFriendChallenge(a.id, b.id)).toBe(false);
    process.env.COMMUNITY_ENABLED = "true";
    expect(await canFriendChallenge(a.id, b.id)).toBe(true);
    expect(await canFriendChallenge(a.id, a.id)).toBe(false);
    await storage.upsertChildAdaptationState(b.id, { competitionLevel: "off" });
    expect(await canFriendChallenge(a.id, b.id)).toBe(false);
    await storage.upsertChildAdaptationState(b.id, { competitionLevel: "low" });
    await db.update(buddyLinks).set({ status: "PENDING_RECEIVER_APPROVAL" }).where(eq(buddyLinks.id, link.id));
    expect(await canFriendChallenge(a.id, b.id)).toBe(false);
  });
});
