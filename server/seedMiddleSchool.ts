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

  return result;
}
