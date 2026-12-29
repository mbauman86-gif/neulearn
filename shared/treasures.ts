/**
 * Island treasures. Earned from real history only: effort (finished activities),
 * mastery (skills that pass the existing gates) and challenges (played, win or not).
 * Nothing here depends on speed, and a treasure is never taken away because every
 * count below only ever goes up.
 *
 * Append new items at the END of a group: the order decides who earns what.
 */
export type TreasureKind = "decoration" | "place" | "character" | "badge";
export type TreasureSource = "effort" | "mastery" | "challenge_win" | "challenge_try";

export type Treasure = {
  id: string;
  name: string;
  kind: TreasureKind;
  source: TreasureSource;
};

export const TREASURES: readonly Treasure[] = [
  { id: "kite", name: "Kite", kind: "decoration", source: "effort" },
  { id: "swing", name: "Swing", kind: "decoration", source: "effort" },
  { id: "bridge", name: "Bridge", kind: "place", source: "effort" },
  { id: "fountain", name: "Fountain", kind: "decoration", source: "effort" },
  { id: "rainbow", name: "Rainbow", kind: "decoration", source: "effort" },
  { id: "windmill", name: "Windmill", kind: "place", source: "effort" },
  { id: "lantern", name: "Lantern", kind: "decoration", source: "effort" },
  { id: "boat", name: "Boat", kind: "place", source: "effort" },
  { id: "birdhouse", name: "Birdhouse", kind: "decoration", source: "effort" },
  { id: "treehouse", name: "Treehouse", kind: "place", source: "effort" },
  { id: "bunny", name: "Bunny", kind: "character", source: "mastery" },
  { id: "turtle", name: "Turtle", kind: "character", source: "mastery" },
  { id: "owl", name: "Owl", kind: "character", source: "mastery" },
  { id: "duck", name: "Duck", kind: "character", source: "mastery" },
  { id: "trophy", name: "Trophy", kind: "badge", source: "challenge_win" },
  { id: "star-crown", name: "Star crown", kind: "badge", source: "challenge_win" },
  { id: "pinwheel", name: "Pinwheel", kind: "badge", source: "challenge_try" },
  { id: "ribbon", name: "Ribbon", kind: "badge", source: "challenge_try" },
];

export type TreasureCounts = Record<TreasureSource, number>;
export type EarnedTreasure = Treasure & {
  /** Extra times this treasure was earned after its group was full. */
  sparkles: number;
};
/** One treasure event, for the chest reveal. */
export type NewTreasure = Treasure & { isSparkle: boolean };

const groupOf = (source: TreasureSource) => TREASURES.filter((t) => t.source === source);

/** Everything these counts have earned, in catalog order. */
export function earnedTreasures(counts: TreasureCounts): EarnedTreasure[] {
  return TREASURES.flatMap((treasure) => {
    const group = groupOf(treasure.source);
    const position = group.indexOf(treasure);
    const count = counts[treasure.source];
    if (count <= position) return [];
    return [{ ...treasure, sparkles: Math.floor((count - 1 - position) / group.length) }];
  });
}

/** What was gained between two sets of counts. */
export function newTreasures(before: TreasureCounts, after: TreasureCounts): NewTreasure[] {
  const sources: TreasureSource[] = ["effort", "mastery", "challenge_win", "challenge_try"];
  return sources.flatMap((source) => {
    const group = groupOf(source);
    const gained: NewTreasure[] = [];
    for (let n = before[source]; n < after[source]; n++) {
      gained.push({ ...group[n % group.length], isSparkle: n >= group.length });
    }
    return gained;
  });
}

/** The treasure the next finished activity brings. */
export function nextEffortTreasure(counts: TreasureCounts): NewTreasure {
  return newTreasures(counts, { ...counts, effort: counts.effort + 1 })[0];
}
