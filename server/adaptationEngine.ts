import { storage } from "./storage";
import { generateDailyQueue, reconcileTodayQueueWithAdaptation, type AdaptableItem } from "./dailyQueueEngine";
import { adaptiveEngine } from "./adaptiveEngine";
import { fallbackCheckForDifficulty, applyDifficultyNudge } from "./difficultyQuestions";
import { childOpenedLessons, readMotivation, MOTIVATION_WINDOW_DAYS, type MotivationRead } from "./motivation";
import { playEffects, PLAY_SIGNAL_TYPES, type CompetitionLevel, type MotivationStyle } from "@shared/play";
import type {
  ChildAdaptationState,
  PathChange,
  PathChangeSignal,
  PathChangeDelta,
  PathChangeKind,
  LessonAttempt,
  LessonInstance,
  LearningSignal,
  DailyQueue,
  ChildSkillProgress,
} from "@shared/schema";

// ============================================
// VISIBLE ADAPTING ENGINE (v1-plan.md "What adapts means in v1")
// ============================================
// Reads data the app already records over the last 7 days, derives five kinds
// of signal (pace, accuracy, modality, interest, motivation), and turns a small set of
// dials (child_adaptation_state). Every change is logged as a path_change with
// a plain-words parent summary and the exact signals behind it.
//
// Honest-adaptation rules enforced here:
//   - Changes framing / order / pace / support only. Never touches mastery
//     gates (progressionEngine is not called or modified from here).
//   - At most one change per kind per day (a kind already changed today is
//     skipped), and hysteresis dead-zones stop day-to-day flip-flopping.
//   - When pinned, no automatic changes happen.
//   - When there is not enough data, nothing is written.
//   - Faith is never added or changed. VALUES_ONLY children adapt identically;
//     nothing here reads or writes faithMode.
//   - Never runs mid-lesson: callers invoke it on lesson completion and lazily
//     when a new day's queue is generated (between sessions).

const WINDOW_DAYS = 7;

// A child needs at least this much recent evidence before we adapt anything.
const MIN_FIRST_TRY_ATTEMPTS = 3;

// Accuracy bands (first-try correctness). Between LOW and HIGH is the dead zone
// where difficulty/support hold steady so we don't oscillate.
const ACC_LOW = 0.5; // at or below -> struggling
const ACC_HIGH = 0.9; // at or above -> breezing
const SUBJECT_MIN_ATTEMPTS = 4; // need this many first tries in a subject to judge it
const NARRATION_LEAN = 3; // this many replays -> audio lean
const COMPLETION_STRONG = 0.8; // finishes most of what they start
const COMPLETION_WEAK = 0.5;

// Default state for a child with no row yet.
export const DEFAULT_ADAPTATION_STATE = {
  difficultyNudge: 0,
  supportLevel: 0,
  preferredModality: null as string | null,
  subjectOrderBias: [] as string[],
  dayLength: "normal" as string,
  pinned: false,
  motivationStyle: null as MotivationStyle | null,
  // The parent's own setting. Shown with the dials, never changed by the engine.
  competitionLevel: "low" as CompetitionLevel,
};

export type AdaptationStateShape = typeof DEFAULT_ADAPTATION_STATE;

export type AdaptationView = {
  summaryLines: string[];
  changes: PathChange[];
  state: AdaptationStateShape;
};

// Client-facing modality hints the lesson player reads to turn on the right
// behaviour. Narration is ALWAYS on (autoNarrate true) so a pre-reader is never
// left with silent text; the leans add to it, never remove it.
//   - audio lean  -> autoReadOptions (each option is read aloud in sequence)
//   - picture lean -> presentation "picture" (options render as picture tiles)
//   - tap lean    -> bigTargets (larger tap targets / number tiles)
//   - story lean  -> handled in the lesson mode, no client hint needed
export type AdaptationHints = {
  preferredModality: string | null;
  autoNarrate: boolean;
  autoReadOptions: boolean;
  presentation: "picture" | null;
  bigTargets: boolean;
};

export function adaptationHints(
  state: { preferredModality?: string | null } | null | undefined,
): AdaptationHints {
  const m = state?.preferredModality ?? null;
  return {
    preferredModality: m,
    autoNarrate: true,
    autoReadOptions: m === "audio",
    presentation: m === "picture" ? "picture" : null,
    bigTargets: m === "tap",
  };
}

// Modalities the lesson/queue actually acts on (so a MODALITY change is observable).
const OBSERVABLE_MODALITIES = new Set(["audio", "picture", "tap", "story"]);

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// Map a raw subject code to a plain word a parent reads.
function humanizeSubject(subject: string): string {
  switch (subject) {
    case "MATH": return "math";
    case "READING": return "reading";
    case "CHARACTER": return "character";
    case "WRITING": return "writing";
    case "SCIENCE": return "science";
    default: return subject.toLowerCase();
  }
}

// Turn a targetSkillName like "counting_to_10" into "counting". Falls back to
// the plain subject word when there is no useful skill name.
function humanizeSkill(skillName: string | undefined, subject: string): string {
  if (!skillName) return humanizeSubject(subject);
  const words = skillName
    .replace(/[_-]+/g, " ")
    .replace(/\b\d+\b/g, " ")
    .replace(/\b(to|within|the|and|a|of)\b/gi, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return humanizeSubject(subject);
  // Keep it short and kid-friendly, first one or two words.
  const label = words.slice(0, 2).join(" ").toLowerCase();
  // "Count to 10" would otherwise read as "count"; parents read "counting" more naturally.
  const nicer: Record<string, string> = { count: "counting", add: "adding", subtract: "subtracting", read: "reading" };
  return nicer[label] ?? label;
}

// The stretch line used to say the child "finished the day's cards quickly". It is
// decided from the week's share of started cards that were finished, plus first-try
// accuracy. It never checks that today's cards are done, and it never measures speed.
// So it only says what was measured. Older stored lines are reworded on read.
export function stretchSummary(childName: string): string {
  return `${childName} has been finishing the cards started this week and getting them right, so we added a stretch activity for days when there is room for more.`;
}

const OLD_STRETCH_LINE = /^(.+?) finished the day's cards quickly and accurately, so we added a stretch activity for days when there is room for more.$/;

export function honestPaceSummary(summary: string): string {
  const m = summary.match(OLD_STRETCH_LINE);
  return m ? stretchSummary(m[1]) + summary.slice(m[0].length) : summary;
}

// The picture lean is decided only from first-try accuracy across the week's answers
// (and fewer than NARRATION_LEAN read-aloud replays). Speed is never measured and no
// comparison between kinds of questions is made, so the line says only that.
export const PICTURE_COMPARE_MIN = 4;
export const PICTURE_COMPARE_MARGIN = 0.15;

/** Round 6: the picture lean line says exactly what was compared. */
export function pictureCompareSummary(
  childName: string,
  picture: { total: number; correct: number },
  other: { total: number; correct: number },
): string {
  return childName + " got " + picture.correct + " of " + picture.total + " picture-tile questions right on the first try, and " + other.correct + " of " + other.total + " other questions, so lessons now use picture tiles for answers.";
}

export function pictureLeanSummary(childName: string, correct: number, total: number): string {
  return `${childName} got ${correct} of ${total} questions right on the first try this week and rarely replayed the read-aloud, so lessons now use picture tiles for answers.`;
}

const OLD_PICTURE_LINE = /^(.+?) answers fastest and most accurately with tap-and-picture questions, so lessons now lean that way\.$/;

/** Rewords an old stored picture-lean line from the signal that was logged with it. */
const ROUND5_PICTURE_LINE = /^(.+?) got (\d+ of \d+|most) questions right on the first try this week and rarely replayed the read-aloud, so lessons now use picture tiles for answers\.$/;

export function honestModalitySummary(summary: string, signals: PathChangeSignal[] = []): string {
  // Round 6: lines written before the picture comparison say what was really measured.
  const r5 = summary.match(ROUND5_PICTURE_LINE);
  if (r5) {
    const count = r5[2] === "most" ? "most questions" : r5[2] + " questions";
    return r5[1] + " got " + count + " right on the first try that week. Picture tiles and other questions were not compared then.";
  }
  const m = summary.match(OLD_PICTURE_LINE);
  if (!m) return summary;
  for (const s of signals ?? []) {
    const logged = s.source === "lesson_attempts" ? s.detail.match(/^(\d+) tap answers, (\d+)% right first try$/) : null;
    if (logged && Number(logged[1]) > 0) {
      const total = Number(logged[1]);
      return m[1] + " got " + Math.round((Number(logged[2]) / 100) * total) + " of " + total + " questions right on the first try that week. Picture tiles and other questions were not compared then.";
    }
  }
  return m[1] + " got most questions right on the first try that week. Picture tiles and other questions were not compared then.";
}

function dateNDaysAgo(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d;
}

function toDateStr(d: Date): string {
  return d.toISOString().split("T")[0];
}

type Derived = {
  pictureCmp: { picture: { total: number; correct: number }; other: { total: number; correct: number } };
  overallFirstTryAcc: number | null;
  totalFirstTry: number;
  perSubject: Record<string, { total: number; correct: number; skill: string }>;
  worstSubject: string | null;
  worstSubjectAcc: number | null;
  completionRate: number | null;
  activeDays: number;
  narrationReplays: number;
  firstPickSubject: string | null;
  firstPickCounts: Record<string, number>;
  skipCounts: Record<string, number>;
  enabledSubjects: string[];
  developingCount: number;
  reinforcementCount: number;
};

// Pure derivation of signals from the raw 7-day data. Kept separate so a test
// can exercise it directly.
export function deriveSignals(args: {
  attempts: LessonAttempt[];
  instances: LessonInstance[];
  signals: LearningSignal[];
  queues: DailyQueue[];
  skillProgress: ChildSkillProgress[];
  enabledSubjects: string[];
}): Derived {
  const { attempts, instances, signals, queues, skillProgress, enabledSubjects } = args;

  // child_skill_progress, how many skills are mid-learning / flagged for
  // reinforcement. Used to justify the support change with a real row count.
  const developingCount = skillProgress.filter((p) => p.masteryLevel === "DEVELOPING").length;
  const reinforcementCount = skillProgress.filter((p) => p.needsReinforcement).length;

  // instanceId -> subject/skill lookup
  const instMeta = new Map<string, { subject: string; skill: string }>();
  for (const inst of instances) {
    instMeta.set(inst.id, { subject: inst.subject, skill: inst.targetSkillName });
  }

  // Per-subject first-try accuracy.
  const perSubject: Record<string, { total: number; correct: number; skill: string }> = {};
  let totalFirstTry = 0;
  let totalFirstCorrect = 0;
  // Round 6: first try means the child's own first answer to each question in a lesson.
  // Answers given while a parent was viewing as the child are left out.
  const childAttempts = attempts.filter((a) => a.answeredBy !== "parent");
  const firstChild = new Set<string>();
  const firstTryAnswers: LessonAttempt[] = [];
  for (const a of childAttempts) {
    const key = a.lessonInstanceId + "|" + a.questionId;
    if (firstChild.has(key)) continue;
    firstChild.add(key);
    firstTryAnswers.push(a);
  }
  const pictureCmp = { picture: { total: 0, correct: 0 }, other: { total: 0, correct: 0 } };
  for (const a of firstTryAnswers) {
    if (a.shownAs === "picture") {
      pictureCmp.picture.total += 1;
      if (a.isCorrect) pictureCmp.picture.correct += 1;
    } else if (a.shownAs === "tiles" || a.shownAs === "hands_on") {
      pictureCmp.other.total += 1;
      if (a.isCorrect) pictureCmp.other.correct += 1;
    }
  }
  for (const a of firstTryAnswers) {
    if (false) continue;
    const meta = instMeta.get(a.lessonInstanceId);
    const subject = meta?.subject ?? "UNKNOWN";
    const skill = meta?.skill ?? subject;
    if (!perSubject[subject]) perSubject[subject] = { total: 0, correct: 0, skill };
    perSubject[subject].total += 1;
    if (a.isCorrect) perSubject[subject].correct += 1;
    totalFirstTry += 1;
    if (a.isCorrect) totalFirstCorrect += 1;
  }

  const overallFirstTryAcc = totalFirstTry > 0 ? totalFirstCorrect / totalFirstTry : null;

  // Worst subject that has enough evidence.
  let worstSubject: string | null = null;
  let worstSubjectAcc: number | null = null;
  for (const [subject, s] of Object.entries(perSubject)) {
    if (s.total < SUBJECT_MIN_ATTEMPTS) continue;
    const acc = s.correct / s.total;
    if (worstSubjectAcc === null || acc < worstSubjectAcc) {
      worstSubjectAcc = acc;
      worstSubject = subject;
    }
  }

  // Completion rate from instances that were actually engaged.
  const engaged = instances.filter((i) => i.status !== "READY");
  const completed = engaged.filter((i) => i.status === "COMPLETED").length;
  const completionRate = engaged.length > 0 ? completed / engaged.length : null;

  // Distinct active days.
  const dayset = new Set<string>();
  for (const i of instances) dayset.add(i.date);
  const activeDays = dayset.size;

  // Modality: narration replays (fluency channel) and hint/voice behaviour.
  // Only count times the child tapped to hear something again. Auto narration
  // plays on its own and is not a replay, so it must not be reported as one.
  const narrationReplays = signals.filter(
    (s) => s.signalType === "NARRATION_REQUEST" && (s.data as any)?.mode === "replay",
  ).length;

  // Interest: the first lesson the child really opened each day, and skips.
  const firstPickCounts: Record<string, number> = {};
  const skipCounts: Record<string, number> = {};
  const pickedDays = new Set<string>();
  for (const inst of childOpenedLessons(instances, queues)) {
    if (pickedDays.has(inst.date)) continue;
    pickedDays.add(inst.date);
    firstPickCounts[inst.subject] = (firstPickCounts[inst.subject] || 0) + 1;
  }
  for (const q of queues) {
    for (const it of (q.items ?? []) as AdaptableItem[]) {
      // An item a short day set aside was not skipped by the child.
      if (it.status === "SKIPPED" && it.subject && !it.heldByShort) {
        skipCounts[it.subject] = (skipCounts[it.subject] || 0) + 1;
      }
    }
  }
  // Also count skipped lesson instances (skipReason recorded on the instance).
  for (const inst of instances) {
    if (inst.status === "SKIPPED") {
      skipCounts[inst.subject] = (skipCounts[inst.subject] || 0) + 1;
    }
  }

  let firstPickSubject: string | null = null;
  let firstPickBest = 0;
  for (const [subject, count] of Object.entries(firstPickCounts)) {
    if (count > firstPickBest) {
      firstPickBest = count;
      firstPickSubject = subject;
    }
  }

  return {
    pictureCmp,
    overallFirstTryAcc,
    totalFirstTry,
    perSubject,
    worstSubject,
    worstSubjectAcc,
    completionRate,
    activeDays,
    narrationReplays,
    firstPickSubject,
    firstPickCounts,
    skipCounts,
    enabledSubjects,
    developingCount,
    reinforcementCount,
  };
}

// Every line here stays true at any competition setting that lets the style show.
function motivationSummary(name: string, style: MotivationRead["style"]): string {
  switch (style) {
    case "challenge":
      return `${name} lights up with challenges, so Ari offers them more often.`;
    case "rewards":
      return `${name} lights up with treasures, so the treasure chest opens bigger and home shows a peek at the next one.`;
    case "calm":
      return `${name} loves calm exploring, so treasure surprises are softer and gentler now.`;
  }
}

// A single decided change, before it is written.
type Decision = {
  kind: PathChangeKind;
  field: PathChangeDelta["field"];
  from: unknown;
  to: unknown;
  summary: string;
  signals: PathChangeSignal[];
};

function clampStep(from: number, to: number): number {
  // Move at most one step toward the target (keeps changes gradual).
  if (to > from) return from + 1;
  if (to < from) return from - 1;
  return from;
}

export class AdaptationEngine {
  // Load current state as a plain shape, defaults when no row exists.
  private async loadState(childId: string): Promise<AdaptationStateShape> {
    const row = await storage.getChildAdaptationState(childId);
    if (!row) return { ...DEFAULT_ADAPTATION_STATE };
    return {
      difficultyNudge: row.difficultyNudge,
      supportLevel: row.supportLevel,
      preferredModality: row.preferredModality ?? null,
      subjectOrderBias: row.subjectOrderBias ?? [],
      dayLength: row.dayLength,
      pinned: row.pinned,
      motivationStyle: (row.motivationStyle as MotivationStyle | null) ?? null,
      competitionLevel: row.competitionLevel as CompetitionLevel,
    };
  }

  // Recompute adaptation for a child from the last 7 days of data. Safe to call
  // between sessions (lesson complete, new-day queue generation). Writes zero
  // or more path_changes and updates state. Never throws for a "no data" child.
  async recomputeAdaptation(childId: string): Promise<void> {
    const child = await storage.getChildById(childId);
    if (!child) return;

    const state = await this.loadState(childId);
    // Pinned: parent has locked the setup. Make no automatic changes.
    if (state.pinned) return;

    const since = dateNDaysAgo(WINDOW_DAYS);
    const sinceDate = toDateStr(since);

    const [attempts, instances, signals, queues, skillProgress] = await Promise.all([
      storage.getLessonAttemptsForChildSince(childId, since),
      storage.getLessonInstancesForChildSinceDate(childId, sinceDate),
      storage.getLearningSignalsForChildSince(childId, since),
      storage.getDailyQueuesForChildSinceDate(childId, sinceDate),
      storage.getChildSkillProgress(childId),
    ]);

    const enabledSubjects = child.settings?.subjectsEnabled ?? ["READING", "MATH", "CHARACTER"];

    const d = deriveSignals({ attempts, instances, signals, queues, skillProgress, enabledSubjects });

    const existing = await storage.getPathChanges(childId);
    const motivation = await this.decideMotivation(childId, child.name, state, existing);

    // Not enough lesson data -> change nothing about the lessons. Chest and challenge
    // taps on home say nothing about how lessons are going, so they do not count.
    const lessonSignals = signals.filter((s) => !(PLAY_SIGNAL_TYPES as readonly string[]).includes(s.signalType));
    if (d.totalFirstTry < MIN_FIRST_TRY_ATTEMPTS && lessonSignals.length < 3) {
      if (motivation) await this.applyDecisions(childId, [motivation]);
      return;
    }

    // Which kinds were already changed today? Enforce one change per kind per day.
    const today = toDateStr(new Date());
    const changedTodayKinds = new Set<string>(
      existing
        .filter((c) => toDateStr(new Date(c.createdAt)) === today)
        .map((c) => c.kind),
    );

    const childName = child.name;
    const decisions: Decision[] = motivation ? [motivation] : [];

    // ---- ACCURACY -> difficultyNudge ----
    if (!changedTodayKinds.has("ACCURACY")) {
      let target = state.difficultyNudge;
      let reason: Decision | null = null;
      if (d.worstSubjectAcc !== null && d.worstSubjectAcc <= ACC_LOW && d.worstSubject) {
        target = clampStep(state.difficultyNudge, -1);
        if (target !== state.difficultyNudge) {
          const s = d.perSubject[d.worstSubject];
          const skill = humanizeSkill(s.skill, d.worstSubject);
          reason = {
            kind: "ACCURACY",
            field: "difficultyNudge",
            from: state.difficultyNudge,
            to: target,
            summary: `This week ${childName} missed ${s.total - s.correct} of ${s.total} ${skill} questions on the first try, so we eased the questions back a step to rebuild confidence.`,
            signals: [
              { source: "lesson_attempts", detail: `first-try ${skill}: ${s.correct} of ${s.total} correct` },
              { source: "lesson_instances", detail: `${humanizeSubject(d.worstSubject)} lessons in the last ${WINDOW_DAYS} days` },
            ],
          };
        }
      } else if (d.overallFirstTryAcc !== null && d.overallFirstTryAcc >= ACC_HIGH && d.totalFirstTry >= MIN_FIRST_TRY_ATTEMPTS * 2) {
        target = clampStep(state.difficultyNudge, 1);
        if (target !== state.difficultyNudge) {
          const correct = Math.round(d.overallFirstTryAcc * d.totalFirstTry);
          reason = {
            kind: "ACCURACY",
            field: "difficultyNudge",
            from: state.difficultyNudge,
            to: target,
            summary: `${childName} got ${correct} of ${d.totalFirstTry} questions right on the first try this week, so we stepped the questions up a notch to keep things interesting.`,
            signals: [
              { source: "lesson_attempts", detail: `first-try accuracy ${correct}/${d.totalFirstTry}` },
            ],
          };
        }
      }
      if (reason) decisions.push(reason);
    }

    // ---- SUPPORT -> supportLevel ----
    if (!changedTodayKinds.has("SUPPORT")) {
      if (
        d.worstSubject &&
        d.worstSubjectAcc !== null &&
        d.worstSubjectAcc <= ACC_LOW &&
        d.perSubject[d.worstSubject].total >= SUBJECT_MIN_ATTEMPTS &&
        state.supportLevel < 2
      ) {
        const target = clampStep(state.supportLevel, state.supportLevel + 1);
        const s = d.perSubject[d.worstSubject];
        const skill = humanizeSkill(s.skill, d.worstSubject);
        decisions.push({
          kind: "SUPPORT",
          field: "supportLevel",
          from: state.supportLevel,
          to: target,
          summary: `Because ${skill} is tricky right now, we added a quick warm-up review and a simpler worked example before each ${skill} question.`,
          signals: [
            { source: "lesson_attempts", detail: `${skill} first-try: ${s.correct} of ${s.total} correct` },
            { source: "child_skill_progress", detail: `${d.developingCount} skill(s) developing, ${d.reinforcementCount} flagged for reinforcement` },
          ],
        });
      } else if (
        d.overallFirstTryAcc !== null &&
        d.overallFirstTryAcc >= ACC_HIGH &&
        state.supportLevel > 0
      ) {
        const target = clampStep(state.supportLevel, 0);
        decisions.push({
          kind: "SUPPORT",
          field: "supportLevel",
          from: state.supportLevel,
          to: target,
          summary: `${childName} is answering confidently again, so we eased off the extra warm-up and let the usual pace return.`,
          signals: [
            { source: "lesson_attempts", detail: `first-try accuracy back up to ${Math.round(d.overallFirstTryAcc * 100)}%` },
          ],
        });
      }
    }

    // ---- MODALITY -> preferredModality ----
    if (!changedTodayKinds.has("MODALITY")) {
      let target: string | null = state.preferredModality;
      let reason: Decision | null = null;
      if (d.narrationReplays >= NARRATION_LEAN) {
        target = "audio";
        if (target !== state.preferredModality) {
          reason = {
            kind: "MODALITY",
            field: "preferredModality",
            from: state.preferredModality,
            to: target,
            summary: `${childName} replayed the read-aloud ${d.narrationReplays} times this week, so lessons now lean on spoken prompts and story framing with narration kept front and center.`,
            signals: [
              { source: "learning_signals", detail: `${d.narrationReplays} narration replays` },
            ],
          };
        }
      } else if (
        d.pictureCmp.picture.total >= PICTURE_COMPARE_MIN &&
        d.pictureCmp.other.total >= PICTURE_COMPARE_MIN &&
        d.pictureCmp.picture.correct / d.pictureCmp.picture.total >=
          d.pictureCmp.other.correct / d.pictureCmp.other.total + PICTURE_COMPARE_MARGIN &&
        state.preferredModality !== "picture"
      ) {
        // Round 6: picture lean only when picture tiles beat other questions on first tries.
        target = "picture";
        const pc = d.pictureCmp;
        reason = {
          kind: "MODALITY",
          field: "preferredModality",
          from: state.preferredModality,
          to: target,
          summary: pictureCompareSummary(childName, pc.picture, pc.other),
          signals: [
            { source: "lesson_attempts", detail: "picture tiles " + pc.picture.correct + "/" + pc.picture.total + ", other questions " + pc.other.correct + "/" + pc.other.total + " right first try" },
          ],
        };
      }
      if (reason) decisions.push(reason);
    }

    // ---- PACE -> dayLength ----
    if (!changedTodayKinds.has("PACE")) {
      let reason: Decision | null = null;
      const fastAndAccurate =
        d.overallFirstTryAcc !== null &&
        d.overallFirstTryAcc >= 0.85 &&
        d.completionRate !== null &&
        d.completionRate >= COMPLETION_STRONG &&
        d.totalFirstTry >= MIN_FIRST_TRY_ATTEMPTS * 2;
      const tiring =
        d.completionRate !== null &&
        d.completionRate < COMPLETION_WEAK &&
        d.activeDays >= 2;
      if (fastAndAccurate && state.dayLength !== "stretch") {
        reason = {
          kind: "PACE",
          field: "dayLength",
          from: state.dayLength,
          to: "stretch",
          summary: stretchSummary(childName),
          signals: [
            { source: "lesson_instances", detail: `finished ${Math.round((d.completionRate ?? 0) * 100)}% of started cards` },
            { source: "lesson_attempts", detail: `${Math.round((d.overallFirstTryAcc ?? 0) * 100)}% first-try accuracy` },
          ],
        };
      } else if (tiring && state.dayLength !== "short") {
        reason = {
          kind: "PACE",
          field: "dayLength",
          from: state.dayLength,
          to: "short",
          summary: `${childName} ran out of steam before finishing lately, so we made the days a little shorter and spread the same skills over more days.`,
          signals: [
            { source: "lesson_instances", detail: `finished only ${Math.round((d.completionRate ?? 0) * 100)}% of started cards` },
            { source: "daily_queues", detail: `activity on ${d.activeDays} days this week` },
          ],
        };
      }
      if (reason) decisions.push(reason);
    }

    // ---- INTEREST -> subjectOrderBias ----
    if (!changedTodayKinds.has("INTEREST")) {
      // Build an order: clear favourite first, skipped-heavy subjects last.
      const favorite = d.firstPickSubject;
      const favCount = favorite ? d.firstPickCounts[favorite] : 0;
      const hasClearFavorite =
        !!favorite &&
        favCount >= 2 &&
        // strictly more first-picks than any other subject
        Object.entries(d.firstPickCounts).every(([s, c]) => s === favorite || c < favCount);
      if (hasClearFavorite && favorite) {
        const ordered = [
          favorite,
          ...d.enabledSubjects.filter((s) => s !== favorite && !(d.skipCounts[s] >= 2)),
          ...d.enabledSubjects.filter((s) => s !== favorite && d.skipCounts[s] >= 2),
        ];
        const sameOrder =
          ordered.length === state.subjectOrderBias.length &&
          ordered.every((s, i) => state.subjectOrderBias[i] === s);
        if (!sameOrder) {
          const skippedNote = Object.entries(d.skipCounts)
            .filter(([, c]) => c >= 2)
            .map(([s]) => humanizeSubject(s));
          const signalsList: PathChangeSignal[] = [
            { source: "lesson_instances", detail: `opened ${humanizeSubject(favorite)} first on ${favCount} days` },
          ];
          if (skippedNote.length > 0) {
            signalsList.push({ source: "daily_queues", detail: `skipped ${skippedNote.join(", ")}` });
          }
          decisions.push({
            kind: "INTEREST",
            field: "subjectOrderBias",
            from: state.subjectOrderBias,
            to: ordered,
            summary: `${childName} reaches for ${humanizeSubject(favorite)} first most days, so we moved it earlier on Today${skippedNote.length ? ` and bring ${skippedNote.join(" and ")} back later in a fresh way` : ""}.`,
            signals: signalsList,
          });
        }
      }
    }

    await this.applyDecisions(childId, decisions);
  }

  // MOTIVATION -> motivationStyle, on its own. Also run right after a challenge or a
  // treasure moment on home, which is between sessions too.
  async recomputeMotivation(childId: string): Promise<void> {
    const child = await storage.getChildById(childId);
    if (!child) return;
    const state = await this.loadState(childId);
    if (state.pinned) return;
    const decision = await this.decideMotivation(childId, child.name, state, await storage.getPathChanges(childId));
    if (decision) await this.applyDecisions(childId, [decision]);
  }

  private async decideMotivation(
    childId: string,
    childName: string,
    state: AdaptationStateShape,
    changes: PathChange[],
  ): Promise<Decision | null> {
    const own = changes.filter((c) => c.kind === "MOTIVATION");
    const today = toDateStr(new Date());
    if (own.some((c) => toDateStr(new Date(c.createdAt)) === today)) return null;

    const since = dateNDaysAgo(MOTIVATION_WINDOW_DAYS);
    const [signals, instances, queues] = await Promise.all([
      storage.getLearningSignalsForChildSince(childId, since),
      storage.getLessonInstancesForChildSinceDate(childId, toDateStr(since)),
      storage.getDailyQueuesForChildSinceDate(childId, toDateStr(since)),
    ]);
    const read = readMotivation(signals, childOpenedLessons(instances, queues), state.motivationStyle);
    if (!read || read.style === state.motivationStyle) return null;

    // A parent who undid this style gets their way for as long as the window lasts.
    const undone = own.some(
      (c) => c.undone && c.change.to === read.style && c.change.undoneAt && new Date(c.change.undoneAt) >= since,
    );
    if (undone) return null;

    return {
      kind: "MOTIVATION",
      field: "motivationStyle",
      from: state.motivationStyle,
      to: read.style,
      summary: motivationSummary(childName, read.style),
      signals: read.reasons,
    };
  }

  private async applyDecisions(childId: string, decisions: Decision[]): Promise<void> {
    if (decisions.length === 0) return;

    // Honesty guard at record time: never log a change whose effect cannot be
    // applied in what the child gets (for example a stretch that adds no item, or a
    // difficulty nudge that clamps at easy/hard and changes no question). If it is
    // not observable, we neither record it nor move the dial.
    const observableDecisions: Decision[] = [];
    for (const dec of decisions) {
      if (await this.effectObservable(childId, dec.field, dec.to)) {
        observableDecisions.push(dec);
      }
    }
    if (observableDecisions.length === 0) return;

    // Apply each decision: write the log row and update the dial.
    const stateUpdate: Record<string, unknown> = {};
    for (const dec of observableDecisions) {
      await storage.createPathChange({
        childId,
        kind: dec.kind,
        summary: dec.summary,
        signals: dec.signals,
        change: { field: dec.field, from: dec.from, to: dec.to },
      });
      stateUpdate[dec.field] = dec.to;
    }
    await storage.upsertChildAdaptationState(childId, stateUpdate);
    // Make today's queue match the new dials, so a day length or order change the
    // parent card reports is already true on the child's Today.
    if ("dayLength" in stateUpdate || "subjectOrderBias" in stateUpdate) {
      try {
        await reconcileTodayQueueWithAdaptation(childId, toDateStr(new Date()));
      } catch (err) {
        console.error("[adaptation] reconcile of today's queue failed:", err);
      }
    }
  }

  // HONESTY GUARD (round2-acceptance A2): a change's effect must be observable in
  // what the child actually gets, for the given value of the state field:
  //   - dayLength: the simulated queue at that day length really has a different
  //     item count from a normal day (stretch adds items, short removes them).
  //   - supportLevel: >= 1 means the lesson builder prepends a warm-up review and a
  //     simpler worked example (applySupportToTeach always changes the teach phase).
  //   - preferredModality: one of the modalities the lesson/queue actually acts on.
  //   - difficultyNudge: the nudge resolves to a different difficulty LEVEL than the
  //     base for some enabled subject, and that level yields different questions (a
  //     nudge clamped at easy/hard changes nothing, so it is not observable).
  //   - subjectOrderBias: a non-empty order actually reorders Today.
  //   - motivationStyle: with the parent's competition setting as it is now, the style
  //     changes the flag, the offers or the treasure reveal the child gets.
  // Used both to hide parent-card lines whose effect is not applied and to refuse
  // to record a change whose effect cannot be applied in the first place.
  private async effectObservable(
    childId: string,
    field: PathChangeDelta["field"],
    value: unknown,
  ): Promise<boolean> {
    switch (field) {
      case "dayLength": {
        if (value === "normal" || typeof value !== "string") return false;
        const today = toDateStr(new Date());
        const [toQueue, normalQueue] = await Promise.all([
          generateDailyQueue(childId, today, { dayLengthOverride: value }),
          generateDailyQueue(childId, today, { dayLengthOverride: "normal" }),
        ]);
        return toQueue.length !== normalQueue.length;
      }
      case "supportLevel":
        return typeof value === "number" && value >= 1;
      case "preferredModality":
        return typeof value === "string" && OBSERVABLE_MODALITIES.has(value);
      case "subjectOrderBias":
        return Array.isArray(value) && value.length > 0;
      case "motivationStyle": {
        if (!value) return false;
        const [{ competitionLevel }, finished] = await Promise.all([
          this.loadState(childId),
          storage.countFinishedLessons(childId),
        ]);
        const ready = finished > 0;
        return !sameValue(
          playEffects(competitionLevel, value as MotivationStyle, ready),
          playEffects(competitionLevel, null, ready),
        );
      }
      case "difficultyNudge": {
        if (typeof value !== "number" || value === 0) return false;
        const child = await storage.getChildById(childId);
        const subjects = child?.settings?.subjectsEnabled ?? ["READING", "MATH", "CHARACTER"];
        for (const subject of subjects) {
          const { base } = await adaptiveEngine.previewDifficulty(childId, subject);
          const nudged = applyDifficultyNudge(base, value);
          if (nudged === base) continue; // clamped: no level change for this subject
          const a = fallbackCheckForDifficulty(subject, "skill", base);
          const b = fallbackCheckForDifficulty(subject, "skill", nudged);
          if (JSON.stringify(a) !== JSON.stringify(b)) return true;
        }
        return false;
      }
      default:
        return false;
    }
  }

  // A recorded change is observable iff (1) its `to` value is still the applied
  // state (not undone or superseded by a later change) AND (2) that value has a
  // real, visible effect on what the child gets.
  async isChangeObservable(childId: string, change: PathChangeDelta): Promise<boolean> {
    const state = await this.loadState(childId);
    const current = (state as Record<string, unknown>)[change.field];
    if (!sameValue(current, change.to)) return false;
    if (!(await this.effectObservable(childId, change.field, change.to))) return false;
    if (change.field === "dayLength") {
      // Today's queue is what the child sees now, so the claim must hold there too.
      const today = toDateStr(new Date());
      const stored = await storage.getDailyQueue(childId, today);
      if (stored) {
        const items = (stored.items ?? []) as AdaptableItem[];
        const shown = items.filter((it) => it.status !== "SKIPPED" || !it.heldByShort);
        if (change.to === "stretch" && !shown.some((it) => it.type === "STRETCH")) return false;
        if (change.to === "short") {
          const heldCount = items.filter((it) => it.heldByShort).length;
          const shortQueue = await generateDailyQueue(childId, today, { dayLengthOverride: "short" });
          const normalQueue = await generateDailyQueue(childId, today, { dayLengthOverride: "normal" });
          // Either items were set aside today, or today's queue is already short sized.
          const shownLearning = shown.filter((it) => it.type !== "DEVOTIONAL" && !it.chosenByChild).length;
          if (heldCount === 0 && !(normalQueue.length > shortQueue.length && shownLearning <= shortQueue.filter((it) => it.type !== "DEVOTIONAL").length)) return false;
        }
      }
    }
    return true;
  }

  // Assemble the parent-facing view: plain lines + the log + current dials. Only
  // lines whose change is currently applied AND observable are shown, so the card
  // never claims something the child isn't actually getting.
  async getAdaptationView(childId: string): Promise<AdaptationView> {
    // Bring today's queue in line first, so the day length lines below are judged
    // against what the child actually sees on Today.
    try {
      await reconcileTodayQueueWithAdaptation(childId, toDateStr(new Date()));
    } catch (err) {
      console.error("[adaptation] reconcile before parent view failed:", err);
    }
    const child = await storage.getChildById(childId);
    const name = child?.name ?? "your child";
    const state = await this.loadState(childId);
    const allChanges = await storage.getPathChanges(childId);

    const shown: PathChange[] = [];
    for (const c of allChanges) {
      if (c.undone) continue;
      if (await this.isChangeObservable(childId, c.change)) shown.push(c);
    }

    const summaryLines =
      shown.length > 0
        ? shown.map((c) => honestModalitySummary(honestPaceSummary(c.summary), c.signals))
        : [`No change yet, still learning how ${name} learns.`];
    // `changes` reflects exactly the shown lines so the card's Undo acts on a line
    // the parent can actually see.
    return { summaryLines, changes: shown, state };
  }

  // Revert a single change's effect on state and mark it undone.
  async undoChange(childId: string, changeId: string): Promise<AdaptationView> {
    const change = await storage.getPathChangeById(changeId);
    if (change && change.childId === childId && !change.undone) {
      const field = change.change.field;
      await storage.upsertChildAdaptationState(childId, { [field]: change.change.from } as any);
      await storage.markPathChangeUndone(changeId);
      // after undo: put today's queue back in line with the reverted dial.
      if (field === "dayLength" || field === "subjectOrderBias") {
        try {
          await reconcileTodayQueueWithAdaptation(childId, toDateStr(new Date()));
        } catch (err) {
          console.error("[adaptation] reconcile of today's queue after undo failed:", err);
        }
      }
    }
    return this.getAdaptationView(childId);
  }

  // Toggle the pin. Pinned means the engine makes no automatic changes.
  async togglePin(childId: string): Promise<AdaptationView> {
    const state = await this.loadState(childId);
    await storage.upsertChildAdaptationState(childId, { pinned: !state.pinned });
    return this.getAdaptationView(childId);
  }
}

export const adaptationEngine = new AdaptationEngine();
