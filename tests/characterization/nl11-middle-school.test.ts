import { describe, it, expect, beforeAll, vi } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import { eq } from "drizzle-orm";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import { users, children, childSettings, skills, yearEndGoals, childSkillProgress } from "../../shared/schema";
import { seedSkills } from "../../server/seedSkills";
import {
  MIDDLE_SCHOOL_SKILLS,
  MIDDLE_YEAR_END_GOALS,
  middleSchoolQuestions,
  solveMathCheck,
  formatNumber,
  isFaithOnlySkill,
} from "../../shared/middleSchoolCurriculum";
import { kidSkillName, KID_SKILL_NAMES } from "../../shared/kidSkillNames";
import { generateDailyQueue } from "../../server/dailyQueueEngine";

const DASHES = /[\u2013\u2014]/;
const LEVELS = ["easy", "medium", "hard"] as const;

describe("grades 6 to 8 seed integrity", () => {
  it("has skills for every grade and subject, with unique names", () => {
    const names = MIDDLE_SCHOOL_SKILLS.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
    for (const g of ["6", "7", "8"]) {
      for (const subject of ["MATH", "READING", "SCIENCE", "CHARACTER"]) {
        const list = MIDDLE_SCHOOL_SKILLS.filter((s) => s.gradeLevel === g && s.subject === subject);
        const min = subject === "SCIENCE" ? 3 : subject === "CHARACTER" ? 3 : 5;
        expect(list.length, subject + " grade " + g).toBeGreaterThanOrEqual(min);
      }
      expect(MIDDLE_SCHOOL_SKILLS.some((s) => s.gradeLevel === g && s.faithOnly)).toBe(true);
    }
  });

  it("every skill has a kid-facing name for ages 11 to 13, and no em or en dashes in kid-facing copy", () => {
    for (const s of MIDDLE_SCHOOL_SKILLS) {
      expect(KID_SKILL_NAMES[s.name], s.name).toBe(s.kidName);
      expect(kidSkillName(s.name)).toBe(s.kidName);
      const kidCopy = [s.kidName, s.teach.text, s.teach.example.problem, s.teach.example.answer, ...s.teach.example.steps];
      for (const level of LEVELS) {
        expect(s.questions[level].length, s.name + " " + level).toBeGreaterThanOrEqual(2);
        for (const q of s.questions[level]) kidCopy.push(q.prompt, q.correctAnswer, ...(q.options ?? []), q.hint ?? "");
      }
      for (const text of kidCopy) expect(DASHES.test(text), s.name + ": " + text).toBe(false);
    }
    for (const g of MIDDLE_YEAR_END_GOALS) {
      expect(DASHES.test(g.title + g.description)).toBe(false);
    }
  });

  it("every question has its correct answer among unique options", () => {
    for (const s of MIDDLE_SCHOOL_SKILLS) {
      for (const level of LEVELS) {
        for (const q of s.questions[level]) {
          expect(q.options, q.questionId).toContain(q.correctAnswer);
          expect(new Set(q.options).size, q.questionId).toBe(q.options.length);
          expect(q.options.length, q.questionId).toBe(3);
        }
      }
    }
  });

  it("every built-in math question's answer is verified by recomputing it", () => {
    let checked = 0;
    for (const s of MIDDLE_SCHOOL_SKILLS.filter((x) => x.subject === "MATH")) {
      for (const level of LEVELS) {
        for (const q of s.questions[level]) {
          expect(q.check, q.questionId + " has no check formula").toBeTruthy();
          const expected = formatNumber(solveMathCheck(q.check!));
          const shown = q.correctAnswer.replace(/^\$/, "").replace(/%$/, "");
          expect(shown, q.questionId + ": " + q.prompt).toBe(expected);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(90);
  });

  it("faith skills are marked faith-only and quote KJV wording", () => {
    const faith = MIDDLE_SCHOOL_SKILLS.filter((s) => s.faithOnly);
    expect(faith.length).toBe(3);
    for (const s of faith) expect(isFaithOnlySkill(s)).toBe(true);
    const text = JSON.stringify(faith);
    expect(text).toContain("Trust in the LORD with all thine heart");
    expect(text).toContain("That ye love one another");
  });

  it("rotates questions by set", () => {
    const a = middleSchoolQuestions("Ratios and Unit Rates", "easy", 0)!;
    const b = middleSchoolQuestions("Ratios and Unit Rates", "easy", 1)!;
    expect(a[0].questionId).not.toBe(b[0].questionId);
    expect(middleSchoolQuestions("Count to 10", "easy")).toBeNull();
  });
});

describe("grades 6 to 8 in the database", () => {
  let app: any;
  let pinHash: string;
  const tag = () => Math.random().toString(36).slice(2);

  async function family(grade: string, faithMode?: string) {
    const t = tag();
    const email = "nl11-" + t + "@example.com";
    await request.agent(app).post("/api/auth/signup").send({ email, password: "password123" });
    const [user] = await db.select().from(users).where(eq(users.email, email));
    const [child] = await db
      .insert(children)
      .values({ parentId: user.id, name: "Kid", grade, username: "nl11-" + t, pinHash })
      .returning();
    await db.insert(childSettings).values({ childId: child.id, ...(faithMode ? { faithMode } : {}) });
    const agent = request.agent(app);
    await agent.post("/api/auth/child/login").send({ username: "nl11-" + t, pin: "1234" });
    return { id: child.id, agent, email };
  }

  beforeAll(async () => {
    app = await getTestApp();
    await seedSkills();
    const { seedCurriculumProgressions } = await import("../../server/seedCurriculum");
    await seedCurriculumProgressions();
    const { seedMiddleSchoolCurriculum } = await import("../../server/seedMiddleSchool");
    await seedMiddleSchoolCurriculum();
    await seedMiddleSchoolCurriculum();
    const again = await seedMiddleSchoolCurriculum();
    expect(again).toEqual({ skills: 0, goals: 0, edges: 0 });
    pinHash = await bcrypt.hash("1234", 4);
  });

  it("stores unique ids and valid prerequisites that link back to earlier grades", async () => {
    const all = await db.select().from(skills);
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    const ids = new Set(all.map((s) => s.id));
    const byKey = new Map(all.map((s) => [s.subject + "|" + s.gradeLevel + "|" + s.name, s]));
    for (const def of MIDDLE_SCHOOL_SKILLS) {
      const row = byKey.get(def.subject + "|" + def.gradeLevel + "|" + def.name);
      expect(row, def.name).toBeTruthy();
      const prereqs = row!.prerequisiteSkillIds ?? [];
      expect(prereqs.length, def.name + " prerequisites").toBe(def.prerequisites.length);
      for (const p of prereqs) expect(ids.has(p), def.name + " prereq " + p).toBe(true);
    }
    const ratios = byKey.get("MATH|6|Ratios and Unit Rates")!;
    const prereqGrades = (ratios.prerequisiteSkillIds ?? []).map((id) => all.find((s) => s.id === id)!.gradeLevel);
    expect(prereqGrades).toContain("5");
  });

  it("a grade 7 child's daily set draws grade 7 skills", async () => {
    const kid = await family("7");
    const items = (await generateDailyQueue(kid.id, new Date().toISOString().slice(0, 10))) as any[];
    const skillItems = items.filter((i) => i.skillId);
    expect(skillItems.length).toBeGreaterThan(0);
    const all = await db.select().from(skills);
    for (const item of skillItems) {
      expect(all.find((s) => s.id === item.skillId)!.gradeLevel, item.skillName).toBe("7");
    }
  });

  it("Find something new for a grade 7 child opens grade 7 skills", async () => {
    const kid = await family("7");
    const queue = (await kid.agent.get("/api/daily-queue/" + kid.id)).body;
    const all = await db.select().from(skills);
    let opened = 0;
    for (const subject of ["MATH", "READING", "CHARACTER"]) {
      for (let n = 0; n < 3; n++) {
        const next = await kid.agent.post("/api/daily-queue/" + queue.id + "/areas/" + subject + "/next").send({});
        expect(next.status).toBe(200);
        const skill = all.find((s) => s.id === next.body.item?.skillId);
        expect(skill, subject + " opened a skill").toBeTruthy();
        expect(skill!.gradeLevel, subject + " " + skill!.name).toBe("7");
        opened++;
        await kid.agent.post("/api/adaptive/lessons/" + next.body.lessonInstanceId + "/complete").send({});
      }
    }
    expect(opened).toBe(9);
  });

  it("a grade 7 lesson on a grade 7 skill uses that skill's built-in questions and teach text", async () => {
    const kid = await family("7");
    const queue = (await kid.agent.get("/api/daily-queue/" + kid.id)).body;
    const all = await db.select().from(skills);
    const next = await kid.agent.post("/api/daily-queue/" + queue.id + "/areas/MATH/next").send({});
    expect(next.status).toBe(200);
    const body = (await kid.agent.get("/api/adaptive/lessons/" + next.body.lessonInstanceId)).body;
    const skill = all.find((s) => s.id === next.body.item?.skillId)!;
    const def = MIDDLE_SCHOOL_SKILLS.find((s) => s.name === skill.name)!;
    expect(def, skill.name).toBeTruthy();
    const ids = (body.assessment?.questions ?? []).map((q: any) => String(q.questionId));
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(id.startsWith(def.key + "-"), id + " for " + skill.name).toBe(true);
    expect(ids.some((id: string) => id.startsWith("hands-"))).toBe(false);
    expect(JSON.stringify(body.teachPhase ?? body)).toContain(def.teach.example.answer.replace(/\.$/, ""));
  });

  it("the goals card shows grade 7 goals with honest progress from FLUENT and TRANSFER", async () => {
    const kid = await family("7");
    const parent = request.agent(app);
    await parent.post("/api/auth/login").send({ email: kid.email, password: "password123" });
    let res = await parent.get("/api/curriculum/progression/" + kid.id);
    expect(res.body.grade).toBe("7");
    const subjects = res.body.yearGoalProgress.map((g: any) => g.subject);
    expect(subjects).toContain("MATH");
    expect(subjects).toContain("READING");
    for (const g of res.body.yearGoalProgress) {
      expect(g.progressPercent).toBe(0);
      expect(g.skillsRemaining).toBeGreaterThan(0);
    }
    const goals = await db.select().from(yearEndGoals).where(eq(yearEndGoals.grade, "7"));
    const math = goals.find((g) => g.subject === "MATH")!;
    const required = math.requiredSkillIds;
    await db.insert(childSkillProgress).values({ childId: kid.id, skillId: required[0], masteryLevel: "FLUENT" });
    if (required[1]) await db.insert(childSkillProgress).values({ childId: kid.id, skillId: required[1], masteryLevel: "DEVELOPING" });
    res = await parent.get("/api/curriculum/progression/" + kid.id);
    const row = res.body.yearGoalProgress.find((g: any) => g.goalTitle === math.title);
    expect(row.progressPercent).toBe(Math.round(100 / required.length));
    expect(row.skillsRemaining).toBe(required.length - 1);
  });

  it("grades 4 and 5 also have year-end goals now", async () => {
    for (const grade of ["4", "5", "6", "8"]) {
      const kid = await family(grade);
      const parent = request.agent(app);
      await parent.post("/api/auth/login").send({ email: kid.email, password: "password123" });
      const res = await parent.get("/api/curriculum/progression/" + kid.id);
      expect(res.body.grade).toBe(grade);
      expect(res.body.yearGoalProgress.length, "grade " + grade).toBeGreaterThan(0);
      for (const g of res.body.yearGoalProgress) expect(g.skillsRemaining, "grade " + grade + " " + g.goalTitle).toBeGreaterThan(0);
    }
  });

  it("Values Only children are not offered faith skills; faith mode children can be", async () => {
    const values = await family("7", "VALUES_ONLY");
    const faith = await family("7", "FAITH_FORWARD");
    const all = await db.select().from(skills);
    const faithIds = new Set(all.filter((s) => isFaithOnlySkill(s)).map((s) => s.id));
    expect(faithIds.size).toBe(3);
    const seen: Record<string, Set<string>> = { values: new Set<string>(), faith: new Set<string>() };
    for (const [label, kid] of [["values", values], ["faith", faith]] as const) {
      const queue = (await kid.agent.get("/api/daily-queue/" + kid.id)).body;
      for (const i of queue.items) if (i.skillId) seen[label].add(i.skillId);
      for (let n = 0; n < 8; n++) {
        const next = await kid.agent.post("/api/daily-queue/" + queue.id + "/areas/CHARACTER/next").send({});
        if (next.status !== 200) break;
        if (next.body.item?.skillId) seen[label].add(next.body.item.skillId);
        await kid.agent.post("/api/adaptive/lessons/" + next.body.lessonInstanceId + "/complete").send({});
      }
    }
    for (const id of seen.values) expect(faithIds.has(id)).toBe(false);
    expect([...seen.faith].some((id) => faithIds.has(id))).toBe(true);
  });

  it("Values Only: lessons without a skill, and the parent progression views, never use faith skills", async () => {
    const all = await db.select().from(skills);
    const faithSkills = all.filter((s) => isFaithOnlySkill(s) && s.gradeLevel === "7");
    expect(faithSkills.length).toBe(1);
    const faithIds = new Set(all.filter((s) => isFaithOnlySkill(s)).map((s) => s.id));
    const faithNames = all.filter((s) => isFaithOnlySkill(s)).map((s) => s.name);
    for (const mode of ["VALUES_ONLY", "FAITH_FORWARD"]) {
      const kid = await family("7", mode);
      // Put the faith skill into review, the first place lesson picking looks.
      await db.insert(childSkillProgress).values({ childId: kid.id, skillId: faithSkills[0].id, masteryLevel: "DEVELOPING", needsReinforcement: true });
      const parent = request.agent(app);
      await parent.post("/api/auth/login").send({ email: kid.email, password: "password123" });
      const prog = await parent.get("/api/curriculum/progression/" + kid.id);
      expect(prog.status).toBe(200);
      const recs = await parent.get("/api/curriculum/next-skills/" + kid.id);
      expect(recs.status).toBe(200);
      const shown = JSON.stringify(prog.body) + JSON.stringify(recs.body);
      const reviewIds = (prog.body.needsReviewSkills ?? []).map((s: any) => s.id);
      if (mode === "VALUES_ONLY") {
        for (const id of reviewIds) expect(faithIds.has(id)).toBe(false);
        for (const name of faithNames) expect(shown.includes(name), name).toBe(false);
      } else {
        expect(reviewIds.some((id: string) => faithIds.has(id))).toBe(true);
      }
      for (let n = 0; n < 4; n++) {
        const gen = await kid.agent.post("/api/adaptive/lessons/generate").send({ childId: kid.id, subject: "CHARACTER" });
        expect(gen.status).toBe(200);
        const text = JSON.stringify(gen.body);
        if (mode === "VALUES_ONLY") for (const name of faithNames) expect(text.includes(name), name).toBe(false);
      }
    }
  });
  it("grade 5 daily queue keeps new skills in their existing order, after an in-progress skill", async () => {
    const { storage } = await import("../../server/storage");
    const all = await db.select().from(skills);
    const base = all.find((s) => s.subject === "MATH")!;
    const fixture = [
      { id: "g3", gradeLevel: "3" },
      { id: "g5", gradeLevel: "5" },
      { id: "g1", gradeLevel: "1" },
      { id: "g4", gradeLevel: "4" },
      { id: "g2", gradeLevel: "2" },
      { id: "g7", gradeLevel: "7" },
    ].map((s) => ({ ...base, ...s, name: s.id, subject: "MATH", prerequisiteSkillIds: [] }));

    const kid = await family("5", "VALUES_ONLY");
    try {
      vi.spyOn(storage, "getAllSkills").mockResolvedValue(fixture);
      const settings = (await storage.getChildSettings(kid.id))!;
      vi.spyOn(storage, "getChildSettings").mockResolvedValue({ ...settings, subjectsEnabled: ["MATH"], faithMode: "VALUES_ONLY" });
      const progressSpy = vi.spyOn(storage, "getChildSkillProgress").mockResolvedValue([]);

      const core = async () => (await generateDailyQueue(kid.id, new Date().toISOString().slice(0, 10)))
        .filter((i) => i.type === "CORE_LEARNING").map((i) => i.skillId);

      for (const grade of ["5", "Grade 5", "5th"]) {
        await db.update(children).set({ grade }).where(eq(children.id, kid.id));
        expect(await core(), grade).toEqual(["g3", "g5"]);
      }

      progressSpy.mockResolvedValue([{ skillId: "g2", masteryLevel: "DEVELOPING", childId: kid.id } as any]);
      expect(await core()).toEqual(["g2", "g3"]);

      // The same fixture confirms that middle school still starts with its hardest grade.
      progressSpy.mockResolvedValue([]);
      await db.update(children).set({ grade: "7" }).where(eq(children.id, kid.id));
      expect(await core()).toEqual(["g7", "g5"]);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("CHARACTER progress excludes hidden faith skills only for Values Only children", async () => {
    const { progressionEngine } = await import("../../server/progressionEngine");
    const all = await db.select().from(skills);
    for (const grade of ["6", "7", "8"]) {
      const character = all.filter((s) => s.subject === "CHARACTER" && s.gradeLevel === grade);
      const hidden = character.filter((s) => isFaithOnlySkill(s));
      const visible = character.filter((s) => !isFaithOnlySkill(s));
      expect(hidden.length).toBeGreaterThan(0);
      expect(visible.length).toBeGreaterThan(1);

      for (const mode of ["VALUES_ONLY", "FAITH_FORWARD"]) {
        const kid = await family(grade, mode);
        const math = all.filter((x) => x.subject === "MATH" && x.gradeLevel === grade);
        const reading = all.find((x) => x.subject === "READING" && x.gradeLevel === grade)!;
        const otherGradeFaith = all.find((x) => isFaithOnlySkill(x) && x.gradeLevel !== grade)!;
        await db.insert(childSkillProgress).values([
          { childId: kid.id, skillId: visible[0].id, masteryLevel: "FLUENT" },
          { childId: kid.id, skillId: hidden[0].id, masteryLevel: "TRANSFER" },
          { childId: kid.id, skillId: math[0].id, masteryLevel: "FLUENT" },
          { childId: kid.id, skillId: reading.id, masteryLevel: "TRANSFER" },
          { childId: kid.id, skillId: otherGradeFaith.id, masteryLevel: "FLUENT" },
        ]);
        const parent = request.agent(app);
        await parent.post("/api/auth/login").send({ email: kid.email, password: "password123" });
        const response = await parent.get("/api/curriculum/progression/" + kid.id);
        expect(response.status).toBe(200);
        const context = await progressionEngine.getProgressionContext(kid.id, grade);
        const strand = context.currentStrands.find((s) => s.subject === "CHARACTER");
        expect(strand, grade + " " + mode).toBeTruthy();
        const expected = mode === "VALUES_ONLY"
          ? Math.round(1 / visible.length * 100)
          : Math.round(2 / character.length * 100);
        expect(strand!.progressPercent, grade + " " + mode).toBe(expected);
        const returned = (response.body.currentStrands ?? []).find((s: any) => s.subject === "CHARACTER");
        expect(returned?.progressPercent, grade + " " + mode).toBe(expected);
      }
    }
  });

  it("lesson intro uses older visuals only for children in grade 5 and up", async () => {
    const { lessonInstances } = await import("../../shared/schema");
    for (const grade of ["K", "1", "2", "3", "4", "5", "7"]) {
      const kid = await family(grade);
      const [lesson] = await db.insert(lessonInstances).values({
        childId: kid.id, difficultyUsed: "easy", modeUsed: "hands_on", subject: "MATH",
        title: "Add little numbers", objective: "Add numbers", targetSkillName: "Addition within 5",
        steps: [], date: new Date().toISOString().slice(0, 10),
      }).returning();
      const response = await kid.agent.get("/api/adaptive/lessons/" + lesson.id);
      expect(response.status, grade).toBe(200);
      if (grade === "5" || grade === "7") expect(response.body.olderKidVisual, grade).toBe(true);
      else expect(response.body, grade).not.toHaveProperty("olderKidVisual");
    }
    const { olderLessonVisualKind } = await import("../../shared/olderLessonVisual");
    expect(olderLessonVisualKind("MATH", "Two-Step Equations and Inequalities")).toBe("equation");
    expect(olderLessonVisualKind("MATH", "Ratios and Unit Rates")).toBe("ratio");
    expect(olderLessonVisualKind("MATH", "Slope and Linear Relationships")).toBe("graph");
    expect(olderLessonVisualKind("READING", "Central Idea and Summary")).toBe("book");
    expect(olderLessonVisualKind("CHARACTER", "Integrity Under Pressure")).toBe("compass");
    for (const s of MIDDLE_SCHOOL_SKILLS) {
      if (olderLessonVisualKind(s.subject, s.name) === "faith") expect(s.faithOnly, s.name).toBeTruthy();
    }
  });

});
