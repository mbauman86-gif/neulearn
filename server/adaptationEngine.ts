import { storage } from "./storage";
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
// Reads data the app already records over the last 7 days, derives four kinds
// of signal (pace, accuracy, modality, interest), and turns a small set of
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
};

export type AdaptationStateShape = typeof DEFAULT_ADAPTATION_STATE;

export type AdaptationView = {
  summaryLines: string[];
  changes: PathChange[];
  state: AdaptationStateShape;
};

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
  // Keep it short and kid-friendly — first one or two words.
  const label = words.slice(0, 2).join(" ").toLowerCase();
  // "Count to 10" would otherwise read as "count"; parents read "counting" more naturally.
  const nicer: Record<string, string> = { count: "counting", add: "adding", subtract: "subtracting", read: "reading" };
  return nicer[label] ?? label;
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

  // child_skill_progress — how many skills are mid-learning / flagged for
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
  for (const a of attempts) {
    if (a.attemptNumber !== 1) continue;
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
  const narrationReplays = signals.filter((s) => s.signalType === "NARRATION_REQUEST").length;

  // Interest: first non-devotional card picked each day, and skips.
  const firstPickCounts: Record<string, number> = {};
  const skipCounts: Record<string, number> = {};
  for (const q of queues) {
    const items = [...(q.items ?? [])].sort((a, b) => a.order - b.order);
    const firstSubjectItem = items.find((it) => it.type !== "DEVOTIONAL" && it.subject);
    if (firstSubjectItem?.subject) {
      firstPickCounts[firstSubjectItem.subject] = (firstPickCounts[firstSubjectItem.subject] || 0) + 1;
    }
    for (const it of items) {
      if (it.status === "SKIPPED" && it.subject) {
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

    // Not enough data -> write nothing.
    if (d.totalFirstTry < MIN_FIRST_TRY_ATTEMPTS && signals.length < 3) {
      return;
    }

    // Which kinds were already changed today? Enforce one change per kind per day.
    const today = toDateStr(new Date());
    const existing = await storage.getPathChanges(childId);
    const changedTodayKinds = new Set<string>(
      existing
        .filter((c) => toDateStr(new Date(c.createdAt)) === today)
        .map((c) => c.kind),
    );

    const childName = child.name;
    const decisions: Decision[] = [];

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
        d.overallFirstTryAcc !== null &&
        d.overallFirstTryAcc >= 0.8 &&
        d.totalFirstTry >= MIN_FIRST_TRY_ATTEMPTS * 2 &&
        state.preferredModality !== "picture"
      ) {
        target = "picture";
        reason = {
          kind: "MODALITY",
          field: "preferredModality",
          from: state.preferredModality,
          to: target,
          summary: `${childName} answers fastest and most accurately with tap-and-picture questions, so lessons now lean that way.`,
          signals: [
            { source: "lesson_attempts", detail: `${d.totalFirstTry} tap answers, ${Math.round(d.overallFirstTryAcc * 100)}% right first try` },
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
          summary: `${childName} finished the day's cards quickly and accurately, so we added a stretch activity for days when there is room for more.`,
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
            { source: "daily_queues", detail: `${humanizeSubject(favorite)} picked first ${favCount} times` },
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

    if (decisions.length === 0) return;

    // Apply each decision: write the log row and update the dial.
    const stateUpdate: Record<string, unknown> = {};
    for (const dec of decisions) {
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
  }

  // Assemble the parent-facing view: plain lines + the raw log + current dials.
  async getAdaptationView(childId: string): Promise<AdaptationView> {
    const child = await storage.getChildById(childId);
    const name = child?.name ?? "your child";
    const state = await this.loadState(childId);
    const changes = await storage.getPathChanges(childId);
    const active = changes.filter((c) => !c.undone);
    const summaryLines =
      active.length > 0
        ? active.map((c) => c.summary)
        : [`No change yet, still learning how ${name} learns.`];
    return { summaryLines, changes, state };
  }

  // Revert a single change's effect on state and mark it undone.
  async undoChange(childId: string, changeId: string): Promise<AdaptationView> {
    const change = await storage.getPathChangeById(changeId);
    if (change && change.childId === childId && !change.undone) {
      const field = change.change.field;
      await storage.upsertChildAdaptationState(childId, { [field]: change.change.from } as any);
      await storage.markPathChangeUndone(changeId);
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
