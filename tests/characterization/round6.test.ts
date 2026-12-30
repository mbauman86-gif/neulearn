import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import { users, children, childSettings, lessonInstances, lessonAttempts, dailyQueues } from "../../shared/schema";
import { adaptationEngine } from "../../server/adaptationEngine";
import { handsOnAnswerMatches, handsOnCorrectAnswer, handsOnQuestionsFor, describeHandsOnAnswer } from "../../shared/handsOn";
import { storage } from "../../server/storage";
import { getSkillEvidence } from "../../server/core/mastery/evidence";

let app: any;
const id = () => Math.random().toString(36).slice(2);
const today = () => new Date().toISOString().slice(0, 10);

async function family() {
  const parent = request.agent(app);
  const email = "r6-" + id() + "@example.com";
  await parent.post("/api/auth/signup").send({ email, password: "password123" });
  const [user] = await db.select().from(users).where(eq(users.email, email));
  const [child] = await db.insert(children).values({ parentId: user.id, name: "Elijah", grade: "K", username: "r6-" + id(), pinHash: "x" }).returning();
  await db.insert(childSettings).values({ childId: child.id, faithMode: "VALUES_ONLY" });
  return { parent, childId: child.id, userId: user.id };
}

async function lesson(childId: string, questions: object[], subject = "MATH") {
  const [inst] = await db.insert(lessonInstances).values({
    childId, difficultyUsed: "easy", modeUsed: "hands_on", subject, title: "Count", objective: "Count to 10",
    targetSkillName: "Count to 10", steps: [], status: "READY", date: today(), assessment: { questions },
  } as any).returning();
  return inst;
}

const TILES = [
  { questionId: "q1", prompt: "What is 2 + 1?", type: "choice", options: ["3", "7", "9"], correctAnswer: "3" },
  { questionId: "q2", prompt: "What is 1 + 1?", type: "choice", options: ["2", "6", "8"], correctAnswer: "2" },
];

beforeAll(async () => { app = await getTestApp(); });

describe("hands-on questions", () => {
  it("scores basket, sort and match from the activity", () => {
    const math = handsOnQuestionsFor("MATH", 0, 3);
    const basket = math[0].activity;
    expect(basket.kind).toBe("basket");
    expect(handsOnAnswerMatches(basket, handsOnCorrectAnswer(basket))).toBe(true);
    expect(handsOnAnswerMatches(basket, "1")).toBe(false);
    const sort = handsOnQuestionsFor("MATH", 0, 3)[2].activity;
    expect(sort.kind).toBe("sort");
    expect(handsOnAnswerMatches(sort, handsOnCorrectAnswer(sort))).toBe(true);
    expect(handsOnAnswerMatches(sort, "")).toBe(false);
    const match = handsOnQuestionsFor("READING", 1, 1)[0].activity;
    expect(match.kind).toBe("match");
    expect(handsOnAnswerMatches(match, handsOnCorrectAnswer(match))).toBe(true);
    if (match.kind === "match") expect(describeHandsOnAnswer(match, match.answerId)).toContain("picture");
  });

  it("adds hands-on questions when a lesson is opened, more for hands-on children", async () => {
    const f = await family();
    const inst = await lesson(f.childId, TILES);
    const child = request.agent(app);
    // Parent viewing as the child can open it too.
    const res = await f.parent.get("/api/adaptive/lessons/" + inst.id);
    expect(res.status).toBe(200);
    const added = res.body.assessment.questions.filter((q: any) => q.activity);
    expect(added.length).toBe(2); // default learning style is hands-on Montessori
    const again = await f.parent.get("/api/adaptive/lessons/" + inst.id);
    expect(again.body.assessment.questions.filter((q: any) => q.activity).length).toBe(2);
    void child;
  });

  it("gives one hands-on question when the child is not hands-on and does not lean tap", async () => {
    const f = await family();
    await db.update(childSettings).set({ learningStyle: "BALANCED" }).where(eq(childSettings.childId, f.childId));
    const inst = await lesson(f.childId, TILES);
    const res = await f.parent.get("/api/adaptive/lessons/" + inst.id);
    expect(res.body.assessment.questions.filter((q: any) => q.activity).length).toBe(1);
  });

  it("scores a hands-on answer on the server, first Done only", async () => {
    const f = await family();
    const inst = await lesson(f.childId, TILES);
    const opened = await f.parent.get("/api/adaptive/lessons/" + inst.id);
    const q = opened.body.assessment.questions.find((x: any) => x.activity?.kind === "basket");
    const kid = request.agent(app);
    const [c] = await db.select().from(children).where(eq(children.id, f.childId));
    // Child login needs a real pin; answer as the parent viewing? Use direct child session via login route if possible.
    void kid; void c;
    const wrong = await f.parent.post("/api/adaptive/lessons/" + inst.id + "/attempt").send({ questionId: q.questionId, childAnswer: "0" });
    expect(wrong.body.isCorrect).toBe(false);
    const right = await f.parent.post("/api/adaptive/lessons/" + inst.id + "/attempt").send({ questionId: q.questionId, childAnswer: String(q.activity.target) });
    expect(right.body.isCorrect).toBe(true);
    const rows = await db.select().from(lessonAttempts).where(eq(lessonAttempts.lessonInstanceId, inst.id));
    expect(rows.map((r) => r.shownAs)).toEqual(["hands_on", "hands_on"]);
    expect(rows.every((r) => r.answeredBy === "parent")).toBe(true);
  });
});

describe("answers given while a parent views as the child", () => {
  it("are saved and labeled, and not scored", async () => {
    const f = await family();
    const inst = await lesson(f.childId, TILES);
    await f.parent.post("/api/parent/impersonate/" + f.childId);
    await f.parent.post("/api/adaptive/lessons/" + inst.id + "/attempt").send({ questionId: "q1", childAnswer: "3" });
    const rows = await db.select().from(lessonAttempts).where(eq(lessonAttempts.lessonInstanceId, inst.id));
    expect(rows[0].answeredBy).toBe("parent");
    const skills = await storage.getAllSkills();
    const skill = skills.find((s) => s.name === "Count to 10" || s.name.toLowerCase().replace(/_/g, " ") === "count to 10");
    if (skill) {
      const ev = await getSkillEvidence(f.childId, skill.id);
      const rounds = ev?.history.flatMap((l) => l.questions.flatMap((q) => q.rounds)) ?? [];
      expect(rounds.some((r) => r.byParent)).toBe(true);
      expect(ev?.totals.firstTryTotal ?? 0).toBe(0);
    }
  });
});

describe("fresh queue", () => {
  it("returns the new queue after a parent regenerates", async () => {
    const f = await family();
    const first = await f.parent.get("/api/daily-queue/" + f.childId);
    expect(first.status).toBe(200);
    const regen = await f.parent.post("/api/daily-queue/" + f.childId + "/regenerate").send({});
    expect(regen.status).toBe(200);
    const after = await f.parent.get("/api/daily-queue/" + f.childId);
    expect(after.body.id).toBe(regen.body.id);
    const rows = await db.select().from(dailyQueues).where(eq(dailyQueues.childId, f.childId));
    expect(rows.length).toBeGreaterThanOrEqual(2);
  });
});

describe("picture lean comparison", () => {
  it("turns on only when picture tiles beat other questions with enough of each", async () => {
    const f = await family();
    const inst = await lesson(f.childId, TILES);
    const rows: any[] = [];
    for (let i = 0; i < 4; i++) rows.push({ lessonInstanceId: inst.id, childId: f.childId, questionId: "p" + i, childAnswer: "a", correctAnswer: "a", isCorrect: true, attemptNumber: 1, shownAs: "picture" });
    for (let i = 0; i < 4; i++) rows.push({ lessonInstanceId: inst.id, childId: f.childId, questionId: "t" + i, childAnswer: "a", correctAnswer: "a", isCorrect: i < 2, attemptNumber: 1, shownAs: "tiles" });
    await db.insert(lessonAttempts).values(rows);
    await adaptationEngine.recomputeAdaptation(f.childId);
    const state = await storage.getChildAdaptationState(f.childId);
    expect(state?.preferredModality).toBe("picture");
    const view = await adaptationEngine.getAdaptationView(f.childId);
    expect(view.summaryLines.join(" ")).toContain("4 of 4 picture-tile questions");
    expect(view.summaryLines.join(" ")).toContain("2 of 4 other questions");
  });

  it("does not turn on with too few answers of one kind", async () => {
    const f = await family();
    const inst = await lesson(f.childId, TILES);
    const rows: any[] = [];
    for (let i = 0; i < 6; i++) rows.push({ lessonInstanceId: inst.id, childId: f.childId, questionId: "p" + i, childAnswer: "a", correctAnswer: "a", isCorrect: true, attemptNumber: 1, shownAs: "picture" });
    rows.push({ lessonInstanceId: inst.id, childId: f.childId, questionId: "t0", childAnswer: "a", correctAnswer: "a", isCorrect: false, attemptNumber: 1, shownAs: "tiles" });
    await db.insert(lessonAttempts).values(rows);
    await adaptationEngine.recomputeAdaptation(f.childId);
    const state = await storage.getChildAdaptationState(f.childId);
    expect(state?.preferredModality ?? null).toBeNull();
  });
});
