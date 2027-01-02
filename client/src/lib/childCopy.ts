/**
 * Centralized narrated copy for the Cub-tier (Tier 0) child path — Slice 1, "The
 * Elijah Path" (BUILD-PLAN.md). Kept as a plain, dependency-free module (no JSX,
 * no DOM) on purpose: tests/setup/e2eGlobalSetup.ts imports these exact same
 * strings to pre-seed the audio cache by content hash, so the narrated text and
 * its cache entry can never drift apart. scripts/prewarm.ts reads COMMON_CHILD_LINES
 * from here for the same reason.
 *
 * Ari never says wrong, failed or behind, praises effort and trying again (not being
 * smart or fast), and carries no faith wording, so every line suits every mode.
 *
 * No dashes in any of these strings — see brand-voice-guard.
 */

export const GREETINGS = [
  "Up early",
  "Good morning",
  "Good afternoon",
  "Good evening",
  "Hi there",
] as const;

export function greetingForTimeOfDay(hour: number): string {
  if (hour < 5) return GREETINGS[0];
  if (hour < 12) return GREETINGS[1];
  if (hour < 17) return GREETINGS[2];
  if (hour < 21) return GREETINGS[3];
  return GREETINGS[4];
}

export function todayGreeting(hour: number, childName: string, olderKid = false): string {
  const hi = `${greetingForTimeOfDay(hour)}, ${childName}.`;
  // Round 8: grade 5 and up get a slightly more mature greeting, same island.
  return olderKid ? `${hi} Where do you want to start?` : hi;
}

export const TAP_YOUR_PICTURE = "Tap your picture!";

export function tapYourNumbersPrompt(name: string): string {
  return `Hi ${name}, tap your secret numbers`;
}

export const WRONG_PIN_PROMPT = "Hmm, those were different numbers. Let's try again.";

export const EMPTY_ROSTER_MESSAGE = "Ask a grown up to open their account on this tablet first.";

export const LESSON_START_FAILED_MESSAGE = "Oops. Let's try that again in a moment.";

export function todayChoicesAnnouncement(count: number): string {
  if (count === 0) return "You're all caught up for today.";
  if (count === 1) return "You have one thing to explore today.";
  return `You have ${count} things to explore today.`;
}

// ---- Ari's Island (home) ----

export const HOME_HOW_TO = "Tap a picture to go there.";
export const HOME_ALL_DONE = "You did everything we picked for today. You can rest or keep exploring.";
export const HOME_HELP = [
  "This is your island.",
  "Tap a round picture to play. Tap the little speaker to hear what it is.",
  "Tap a picture with a play button to start something new.",
  "Your treasures are in the chest.",
] as const;
export const HOME_HELP_CHALLENGE = "The flag is a game to beat your best.";
export const HOME_LOAD_FAILED = "Let's try again. Tap the big button.";
export const RESTING = "Time to rest. Tap me when you want to play again.";
export const SWITCH_CHILD_HINT = "Tap the door to let someone else play.";
export const WELCOME_BACK = "Hi again! I had a nice rest.";
export const EFFECTS_ON = "Sounds are on.";
export const EFFECTS_OFF = "Sounds are quiet.";

export const signLine = (title: string, isStretch: boolean) => (isStretch ? `${title}. A bonus one!` : `${title}.`);
/** Round 8: an inviting open starter sign replaces the closed-looking gate. */
export const startLine = (placeName: string, finishedToday = false) =>
  finishedToday ? `Find something new in ${placeName}.` : `Let's start in ${placeName}.`;
export const invitationLine = (placeName: string) => `${placeName} has something new. Want to peek?`;
export const homecomingLine = (placeName: string, treeGrew: boolean) =>
  treeGrew ? `Look! ${placeName} is growing, and so are you.` : `Look! ${placeName} has a new flower.`;
export const QUIET_HILL_NAME = "Quiet Hill";

// ---- Lesson ----

export const OPENING_LESSON = "Here we go!";
export const LESSON_LOAD_FAILED = "I can't find that one right now. Let's go back to the island.";
export const YOUR_TURN = "Your turn!";
export const SHOW_WHAT_YOU_KNOW = "Now show me what you know. No rush.";
export const TAP_AGAIN_TO_PICK = "Tap it again to pick it.";
export const COUNT_WITH_ME = "Tap them to count.";
export const LETS_DO_IT_TOGETHER = "Let's do this one together. Tap the glowing one.";
export const GOOD_TRY = ["Good try.", "Nice trying.", "Good thinking."] as const;
export const RIGHT_ANSWER = ["Yes, you got it!", "That's it!", "You figured it out!", "Yes! Nice work."] as const;
export const DID_IT_TOGETHER = "We did it together!";
export const RIGHT_AFTER_RETRY = "You kept trying, and you got it!";

export const INTERVENTIONS = {
  continue: "Looking good. Keep going at your pace.",
  encourage: "You are close. Let's try one more time.",
  simplify: "Let's try a smaller one.",
  branch_to_prereq: "Let's try a different way. First, something a little easier.",
  swap_modality: "Let's try this a new way.",
  model_with_ari: "I'll show you. Watch me do one, then it's your turn.",
  take_a_break: "Let's take a breath. You can stretch or play outside, and come back when you like.",
} as const;

// ---- Celebrations and treasures ----

export const CELEBRATE_RETRY = "You did it! You kept trying.";
export const CELEBRATE_NEW_PLACE = "You did it! You explored somewhere new.";
export const celebrateEffort = (skill: string) => `You did it! You worked hard on ${skill}.`;
export const treasureLine = (name: string, isSparkle: boolean) =>
  isSparkle ? `Your ${name.toLowerCase()} got a new sparkle!` : `You found a treasure! ${aOrAn(name)}!`;
export const CHEST_OPEN = "My treasures! Tap one to put it on your island.";
export const CHEST_EMPTY = "Your treasures will live here. Finish something to find your first one.";
export const treasureOnIsland = (name: string) => `${name}! It is on your island now.`;
export const treasureInChest = (name: string) => `${name}! Back in the chest.`;
export const treasurePeek = (name: string) => `Next treasure: ${aOrAn(name)}.`;
export const TREASURE_NOT_YET = "This one is still a surprise.";

// ---- Beat your best ----

export const CHALLENGE_ASK = "Want to play a star game? See if you can beat your best.";
export const CHALLENGE_FIRST_ASK = "Want to play a star game? See how many stars you can fill.";
export const CHALLENGE_NOT_NOW = "Okay! Maybe another time.";
export const CHALLENGE_FAILED = "The star game is resting. Let's try it later.";
export const CHALLENGE_STAR = "You filled a star!";
export const CHALLENGE_NEXT = "Good try. Here is the next one.";
export const CHALLENGE_BEAT = "You beat your best!";
export const CHALLENGE_PERFECT = "You filled every star again!";
export const CHALLENGE_PLAYED = "Great try! You earned this for playing.";

function aOrAn(name: string): string {
  const lower = name.toLowerCase();
  return `${/^[aeiou]/.test(lower) ? "An" : "A"} ${lower}`;
}

/** Lines every child hears often and that carry no name, for scripts/prewarm.ts. */
export const COMMON_CHILD_LINES: readonly string[] = [
  TAP_YOUR_PICTURE, WRONG_PIN_PROMPT, EMPTY_ROSTER_MESSAGE, LESSON_START_FAILED_MESSAGE,
  ...[0, 1, 2, 3, 4, 5, 6].map(todayChoicesAnnouncement),
  HOME_HOW_TO, HOME_ALL_DONE, ...HOME_HELP, HOME_HELP_CHALLENGE, HOME_LOAD_FAILED,
  RESTING, SWITCH_CHILD_HINT, WELCOME_BACK, EFFECTS_ON, EFFECTS_OFF, OPENING_LESSON, LESSON_LOAD_FAILED,
  YOUR_TURN, SHOW_WHAT_YOU_KNOW, TAP_AGAIN_TO_PICK, COUNT_WITH_ME, LETS_DO_IT_TOGETHER,
  ...GOOD_TRY, ...RIGHT_ANSWER, DID_IT_TOGETHER, RIGHT_AFTER_RETRY, ...Object.values(INTERVENTIONS),
  CELEBRATE_RETRY, CELEBRATE_NEW_PLACE, CHEST_OPEN, CHEST_EMPTY, TREASURE_NOT_YET,
  CHALLENGE_ASK, CHALLENGE_FIRST_ASK, CHALLENGE_NOT_NOW, CHALLENGE_FAILED, CHALLENGE_STAR,
  CHALLENGE_NEXT, CHALLENGE_BEAT, CHALLENGE_PERFECT, CHALLENGE_PLAYED,
];
