/**
 * The places on Ari's Island. One place per subject. Kept free of faith wording so
 * every line suits every mode.
 */
export const PLACE_SUBJECTS = ["MATH", "READING", "CHARACTER", "SCIENCE"] as const;
export type PlaceSubject = (typeof PLACE_SUBJECTS)[number];

export const PLACES: Record<PlaceSubject, { key: string; name: string; subjectWord: string }> = {
  MATH: { key: "number-hills", name: "Number Hills", subjectWord: "math" },
  READING: { key: "story-woods", name: "Story Woods", subjectWord: "reading" },
  CHARACTER: { key: "kindness-garden", name: "Kindness Garden", subjectWord: "character" },
  SCIENCE: { key: "wonder-pond", name: "Wonder Pond", subjectWord: "science" },
};

export function isPlaceSubject(subject: string): subject is PlaceSubject {
  return (PLACE_SUBJECTS as readonly string[]).includes(subject);
}

export const MAX_FLOWERS = 20;
export const MAX_TREES = 8;

export const TREE_STAGES = ["sprout", "young", "tall", "fruit"] as const;
export type TreeStage = (typeof TREE_STAGES)[number];

/** Which tree a mastery level draws. Undefined means the skill was never practiced. */
export function treeStage(masteryLevel: string): TreeStage | undefined {
  switch (masteryLevel) {
    case "DEVELOPING": return "sprout";
    case "PROFICIENT": return "young";
    case "FLUENT": return "tall";
    case "TRANSFER": return "fruit";
    default: return undefined;
  }
}

/**
 * Flower sizes to draw for a number of finished lessons. The first 20 finishes each add
 * a flower of size 1. After that every finish makes one flower a size bigger, so each
 * finished activity changes the picture.
 */
export function flowerSizes(finished: number): number[] {
  const drawn = Math.min(Math.max(0, finished), MAX_FLOWERS);
  const extra = Math.max(0, finished - MAX_FLOWERS);
  return Array.from(
    { length: drawn },
    (_, i) => 1 + Math.floor(extra / MAX_FLOWERS) + (i < extra % MAX_FLOWERS ? 1 : 0),
  );
}
