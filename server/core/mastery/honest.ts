import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { storage } from "../../storage";
import {
  childSkillProgress, lessonAttempts, lessonInstances,
  type ChildSkillProgress, type LessonAttempt, type LessonInstance, type Skill,
} from "@shared/schema";

// Honest mastery evidence (Dec 29, 2026).
//
// Two bugs inflated child_skill_progress:
// 1. The answer route labelled a template "lesson:<id>" and the completion route labelled the
//    same template "<id>", so one lesson template counted twice toward lesson variety.
// 2. Every answer was scored, including retries and the "asked again" repeat of a question.
//
// New writes use one label per lesson and score only the first answer of each question.
// Rows written before the fix are corrected from the lesson records when they are read or
// written again, without changing the database on a read.

export const skillKey = (name: string) => name.toLowerCase().replace(/_/g, " ");
export const isSkipped = (a: LessonAttempt) => a.misconceptionTag === "skipped_for_parent";
/** Round 6: answered while a parent was viewing as the child. Saved and shown, never scored. */
export const isParentAnswer = (a: LessonAttempt) => a.answeredBy === "parent";

/** One label per lesson template, or per lesson when there is no template. */
export function lessonContextTag(lesson: Pick<LessonInstance, "id" | "lessonTemplateId">): string {
  return lesson.lessonTemplateId ? `lesson:${lesson.lessonTemplateId}` : `lesson:${lesson.id}`;
}

/** Old labels for the same lesson collapse onto the one label new writes use. */
export function normalizeContextTag(tag: string, lessons: LessonInstance[]): string {
  let t = tag;
  if (t.startsWith("mastery-check:")) t = t.slice("mastery-check:".length);
  else if (t.startsWith("lesson:")) t = t.slice("lesson:".length);
  else if (t.startsWith("ai:")) {
    // Completion label for a lesson with no template: ai:<mode>:<difficulty>.
    const ids = Array.from(new Set(lessons.filter((l) => !l.lessonTemplateId && `ai:${l.modeUsed}:${l.difficultyUsed}` === tag).map((l) => l.id)));
    return ids.length >= 1 ? `lesson:${ids.sort()[0]}` : tag;
  }
  return `lesson:${t}`;
}

const byTime = (a: LessonAttempt, b: LessonAttempt) =>
  a.timestamp.getTime() - b.timestamp.getTime() || a.attemptNumber - b.attemptNumber;

/** The first answer of each question in a lesson, in the order the questions were first answered. */
export function firstAnswers(attempts: LessonAttempt[]): LessonAttempt[] {
  const seen = new Set<string>();
  const out: LessonAttempt[] = [];
  for (const a of [...attempts].sort(byTime)) {
    if (seen.has(a.questionId) || isParentAnswer(a)) continue;
    seen.add(a.questionId);
    out.push(a);
  }
  return out;
}

/** True when this saved answer is the first one for its question in its lesson, and not a skip. */
export function isScoredAnswer(attempt: LessonAttempt, lessonAttemptsAll: LessonAttempt[]): boolean {
  if (isSkipped(attempt) || isParentAnswer(attempt)) return false;
  const first = firstAnswers(lessonAttemptsAll).find((a) => a.questionId === attempt.questionId);
  return !!first && first.id === attempt.id && !isSkipped(first);
}

type Counts = Pick<ChildSkillProgress, "attemptCount" | "successCount" | "contextVarietyCount" | "practiceDaysCount">;
const day = (d: Date) => d.toISOString().split("T")[0];

function gates(c: Counts, rate: number) {
  const proficient = rate >= 0.8 && c.attemptCount >= 5 && c.contextVarietyCount >= 3 && c.practiceDaysCount >= 2;
  const fluent = rate >= 0.9 && c.attemptCount >= 7 && c.contextVarietyCount >= 4 && c.practiceDaysCount >= 4;
  const transfer = rate >= 0.95 && c.attemptCount >= 10 && c.contextVarietyCount >= 5 && c.practiceDaysCount >= 7;
  return { proficient, fluent, transfer };
}
const RANK: Record<string, number> = { NOT_STARTED: 0, DEVELOPING: 1, PROFICIENT: 2, FLUENT: 3, TRANSFER: 4 };

export interface SkillLessons { lessons: LessonInstance[]; attempts: LessonAttempt[] }

/** Lessons (with their answers) that belong to this skill, using the attempt route's name match. */
export async function skillLessons(childId: string, skillId: string): Promise<SkillLessons | null> {
  const allSkills = await storage.getAllSkills();
  const skill = allSkills.find((s) => s.id === skillId);
  if (!skill) return null;
  const first = new Map<string, Skill>();
  for (const s of allSkills) if (!first.has(skillKey(s.name))) first.set(skillKey(s.name), s);
  if (first.get(skillKey(skill.name))?.id !== skill.id) return { lessons: [], attempts: [] };
  const lessons = (await db.select().from(lessonInstances).where(eq(lessonInstances.childId, childId)))
    .filter((l) => skillKey(l.targetSkillName) === skillKey(skill.name));
  const ids = new Set(lessons.map((l) => l.id));
  const attempts = (await db.select().from(lessonAttempts).where(eq(lessonAttempts.childId, childId)))
    .filter((a) => ids.has(a.lessonInstanceId));
  return { lessons, attempts };
}

/**
 * Corrects a stored progress row for the two bugs, from the lesson records.
 * Returns the row unchanged when there is nothing to correct.
 */
export function correctProgress(p: ChildSkillProgress, data: SkillLessons): ChildSkillProgress {
  const { lessons, attempts } = data;
  if (attempts.length === 0 && lessons.length === 0) return p;

  // Retries and asked-again answers: every non-skip answer after the first answer of its question.
  let extra = 0;
  let extraRight = 0;
  let scoredAnswers = 0;
  const scoredDays = new Set<string>();
  const unscoredDays = new Set<string>();
  for (const lesson of lessons) {
    const list = attempts.filter((a) => a.lessonInstanceId === lesson.id);
    const firsts = new Set(firstAnswers(list).filter((a) => !isSkipped(a)).map((a) => a.id));
    for (const a of list) {
      if (isSkipped(a) || isParentAnswer(a)) continue;
      if (firsts.has(a.id)) {
        scoredAnswers += 1;
        scoredDays.add(day(a.timestamp));
      }
      else {
        extra += 1;
        if (a.isCorrect) extraRight += 1;
        unscoredDays.add(day(a.timestamp));
      }
    }
    if (lesson.status === "COMPLETED") scoredDays.add(day(lesson.completedAt ?? lesson.lastInteractionAt ?? lesson.createdAt));
  }

  // Rows written after the fix never counted those answers, so only take them off when the
  // stored total is higher than the honest lesson total (first answers plus finished lessons).
  const honestLessonTotal = scoredAnswers + lessons.filter((l) => l.status === "COMPLETED" && l.kind !== "MASTERY_CHECK").length;
  const removable = Math.max(0, Math.min(extra, p.attemptCount - honestLessonTotal));
  const attemptCount = Math.max(0, p.attemptCount - removable);
  const successCount = Math.max(0, Math.min(attemptCount, p.successCount - (removable === extra ? extraRight : Math.min(extraRight, removable))));
  const evidenceCount = Math.max(0, p.evidenceCount - removable);

  const rawTags = (p.contextTagsSeen as string[] | null) ?? [];
  const tags = Array.from(new Set(rawTags.map((t) => normalizeContextTag(t, lessons))));
  const contextVarietyCount = rawTags.length > 0 ? tags.length : p.contextVarietyCount;

  // Days only come down when every stored day is explained by this skill's lesson answers.
  const allDays = new Set([...Array.from(scoredDays), ...Array.from(unscoredDays)]);
  let practiceDaysCount = p.practiceDaysCount;
  if (scoredDays.size > 0 && p.practiceDaysCount > scoredDays.size && p.practiceDaysCount <= allDays.size) {
    practiceDaysCount = scoredDays.size;
  }

  const honest: Counts = { attemptCount, successCount, contextVarietyCount, practiceDaysCount };
  const stored: Counts = p;
  const honestRate = attemptCount > 0 ? successCount / attemptCount : 0;
  const storedRate = p.attemptCount > 0 ? p.successCount / p.attemptCount : 0;
  const h = gates(honest, honestRate);
  const s = gates(stored, storedRate);

  // Never demote a level unless the stored counts met its gate and the honest counts do not,
  // which means the level was reached only through the inflated counts.
  let masteryLevel = p.masteryLevel;
  const supported = (g: ReturnType<typeof gates>, level: string) =>
    level === "TRANSFER" ? g.transfer && !!p.firstFluentAt : level === "FLUENT" ? g.fluent && !!p.firstProficientAt : level === "PROFICIENT" ? g.proficient : true;
  if ((RANK[masteryLevel] ?? 0) >= 2 && !supported(h, masteryLevel) && supported(s, masteryLevel)) {
    masteryLevel = h.fluent && p.firstProficientAt ? "FLUENT" : h.proficient ? "PROFICIENT" : "DEVELOPING";
  }
  const demoted = masteryLevel !== p.masteryLevel;

  return {
    ...p,
    attemptCount,
    successCount,
    evidenceCount,
    contextVarietyCount,
    contextTagsSeen: rawTags.length > 0 ? tags : p.contextTagsSeen,
    practiceDaysCount,
    masteryLevel,
    firstProficientAt: demoted && masteryLevel === "DEVELOPING" ? null : p.firstProficientAt,
    firstFluentAt: demoted && (masteryLevel === "DEVELOPING" || masteryLevel === "PROFICIENT") ? null : p.firstFluentAt,
  };
}

export function progressChanged(a: ChildSkillProgress, b: ChildSkillProgress): boolean {
  return a.attemptCount !== b.attemptCount || a.successCount !== b.successCount || a.evidenceCount !== b.evidenceCount
    || a.contextVarietyCount !== b.contextVarietyCount || a.practiceDaysCount !== b.practiceDaysCount
    || a.masteryLevel !== b.masteryLevel || JSON.stringify(a.contextTagsSeen) !== JSON.stringify(b.contextTagsSeen)
    || a.firstProficientAt !== b.firstProficientAt || a.firstFluentAt !== b.firstFluentAt;
}

/** Reads a progress row with the correction applied in memory. Does not write. */
export async function correctedProgressFor(childId: string): Promise<ChildSkillProgress[]> {
  const rows = await db.select().from(childSkillProgress).where(eq(childSkillProgress.childId, childId));
  const out: ChildSkillProgress[] = [];
  for (const p of rows) {
    const data = await skillLessons(childId, p.skillId);
    out.push(data ? correctProgress(p, data) : p);
  }
  return out;
}

/** Writes the correction for one row, used before the engine adds new evidence. */
export async function persistCorrection(childId: string, skillId: string): Promise<void> {
  const [p] = await db.select().from(childSkillProgress)
    .where(and(eq(childSkillProgress.childId, childId), eq(childSkillProgress.skillId, skillId))).limit(1);
  if (!p) return;
  const data = await skillLessons(childId, skillId);
  if (!data) return;
  const c = correctProgress(p, data);
  if (!progressChanged(p, c)) return;
  await db.update(childSkillProgress).set({
    attemptCount: c.attemptCount,
    successCount: c.successCount,
    evidenceCount: c.evidenceCount,
    contextVarietyCount: c.contextVarietyCount,
    contextTagsSeen: c.contextTagsSeen,
    practiceDaysCount: c.practiceDaysCount,
    masteryLevel: c.masteryLevel,
    firstProficientAt: c.firstProficientAt,
    firstFluentAt: c.firstFluentAt,
  }).where(eq(childSkillProgress.id, p.id));
}

