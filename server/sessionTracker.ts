/**
 * Kid sessions (NL-11 step 2, KR5).
 *
 * A session is a stretch of play by the child. Play means the child starts a lesson
 * or activity, answers a question, or starts or finishes a challenge or sibling race.
 *
 * Gap rule: if the child plays again within 30 minutes of their last recorded play,
 * it continues the same session. If more than 30 minutes have passed, a new session
 * starts. So a morning and an afternoon on the same day count as two sessions, and a
 * long lesson with short breaks counts as one.
 *
 * Play while a parent is viewing as the child (parent session) is never recorded.
 *
 * Weeks run Monday to Sunday in America/New_York.
 */
import { sql } from "drizzle-orm";
import { db } from "./db";
import { childSessions } from "@shared/schema";

export const SESSION_GAP_MINUTES = 30;
export const SESSION_TIME_ZONE = "America/New_York";

/** Record one moment of play by the child. Never throws to the caller. */
export async function recordKidActivity(childId: string, actor: "child" | "parent", at: Date = new Date()): Promise<void> {
  if (actor !== "child" || !childId) return;
  try {
    await db.transaction(async (tx) => {
      // Serialize per child so two quick taps cannot open two sessions.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${childId}))`);
      const latest = await tx.execute(
        sql`select id, last_activity_at from child_sessions where child_id = ${childId} order by last_activity_at desc limit 1`,
      );
      const row = (latest as unknown as { rows: Array<{ id: string; last_activity_at: string | Date }> }).rows?.[0];
      if (row) {
        const last = new Date(row.last_activity_at).getTime();
        const gap = at.getTime() - last;
        // A play stamped earlier than the last one (clock skew) never opens a new session.
        if (gap < 0 || gap <= SESSION_GAP_MINUTES * 60_000) {
          if (gap >= 0) {
            await tx.execute(
              sql`update child_sessions set last_activity_at = ${at}, activity_count = activity_count + 1 where id = ${row.id}`,
            );
          }
          return;
        }
      }
      await tx.insert(childSessions).values({ childId, startedAt: at, lastActivityAt: at, activityCount: 1 });
    });
  } catch (err) {
    console.error("[sessions] could not record kid session:", err instanceof Error ? err.message : err);
  }
}

export const actorOfRequest = (req: { session?: { userId?: string } }): "child" | "parent" =>
  req.session?.userId ? "parent" : "child";

/** Local date parts in the session time zone. */
function localParts(d: Date): { y: number; m: number; day: number; weekday: number } {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: SESSION_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  });
  const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
  return { y: Number(parts.year), m: Number(parts.month), day: Number(parts.day), weekday };
}

/** Day number (days since epoch) of the local calendar date. */
function localDayNumber(d: Date): number {
  const p = localParts(d);
  return Math.floor(Date.UTC(p.y, p.m - 1, p.day) / 86_400_000);
}

/** Monday of the local week containing d, as a day number. */
function weekStartDay(d: Date): number {
  const p = localParts(d);
  const sinceMonday = (p.weekday + 6) % 7;
  return localDayNumber(d) - sinceMonday;
}

function dayLabel(dayNumber: number): string {
  return new Date(dayNumber * 86_400_000).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
}

export interface SessionWeek {
  weekStart: string;
  label: string;
  sessions: number;
  current: boolean;
}

export interface ChildSessionSummary {
  childId: string;
  sessionsThisWeek: number;
  weeks: SessionWeek[];
  gapMinutes: number;
}

/** Sessions per week for the current week and the 3 weeks before it, oldest first. */
export async function sessionSummary(childId: string, now: Date = new Date()): Promise<ChildSessionSummary> {
  const thisWeek = weekStartDay(now);
  const starts = [thisWeek - 21, thisWeek - 14, thisWeek - 7, thisWeek];
  const since = new Date((starts[0] - 1) * 86_400_000);
  const rows = await db
    .select({ startedAt: childSessions.startedAt })
    .from(childSessions)
    .where(sql`${childSessions.childId} = ${childId} and ${childSessions.startedAt} >= ${since}`);
  const counts = new Map<number, number>(starts.map((s) => [s, 0]));
  for (const r of rows) {
    const ws = weekStartDay(new Date(r.startedAt));
    if (counts.has(ws)) counts.set(ws, (counts.get(ws) ?? 0) + 1);
  }
  const weeks = starts.map((s) => ({
    weekStart: new Date(s * 86_400_000).toISOString().slice(0, 10),
    label: s === thisWeek ? "This week" : `Week of ${dayLabel(s)}`,
    sessions: counts.get(s) ?? 0,
    current: s === thisWeek,
  }));
  return { childId, sessionsThisWeek: counts.get(thisWeek) ?? 0, weeks, gapMinutes: SESSION_GAP_MINUTES };
}
