/**
 * Grade handling for picking skills and for the light grown-up touch (Round 8).
 *
 * The skill curriculum only goes up to grade 5, so a grade 7 (or any grade above 5)
 * child must still be able to pick skills: grades above 5 count as grade 5, the
 * hardest content the curriculum has, everywhere skills are chosen by grade.
 */
export const SKILL_GRADES = ["K", "1", "2", "3", "4", "5"] as const;
const TOP_SKILL_GRADE: (typeof SKILL_GRADES)[number] = "5";

/** Any grade outside K to 5 (an older child) resolves to grade 5 for picking skills. */
export function gradeForSkillPicking(grade: string): string {
  return (SKILL_GRADES as readonly string[]).includes(grade) ? grade : TOP_SKILL_GRADE;
}

/** Index in SKILL_GRADES order, clamped so an older child's grade resolves to the top. */
export function skillGradeIndex(grade: string): number {
  return SKILL_GRADES.indexOf(gradeForSkillPicking(grade) as (typeof SKILL_GRADES)[number]);
}

/** Grade 5 and up (about age 10 and up): the light grown-up touch threshold. Grades
 * outside K to 5 are treated as older, since there is no higher curriculum content. */
export function isOlderKidGrade(grade: string): boolean {
  const idx = SKILL_GRADES.indexOf(grade as (typeof SKILL_GRADES)[number]);
  return idx === -1 ? true : idx >= SKILL_GRADES.indexOf(TOP_SKILL_GRADE);
}
