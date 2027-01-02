/**
 * Additive seed for grades 6 to 8 (NL-11 step 1).
 *
 * Adds only what is missing, matched by subject + grade + name, so it is safe to run
 * on every server start and on a database that already has the K to 5 curriculum:
 * - curriculum strands for grades 6 to 8
 * - the grades 6 to 8 skills, with prerequisiteSkillIds resolved from existing skills
 * - skill edges for those prerequisites
 * - year-end goals for grades 4 to 8, with requiredSkillIds filled in
 * Nothing is deleted or renamed.
 */
import { db } from "./db";
import { curriculumStrands, skills, skillEdges, yearEndGoals } from "@shared/schema";
import { eq } from "drizzle-orm";
import { MIDDLE_SCHOOL_SKILLS, MIDDLE_YEAR_END_GOALS, type SkillRef } from "@shared/middleSchoolCurriculum";


const ref = (subject: string, gradeLevel: string, name: string): SkillRef => ({ subject, gradeLevel, name });

/**
 * K to 3 year-end goals were stored with no required skills, so they always read 0%.
 * Each goal links to the skills of its subject and grade that match it (NL-11 step 2).
 * Only goals whose required skills are still empty are updated.
 */
export const EARLY_GOAL_SKILLS: Array<{ grade: string; subject: string; title: string; skills: SkillRef[] }> = [
  { grade: "K", subject: "MATH", title: "Count to 100 fluently", skills: ["Count to 10", "Count to 20", "Count to 50", "Count to 100", "Count Objects to 10", "Count Objects to 20", "Count Forward"].map((n) => ref("MATH", "K", n)) },
  { grade: "K", subject: "MATH", title: "Add and subtract within 10", skills: ["Addition within 5", "Subtraction within 5", "Addition within 10", "Subtraction within 10", "Ways to Make 10", "Make 10", "Add and Subtract within 5"].map((n) => ref("MATH", "K", n)) },
  { grade: "K", subject: "READING", title: "Know all letter sounds", skills: ["Letter-Sound Correspondence", "Consonant Sounds", "Short Vowel Sounds", "Letter Names"].map((n) => ref("READING", "K", n)) },
  { grade: "K", subject: "READING", title: "Read emergent reader texts", skills: ["Read Emergent Texts", "Emergent Reader Behaviors", "CVC Word Reading", "CVC Words", "Sight Words (Level 1)"].map((n) => ref("READING", "K", n)) },
  { grade: "K", subject: "CHARACTER", title: "Show kindness and self-control", skills: ["Showing Kindness", "Kind Words", "Sharing with Others", "Helping Others", "Including Others"].map((n) => ref("CHARACTER", "K", n)) },
  { grade: "1", subject: "MATH", title: "Add and subtract within 20 fluently", skills: ["Addition within 20", "Subtraction within 20", "Add within 20", "Subtract within 20", "Fluency within 10", "Addition within 10 Fluency", "Subtraction within 10 Fluency"].map((n) => ref("MATH", "1", n)) },
  { grade: "1", subject: "MATH", title: "Understand place value", skills: ["Tens and Ones", "Compare Two-Digit Numbers", "Add Tens", "Count to 120"].map((n) => ref("MATH", "1", n)) },
  { grade: "1", subject: "READING", title: "Read grade-level text fluently", skills: ["Oral Reading Fluency", "Read with Accuracy", "Read with Expression"].map((n) => ref("READING", "1", n)) },
  { grade: "1", subject: "READING", title: "Decode words with common patterns", skills: ["Consonant Blends", "Consonant Digraphs", "Digraphs", "Final -e Pattern", "Long Vowel Patterns", "Vowel Teams", "digraph_sh", "digraph_ch", "digraph_th"].map((n) => ref("READING", "1", n)) },
  { grade: "1", subject: "CHARACTER", title: "Practice honesty and patience", skills: ["Telling the Truth", "Patience", "Admitting Mistakes", "Keeping Promises"].map((n) => ref("CHARACTER", "1", n)) },
  { grade: "2", subject: "MATH", title: "Add and subtract within 100 fluently", skills: ["Fluently Add within 100", "Fluency within 100", "Add Two-Digit Numbers", "Subtract Two-Digit Numbers", "Fluency within 20"].map((n) => ref("MATH", "2", n)) },
  { grade: "2", subject: "MATH", title: "Understand foundations of multiplication", skills: ["Arrays", "Arrays and Repeated Addition", "Repeated Addition", "Equal Groups", "Odd and Even"].map((n) => ref("MATH", "2", n)) },
  { grade: "3", subject: "MATH", title: "Understand fractions as numbers", skills: ["Understand Fractions", "Fractions on Number Line", "Equivalent Fractions", "Compare Fractions"].map((n) => ref("MATH", "3", n)) },
  { grade: "3", subject: "MATH", title: "Master multiplication and division facts", skills: ["Multiplication Concept", "Multiply by 2, 5, 10", "Multiply by 3, 4, 6", "Multiply by 7, 8, 9", "Division Concept", "Division Facts within 100"].map((n) => ref("MATH", "3", n)) },
];


const key = (r: { subject: string; gradeLevel?: string; grade?: string; name?: string; title?: string }) =>
  `${r.subject}|${r.gradeLevel ?? r.grade}|${r.name ?? r.title}`;

export async function seedMiddleSchoolCurriculum(): Promise<{ skills: number; goals: number; edges: number }> {
  const result = { skills: 0, goals: 0, edges: 0 };

  // Strands
  const strandRows = await db.select().from(curriculumStrands);
  const strandIds = new Map(strandRows.map((s) => [`${s.subject}|${s.grade}|${s.name}`, s.id]));
  for (const skill of MIDDLE_SCHOOL_SKILLS) {
    const k = `${skill.subject}|${skill.gradeLevel}|${skill.strand}`;
    if (strandIds.has(k)) continue;
    const [row] = await db
      .insert(curriculumStrands)
      .values({
        subject: skill.subject,
        grade: skill.gradeLevel,
        name: skill.strand,
        description: `Grade ${skill.gradeLevel} ${skill.strand}`,
        orderInSubject: 1,
        estimatedWeeks: 6,
      })
      .returning();
    strandIds.set(k, row.id);
  }

  // Skills
  let skillRows = await db.select().from(skills);
  const skillIds = new Map<string, string>();
  for (const s of skillRows) {
    const k = key(s);
    if (!skillIds.has(k)) skillIds.set(k, s.id);
  }
  for (const skill of MIDDLE_SCHOOL_SKILLS) {
    if (skillIds.has(key(skill))) continue;
    const [row] = await db
      .insert(skills)
      .values({
        subject: skill.subject,
        strand: skill.strand,
        gradeLevel: skill.gradeLevel,
        standardCode: skill.standardCode,
        name: skill.name,
        description: skill.description,
        orderInStrand: skill.orderInStrand,
        prerequisiteSkillIds: [],
        strandId: strandIds.get(`${skill.subject}|${skill.gradeLevel}|${skill.strand}`),
        difficultyBand: skill.difficultyBand,
        estimatedLessons: 3,
      })
      .returning();
    skillIds.set(key(skill), row.id);
    result.skills++;
  }

  // Prerequisites: fill prerequisiteSkillIds on the new skills and add missing edges.
  skillRows = await db.select().from(skills);
  const byId = new Map(skillRows.map((s) => [s.id, s]));
  const edgeRows = await db.select().from(skillEdges);
  const edgeSet = new Set(edgeRows.map((e) => `${e.prerequisiteSkillId}|${e.dependentSkillId}`));
  for (const skill of MIDDLE_SCHOOL_SKILLS) {
    const id = skillIds.get(key(skill));
    if (!id) continue;
    const prereqIds = skill.prerequisites.map((p: SkillRef) => skillIds.get(key(p))).filter((x): x is string => !!x);
    const current = byId.get(id)?.prerequisiteSkillIds ?? [];
    if (prereqIds.length > 0 && JSON.stringify([...current].sort()) !== JSON.stringify([...prereqIds].sort())) {
      await db.update(skills).set({ prerequisiteSkillIds: prereqIds }).where(eq(skills.id, id));
    }
    for (const p of prereqIds) {
      if (edgeSet.has(`${p}|${id}`)) continue;
      await db.insert(skillEdges).values({ prerequisiteSkillId: p, dependentSkillId: id, weight: 2 });
      edgeSet.add(`${p}|${id}`);
      result.edges++;
    }
  }

  // Year-end goals
  const goalRows = await db.select().from(yearEndGoals);
  const goalByKey = new Map(goalRows.map((g) => [key(g), g]));
  for (const goal of MIDDLE_YEAR_END_GOALS) {
    const required = goal.skills.map((p) => skillIds.get(key(p))).filter((x): x is string => !!x);
    const existing = goalByKey.get(key(goal));
    if (!existing) {
      await db.insert(yearEndGoals).values({
        subject: goal.subject,
        grade: goal.grade,
        title: goal.title,
        description: goal.description,
        orderInSubject: goal.orderInSubject,
        requiredSkillIds: required,
      });
      result.goals++;
    } else if ((existing.requiredSkillIds ?? []).length === 0 && required.length > 0) {
      await db.update(yearEndGoals).set({ requiredSkillIds: required }).where(eq(yearEndGoals.id, existing.id));
    }
  }

  // K to 3 goals: link to real skills, only when still empty.
  const goalsNow = await db.select().from(yearEndGoals);
  for (const link of EARLY_GOAL_SKILLS) {
    const goal = goalsNow.find((g) => g.grade === link.grade && g.subject === link.subject && g.title === link.title);
    if (!goal || (goal.requiredSkillIds ?? []).length > 0) continue;
    const ids = Array.from(
      new Set(link.skills.map((p) => skillIds.get(key(p))).filter((x): x is string => !!x)),
    );
    if (ids.length === 0) continue;
    await db.update(yearEndGoals).set({ requiredSkillIds: ids }).where(eq(yearEndGoals.id, goal.id));
    result.goals++;
  }

  return result;
}
