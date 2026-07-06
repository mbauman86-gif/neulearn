/**
 * Centralized narrated copy for the Cub-tier (Tier 0) child path — Slice 1, "The
 * Elijah Path" (BUILD-PLAN.md). Kept as a plain, dependency-free module (no JSX,
 * no DOM) on purpose: tests/setup/e2eGlobalSetup.ts imports these exact same
 * strings to pre-seed the audio cache by content hash, so the narrated text and
 * its cache entry can never drift apart.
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

export function todayGreeting(hour: number, childName: string): string {
  return `${greetingForTimeOfDay(hour)}, ${childName}.`;
}

export const TAP_YOUR_PICTURE = "Tap your picture!";

export function tapYourNumbersPrompt(name: string): string {
  return `Hi ${name}, tap your secret numbers`;
}

export const WRONG_PIN_PROMPT = "Oops, wrong numbers. Let's try again.";
