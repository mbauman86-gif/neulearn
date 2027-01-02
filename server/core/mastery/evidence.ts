import { gradeForSkillPicking } from "@shared/grade";
import { asc, eq } from "drizzle-orm";
import { db } from "../../db";
import { storage } from "../../storage";
import {
  childSkillProgress, lessonAttempts, lessonInstances,
  type ChildSkillProgress, type LessonAttempt, type LessonInstance, type Skill,
} from "@shared/schema";
import { correctedProgressFor, isParentAnswer } from "./honest";
import { lessonAccuracy } from "../../lessonAccuracy";
import { isTappable } from "@shared/answerMatch";
import { describeHandsOnAnswer, withHandsOnWording, type HandsOnActivity } from "@shared/handsOn";
import { KID_SKILL_NAMES } from "@shared/kidSkillNames";
import type {
  AnswerRound, EvidenceBreakdown, EvidenceDay, LessonEvidence, QuestionEvidence, RuleCheck, SkillEvidence, SkillList, SkillRule, SkillSummary, SkillVerdict,
} from "@shared/skillEvidence";

// Read-only view of the existing mastery gates. These numbers mirror
// progressionEngine.updateChildMastery, which stays the only thing that promotes a skill.
const PRACTICING = { rate: 0.8, results: 5, variety: 3, days: 2 };
const MASTERED = { rate: 0.9, results: 7, variety: 4, days: 4, wait: 3 };

const skillKey = (name: string) => name.toLowerCase().replace(/_/g, " ");
const isSkipped = (a: LessonAttempt) => a.misconceptionTag === "skipped_for_parent";
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : one + "s"}`;
const pct = (n: number) => `${Math.round(n * 100)}%`;

type Gate = typeof PRACTICING;

function hasCounts(p: ChildSkillProgress, g: Gate) {
  return p.attemptCount >= g.results && p.contextVarietyCount >= g.variety && p.practiceDaysCount >= g.days;
}

export function verdictFor(p: ChildSkillProgress | undefined, hasHistory: boolean): SkillVerdict {
  if (!p || p.masteryLevel === "NOT_STARTED") return hasHistory ? "no_verdict" : "not_started";
  if (p.attemptCount <= 0) return "no_verdict";
  switch (p.masteryLevel) {
    case "DEVELOPING": return "learning";
    case "PROFICIENT": return hasCounts(p, PRACTICING) ? "practicing" : "no_verdict";
    case "FLUENT":
    case "TRANSFER": return hasCounts(p, MASTERED) && p.firstProficientAt ? "mastered" : "no_verdict";
    default: return "no_verdict";
  }
}

/** Splits one question's answers into rounds. A round ends at a right answer or a skip. */
function roundsOf(attempts: LessonAttempt[], show: (code: string) => string = (c) => c): AnswerRound[] {
  const rounds: AnswerRound[] = [];
  let open: AnswerRound | null = null;
  for (const a of attempts) {
    if (!open) {
      open = {
        tries: 0,
        firstAnswer: show(a.childAnswer),
        firstRight: a.isCorrect && !isSkipped(a),
        gotIt: false,
        skipped: false,
        ...(isParentAnswer(a) ? { byParent: true } : {}),
      };
      rounds.push(open);
    }
    if (isSkipped(a)) {
      open.skipped = true;
      open = null;
      continue;
    }
    // A parent-given answer is shown but is not one of the child's tries.
    if (!isParentAnswer(a)) open.tries += 1;
    if (a.isCorrect) {
      open.gotIt = true;
      open = null;
    }
  }
  return rounds;
}

export function lessonEvidence(lesson: LessonInstance, attempts: LessonAttempt[]): LessonEvidence {
  const ordered = [...attempts].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime() || a.attemptNumber - b.attemptNumber);
  const prompts = new Map((lesson.assessment?.questions ?? []).map((q) => [q.questionId, withHandsOnWording(q).prompt]));
  const activities = new Map(
    (lesson.assessment?.questions ?? [])
      .filter((q) => !!(q as { activity?: HandsOnActivity }).activity)
      .map((q) => [q.questionId, (q as { activity?: HandsOnActivity }).activity!]),
  );
  const byQuestion = new Map<string, LessonAttempt[]>();
  for (const a of ordered) byQuestion.set(a.questionId, [...(byQuestion.get(a.questionId) ?? []), a]);
  const questions: QuestionEvidence[] = [];
  let firstTryRight = 0;
  let firstTryTotal = 0;
  for (const [questionId, list] of Array.from(byQuestion)) {
    list.sort((a, b) => a.attemptNumber - b.attemptNumber || a.timestamp.getTime() - b.timestamp.getTime());
    const childList = list.filter((a) => !isParentAnswer(a));
    const first = childList[0];
    if (first && !isSkipped(first)) {
      firstTryTotal += 1;
      if (first.isCorrect) firstTryRight += 1;
    }
    const activity = activities.get(questionId);
    const show = activity ? (code: string) => describeHandsOnAnswer(activity, code) : (code: string) => code;
    questions.push({
      questionId,
      prompt: prompts.get(questionId) ?? null,
      correctAnswer: show(list[0].correctAnswer),
      rounds: roundsOf(list, show),
      ...(activity ? { handsOn: true } : {}),
    });
  }
  const at = ordered[0]?.timestamp ?? lesson.completedAt ?? lesson.lastInteractionAt ?? lesson.createdAt;
  return {
    id: lesson.id,
    at: at.toISOString(),
    finished: lesson.status === "COMPLETED",
    isCheck: lesson.kind === "MASTERY_CHECK",
    difficulty: lesson.difficultyUsed,
    questions,
    firstTryRight,
    firstTryTotal,
    answers: ordered.filter((a) => !isSkipped(a) && !isParentAnswer(a)).length,
  };
}

function checksFor(p: ChildSkillProgress | undefined, g: Gate): RuleCheck[] {
  const results = p?.attemptCount ?? 0;
  const right = p?.successCount ?? 0;
  const variety = p?.contextVarietyCount ?? 0;
  const days = p?.practiceDaysCount ?? 0;
  const rate = results > 0 ? right / results : 0;
  return [
    { label: "Results counted toward this level", have: String(results), need: `at least ${g.results}`, met: results >= g.results, help: "First answers plus one result for each finished lesson. Retries and questions asked again, skips and parent answers do not count." },
    { label: "Counted results that were right", have: results > 0 ? `${right} of ${results} (${pct(rate)})` : "0", need: `at least ${pct(g.rate)}`, met: results > 0 && rate >= g.rate, help: "Two different rules apply. To reach this level, at least " + pct(g.rate) + " of all counted results must be right. One finished lesson adds a right result when at least 70% of its own questions were right on the first try." },
    { label: "Days counted toward this level", help: "Each day counts once, however many questions or lessons were done that day.", have: String(days), need: `at least ${g.days}`, met: days >= g.days },
    { label: "Different lessons", have: String(variety), need: `at least ${g.variety}`, met: variety >= g.variety, help: "Goes up by one for each different lesson. The same lesson never counts twice." },
  ];
}

const NOTES = ["All of these must be met at the same time. Once a level is reached it stays, even if later answers dip."];

function ruleFor(verdict: SkillVerdict, p: ChildSkillProgress | undefined): SkillRule {
  if (verdict === "practicing" || verdict === "mastered") {
    const checks = checksFor(p, MASTERED);
    const since = p?.firstProficientAt;
    const until = verdict === "mastered" ? p?.firstFluentAt : new Date();
    const waited = since && until ? Math.floor((until.getTime() - since.getTime()) / 86_400_000) : 0;
    checks.push({
      label: verdict === "mastered" ? "Days between Practicing and Mastered" : "Days since reaching Practicing",
      have: since && until ? String(waited) : "not recorded",
      need: `at least ${MASTERED.wait}`,
      met: waited >= MASTERED.wait,
    });
    return {
      heading: verdict === "mastered" ? "The rule for Mastered" : "What it takes to reach Mastered",
      checks,
      notes: NOTES,
    };
  }
  return { heading: "What it takes to reach Practicing", checks: checksFor(p, PRACTICING), notes: NOTES };
}

function sentenceFor(name: string, verdict: SkillVerdict, p: ChildSkillProgress | undefined, linked: boolean, totals: SkillEvidence["totals"], b: EvidenceBreakdown): string {
  const practice = " Practice days: " + b.days.length + ".";
  const facts = totals.firstTryTotal > 0
    ? name + " got " + totals.firstTryRight + " of " + plural(totals.firstTryTotal, "question") + " right on the first try. Finished lessons: " + b.finishedLessons + "." + practice
    : b.days.length > 0
      ? name + " finished " + plural(b.finishedLessons, "lesson") + "." + practice
      : p && p.attemptCount > 0
        ? b.levelRight + " of " + plural(b.levelTotal, "recorded result") + " were right."
        : "";
  switch (verdict) {
    case "not_started": return `${name} has not started this skill yet, so there is nothing to judge.`;
    case "learning": return `${name} is still learning this skill. ${facts}`;
    case "practicing": return `${name} has shown this skill and is practicing it over more days so it sticks. ${facts}`;
    case "mastered": return `${name} has mastered this skill by keeping it up over several days. ${facts}`;
    default:
      return linked
        ? `${name} has worked on this skill, but there is not enough recorded evidence to give a verdict.`
        : "This activity is not linked to a skill in the curriculum, so there is no verdict for it.";
  }
}

interface RawLessons {
  lessons: LessonInstance[];
  attempts: Map<string, LessonAttempt[]>;
}

function breakdownFor(raw: RawLessons, p: ChildSkillProgress | undefined): EvidenceBreakdown {
  const days = new Map<string, EvidenceDay>();
  const get = (d: Date) => {
    // Same UTC day boundary as the mastery engine.
    const key = d.toISOString().slice(0, 10);
    if (!days.has(key)) days.set(key, { day: key, firstTryRight: 0, firstTryTotal: 0, finishedLessons: 0, finishedRight: 0 });
    return days.get(key)!;
  };
  let finishedLessons = 0, finishedRight = 0, laterAnswers = 0, parentAnswers = 0;
  for (const lesson of raw.lessons) {
    const list = raw.attempts.get(lesson.id) ?? [];
    const byTime = [...list].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime() || a.attemptNumber - b.attemptNumber);
    const seen = new Set<string>();
    const ordered = [...list].sort((a, b) => a.attemptNumber - b.attemptNumber || a.timestamp.getTime() - b.timestamp.getTime());
    for (const a of ordered) {
      if (isParentAnswer(a)) { parentAnswers += 1; continue; }
      const first = !seen.has(a.questionId);
      seen.add(a.questionId);
      if (isSkipped(a)) continue;
      if (first) {
        const d = get(a.timestamp);
        d.firstTryTotal += 1;
        if (a.isCorrect) d.firstTryRight += 1;
      } else laterAnswers += 1;
    }
    if (lesson.status === "COMPLETED" && lesson.kind !== "MASTERY_CHECK") {
      const accuracy = lessonAccuracy(
        byTime.filter((a) => !isParentAnswer(a)),
        (lesson.assessment?.questions ?? []).filter(isTappable).map((q) => q.questionId),
      );
      const right = accuracy >= 70;
      const d = get(lesson.completedAt ?? lesson.lastInteractionAt ?? lesson.createdAt);
      d.finishedLessons += 1;
      finishedLessons += 1;
      if (right) { d.finishedRight += 1; finishedRight += 1; }
    }
  }
  return {
    finishedLessons, finishedRight, laterAnswers, parentAnswers,
    levelTotal: p?.attemptCount ?? 0,
    levelRight: p?.successCount ?? 0,
    levelDays: p?.practiceDaysCount ?? 0,
    days: Array.from(days.values()).sort((a, b) => a.day.localeCompare(b.day)),
  };
}

interface Entry {
  raw: RawLessons;
  summary: SkillSummary;
  skill?: Skill;
  progress?: ChildSkillProgress;
  history: LessonEvidence[];
}

async function entriesFor(childId: string) {
  const child = await storage.getChildById(childId);
  if (!child) return null;
  const [allSkills, progress, lessons, attempts] = await Promise.all([
    storage.getAllSkills(),
    correctedProgressFor(childId),
    db.select().from(lessonInstances).where(eq(lessonInstances.childId, childId)).orderBy(asc(lessonInstances.createdAt)),
    db.select().from(lessonAttempts).where(eq(lessonAttempts.childId, childId)),
  ]);
  const progressBy = new Map(progress.map((p) => [p.skillId, p]));
  // Same match the attempt route uses: the first skill with this name.
  const byKey = new Map<string, Skill>();
  for (const s of allSkills) if (!byKey.has(skillKey(s.name))) byKey.set(skillKey(s.name), s);

  const attemptsBy = new Map<string, LessonAttempt[]>();
  for (const a of attempts) attemptsBy.set(a.lessonInstanceId, [...(attemptsBy.get(a.lessonInstanceId) ?? []), a]);

  const historyBy = new Map<string, LessonEvidence[]>();
  const unlinked = new Map<string, LessonInstance>();
  const rawBy = new Map<string, LessonInstance[]>();
  for (const lesson of lessons) {
    const list = attemptsBy.get(lesson.id) ?? [];
    if (list.length === 0 && lesson.status !== "COMPLETED") continue;
    const skill = byKey.get(skillKey(lesson.targetSkillName));
    const id = skill?.id ?? `activity-${Buffer.from(skillKey(lesson.targetSkillName)).toString("base64url")}`;
    if (!skill) unlinked.set(id, lesson);
    rawBy.set(id, [...(rawBy.get(id) ?? []), lesson]);
    historyBy.set(id, [...(historyBy.get(id) ?? []), lessonEvidence(lesson, list)]);
  }

  const subjects = new Set(child.settings?.subjectsEnabled ?? ["READING", "MATH", "CHARACTER"]);
  const entries: Entry[] = [];
  const add = (id: string, name: string, subject: string, skill?: Skill) => {
    const p = progressBy.get(id);
    const history = (historyBy.get(id) ?? []).sort((a, b) => a.at.localeCompare(b.at));
    const last = history[history.length - 1]?.at ?? p?.lastPracticeTimestamp?.toISOString() ?? null;
    const kid = KID_SKILL_NAMES[name];
    entries.push({
      skill, progress: p, history,
      raw: { lessons: rawBy.get(id) ?? [], attempts: attemptsBy },
      summary: {
        id, name, subject,
        kidName: kid && kid.toLowerCase() !== name.toLowerCase() ? kid : null,
        verdict: verdictFor(p, history.length > 0),
        lessons: history.length,
        lastPracticedAt: last,
      },
    });
  };
  for (const s of allSkills) {
    const worked = progressBy.has(s.id) || historyBy.has(s.id);
    const offered = s.gradeLevel === gradeForSkillPicking(child.grade) && subjects.has(s.subject) && byKey.get(skillKey(s.name))?.id === s.id;
    if (worked || offered) add(s.id, s.name, s.subject, s);
  }
  for (const [id, lesson] of Array.from(unlinked)) add(id, lesson.targetSkillName, lesson.subject);

  entries.sort((a, b) => {
    const sa = a.summary.verdict === "not_started" ? 1 : 0;
    const sb = b.summary.verdict === "not_started" ? 1 : 0;
    if (sa !== sb) return sa - sb;
    if (sa === 0) return (b.summary.lastPracticedAt ?? "").localeCompare(a.summary.lastPracticedAt ?? "");
    return 0;
  });
  return { childName: child.name, entries };
}

export async function listSkillEvidence(childId: string): Promise<SkillList | null> {
  const found = await entriesFor(childId);
  return found && { childName: found.childName, skills: found.entries.map((e) => e.summary) };
}

export async function getSkillEvidence(childId: string, skillId: string): Promise<SkillEvidence | null> {
  const found = await entriesFor(childId);
  const e = found?.entries.find((x) => x.summary.id === skillId);
  if (!found || !e) return null;
  const sum = (f: (l: LessonEvidence) => number) => e.history.reduce((n, l) => n + f(l), 0);
  const totals = {
    lessons: e.history.length,
    questions: sum((l) => l.questions.length),
    answers: sum((l) => l.answers),
    firstTryRight: sum((l) => l.firstTryRight),
    firstTryTotal: sum((l) => l.firstTryTotal),
  };
  return {
    ...e.summary,
    childName: found.childName,
    description: e.skill?.description ?? null,
    breakdown: breakdownFor(e.raw, e.progress), sentence: sentenceFor(found.childName, e.summary.verdict, e.progress, !!e.skill, totals, breakdownFor(e.raw, e.progress)),
    rule: ruleFor(e.summary.verdict, e.progress),
    totals,
    history: e.history,
  };
}
