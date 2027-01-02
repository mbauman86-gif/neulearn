/**
 * Grade handling for picking skills and for the light grown-up touch (Round 8).
 *
 * The skill curriculum goes up to grade 8 (grades 6 to 8 were added in NL-11), so
 * grades 6, 7 and 8 use their own skills. A grade above 8 counts as grade 8, the
 * hardest content the curriculum has, everywhere skills are chosen by grade.
 *
 * Grade text is read loosely ("k", "Kindergarten", "3rd", "Grade 3"). Pre-K and
 * anything we cannot read count as K, the gentlest start, and never as an older kid.
 */
export const SKILL_GRADES = ["K", "1", "2", "3", "4", "5", "6", "7", "8"] as const;
const TOP_SKILL_GRADE: (typeof SKILL_GRADES)[number] = "8";

type ChildGrade = (typeof SKILL_GRADES)[number] | "PRE-K" | "ABOVE" | "UNKNOWN";

/** Read a child's stored grade text into a known grade, Pre-K, above 8, or unknown. */
export function readChildGrade(grade: string | null | undefined): ChildGrade {
  const g = String(grade ?? "").trim().toLowerCase().replace(/^grade\s+/, "")
    .replace(/\s+grade$/, "");
  if (g === "k" || g === "kindergarten" || g === "kinder" || g === "0") return "K";
  if (/^(pre[\s-]?k|prek|pk|pre[\s-]?kindergarten)$/.test(g)) return "PRE-K";
  const m = g.match(/^(\d{1,2})(?:st|nd|rd|th)?$/);
  if (!m) return "UNKNOWN";
  const n = Number(m[1]);
  if (n >= 1 && n <= 8) return String(n) as ChildGrade;
  if (n > 8) return "ABOVE";
  return "K";
}

/** The grade whose skills a child is offered: K to 8 as is, above 8 as 8, Pre-K or unknown as K. */
export function gradeForSkillPicking(grade: string): string {
  const read = readChildGrade(grade);
  if (read === "ABOVE") return TOP_SKILL_GRADE;
  if (read === "PRE-K" || read === "UNKNOWN") return "K";
  return read;
}

/** Index in SKILL_GRADES order for a child's grade, clamped as gradeForSkillPicking does. */
export function skillGradeIndex(grade: string): number {
  return SKILL_GRADES.indexOf(gradeForSkillPicking(grade) as (typeof SKILL_GRADES)[number]);
}

/** Index of a skill's own grade level. Skill grades are K to 8; anything else sorts as K. */
export function skillLevelIndex(gradeLevel: string): number {
  const i = SKILL_GRADES.indexOf(String(gradeLevel ?? "").trim().toUpperCase() as (typeof SKILL_GRADES)[number]);
  return i < 0 ? 0 : i;
}

/** True for a child in a grade above 8, where the curriculum has nothing higher. */
export function isAboveTopSkillGrade(grade: string): boolean {
  return readChildGrade(grade) === "ABOVE";
}

/** Grade 5 and up (about age 10 and up): the light grown-up touch threshold. */
export function isOlderKidGrade(grade: string): boolean {
  const read = readChildGrade(grade);
  return read === "5" || read === "6" || read === "7" || read === "8" || read === "ABOVE";
}

/**
 * Grades 6 to 8 start on their own grade's skills. A new older child has no recorded
 * mastery of the grade 5 prerequisites, so those prerequisites do not hold back skills
 * at the child's own grade (NL-11).
 */
export function startsAtOwnMiddleGrade(childGrade: string, skillGrade: string): boolean {
  const g = gradeForSkillPicking(childGrade);
  return (g === "6" || g === "7" || g === "8") && String(skillGrade).trim() === g;
}
