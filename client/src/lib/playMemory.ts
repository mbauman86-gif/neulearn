/**
 * Small things this device remembers between kid screens: which celebration played last,
 * where the child just came home from, and how the island looked last time. All of it is
 * decoration. When storage is blocked the island is still right, it just does not animate.
 */
import type { PlaceSubject, TreeStage } from "@shared/places";

function read<T>(store: () => Storage, key: string): T | null {
  try {
    const raw = store().getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(store: () => Storage, key: string, value: unknown): void {
  try {
    store().setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked or full.
  }
}

const local = () => window.localStorage;
const session = () => window.sessionStorage;

export const CELEBRATIONS = ["petals", "butterflies", "lanterns", "dance"] as const;
export type CelebrationKind = (typeof CELEBRATIONS)[number];

/** One of four, never the same twice in a row. */
export function nextCelebration(): CelebrationKind {
  const last = read<CelebrationKind>(local, "neulearn.lastCelebration");
  const choices = CELEBRATIONS.filter((kind) => kind !== last);
  const kind = choices[Math.floor(Math.random() * choices.length)];
  write(local, "neulearn.lastCelebration", kind);
  return kind;
}

/** Set when a lesson finishes, read once when the island opens. */
export function rememberHomecoming(subject: string): void {
  write(session, "neulearn.homecoming", subject);
}

export function takeHomecoming(): string | null {
  const subject = read<string>(session, "neulearn.homecoming");
  try {
    window.sessionStorage.removeItem("neulearn.homecoming");
  } catch {
    // Storage blocked.
  }
  return subject;
}

export type GrowthSnapshot = Partial<Record<PlaceSubject, { flowers: number; trees: Record<string, TreeStage> }>>;

const growthKey = (childId: string) => `neulearn.growth.${childId}`;
export const readGrowth = (childId: string) => read<GrowthSnapshot>(local, growthKey(childId));
export const saveGrowth = (childId: string, growth: GrowthSnapshot) => write(local, growthKey(childId), growth);

/** The stuck lesson a parent already said "Got it" to, on this browser. */
const nudgeKey = (childId: string) => `neulearn.stuckNudgeSeen.${childId}`;
export const readSeenNudge = (childId: string) => read<string>(local, nudgeKey(childId));
export const saveSeenNudge = (childId: string, lessonId: string) => write(local, nudgeKey(childId), lessonId);
