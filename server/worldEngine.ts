import { isFaithMode } from "@shared/quietHill";
import { isFaithOnlySkill } from "@shared/middleSchoolCurriculum";
import { gradeForSkillPicking, isOlderKidGrade, SKILL_GRADES, skillLevelIndex, startsAtOwnMiddleGrade } from "@shared/grade";
import { storage } from "./storage";
import { progressionEngine } from "./progressionEngine";
import { startQueueItem, type AdaptableItem } from "./dailyQueueEngine";
import { shareInFlight } from "./core/inFlight";
import { childOpenedLessons } from "./motivation";
import { PlayError, playEngine, type Actor, type PlayView, type TreasureView } from "./playEngine";
import {
  MAX_TREES,
  PLACES,
  PLACE_SUBJECTS,
  TREE_STAGES,
  flowerSizes,
  isPlaceSubject,
  treeStage,
  type PlaceSubject,
  type TreeStage,
} from "@shared/places";
import type { DailyQueueItem, LessonAttempt, LessonInstance, Skill } from "@shared/schema";

// ============================================
// ARI'S ISLAND
// ============================================
// Places, how they grow, the gentle invitation, going further in a place, and the
// parent's play summary. Growth is a picture of practice, never a mastery claim, and
// nothing here changes the mastery gates.

const DAY_MS = 24 * 60 * 60 * 1000;
const INVITE_WINDOW_DAYS = 3;
const INVITE_MIN_FINISHES = 2;

const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);
const toDateStr = (d: Date) => d.toISOString().slice(0, 10);

export type PlaceView = {
  subject: PlaceSubject;
  key: string;
  name: string;
  /** Finished lessons, one flower each. */
  flowers: number;
  /** Sizes to draw, at most 20. */
  flowerSizes: number[];
  /** Practiced skills, most grown first, at most 8. */
  trees: Array<{ skillId: string; skillName: string; stage: TreeStage }>;
  treeCount: number;
  visited: boolean;
};

export type WorldView = {
  childId: string;
  date: string;
  places: PlaceView[];
  invitation: { subject: PlaceSubject; placeName: string } | null;
  faith: { showQuietHill: boolean; showLensOnHome: boolean };
  play: PlayView;
  treasures: TreasureView;
};

type FinishedStats = Awaited<ReturnType<typeof storage.getFinishedLessonStats>>;

/**
 * The one place to invite the child to, or null. Two or more finishes in the last three
 * days, a place with none, never on the first day, at most one a day, and a place that
 * was already offered is not offered again until the child has been there.
 */
export function pickInvitation(
  subjects: PlaceSubject[],
  stats: FinishedStats,
  shown: Array<{ subject: string; at: Date }>,
  now: Date = new Date(),
): PlaceSubject | null {
  const today = toDateStr(now);
  if (shown.some((s) => toDateStr(s.at) === today)) return null;
  if (stats.length === 0) return null;
  const firstDay = toDateStr(new Date(Math.min(...stats.map((s) => +s.firstFinishedAt))));
  if (firstDay === today) return null;
  if (stats.reduce((sum, s) => sum + s.recent, 0) < INVITE_MIN_FINISHES) return null;

  const lastVisit = (subject: string) => +(stats.find((s) => s.subject === subject)?.lastFinishedAt ?? 0);
  const waiting = subjects
    .filter((subject) => !stats.some((s) => s.subject === subject && s.recent > 0))
    .filter((subject) => !shown.some((s) => s.subject === subject && +s.at > lastVisit(subject)))
    .sort((a, b) => lastVisit(a) - lastVisit(b));
  return waiting[0] ?? null;
}

// ---- Parent summary rules (pure) ----

const STUCK_ACCURACY = 0.5;
const RACING_ACCURACY = 0.8;

export type StuckSkill = { skillName: string; subject: string; latestLessonId: string };

const isSkipped = (a: LessonAttempt) => a.misconceptionTag === "skipped_for_parent";
const skillKey = (name: string) => name.toLowerCase().replace(/_/g, " ").trim();

function firstTries(lessonId: string, attempts: LessonAttempt[]): { total: number; accuracy: number } {
  const tries = attempts.filter((a) => a.lessonInstanceId === lessonId && a.attemptNumber === 1 && !isSkipped(a));
  const right = tries.filter((a) => a.isCorrect).length;
  return { total: tries.length, accuracy: tries.length ? right / tries.length : 0 };
}

/**
 * The most recent skill whose two latest lessons (with at least 2 first tries each) were
 * both at 50 percent or lower. `lessons` are oldest first.
 */
export function findStuckSkill(lessons: LessonInstance[], attempts: LessonAttempt[]): StuckSkill | null {
  const newestFirst = lessons
    .map((lesson) => ({ lesson, ...firstTries(lesson.id, attempts) }))
    .filter((l) => l.total >= 2)
    .reverse();
  const checked = new Set<string>();
  for (const { lesson } of newestFirst) {
    const key = skillKey(lesson.targetSkillName);
    if (checked.has(key)) continue;
    checked.add(key);
    const latestTwo = newestFirst.filter((l) => skillKey(l.lesson.targetSkillName) === key).slice(0, 2);
    if (latestTwo.length === 2 && latestTwo.every((l) => l.accuracy <= STUCK_ACCURACY)) {
      return { skillName: lesson.targetSkillName, subject: lesson.subject, latestLessonId: lesson.id };
    }
  }
  return null;
}

// One thing to try at home, from a fixed list. The first skill match wins.
const SUGGESTIONS: Record<PlaceSubject, { general: string; bySkill?: Array<[RegExp, string]> }> = {
  MATH: {
    general: "sort socks or spoons into groups together and talk about which group has more.",
    bySkill: [
      [/count|number|one[- ]to[- ]one/, "put 5 crackers on the table and count them together, touching each one."],
      [/add|plus|sum|make 10/, "put 2 blocks in one pile and 1 in another, push them together, and count them all out loud."],
      [/subtract|minus/, "put out 5 grapes, eat 2 together, and count how many are left."],
    ],
  },
  READING: {
    general: "read a favorite picture book together and stop to ask what might happen next.",
    bySkill: [
      [/rhym/, "say a word like cat at snack time and take turns finding words that sound the same at the end, like hat and bat."],
      [/letter|sound|phon|digraph|vowel|consonant/, "pick one letter, say its sound together, and find 3 things at home that start with it."],
    ],
  },
  CHARACTER: { general: "act it out with two stuffed animals and ask what the kind one would do." },
  SCIENCE: { general: "take a short walk, pick one thing to look at closely, and ask what it feels like." },
};

export function suggestionFor(subject: string, skillName: string): string {
  const list = SUGGESTIONS[isPlaceSubject(subject) ? subject : "READING"];
  return list.bySkill?.find(([skill]) => skill.test(skillKey(skillName)))?.[1] ?? list.general;
}

/** "counting_to_10" reads as "Counting to 10". Names already written for parents stay. */
function parentSkillName(name: string): string {
  if (!name.includes("_")) return name;
  const words = name.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
const joinWords = (parts: string[]) =>
  parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;

export type PlaySummary = {
  childId: string;
  childName: string;
  windowDays: number;
  chosen: { line: string; counts: Array<{ subject: PlaceSubject; placeName: string; count: number }> };
  racingAhead: Array<{ subject: PlaceSubject; extraActivities: number; firstTryPercent: number; line: string }>;
  stuck: (StuckSkill & { line: string; suggestion: string }) | null;
};

export type NextInPlace = {
  lessonInstanceId: string;
  queueId: string;
  itemId: string;
  item: DailyQueueItem;
  reason: "open" | "set-aside" | "ready" | "next-grade" | "practice";
};

export class WorldEngine {
  private async placesFor(childId: string): Promise<{ subjects: PlaceSubject[]; skills: Skill[] }> {
    const [settings, allSkills] = await Promise.all([storage.getChildSettings(childId), storage.getAllSkills()]);
    // Faith skills (grades 6 to 8) are hidden for VALUES_ONLY children.
    const skills = settings?.faithMode === "VALUES_ONLY" ? allSkills.filter((k) => !isFaithOnlySkill(k)) : allSkills;
    const enabled = settings?.subjectsEnabled ?? ["READING", "MATH", "CHARACTER"];
    const subjects = PLACE_SUBJECTS.filter((s) => enabled.includes(s) && skills.some((k) => k.subject === s));
    return { subjects, skills };
  }

  async getWorld(childId: string): Promise<WorldView> {
    const date = toDateStr(new Date());
    const [{ subjects, skills }, settings, stats, progress, shown, play] = await Promise.all([
      this.placesFor(childId),
      storage.getChildSettings(childId),
      storage.getFinishedLessonStats(childId, daysAgo(INVITE_WINDOW_DAYS)),
      storage.getChildSkillProgress(childId),
      storage.getLearningSignalsByType(childId, "INVITATION_SHOWN"),
      playEngine.getPlay(childId),
    ]);

    const skillById = new Map(skills.map((s) => [s.id, s]));
    const places = subjects.map((subject): PlaceView => {
      const flowers = stats.find((s) => s.subject === subject)?.total ?? 0;
      const trees = progress
        .flatMap((p) => {
          const skill = skillById.get(p.skillId);
          const stage = treeStage(p.masteryLevel);
          return skill?.subject === subject && stage ? [{ skillId: skill.id, skillName: skill.name, stage }] : [];
        })
        .sort(
          (a, b) =>
            TREE_STAGES.indexOf(b.stage) - TREE_STAGES.indexOf(a.stage) || a.skillName.localeCompare(b.skillName),
        );
      return {
        subject,
        key: PLACES[subject].key,
        name: PLACES[subject].name,
        flowers,
        flowerSizes: flowerSizes(flowers),
        trees: trees.slice(0, MAX_TREES),
        treeCount: trees.length,
        visited: flowers > 0 || trees.length > 0,
      };
    });

    const invited = pickInvitation(
      subjects,
      stats,
      shown.map((s) => ({ subject: String(s.data.subject), at: new Date(s.createdAt) })),
    );
    const faithMode = settings?.faithMode ?? "FAITH_FORWARD";
    return {
      childId,
      date,
      places,
      invitation: invited ? { subject: invited, placeName: PLACES[invited].name } : null,
      faith: {
        showQuietHill: isFaithMode(faithMode),
        showLensOnHome: isFaithMode(faithMode),
      },
      play,
      treasures: await playEngine.getTreasures(childId, play.effects),
    };
  }

  /** Open the next thing in a place. There is no cap, and never a dead tap. */
  async nextInPlace(queueId: string, subject: PlaceSubject, startedBy: Actor): Promise<NextInPlace> {
    return shareInFlight(`place:${queueId}:${subject}`, () => this.openNext(queueId, subject, startedBy));
  }

  private async openNext(queueId: string, subject: PlaceSubject, startedBy: Actor): Promise<NextInPlace> {
    const queue = await storage.getDailyQueueById(queueId);
    if (!queue) throw new PlayError(404, "Queue not found");
    const { subjects, skills } = await this.placesFor(queue.childId);
    if (!subjects.includes(subject)) throw new PlayError(404, "This place is not open for this child");

    const here = [...(queue.items as AdaptableItem[])]
      .sort((a, b) => a.order - b.order)
      .filter((i) => i.subject === subject && (i.lessonInstanceId || i.skillId));

    // 1. Something already open or waiting here, unfinished lessons first.
    const waiting = [
      ...here.filter((i) => i.status === "IN_PROGRESS"),
      ...here.filter((i) => i.status === "PENDING"),
    ];
    for (const item of waiting) {
      if (item.lessonInstanceId) {
        const lesson = await storage.getLessonInstanceById(item.lessonInstanceId);
        // Finished, but the queue was never told. Do not hand back a finished lesson.
        if (!lesson || lesson.status === "COMPLETED") continue;
      }
      return this.open(queueId, item.id, startedBy, "open");
    }

    // 2. Something a short day set aside here. It is the child's own choice now.
    const setAside = here.find((i) => i.heldByShort);
    if (setAside) {
      await storage.editDailyQueueItems(queueId, (items) =>
        (items as AdaptableItem[]).map((i) => {
          if (i.id !== setAside.id) return i;
          const { heldByShort, ...rest } = i;
          return { ...rest, status: "PENDING" as const, chosenByChild: true };
        }),
      );
      return this.open(queueId, setAside.id, startedBy, "set-aside");
    }

    // 3 to 5. A new skill, or a known one with fresh questions.
    const picked = await this.pickSkill(queue.childId, subject, skills, queue.items);
    if (!picked) throw new PlayError(404, "Nothing to open here yet");
    const { skill, reason } = picked;
    const itemId = `chosen-${skill.id}-${Date.now()}`;
    await storage.editDailyQueueItems(queueId, (items) => [
      ...items,
      {
        id: itemId,
        type: reason === "practice" ? "SPIRAL_REVIEW" : "CORE_LEARNING",
        skillId: skill.id,
        skillName: skill.name,
        subject,
        description: skill.description,
        estimatedMinutes: 5,
        status: "PENDING",
        order: Math.max(-1, ...items.map((i) => i.order)) + 1,
        chosenByChild: true,
      },
    ]);
    return this.open(queueId, itemId, startedBy, reason);
  }

  private async open(
    queueId: string,
    itemId: string,
    startedBy: Actor,
    reason: NextInPlace["reason"],
  ): Promise<NextInPlace> {
    const started = await startQueueItem(queueId, itemId, startedBy);
    const item = (await storage.getDailyQueueById(queueId))?.items.find((i) => i.id === itemId);
    if (!started || !item) throw new PlayError(404, "Queue item not found");
    return { lessonInstanceId: started.lessonInstanceId, queueId, itemId, item, reason };
  }

  private async pickSkill(
    childId: string,
    subject: PlaceSubject,
    skills: Skill[],
    items: DailyQueueItem[],
  ): Promise<{ skill: Skill; reason: "ready" | "next-grade" | "practice" } | null> {
    const child = await storage.getChildById(childId);
    if (!child) return null;
    const progress = await storage.getChildSkillProgress(childId);
    const levels = new Map(progress.map((p) => [p.skillId, p.masteryLevel]));
    const today = new Set(items.map((i) => i.skillId));
    const byId = new Map(skills.map((s) => [s.id, s]));

    // Grades above 5 (no curriculum that high) are clamped to 5, the hardest content
    // the curriculum has, so an older child still gets real skills instead of none.
    const clampedGrade = gradeForSkillPicking(child.grade);
    const gradeIndex = SKILL_GRADES.indexOf(clampedGrade as (typeof SKILL_GRADES)[number]);
    const steps = [
      { grade: clampedGrade, reason: "ready" as const },
      { grade: SKILL_GRADES[gradeIndex + 1], reason: "next-grade" as const },
    ];
    for (const { grade, reason } of steps) {
      if (!grade) continue;
      const ready = (await progressionEngine.getReadyToLearnSkills(childId, subject, grade)).filter((node) => {
        // Only skills this child may be offered (faith skills are left out for VALUES_ONLY).
        if (!byId.has(node.id)) return false;
        // Some skills list what comes first on the skill itself, not as a link.
        const needs = byId.get(node.id)?.prerequisiteSkillIds ?? [];
        const ownMiddle = startsAtOwnMiddleGrade(child.grade, byId.get(node.id)?.gradeLevel ?? "");
        return !today.has(node.id) && (ownMiddle || needs.every((id) => progressionEngine.isPrerequisiteMet(id, levels)));
      });
      // Skills still being learned come before ones the child already does well.
      const next = ready.find((n) => n.masteryLevel !== "PROFICIENT") ?? ready[0];
      const skill = next && byId.get(next.id);
      if (skill) return { skill, reason };
    }

    // A known skill, the one not practiced for longest, preferably not from today.
    const known = progress
      .filter((p) => byId.get(p.skillId)?.subject === subject && treeStage(p.masteryLevel))
      .sort((a, b) => (a.lastPracticeDate ?? "").localeCompare(b.lastPracticeDate ?? ""))
      .map((p) => byId.get(p.skillId)!);
    // Grade 5 and up: "Find something new" should open a skill not yet done today,
    // hardest first. Older children often have no "ready" skill (earlier-grade
    // prerequisites were never recorded), so without this the fallback below
    // reopens the skill they just finished, every time.
    const hardestNotDoneToday = isOlderKidGrade(child.grade)
      ? skills
          .filter((s) => s.subject === subject && skillLevelIndex(s.gradeLevel) <= gradeIndex && !today.has(s.id))
          .sort(
            (a, b) =>
              skillLevelIndex(b.gradeLevel) - skillLevelIndex(a.gradeLevel) ||
              (a.orderInStrand ?? 0) - (b.orderInStrand ?? 0),
          )[0]
      : undefined;
    const skill =
      known.find((s) => !today.has(s.id)) ??
      hardestNotDoneToday ??
      known[0] ??
      skills.find((s) => s.subject === subject && skillLevelIndex(s.gradeLevel) <= gradeIndex) ??
      skills.find((s) => s.subject === subject);
    return skill ? { skill, reason: "practice" } : null;
  }

  async getPlaySummary(childId: string): Promise<PlaySummary> {
    const child = await storage.getChildById(childId);
    if (!child) throw new PlayError(404, "Child not found");
    const name = child.name;
    const weekStart = toDateStr(daysAgo(7));
    const twoWeeksAgo = daysAgo(14);
    const [lessons, attempts, queues] = await Promise.all([
      storage.getLessonInstancesForChildSinceDate(childId, toDateStr(twoWeeksAgo)),
      storage.getLessonAttemptsForChildSince(childId, twoWeeksAgo),
      storage.getDailyQueuesForChildSinceDate(childId, weekStart),
    ]);
    const byDay = [...lessons].sort(
      (a, b) => a.date.localeCompare(b.date) || +new Date(a.createdAt) - +new Date(b.createdAt),
    );
    const weekLessons = byDay.filter((l) => l.date >= weekStart);

    const opened = childOpenedLessons(weekLessons, queues);
    const counts = PLACE_SUBJECTS.map((subject) => ({
      subject,
      placeName: PLACES[subject].name,
      count: opened.filter((l) => l.subject === subject).length,
    }))
      .filter((c) => c.count > 0)
      .sort((a, b) => b.count - a.count);
    const chosenLine =
      counts.length === 0
        ? `Still getting to know what ${name} loves`
        : `${name} picked ${joinWords(
            counts.map((c) => `${c.placeName} (${PLACES[c.subject].subjectWord}) ${times(c.count)}`),
          )}.`;

    const racingAhead = PLACE_SUBJECTS.flatMap((subject) => {
      const extraActivities = queues
        .flatMap((q) => q.items ?? [])
        .filter((i) => i.subject === subject && i.chosenByChild && i.startedBy !== "parent" && i.status === "COMPLETED")
        .length;
      const subjectLessons = new Set(opened.filter((l) => l.subject === subject).map((l) => l.id));
      const tries = attempts.filter(
        (a) => subjectLessons.has(a.lessonInstanceId) && a.attemptNumber === 1 && !isSkipped(a),
      );
      const accuracy = tries.length ? tries.filter((a) => a.isCorrect).length / tries.length : 0;
      if (extraActivities < 2 || tries.length < 6 || accuracy < RACING_ACCURACY) return [];
      return [{
        subject,
        extraActivities,
        firstTryPercent: Math.round(accuracy * 100),
        line: `${name} is racing ahead in ${PLACES[subject].subjectWord}: ${extraActivities} extra activities.`,
      }];
    });

    const stuckSkill = findStuckSkill(byDay, attempts);
    const suggestion = stuckSkill && suggestionFor(stuckSkill.subject, stuckSkill.skillName);
    return {
      childId,
      childName: name,
      windowDays: 7,
      chosen: { line: chosenLine, counts },
      racingAhead,
      stuck: stuckSkill && suggestion
        ? {
            ...stuckSkill,
            suggestion,
            line: `${name} seems stuck on ${parentSkillName(stuckSkill.skillName)}. Try this: ${suggestion}`,
          }
        : null,
    };
  }
}

export const worldEngine = new WorldEngine();
