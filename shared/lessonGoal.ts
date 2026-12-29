/**
 * Child-facing lesson goal sentences ("Today you will learn to ...").
 *
 * The old code glued "Today you will learn " onto the raw skill description, so
 * "Learn to share toys" became "learn learn to share toys" and "Count to 10" became
 * "learn count to 10". buildLessonGoal writes a proper sentence for new lessons, and
 * repairLessonGoal fixes stored lessons when they are read (no database rewrite).
 *
 * Pure module: no db, no DOM.
 */

const EMPTY_GOAL = "Today you will learn something new.";

// Descriptions that open with one of these read naturally after "learn to".
const VERB_OPENERS = new Set(
  (
    "accept act add admit analyze apply arrange ask associate be blend break bring build calculate care carry " +
    "change check choose clap classify collect combine compare complete compose connect construct consult " +
    "convert count create cut decide decode decompose defend demonstrate describe determine develop " +
    "discover discuss distinguish divide do draw estimate evaluate explain explore express extend figure " +
    "fill find finish follow forgive form gather generate get give graph group grow guess handle have hear " +
    "help hold identify include integrate interpret isolate join keep label lead line listen look make " +
    "manage match measure memorize move multiply name notice observe order organize own partition pause " +
    "perform pick plan play point predict produce pronounce put read recall receive recite recognize record " +
    "recount remember represent respond retell review round say see segment separate serve set share show " +
    "sing skip solve sort sound speak spell stand start stay step subtract take talk tell test think trace " +
    "treat trust try turn understand use wait welcome wonder work write"
  ).split(" "),
);

// "Fluently add", "Always tell the truth": an adverb in front of the verb.
const ADVERB_OPENERS = new Set(["always", "fluently", "quickly", "carefully", "calmly", "kindly"]);

function lowerFirst(text: string): string {
  const first = text.split(/\s+/)[0] ?? "";
  // Keep names and short forms such as "CVC", "2D" or "God's" as they are.
  if (/[A-Z].*[A-Z]/.test(first) || /^(God|Jesus|Bible)\b/.test(first)) return text;
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** Collapse "learn learn" (and "learn to learn to") into a single "learn". */
export function collapseDoubledLearn(goal: string): string {
  return goal
    .replace(/\b(learn)(?:\s+learn)+\b/gi, "$1")
    .replace(/\b(learn) to learn to\b/gi, "$1 to");
}

/** One kid-friendly goal sentence from a skill description or lesson objective. */
export function buildLessonGoal(objective: string | null | undefined): string {
  let text = (objective ?? "")
    .replace(/\s*[–—]\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.\s]+$/, "")
    .replace(/^(today\s+)?you\s+will\s+(?=learn\b)/i, "")
    .replace(/^with prompting,?\s+/i, "");
  if (!text) return EMPTY_GOAL;

  // "Learn letter sounds" and "Knows addition facts" are followed by a thing, not an action.
  let followedByThing = false;
  const opener = text.match(/^(learn to|learn|can|knows?)\s+(?=\S)/i);
  if (opener) {
    followedByThing = /^(learn|knows?)$/i.test(opener[1]);
    text = text.slice(opener[0].length);
  }
  text = lowerFirst(text.replace(/^reads\b/i, "read"));

  const first = text.split(/[\s,]+/)[0].toLowerCase();
  let sentence: string;
  if (first === "practice") {
    sentence = `Today you will ${text}.`;
  } else if (first === "master") {
    sentence = `Today you will learn ${text.replace(/^master\s+/i, "")}.`;
  } else if (VERB_OPENERS.has(first) || ADVERB_OPENERS.has(first)) {
    sentence = `Today you will learn to ${text}.`;
  } else if (followedByThing) {
    sentence = `Today you will learn ${text}.`;
  } else if (first.length > 4 && first.endsWith("ing")) {
    sentence = `Today you will work on ${text}.`;
  } else if (/^(about|how|what|why|when|that)\b/i.test(text)) {
    sentence = `Today you will learn ${text}.`;
  } else {
    sentence = `Today you will learn about ${text}.`;
  }
  return collapseDoubledLearn(sentence);
}

/**
 * Fix a stored goal on read. A goal that exactly matches the old broken pattern is
 * rebuilt from the objective; anything else only has a doubled "learn" collapsed, so a
 * good goal comes back unchanged.
 */
export function repairLessonGoal(
  goal: string | null | undefined,
  objective: string | null | undefined,
): string | null {
  if (!goal) return goal ?? null;
  if (objective && goal === `Today you will learn ${objective.toLowerCase()}.`) {
    return buildLessonGoal(objective);
  }
  return collapseDoubledLearn(goal);
}

/** The same lesson with its goal repaired. */
export function withRepairedGoal<T extends { goal: string | null; objective: string }>(lesson: T): T {
  return { ...lesson, goal: repairLessonGoal(lesson.goal, lesson.objective) };
}

// ---- Kid-facing goals ----
// The goal is spoken and shown to the child on the lesson's first screen. Built from the
// skill description it can carry adult standards wording ("read simple emergent-reader
// texts with purpose"). For the child, the goal is written from the kid-facing skill name
// instead (shared/kidSkillNames.ts), the same name the island signs use.

import { KID_SKILL_NAMES, kidSkillName } from "./kidSkillNames";

// Standards words that must never be spoken or shown to a child in a goal.
export const ADULT_GOAL_WORDING =
  /\b(emergent|cardinality|phoneme\w*|phonological|phonics|prosody|correspondence|comprehension|multisyllabic|affixes|onsets?|rimes?|medial|decode|decoding|fluently|fluency|grade-level|informational|morphology|with prompting|CCSS\S*)\b/i;

function goalFromKidName(kidName: string): string {
  const name = kidName.trim();
  const first = name.split(/\s+/)[0]?.toLowerCase() ?? "";
  const lower = lowerFirst(name);
  if (VERB_OPENERS.has(first) || ADVERB_OPENERS.has(first)) return `Today you will learn to ${lower}.`;
  return `Today you will practice ${lower}.`;
}

/**
 * The goal a child sees and hears. Uses the kid-facing skill name when the skill has one.
 * Otherwise keeps a repaired goal unless it still carries adult standards wording, in
 * which case it falls back to a cleaned kid name or a plain sentence.
 */
export function kidFacingLessonGoal(lesson: {
  goal: string | null;
  objective: string;
  targetSkillName?: string | null;
  subject?: string | null;
}): string | null {
  const repaired = repairLessonGoal(lesson.goal, lesson.objective);
  const skill = lesson.targetSkillName ?? "";
  if (skill && KID_SKILL_NAMES[skill]) return goalFromKidName(KID_SKILL_NAMES[skill]);
  if (repaired && !ADULT_GOAL_WORDING.test(repaired)) return repaired;
  if (!repaired && !lesson.objective) return repaired;
  const kid = kidSkillName(skill || undefined, lesson.subject ?? undefined, lesson.objective);
  if (kid && !ADULT_GOAL_WORDING.test(kid) && kid !== "Today's activity") return goalFromKidName(kid);
  return "Today you will learn something new.";
}

/** The same lesson with a kid-friendly goal, for anything a child sees or hears. */
export function withKidFacingGoal<
  T extends { goal: string | null; objective: string; targetSkillName?: string | null; subject?: string | null },
>(lesson: T): T {
  return { ...lesson, goal: kidFacingLessonGoal(lesson) };
}
