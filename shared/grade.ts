/**
 * Grade handling for picking skills and for the light grown-up touch (Round 8).
 *
 * The skill curriculum only goes up to grade 5, so a grade 7 (or any grade above 5)
 * child must still be able to pick skills: grades above 5 count as grade 5, the
 * hardest content the curriculum has, everywhere skills are chosen by grade.
 *
 * Grade text is read loosely ("k", "Kindergarten", "3rd", "Grade 3"). Pre-K and
 * anything we cannot read count as K, the gentlest start, and never as an older kid.
 */
export const SKILL_GRADES = ["K", "1", "2", "3", "4", "5"] as const;
const TOP_SKILL_GRADE: (typeof SKILL_GRADES)[number] = "5";

type ChildGrade = (typeof SKILL_GRADES)[number] | "PRE-K" | "ABOVE" | "UNKNOWN";

/** Read a child's stored grade text into a known grade, Pre-K, above 5, or unknown. */
export function readChildGrade(grade: string | null | undefined): ChildGrade {
  const g = String(grade ?? "").trim().toLowerCase().replace(/^grade\s+/, "")
    .replace(/\s+grade$/, "");
  if (g === "k" || g === "kindergarten" || g === "kinder" || g === "0") return "K";
  if (/^(pre[\s-]?k|prek|pk|pre[\s-]?kindergarten)$/.test(g)) return "PRE-K";
  const m = g.match(/^(\d{1,2})(?:st|nd|rd|th)?$/);
  if (!m) return "UNKNOWN";
  const n = Number(m[1]);
  if (n >= 1 && n <= 5) return String(n) as ChildGrade;
  if (n > 5) return "ABOVE";
  return "K";
}

/** The grade whose skills a child is offered: K to 5 as is, above 5 as 5, Pre-K or unknown as K. */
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

/** Index of a skill's own grade level. Skill grades are always K to 5; anything else sorts as K. */
export function skillLevelIndex(gradeLevel: string): number {
  const i = SKILL_GRADES.indexOf(String(gradeLevel ?? "").trim().toUpperCase() as (typeof SKILL_GRADES)[number]);
  return i < 0 ? 0 : i;
}

/** True for a child in a grade above 5, where the curriculum has nothing higher. */
export function isAboveTopSkillGrade(grade: string): boolean {
  return readChildGrade(grade) === "ABOVE";
}

/** Grade 5 and up (about age 10 and up): the light grown-up touch threshold. */
export function isOlderKidGrade(grade: string): boolean {
  const read = readChildGrade(grade);
  return read === "5" || read === "ABOVE";
}
