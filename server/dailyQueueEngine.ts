import { storage } from "./storage";
import { recordKidActivity } from "./sessionTracker";
import { DailyQueueItem, Child, ChildSkillProgress, Skill } from "@shared/schema";
import { adaptiveEngine } from "./adaptiveEngine";
import { shareInFlight } from "./core/inFlight";
import { publicDomainStoredScripture } from "./devotionalService";
import { gradeForSkillPicking, isAboveTopSkillGrade, isOlderKidGrade, skillGradeIndex, skillLevelIndex, startsAtOwnMiddleGrade } from "@shared/grade";
import { isFaithOnlySkill } from "@shared/middleSchoolCurriculum";

const DAYS_UNTIL_REVIEW = 7; // Days since last practice before skill needs spiral review

// 3 core slots so all three default subjects (Reading, Math, Character) can fit in one day.
// With 2, a child whose only DEVELOPING skill is in (say) MATH would fill slot 1 from MATH and
// leave only one round-robin slot for the other two subjects, guaranteeing one of Reading
// or Character is missing every day. 3 fits all three. If a parent later enables a 4th
// subject (Writing, Spanish, Science), the round-robin rotates in whichever isn't represented.
// Spiral Review (2) + Apply (1) + Devotional (1) on top, capped at ~40 min for K-2 sessions.
const CORE_ITEMS_PER_DAY = 3;
const REVIEW_ITEMS_PER_DAY = 2; // Number of spiral review items
const APPLY_ITEMS_PER_DAY = 1; // Number of transfer/application items

type SkillWithProgress = Skill & { progress?: ChildSkillProgress };

// Visible adapting (v1-plan.md): dayLength changes HOW MANY cards are on Today.
// short = a lighter day (same skills spread over more days); stretch = an extra
// apply item for a child who finishes fast and accurately.
function countsForDayLength(dayLength: string | undefined): {
  core: number; review: number; apply: number;
} {
  switch (dayLength) {
    case "short": return { core: 2, review: 1, apply: 0 };
    case "stretch": return { core: 3, review: 2, apply: 2 };
    default: return { core: CORE_ITEMS_PER_DAY, review: REVIEW_ITEMS_PER_DAY, apply: APPLY_ITEMS_PER_DAY };
  }
}

// Visible adapting: subjectOrderBias changes the ORDER of Today's cards so a
// favourite subject appears earlier. Devotional stays last. Stable within a
// subject group, and `order` is renumbered so the client renders the new order.
function applySubjectOrderBias(items: DailyQueueItem[], bias: string[]): DailyQueueItem[] {
  if (!bias || bias.length === 0) return items;
  const rank = (subject: string | undefined) => {
    if (!subject) return bias.length + 1;
    const i = bias.indexOf(subject);
    return i === -1 ? bias.length : i;
  };
  const devotionals = items.filter((it) => it.type === "DEVOTIONAL");
  const learning = items.filter((it) => it.type !== "DEVOTIONAL");
  const reordered = learning
    .map((it, idx) => ({ it, idx }))
    .sort((a, b) => rank(a.it.subject) - rank(b.it.subject) || a.idx - b.idx)
    .map((x) => x.it);
  const final = [...reordered, ...devotionals];
  return final.map((it, i) => ({ ...it, order: i }));
}

export async function generateDailyQueue(
  childId: string,
  date: string,
  options?: { dayLengthOverride?: string },
): Promise<DailyQueueItem[]> {
  const child = await storage.getChildById(childId);
  if (!child) throw new Error("Child not found");

  const settings = await storage.getChildSettings(childId);
  const enabledSubjects = settings?.subjectsEnabled || ["READING", "MATH", "CHARACTER"];

  // Visible adapting dials (absent row == defaults == no adaptation applied).
  // dayLengthOverride lets the honesty guard simulate "what would this child's
  // queue look like at day length X" without mutating state, so it can prove a
  // dayLength change actually changes the item count before showing the line.
  const adaptState = await storage.getChildAdaptationState(childId);
  const dayLength = options?.dayLengthOverride ?? adaptState?.dayLength ?? "normal";
  const counts = countsForDayLength(dayLength);

  const items: DailyQueueItem[] = [];
  let orderIndex = 0;

  // 1. CORE LEARNING - New skills to learn based on prerequisites
  const coreItems = await selectCoreSkills(childId, child.grade, enabledSubjects, counts.core);
  for (const skill of coreItems) {
    items.push({
      id: `core-${skill.id}-${Date.now()}-${orderIndex}`,
      type: "CORE_LEARNING",
      skillId: skill.id,
      skillName: skill.name,
      subject: skill.subject,
      description: skill.description,
      estimatedMinutes: skill.estimatedLessons ? skill.estimatedLessons * 5 : 10,
      status: "PENDING",
      order: orderIndex++,
    });
  }

  // 2. SPIRAL REVIEW - Previously learned skills that need reinforcement.
  // Audio-leaning children get listen-style review preferred (reading / sound
  // skills bubble to the front of the review picks) so a "lean audio" change is
  // observable on Today, not just inside the lesson.
  const reviewItems = await selectReviewSkills(
    childId,
    enabledSubjects,
    counts.review,
    adaptState?.preferredModality ?? null,
  );
  for (const skill of reviewItems) {
    items.push({
      id: `review-${skill.id}-${Date.now()}-${orderIndex}`,
      type: "SPIRAL_REVIEW",
      skillId: skill.id,
      skillName: skill.name,
      subject: skill.subject,
      description: `Quick review: ${skill.description}`,
      estimatedMinutes: 5,
      status: "PENDING",
      order: orderIndex++,
    });
  }

  // 3. APPLY - Transfer-level practice for mastered skills
  const applyItems = await selectApplySkills(childId, enabledSubjects, counts.apply);
  for (const skill of applyItems) {
    items.push({
      id: `apply-${skill.id}-${Date.now()}-${orderIndex}`,
      type: "APPLY",
      skillId: skill.id,
      skillName: skill.name,
      subject: skill.subject,
      description: `Apply what you learned: ${skill.name}`,
      estimatedMinutes: 8,
      status: "PENDING",
      order: orderIndex++,
    });
  }

  // 3b. STRETCH - the extra activity a "stretch" day must always add.
  // countsForDayLength("stretch") raises the apply count, but Apply only picks
  // FLUENT skills, so a child with none (every new child) would get no extra item
  // and the "we added a stretch activity" line would be a lie. Guarantee it here:
  // a stretch day appends one real, startable bonus activity built from a skill the
  // child has already practiced, or the next ready skill, so stretch is always at
  // least one item longer than the same child's normal day. (A normal/short day
  // never has a STRETCH item, and stretch's core/review/apply counts are each >=
  // normal's, so stretch.length >= normal.length + 1.)
  if (dayLength === "stretch") {
    const alreadyQueued = new Set(
      items.map((it) => it.skillId).filter((id): id is string => !!id),
    );
    const stretchSkill = await selectStretchSkill(childId, child.grade, enabledSubjects, alreadyQueued);
    if (stretchSkill) {
      items.push({
        id: `stretch-${stretchSkill.id}-${Date.now()}-${orderIndex}`,
        type: "STRETCH",
        skillId: stretchSkill.id,
        skillName: stretchSkill.name,
        subject: stretchSkill.subject,
        description: `Stretch challenge: ${stretchSkill.name}`,
        estimatedMinutes: 8,
        status: "PENDING",
        order: orderIndex++,
      });
    }
  }

  // 4. DEVOTIONAL - Add a devotional if enabled
  if (settings?.faithMode !== "VALUES_ONLY") {
    const devotional = await storage.getDailyDevotional(childId, date);
    if (devotional) {
      items.push({
        id: `devotional-${devotional.id}-${Date.now()}`,
        type: "DEVOTIONAL",
        description: publicDomainStoredScripture(devotional, settings?.faithMode).title,
        estimatedMinutes: 5,
        status: "PENDING",
        order: orderIndex++,
      });
    }
  }

  // Visible adapting: reorder by the child's subject interest (devotional last).
  return applySubjectOrderBias(items, adaptState?.subjectOrderBias ?? []);
}

/**
 * Faith skills (grades 6 to 8, strand "faith") are only offered when the parent's
 * faith mode is not VALUES_ONLY. Values Only children get the values character skills.
 */
async function skillsForChild(childId: string): Promise<Skill[]> {
  const [all, settings] = await Promise.all([storage.getAllSkills(), storage.getChildSettings(childId)]);
  if (settings?.faithMode === "VALUES_ONLY") return all.filter((s) => !isFaithOnlySkill(s));
  return all;
}

async function selectCoreSkills(
  childId: string,
  grade: string,
  subjects: string[],
  count: number
): Promise<Skill[]> {
  const allSkills = await skillsForChild(childId);
  const progress = await storage.getChildSkillProgress(childId);
  const progressMap = new Map(progress.map(p => [p.skillId, p]));

  const childGradeIndex = skillGradeIndex(grade);

  const readySkills: SkillWithProgress[] = [];

  // First priority: Continue any in-progress (DEVELOPING) skills from any grade
  for (const skill of allSkills) {
    if (!subjects.includes(skill.subject)) continue;

    const skillProgress = progressMap.get(skill.id);
    if (skillProgress?.masteryLevel === "DEVELOPING") {
      readySkills.push({ ...skill, progress: skillProgress });
    }
  }

  // Second priority: Find new skills that are ready to learn (prerequisites met, not yet started)
  for (const skill of allSkills) {
    if (!subjects.includes(skill.subject)) continue;

    // Allow skills from current grade or earlier (for prerequisite chains). Grades
    // above 5 (no curriculum that high) are clamped to 5 by skillGradeIndex.
    if (skillLevelIndex(skill.gradeLevel) > childGradeIndex) continue;

    const skillProgress = progressMap.get(skill.id);
    const masteryLevel = skillProgress?.masteryLevel || "NOT_STARTED";

    // Only select skills that haven't been started yet
    if (masteryLevel !== "NOT_STARTED") continue;

    // Check prerequisites
    const prereqs = skill.prerequisiteSkillIds || [];
    // Grades 6 to 8: skills at the child's own grade are open even when earlier
    // prerequisites were never recorded (NL-11).
    const ownMiddleGrade = startsAtOwnMiddleGrade(grade, skill.gradeLevel);
    const prereqsMet = ownMiddleGrade || prereqs.every(prereqId => {
      const prereqProgress = progressMap.get(prereqId);
      return prereqProgress && 
        (prereqProgress.masteryLevel === "PROFICIENT" || 
         prereqProgress.masteryLevel === "FLUENT" || 
         prereqProgress.masteryLevel === "TRANSFER");
    });

    if (prereqsMet || prereqs.length === 0) {
      readySkills.push({ ...skill, progress: skillProgress });
    }
  }

  // Prioritize:
  // 1. Skills currently in DEVELOPING (continue working on them)
  // 2. Skills in NOT_STARTED (new skills to introduce), interleaved by subject
  //    so no single subject monopolises the limited daily slots just because it
  //    sorts earlier alphabetically (CHARACTER < MATH < READING).
  const developing = readySkills.filter(s => s.progress?.masteryLevel === "DEVELOPING");
  const notStarted = readySkills.filter(s => !s.progress || s.progress.masteryLevel === "NOT_STARTED");

  // Round 8: a child above grade 5 starts at the hardest content each subject has, not at
  // the first skill in strand order (which could be grade K). Stable, so strand order
  // still decides between skills of the same grade. Grades K to 5 keep their order.
  // Grades 6 to 8 join the above-grade-8 children here; grade 5 keeps its old order.
  if (isAboveTopSkillGrade(grade) || startsAtOwnMiddleGrade(grade, gradeForSkillPicking(grade))) {
    notStarted.sort((a, b) => skillLevelIndex(b.gradeLevel) - skillLevelIndex(a.gradeLevel));
  }

  const selected: Skill[] = [];
  const subjectCounts: Record<string, number> = {};

  // First, continue any developing skills (cap per-subject at 2)
  for (const skill of developing) {
    if (selected.length >= count) break;
    const subjectCount = subjectCounts[skill.subject] || 0;
    if (subjectCount < 2) {
      selected.push(skill);
      subjectCounts[skill.subject] = subjectCount + 1;
    }
  }

  // Then add new skills using round-robin across subjects so every enabled subject
  // gets a slot before any subject gets a second one.
  const bySubject: Record<string, SkillWithProgress[]> = {};
  for (const skill of notStarted) {
    if (!bySubject[skill.subject]) bySubject[skill.subject] = [];
    bySubject[skill.subject].push(skill);
  }

  // Subjects that already have a DEVELOPING slot are deprioritised so they don't
  // crowd out subjects that haven't had any representation yet today.
  const developingSubjectSet = new Set(Object.keys(subjectCounts));
  const allSubjects = Object.keys(bySubject).sort(() => Math.random() - 0.5);
  const subjectOrder = [
    ...allSubjects.filter(s => !developingSubjectSet.has(s)), // subjects with NO slot yet, first pick
    ...allSubjects.filter(s => developingSubjectSet.has(s)),  // subjects already represented, second pick
  ];

  let pass = 0;
  while (selected.length < count) {
    let addedThisPass = false;
    for (const subject of subjectOrder) {
      if (selected.length >= count) break;
      const subjectCount = subjectCounts[subject] || 0;
      if (subjectCount >= 2) continue; // already at daily cap for this subject
      const queue = bySubject[subject];
      if (!queue || queue.length <= pass) continue;
      selected.push(queue[pass]);
      subjectCounts[subject] = subjectCount + 1;
      addedThisPass = true;
    }
    pass++;
    if (!addedThisPass) break; // no more candidates in any subject
  }

  return selected;
}

// A reading / sound skill is a "listen-style" review item for the audio lean.
function isListenStyleSubject(subject: string): boolean {
  return subject === "READING";
}

async function selectReviewSkills(
  childId: string,
  subjects: string[],
  count: number,
  preferredModality?: string | null,
): Promise<Skill[]> {
  const allSkills = await skillsForChild(childId);
  const progress = await storage.getChildSkillProgress(childId);
  const today = new Date();

  const reviewCandidates: Array<Skill & { daysSincePractice: number }> = [];

  for (const p of progress) {
    // Only review skills that have been learned (PROFICIENT or higher)
    if (p.masteryLevel !== "PROFICIENT" && p.masteryLevel !== "FLUENT") continue;

    const skill = allSkills.find(s => s.id === p.skillId);
    if (!skill || !subjects.includes(skill.subject)) continue;

    // Calculate days since last practice
    let daysSincePractice = 999;
    if (p.lastPracticeDate) {
      const lastDate = new Date(p.lastPracticeDate);
      daysSincePractice = Math.floor((today.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24));
    }

    // Include if needs reinforcement or hasn't been practiced recently
    if (p.needsReinforcement || daysSincePractice >= DAYS_UNTIL_REVIEW) {
      reviewCandidates.push({ ...skill, daysSincePractice });
    }
  }

  // Sort by days since practice (oldest first) and needs reinforcement.
  reviewCandidates.sort((a, b) => b.daysSincePractice - a.daysSincePractice);

  // Audio lean: prefer listen-style (reading / sound) review items where
  // available, keeping the days-since-practice order within each group.
  if (preferredModality === "audio") {
    reviewCandidates.sort((a, b) => {
      const al = isListenStyleSubject(a.subject) ? 0 : 1;
      const bl = isListenStyleSubject(b.subject) ? 0 : 1;
      return al - bl;
    });
  }

  return reviewCandidates.slice(0, count);
}

// Pick a single skill for the guaranteed STRETCH bonus item. Prefers a skill the
// child has already practiced (any progress level) so the extra activity builds on
// known ground, then the next ready skill at or below grade, then any enabled-subject
// skill at/below grade as a last resort. `exclude` holds skillIds already in today's
// queue so the stretch item is genuinely additional, not a duplicate card.
async function selectStretchSkill(
  childId: string,
  grade: string,
  subjects: string[],
  exclude: Set<string>,
): Promise<Skill | undefined> {
  const allSkills = await skillsForChild(childId);
  const progress = await storage.getChildSkillProgress(childId);
  const childGradeIndex = skillGradeIndex(grade);
  const atOrBelowGrade = (s: Skill) => skillLevelIndex(s.gradeLevel) <= childGradeIndex;
  const inSubject = (s: Skill) => subjects.includes(s.subject);

  // 1. A skill the child has already practiced, not already on today's queue.
  for (const p of progress) {
    if (exclude.has(p.skillId)) continue;
    const skill = allSkills.find((s) => s.id === p.skillId);
    if (skill && inSubject(skill)) return skill;
  }

  // 2. The next ready skill at or below grade, not already queued.
  // Grade 5 and up: hardest first, so the stretch is never the easiest item in the set
  // (Round 8, review 2 C).
  const candidates =
    isOlderKidGrade(grade)
      ? [...allSkills].sort(
          (a, b) => skillLevelIndex(b.gradeLevel) - skillLevelIndex(a.gradeLevel) || (b.orderInStrand ?? 0) - (a.orderInStrand ?? 0),
        )
      : allSkills;
  for (const skill of candidates) {
    if (!inSubject(skill) || exclude.has(skill.id)) continue;
    if (!atOrBelowGrade(skill)) continue;
    return skill;
  }

  // 3. Last resort: any enabled-subject skill at/below grade (even if queued).
  for (const skill of candidates) {
    if (!inSubject(skill) || !atOrBelowGrade(skill)) continue;
    return skill;
  }

  return undefined;
}

async function selectApplySkills(
  childId: string,
  subjects: string[],
  count: number
): Promise<Skill[]> {
  const allSkills = await skillsForChild(childId);
  const progress = await storage.getChildSkillProgress(childId);

  const applyCandidates: Skill[] = [];

  for (const p of progress) {
    // Only select skills at FLUENT level (ready to work toward TRANSFER)
    if (p.masteryLevel !== "FLUENT") continue;
    
    const skill = allSkills.find(s => s.id === p.skillId);
    if (!skill || !subjects.includes(skill.subject)) continue;

    applyCandidates.push(skill);
  }

  // Shuffle and select random skills for application
  const shuffled = applyCandidates.sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

export type AdaptableItem = DailyQueueItem & {
  // Set when a short day set this pending item aside, so undo can bring it back.
  heldByShort?: boolean;
  // Position before a subject order bias was applied, so undo can restore it.
  baseOrder?: number;
};

// Bring today's already-built queue in line with the child's current adaptation
// dials, touching only what the dials control. Adaptation is recomputed when a
// lesson finishes, usually after today's queue was built, so without this a
// stretch day could be claimed on the parent card while Today shows the old list.
// Items the child already started or finished are always kept, and items are
// never added or removed for other reasons:
//   - stretch: make sure one pending STRETCH bonus item is present.
//   - not stretch: drop a pending STRETCH item.
//   - short: set aside pending learning items beyond the short day size, marking
//     them so they come back when the day is no longer short.
//   - subject order bias: reorder pending items, remembering the original order.
// Items the child added by going further in a place (chosenByChild) never count toward
// the short day size, so racing ahead cannot remove another place's item.
export async function reconcileTodayQueueWithAdaptation(childId: string, date: string): Promise<void> {
  const queue = await storage.getDailyQueue(childId, date);
  if (!queue) return;
  const state = await storage.getChildAdaptationState(childId);
  const dayLength = state?.dayLength ?? "normal";
  const bias = state?.subjectOrderBias ?? [];
  const stored = ((queue.items ?? []) as AdaptableItem[]).map((it) => ({ ...it }));
  const before = JSON.stringify(stored);
  const started = (it: DailyQueueItem) => it.status === "COMPLETED" || it.status === "IN_PROGRESS";
  const isLearning = (it: DailyQueueItem) => it.type !== "DEVOTIONAL";

  // Bring back items a short day set aside, once the day is no longer short.
  if (dayLength !== "short") {
    for (const it of stored) {
      if (it.heldByShort) {
        it.status = "PENDING";
        delete it.heldByShort;
      }
    }
  }

  let visible = stored.filter((it) => !it.heldByShort);
  const held = stored.filter((it) => it.heldByShort);

  // Stretch bonus item.
  if (dayLength === "stretch") {
    if (!visible.some((it) => it.type === "STRETCH")) {
      const desired = await generateDailyQueue(childId, date, { dayLengthOverride: "stretch" });
      const bonus = desired.find((it) => it.type === "STRETCH");
      if (bonus) {
        const devIdx = visible.findIndex((it) => it.type === "DEVOTIONAL");
        if (devIdx >= 0) visible.splice(devIdx, 0, bonus);
        else visible.push(bonus);
      }
    }
  } else {
    visible = visible.filter((it) => !(it.type === "STRETCH" && !started(it)));
  }

  // Short day: set aside pending learning items beyond the short size.
  if (dayLength === "short") {
    const shortQueue = await generateDailyQueue(childId, date, { dayLengthOverride: "short" });
    const target = Math.max(1, shortQueue.filter(isLearning).length);
    let learning = visible.filter((it) => isLearning(it) && !it.chosenByChild).length;
    for (let i = visible.length - 1; i >= 0 && learning > target; i--) {
      const it = visible[i];
      if (!isLearning(it) || it.chosenByChild || it.status !== "PENDING") continue;
      it.status = "SKIPPED";
      it.heldByShort = true;
      held.push(it);
      visible.splice(i, 1);
      learning--;
    }
  }

  // Subject order bias on pending items only.
  const pendingSlots = () =>
    visible.map((it, i) => i).filter((i) => visible[i].status === "PENDING" && isLearning(visible[i]));
  if (bias.length > 0) {
    visible.forEach((it, i) => {
      if (it.baseOrder === undefined) it.baseOrder = i;
    });
    const slots = pendingSlots();
    const pending = slots.map((i) => visible[i]);
    const rank = (it: DailyQueueItem) => {
      const r = it.subject ? bias.indexOf(it.subject) : -1;
      return r < 0 ? bias.length : r;
    };
    const sorted = [...pending].sort((a, b) => rank(a) - rank(b) || (a.baseOrder ?? 0) - (b.baseOrder ?? 0));
    slots.forEach((slot, k) => {
      visible[slot] = sorted[k];
    });
  } else if (visible.some((it) => it.baseOrder !== undefined)) {
    const slots = pendingSlots();
    const pending = slots.map((i) => visible[i]);
    const sorted = [...pending].sort((a, b) => (a.baseOrder ?? 0) - (b.baseOrder ?? 0));
    slots.forEach((slot, k) => {
      visible[slot] = sorted[k];
    });
    visible.forEach((it) => {
      delete it.baseOrder;
    });
  }

  const result = [...visible, ...held].map((it, i) => ({ ...it, order: i }));
  const strip = (arr: unknown[]) => JSON.stringify(arr.map((x: any) => ({ ...x, order: 0 })));
  if (strip(result) === strip(JSON.parse(before))) return;
  await storage.updateDailyQueue(queue.id, {
    items: result as DailyQueueItem[],
    completedItems: result.filter((it) => it.status === "COMPLETED").length,
  });
}

export async function getOrCreateDailyQueue(childId: string, date: string) {
  // Check if queue already exists for this date
  let queue = await storage.getDailyQueue(childId, date);

  if (!queue) {
    // A fresh day's queue is a between-sessions moment, so lazily refresh the
    // adaptation dials first. Never block the child on an error here.
    try {
      const { adaptationEngine } = await import("./adaptationEngine");
      await adaptationEngine.recomputeAdaptation(childId);
    } catch (err) {
      console.error("[adaptation] lazy recompute on queue generation failed:", err);
    }
    // Generate new queue
    const items = await generateDailyQueue(childId, date);
    queue = await storage.createDailyQueue({
      childId,
      date,
      items,
      totalItems: items.length,
    });
  }

  return queue;
}

export async function updateQueueItemStatus(
  queueId: string,
  itemId: string,
  status: "IN_PROGRESS" | "COMPLETED" | "SKIPPED",
  lessonInstanceId?: string
) {
  const queue = await storage.getDailyQueueById(queueId);
  if (!queue) throw new Error("Queue not found");

  const items = queue.items.map(item => {
    if (item.id === itemId) {
      return {
        ...item,
        status,
        ...(lessonInstanceId ? { lessonInstanceId } : {}),
        completedAt: status === "COMPLETED" ? new Date().toISOString() : undefined,
      };
    }
    return item;
  });

  const completedItems = items.filter(i => i.status === "COMPLETED").length;
  const allComplete = items.every(i => i.status === "COMPLETED" || i.status === "SKIPPED");

  return await storage.updateDailyQueue(queueId, {
    items,
    completedItems,
    status: allComplete ? "COMPLETED" : "IN_PROGRESS",
    startedAt: queue.startedAt || new Date(),
    completedAt: allComplete ? new Date() : undefined,
  });
}

// Open the lesson for one queue item, building it on the first tap. Taps that arrive
// while it is being built share the same lesson. Returns null when the item is gone or
// has no skill to teach.
export async function startQueueItem(
  queueId: string,
  itemId: string,
  startedBy: "child" | "parent",
): Promise<{ lessonInstanceId: string; resumed: boolean } | null> {
  return shareInFlight(`queue-item:${queueId}:${itemId}`, async () => {
    const queue = await storage.getDailyQueueById(queueId);
    const item = queue?.items.find((i) => i.id === itemId);
    if (!queue || !item) return null;
    if (item.lessonInstanceId) {
      await recordKidActivity(queue.childId, startedBy);
      return { lessonInstanceId: item.lessonInstanceId, resumed: true };
    }
    if (!item.skillId || !item.subject) return null;

    const lesson = await adaptiveEngine.buildLessonInstance(queue.childId, item.subject, item.skillId);
    await storage.editDailyQueueItems(queueId, (items) =>
      items.map((i) =>
        i.id === itemId
          ? { ...i, lessonInstanceId: lesson.id, status: startedBy === "parent" ? i.status : "IN_PROGRESS" as const, startedBy }
          : i,
      ),
    );
    // Kid sessions (NL-11): a child starting a lesson or activity counts as play.
    await recordKidActivity(queue.childId, startedBy);
    return { lessonInstanceId: lesson.id, resumed: false };
  });
}
