import type { DailyQueue, LearningSignal, LessonInstance, PathChangeSignal } from "@shared/schema";
import type { MotivationStyle } from "@shared/play";

// What the child chooses to do, and what lights them up. Pure reads over rows the app
// already records, with no storage imports, so tests can call them directly.

export const MOTIVATION_WINDOW_DAYS = 14;
const MIN_MOMENTS = 4;
const KEEP_GOING_MS = 10 * 60 * 1000;

/**
 * Lessons the child opened, oldest first. Leaves out lessons a parent made and lessons
 * opened while a parent was viewing as the child.
 */
export function childOpenedLessons(instances: LessonInstance[], queues: DailyQueue[]): LessonInstance[] {
  const openedByParent = new Set(
    queues.flatMap((q) => q.items ?? []).filter((it) => it.startedBy === "parent").map((it) => it.lessonInstanceId),
  );
  return instances
    .filter((i) => !i.parentLessonId && i.kind !== "MASTERY_CHECK" && !openedByParent.has(i.id))
    .sort((a, b) => a.date.localeCompare(b.date) || +new Date(a.createdAt) - +new Date(b.createdAt));
}

export type MotivationRead = { style: MotivationStyle; reasons: PathChangeSignal[] };

/**
 * Which style has the clearest response over the window, or null while still learning.
 *   - challenge: most offers taken, or the child plays again.
 *   - rewards: opens or places treasures, and starts another activity soon after.
 *   - calm: passes on challenges, leaves the chest alone, and keeps exploring.
 */
export function readMotivation(
  signals: LearningSignal[],
  openedLessons: LessonInstance[],
  current: MotivationStyle | null = null,
): MotivationRead | null {
  const ofType = (...types: string[]) => signals.filter((s) => types.includes(s.signalType));
  const accepted = ofType("CHALLENGE_ACCEPTED");
  const acceptedOffers = accepted.filter((s) => s.data.source !== "flag").length;
  const declined = ofType("CHALLENGE_DECLINED").length;
  const replayed = ofType("CHALLENGE_REPLAYED").length;
  const chest = ofType("CHEST_OPENED", "TREASURE_PLACED");

  // An offer with no answer was let go, which is a gentle no.
  const letGo = Math.max(0, ofType("CHALLENGE_OFFERED").length - acceptedOffers - declined);
  const passed = declined + letGo;

  const time = (row: { createdAt: Date }) => +new Date(row.createdAt);
  const keptGoing = openedLessons.filter((l) =>
    chest.some((c) => time(l) >= time(c) && time(l) - time(c) <= KEEP_GOING_MS),
  ).length;

  const day = (row: { createdAt: Date }) => new Date(row.createdAt).toISOString().slice(0, 10);
  const busyDays = new Set([...accepted, ...ofType("CHALLENGE_REPLAYED"), ...chest].map(day));
  const calmPicks = openedLessons.filter((l) => !busyDays.has(day(l))).length;

  const moments = accepted.length + passed + replayed + chest.length + keptGoing + calmPicks;
  if (moments < MIN_MOMENTS) return null;

  const candidates: Array<MotivationRead & { strength: number }> = [];
  const responses = accepted.length + passed;
  if ((accepted.length >= 2 && accepted.length > passed) || (replayed >= 2 && accepted.length + replayed > passed)) {
    candidates.push({
      style: "challenge",
      strength: accepted.length + replayed,
      reasons: [
        { source: "learning_signals", detail: `took on ${accepted.length} of ${responses} challenges` },
        ...(replayed > 0
          ? [{ source: "learning_signals", detail: `chose to play again ${replayed} ${replayed === 1 ? "time" : "times"}` }]
          : []),
      ],
    });
  }
  if (chest.length >= 2 && keptGoing >= 1) {
    candidates.push({
      style: "rewards",
      strength: chest.length + keptGoing,
      reasons: [
        { source: "learning_signals", detail: `opened or placed treasures ${chest.length} times` },
        { source: "lesson_instances", detail: `kept going with ${keptGoing} more ${keptGoing === 1 ? "activity" : "activities"} soon after` },
      ],
    });
  }
  if (passed >= 2 && passed > accepted.length && replayed === 0 && chest.length <= 1 && calmPicks >= 2) {
    candidates.push({
      style: "calm",
      strength: passed + calmPicks,
      reasons: [
        { source: "learning_signals", detail: `passed on ${passed} of ${responses} challenges` },
        { source: "lesson_instances", detail: `opened ${calmPicks} activities on days without challenges or treasures` },
      ],
    });
  }
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => b.strength - a.strength);
  const best = candidates.filter((c) => c.strength === candidates[0].strength);
  // Two styles level: keep the one already in place, or wait until one is clearer.
  const winner = best.length === 1 ? best[0] : best.find((c) => c.style === current);
  return winner ? { style: winner.style, reasons: winner.reasons } : null;
}
