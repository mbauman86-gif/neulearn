import { z } from "zod";

/**
 * Challenge, competition and motivation settings shared by the server and the kid and
 * parent screens. Pure module (zod only).
 */
export const COMPETITION_LEVELS = ["off", "low", "high"] as const;
export type CompetitionLevel = (typeof COMPETITION_LEVELS)[number];

export const MOTIVATION_STYLES = ["challenge", "rewards", "calm"] as const;
export type MotivationStyle = (typeof MOTIVATION_STYLES)[number];

export const CHALLENGE_LENGTH = 5;

/** Moments a kid screen may report. Everything else is recorded by the server itself. */
export const motivationEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("CHALLENGE_OFFERED") }).strict(),
  z.object({ type: z.literal("CHALLENGE_DECLINED") }).strict(),
  z.object({ type: z.literal("CHEST_OPENED") }).strict(),
  z.object({
    type: z.literal("INVITATION_SHOWN"),
    subject: z.enum(["MATH", "READING", "CHARACTER", "SCIENCE"]),
  }).strict(),
]);
export type MotivationEvent = z.infer<typeof motivationEventSchema>;

/** Signal types only the world and play routes may write. */
export const PLAY_SIGNAL_TYPES = [
  "CHALLENGE_OFFERED",
  "CHALLENGE_DECLINED",
  "CHALLENGE_ACCEPTED",
  "CHALLENGE_REPLAYED",
  "CHALLENGE_ROUND",
  "CHEST_OPENED",
  "TREASURE_PLACED",
  "INVITATION_SHOWN",
] as const;
export type PlaySignalType = (typeof PLAY_SIGNAL_TYPES)[number];

export type PlayEffects = {
  /** How the challenge flag looks on home. */
  flag: "hidden" | "quiet" | "normal" | "glowing" | "big-glowing";
  /** When Ari may bring up a challenge, and how often in one day. */
  offerMoments: Array<"home" | "after_activity">;
  offersPerDay: number;
  treasureReveal: "soft" | "normal" | "big";
  peekNextTreasure: boolean;
};

/**
 * What the parent's competition setting and the motivation read change for the child.
 * The parent's setting always wins: Off hides every challenge control, and Lots keeps
 * the big flag and the offers whatever the read says.
 */
export function playEffects(
  level: CompetitionLevel,
  style: MotivationStyle | null,
  challengeReady: boolean,
): PlayEffects {
  const treasure = {
    treasureReveal: style === "rewards" ? "big" : style === "calm" ? "soft" : "normal",
    peekNextTreasure: style === "rewards",
  } as const;

  if (level === "off" || !challengeReady) {
    return { flag: "hidden", offerMoments: [], offersPerDay: 0, ...treasure };
  }
  if (level === "high") {
    return {
      flag: "big-glowing",
      offerMoments: style === "challenge" ? ["after_activity", "home"] : ["after_activity"],
      offersPerDay: 3,
      ...treasure,
    };
  }
  if (style === "challenge") {
    return { flag: "glowing", offerMoments: ["home"], offersPerDay: 1, ...treasure };
  }
  return { flag: style === "calm" ? "quiet" : "normal", offerMoments: [], offersPerDay: 0, ...treasure };
}
