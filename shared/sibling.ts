import { z } from "zod";
import type { CompetitionLevel, MotivationStyle } from "./play";

/**
 * Sibling challenges: friendly challenges between two children of the SAME family.
 * Pure rules shared by the server and the screens.
 */

export const SIBLING_KINDS = ["race", "team"] as const;
export type SiblingKind = (typeof SIBLING_KINDS)[number];

/** Preset picture cheers. The only thing one child can send another. */
export const CHEERS = [
  { id: "star", label: "Star", spoken: "a star" },
  { id: "heart", label: "Heart", spoken: "a heart" },
  { id: "high-five", label: "High five", spoken: "a high five" },
  { id: "thumbs-up", label: "Thumbs up", spoken: "a thumbs up" },
] as const;
export type CheerId = (typeof CHEERS)[number]["id"];
export const cheerSchema = z.enum(["star", "heart", "high-five", "thumbs-up"]);

export const TEAM_GOAL = 4;
/** A race nobody finishes in this many days closes as not finished. */
export const RACE_DAYS = 7;

export type RaceOutcome = "won" | "tie" | "other-ahead";

/** How far above (or below) their own best a child scored. */
export function improvement(score: number, ownBest: number): number {
  return score - ownBest;
}

/** Compare two children, each against their own best. */
export function raceOutcomeFor(
  me: { score: number; best: number },
  other: { score: number; best: number },
): RaceOutcome {
  const mine = improvement(me.score, me.best);
  const theirs = improvement(other.score, other.best);
  if (mine > theirs) return "won";
  if (mine === theirs) return "tie";
  return "other-ahead";
}

/**
 * How the sibling challenge button looks for this child, or hidden.
 * Off (or no finished activity yet) hides it. Lots makes it big and glowing. A little
 * glows only for a child whose motivation read is challenge. Calm children see it quiet.
 */
export function siblingButtonLook(
  level: CompetitionLevel,
  style: MotivationStyle | null,
  ready: boolean,
): "hidden" | "quiet" | "normal" | "glowing" | "big-glowing" {
  if (level === "off" || !ready) return "hidden";
  if (level === "high") return "big-glowing";
  if (style === "challenge") return "glowing";
  if (style === "calm") return "quiet";
  return "normal";
}

/** Order a pair so the same two children always make the same row. */
export function orderPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}
