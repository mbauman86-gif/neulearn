import { and, eq, gte, inArray, or, sql } from "drizzle-orm";
import { db } from "./db";
import { storage } from "./storage";
import { PlayError, playEngine, scoreRound, type Actor } from "./playEngine";
import { shareInFlight } from "./core/inFlight";
import {
  children,
  lessonAttempts,
  lessonInstances,
  siblingChallenges,
  siblingPairs,
  type SiblingChallenge,
  type SiblingChallengeData,
  type SiblingPair,
  type SiblingSide,
} from "@shared/schema";
import {
  CHEERS,
  RACE_DAYS,
  TEAM_GOAL,
  orderPair,
  raceOutcomeFor,
  siblingButtonLook,
  type CheerId,
  type SiblingKind,
} from "@shared/sibling";
import type { CompetitionLevel, MotivationStyle } from "@shared/play";
import { newTreasures, type NewTreasure, type TreasureCounts } from "@shared/treasures";

// ============================================
// SIBLING CHALLENGES (same family only)
// ============================================
// A parent turns on each sibling pair. Each child plays their own level, and a race
// compares each child with their own best, so different ages have a real chance.
// Children in different families can never be paired until legal review.
// Nothing here touches mastery.

const DAY = 86_400_000;

type Kid = { id: string; name: string; parentId: string };

async function kid(childId: string): Promise<Kid> {
  const c = await storage.getChildById(childId);
  if (!c) throw new PlayError(404, "Child not found");
  return { id: c.id, name: c.name, parentId: c.parentId };
}

async function settingsOf(childId: string): Promise<{ level: CompetitionLevel; style: MotivationStyle | null }> {
  const s = await storage.getChildAdaptationState(childId);
  return {
    level: (s?.competitionLevel ?? "low") as CompetitionLevel,
    style: (s?.motivationStyle ?? null) as MotivationStyle | null,
  };
}

/** Finished activities with real effort answered by the child, finished after a moment. */
async function effortSince(childId: string, since: Date, until?: Date | null): Promise<number> {
  const answered = sql`(
    select count(distinct a.question_id) from ${lessonAttempts} a
    where a.lesson_instance_id = ${lessonInstances.id}
      and coalesce(a.misconception_tag, '') <> 'skipped_for_parent'
      and coalesce(a.answered_by, 'child') = 'child'
  )`;
  const answerable = sql`(
    select count(*) from json_array_elements(${lessonInstances.assessment} -> 'questions') q
    where q ->> 'type' <> 'text' or json_typeof(q -> 'options') = 'array'
  )`;
  const rows = await db
    .select({ id: lessonInstances.id })
    .from(lessonInstances)
    .where(and(
      eq(lessonInstances.childId, childId),
      eq(lessonInstances.status, "COMPLETED"),
      gte(lessonInstances.completedAt, since),
      ...(until ? [sql`${lessonInstances.completedAt} <= ${until}`] : []),
      sql`${answered} >= least(2, greatest(1, ${answerable}))`,
    ));
  return rows.length;
}

async function pairsFor(childId: string): Promise<SiblingPair[]> {
  return db.select().from(siblingPairs).where(or(eq(siblingPairs.childAId, childId), eq(siblingPairs.childBId, childId)));
}

const otherOf = (pair: SiblingPair, childId: string) => (pair.childAId === childId ? pair.childBId : pair.childAId);

/** Same family, pair turned on by the parent, and neither child's competition is Off. */
async function pairOpen(pair: SiblingPair): Promise<boolean> {
  if (!pair.enabled) return false;
  const [a, b] = await Promise.all([storage.getChildById(pair.childAId), storage.getChildById(pair.childBId)]);
  if (!a || !b || a.parentId !== b.parentId || a.parentId !== pair.parentId) return false;
  const [sa, sb] = await Promise.all([settingsOf(a.id), settingsOf(b.id)]);
  return sa.level !== "off" && sb.level !== "off";
}

/**
 * May these two children play a sibling challenge? Never across families, never unless
 * their parent turned the pair on, never if either child's competition is Off.
 */
export async function canSiblingChallenge(childId: string, siblingId: string): Promise<boolean> {
  if (childId === siblingId) return false;
  const [a, b] = orderPair(childId, siblingId);
  const [pair] = await db.select().from(siblingPairs).where(and(eq(siblingPairs.childAId, a), eq(siblingPairs.childBId, b)));
  return !!pair && pairOpen(pair);
}

async function challengesOf(pairIds: string[]): Promise<SiblingChallenge[]> {
  if (pairIds.length === 0) return [];
  return db.select().from(siblingChallenges).where(inArray(siblingChallenges.pairId, pairIds)).orderBy(siblingChallenges.createdAt);
}

const dataOf = (c: SiblingChallenge) => (c.data ?? {}) as SiblingChallengeData;

/** Close old races nobody finished. */
async function expireOld(list: SiblingChallenge[]): Promise<void> {
  const cutoff = Date.now() - RACE_DAYS * DAY;
  for (const c of list) {
    if (c.status === "OPEN" && c.kind === "race" && +new Date(c.createdAt) < cutoff) {
      await db.update(siblingChallenges).set({ status: "EXPIRED", finishedAt: new Date() })
        .where(and(eq(siblingChallenges.id, c.id), eq(siblingChallenges.status, "OPEN")));
      c.status = "EXPIRED";
    }
  }
}

/** Team progress, counted from real finished activities. Finishes the team when the goal is met. */
async function teamProgress(c: SiblingChallenge, pair: SiblingPair): Promise<{ counts: Record<string, number>; total: number }> {
  const saved = (dataOf(c) as SiblingChallengeData & { teamCounts?: Record<string, number> }).teamCounts;
  if (c.status === "FINISHED" && saved) return { counts: saved, total: Object.values(saved).reduce((x, y) => x + y, 0) };
  const [a, b] = await Promise.all([
    effortSince(pair.childAId, c.createdAt),
    effortSince(pair.childBId, c.createdAt),
  ]);
  const counts: Record<string, number> = { [pair.childAId]: a, [pair.childBId]: b };
  const total = a + b;
  if (c.status === "OPEN" && total >= TEAM_GOAL) {
    const contributors = Object.keys(counts).filter((id) => counts[id] > 0);
    const data = { ...dataOf(c), outcome: "team", contributors, teamCounts: counts };
    const [saved] = await db.update(siblingChallenges).set({ status: "FINISHED", finishedAt: new Date(), data })
      .where(and(eq(siblingChallenges.id, c.id), eq(siblingChallenges.status, "OPEN"))).returning();
    if (saved) Object.assign(c, saved);
    else Object.assign(c, (await db.select().from(siblingChallenges).where(eq(siblingChallenges.id, c.id)))[0]);
  }
  return { counts, total };
}

/** Did this child take part with their own play (not a parent viewing)? */
function tookPart(c: SiblingChallenge, childId: string): boolean {
  if (c.status !== "FINISHED") return false;
  const d = dataOf(c);
  if (c.kind === "team") return (d.contributors ?? []).includes(childId);
  const side = d.sides?.[childId];
  return !!side?.finishedAt && side.actor === "child";
}

function wonExtra(c: SiblingChallenge, childId: string): boolean {
  return c.status === "FINISHED" && c.kind === "race" && dataOf(c).outcome === childId && tookPart(c, childId);
}

/** Sibling challenge treasures for one child: taking part earns a try treasure, a race win a small extra. */
export async function siblingTreasureCounts(childId: string): Promise<{ try: number; win: number }> {
  const pairs = await pairsFor(childId);
  const list = await challengesOf(pairs.map((p) => p.id));
  for (const c of list) {
    if (c.kind === "team" && c.status === "OPEN") await teamProgress(c, pairs.find((p) => p.id === c.pairId)!);
  }
  return {
    try: list.filter((c) => tookPart(c, childId)).length,
    win: list.filter((c) => wonExtra(c, childId)).length,
  };
}

/** A child's own best before a moment: finished beat-your-best rounds and earlier sibling races they played. */
async function ownBest(childId: string, before: Date, excludeId?: string): Promise<number> {
  const rounds = (await storage.getLearningSignalsByType(childId, "CHALLENGE_ROUND"))
    .map((s) => s.data as unknown as { status: string; startedBy: string; score?: number })
    .filter((r) => r.status === "FINISHED" && r.startedBy === "child")
    .map((r) => r.score ?? 0);
  const pairs = await pairsFor(childId);
  const races = (await challengesOf(pairs.map((p) => p.id)))
    .filter((c) => c.kind === "race" && c.id !== excludeId && +new Date(c.createdAt) < +before)
    .map((c) => dataOf(c).sides?.[childId])
    .filter((s): s is SiblingSide => !!s?.finishedAt && s.actor === "child")
    .map((s) => s.score ?? 0);
  return Math.max(0, ...rounds, ...races);
}

export type SiblingHomeView = {
  available: boolean;
  look: ReturnType<typeof siblingButtonLook>;
  siblings: Array<{ id: string; name: string }>;
  /** What is waiting for this child, if anything. */
  current: null | {
    id: string;
    kind: SiblingKind;
    siblingName: string;
    /** invite: sibling started and I have not played. my-turn: I can play. waiting: I played, sibling has not. result: done. */
    state: "invite" | "my-turn" | "waiting" | "result" | "team";
    startedBySibling: boolean;
  };
};

export type SiblingResultView = {
  id: string;
  kind: SiblingKind;
  status: string;
  siblingName: string;
  me: { name: string; played: boolean; score: number | null; best: number | null; improvement: number | null; byParent: boolean };
  sibling: { name: string; played: boolean; score: number | null; best: number | null; improvement: number | null; byParent: boolean };
  /** From this child's side. */
  outcome: "won" | "tie" | "other-ahead" | "team-done" | "pending" | "not-finished" | "parent-played";
  team: null | { goal: number; total: number; mine: number; theirs: number };
  treasures: NewTreasure[];
  cheersFromSibling: CheerId[];
  myCheer: CheerId | null;
  canCheer: boolean;
};

class SiblingEngine {
  // ---- Parent ----

  private async ownChildren(parentId: string) {
    return (await storage.getChildrenByParentId(parentId)).filter((c) => !c.deletedAt);
  }

  async parentView(parentId: string) {
    const kids = await this.ownChildren(parentId);
    const pairs = await db.select().from(siblingPairs).where(eq(siblingPairs.parentId, parentId));
    const list = await challengesOf(pairs.map((p) => p.id));
    await expireOld(list);
    const names = new Map(kids.map((k) => [k.id, k.name]));
    const out = [];
    for (let i = 0; i < kids.length; i++) {
      for (let j = i + 1; j < kids.length; j++) {
        const [a, b] = orderPair(kids[i].id, kids[j].id);
        const pair = pairs.find((p) => p.childAId === a && p.childBId === b);
        const [sa, sb] = await Promise.all([settingsOf(a), settingsOf(b)]);
        const history = [];
        for (const c of list.filter((c) => pair && c.pairId === pair.id).reverse()) {
          history.push(await this.historyLine(c, pair!, names));
        }
        out.push({
          childA: { id: a, name: names.get(a)!, competition: sa.level },
          childB: { id: b, name: names.get(b)!, competition: sb.level },
          enabled: pair?.enabled ?? false,
          history,
        });
      }
    }
    return { pairs: out, childCount: kids.length };
  }

  private async historyLine(c: SiblingChallenge, pair: SiblingPair, names: Map<string, string>) {
    const d = dataOf(c);
    const ids = [pair.childAId, pair.childBId];
    let team: null | { goal: number; total: number; counts: Record<string, number> } = null;
    if (c.kind === "team") {
      const p = await teamProgress(c, pair);
      team = { goal: TEAM_GOAL, total: Math.min(p.total, TEAM_GOAL), counts: p.counts };
    }
    const sides = ids.map((id) => {
      const s = d.sides?.[id];
      return {
        childId: id,
        name: names.get(id) ?? "",
        played: c.kind === "team" ? (team!.counts[id] ?? 0) > 0 : !!s?.finishedAt,
        score: s?.score ?? null,
        best: s?.finishedAt ? s.best : null,
        byParent: s?.actor === "parent",
        cheer: s?.cheer ?? null,
        activities: c.kind === "team" ? team!.counts[id] ?? 0 : null,
      };
    });
    let result: string;
    const [x, y] = sides;
    if (c.status === "EXPIRED") result = "Not finished within 7 days.";
    else if (c.kind === "team") {
      result = c.status === "FINISHED"
        ? `Team goal reached: ${team!.total} of ${TEAM_GOAL} activities.`
        : `Team goal in progress: ${team!.total} of ${TEAM_GOAL} activities.`;
    } else if (c.status !== "FINISHED") {
      const played = sides.filter((s) => s.played).map((s) => s.name);
      result = played.length === 0 ? "Nobody has played yet." : `${played[0]} played. Waiting for ${sides.find((s) => !s.played)!.name}.`;
    } else if (d.outcome === "parent-played") {
      result = "Played while a parent was viewing, so no winner was picked.";
    } else if (d.outcome === "tie") {
      result = `Tie: both improved by the same amount.`;
    } else {
      const w = sides.find((s) => s.childId === d.outcome)!;
      const l = sides.find((s) => s.childId !== d.outcome)!;
      result = `${w.name} improved more compared with their own best (${fmt(w.score! - w.best!)} against ${fmt(l.score! - l.best!)}).`;
    }
    void x; void y;
    return {
      id: c.id,
      kind: c.kind as SiblingKind,
      status: c.status,
      createdAt: c.createdAt,
      finishedAt: c.finishedAt,
      startedBy: names.get(c.startedByChildId) ?? "",
      startedByParent: c.startedBy === "parent",
      sides,
      team,
      result,
    };
  }

  async setPair(parentId: string, childA: string, childB: string, enabled: boolean) {
    if (childA === childB) throw new PlayError(400, "Pick two different children");
    const [a, b] = await Promise.all([storage.getChildById(childA), storage.getChildById(childB)]);
    if (!a || !b || a.parentId !== parentId || b.parentId !== parentId) {
      throw new PlayError(403, "Sibling challenges are only between children in your own family");
    }
    const [ca, cb] = orderPair(a.id, b.id);
    await db.insert(siblingPairs).values({ parentId, childAId: ca, childBId: cb, enabled })
      .onConflictDoUpdate({ target: [siblingPairs.childAId, siblingPairs.childBId], set: { enabled, updatedAt: new Date() } });
    return this.parentView(parentId);
  }

  // ---- Child ----

  private async openPairsFor(childId: string): Promise<Array<{ pair: SiblingPair; sibling: Kid }>> {
    const out = [];
    for (const pair of await pairsFor(childId)) {
      if (!(await pairOpen(pair))) continue;
      out.push({ pair, sibling: await kid(otherOf(pair, childId)) });
    }
    return out;
  }

  private async refreshTeams(pairs: SiblingPair[]) {
    const list = await challengesOf(pairs.map((p) => p.id));
    await expireOld(list);
    for (const c of list) {
      if (c.kind === "team" && c.status === "OPEN") await teamProgress(c, pairs.find((p) => p.id === c.pairId)!);
    }
    return challengesOf(pairs.map((p) => p.id));
  }

  async home(childId: string): Promise<SiblingHomeView> {
    const open = await this.openPairsFor(childId);
    const me = await settingsOf(childId);
    // Sibling challenges do not need a finished activity first: questions come from the
    // child's own work, or from built-in sets at their level when there is none yet.
    const look = siblingButtonLook(me.level, me.style, true);
    if (open.length === 0 || look === "hidden") {
      return { available: false, look: "hidden", siblings: [], current: null };
    }
    const list = await this.refreshTeams(open.map((o) => o.pair));
    let current: SiblingHomeView["current"] = null;
    // Prefer something waiting for this child, then a result not yet seen (no cheer sent), then a team.
    const candidates = list.filter((c) => open.some((o) => o.pair.id === c.pairId)).reverse();
    const pick = (c: SiblingChallenge) => {
      const o = open.find((x) => x.pair.id === c.pairId)!;
      const d = dataOf(c);
      const mine = d.sides?.[childId];
      const base = { id: c.id, kind: c.kind as SiblingKind, siblingName: o.sibling.name, startedBySibling: c.startedByChildId !== childId };
      if (c.kind === "team" && c.status === "OPEN") return { ...base, state: "team" as const };
      if (c.status === "FINISHED") return mine?.cheer ? null : { ...base, state: "result" as const };
      if (c.status !== "OPEN") return null;
      if (mine?.finishedAt) return { ...base, state: "waiting" as const };
      if (c.startedByChildId !== childId) return { ...base, state: "invite" as const };
      return { ...base, state: "my-turn" as const };
    };
    const order = ["invite", "my-turn", "result", "waiting", "team"];
    const views = candidates.map(pick).filter((v): v is NonNullable<typeof v> => !!v);
    views.sort((p, q) => order.indexOf(p.state) - order.indexOf(q.state));
    current = views[0] ?? null;
    return { available: true, look, siblings: open.map((o) => ({ id: o.sibling.id, name: o.sibling.name })), current };
  }

  async start(childId: string, siblingId: string, kind: SiblingKind, actor: Actor) {
    return shareInFlight(`sibling-start:${[childId, siblingId].sort().join(":")}`, async () => {
      const me = await kid(childId);
      const sib = await storage.getChildById(siblingId);
      if (!sib || sib.parentId !== me.parentId) throw new PlayError(403, "Sibling challenges are only between children in the same family");
      if (!(await canSiblingChallenge(childId, siblingId))) throw new PlayError(403, "Sibling challenges are not turned on");
      const [a, b] = orderPair(childId, siblingId);
      const [pair] = await db.select().from(siblingPairs).where(and(eq(siblingPairs.childAId, a), eq(siblingPairs.childBId, b)));
      const list = await this.refreshTeams([pair]);
      const open = list.find((c) => c.status === "OPEN");
      if (open) return { id: open.id, kind: open.kind as SiblingKind, existing: true };
      const [created] = await db.insert(siblingChallenges).values({
        pairId: pair.id, kind, startedByChildId: childId, startedBy: actor, data: { sides: {} },
        createdAt: new Date(),
      }).returning();
      return { id: created.id, kind, existing: false };
    });
  }

  private async load(childId: string, challengeId: string) {
    const [c] = await db.select().from(siblingChallenges).where(eq(siblingChallenges.id, challengeId));
    if (!c) throw new PlayError(404, "No such challenge");
    const [pair] = await db.select().from(siblingPairs).where(eq(siblingPairs.id, c.pairId));
    if (!pair || (pair.childAId !== childId && pair.childBId !== childId)) throw new PlayError(403, "Not your challenge");
    await expireOld([c]);
    if (c.kind === "team") await teamProgress(c, pair);
    return { c, pair, siblingId: otherOf(pair, childId) };
  }

  /** Start or resume this child's own round in a race. */
  async play(childId: string, challengeId: string, actor: Actor) {
    const { c, siblingId } = await this.load(childId, challengeId);
    if (c.kind !== "race") throw new PlayError(409, "This is a team challenge");
    if (c.status !== "OPEN" && !dataOf(c).sides?.[childId]?.finishedAt) throw new PlayError(409, "This challenge is over");
    if (!(await canSiblingChallenge(childId, siblingId)) && c.status === "OPEN") throw new PlayError(403, "Sibling challenges are not turned on");
    const d = dataOf(c);
    let side = d.sides?.[childId];
    if (!side) {
      const count = (await challengesOf([c.pairId])).filter((x) => x.kind === "race").length;
      const questions = await playEngine.siblingQuestions(childId, count);
      const best = await ownBest(childId, new Date(c.createdAt), c.id);
      side = { actor, questions, best };
      // Save only this child's side, so a sibling starting at the same moment is kept.
      await db.update(siblingChallenges).set({
        data: sql`jsonb_set(coalesce(${siblingChallenges.data}::jsonb, '{}'::jsonb), array['sides', ${childId}::text], ${JSON.stringify(side)}::jsonb, true)::json`,
      }).where(eq(siblingChallenges.id, c.id));
    }
    return {
      id: c.id,
      questions: side.questions.map((q) => ({ ...q })),
      best: side.best,
      total: side.questions.length,
      finished: !!side.finishedAt,
    };
  }

  async finish(childId: string, challengeId: string, answers: Array<{ questionId: string; answer: string }>, actor: Actor) {
    const { c, pair, siblingId } = await this.load(childId, challengeId);
    if (c.kind !== "race") throw new PlayError(409, "This is a team challenge");
    const d = dataOf(c);
    const side = d.sides?.[childId];
    if (!side) throw new PlayError(409, "Start your round first");
    if (!side.finishedAt) {
      if (c.status !== "OPEN") throw new PlayError(409, "This challenge is over");
      if (side.questions.some((q) => !answers.some((a) => a.questionId === q.questionId))) {
        throw new PlayError(400, "Answer every question before finishing");
      }
      const done: SiblingSide = { ...side, actor, answers, score: scoreRound(side.questions, answers), finishedAt: new Date().toISOString() };
      await db.update(siblingChallenges).set({
        data: sql`jsonb_set(${siblingChallenges.data}::jsonb, array['sides', ${childId}::text], ${JSON.stringify(done)}::jsonb, true)::json`,
      }).where(and(eq(siblingChallenges.id, c.id), sql`(${siblingChallenges.data}::jsonb -> 'sides' -> ${childId}::text ->> 'finishedAt') is null`));
      // Both done? Decide the result once.
      const [fresh] = await db.select().from(siblingChallenges).where(eq(siblingChallenges.id, c.id));
      const sides = dataOf(fresh).sides ?? {};
      const mine = sides[childId];
      const theirs = sides[siblingId];
      if (fresh.status === "OPEN" && mine?.finishedAt && theirs?.finishedAt) {
        let outcome: string;
        if (mine.actor === "parent" || theirs.actor === "parent" || fresh.startedBy === "parent") outcome = "parent-played";
        else {
          const r = raceOutcomeFor({ score: mine.score ?? 0, best: mine.best }, { score: theirs.score ?? 0, best: theirs.best });
          outcome = r === "tie" ? "tie" : r === "won" ? childId : siblingId;
        }
        await db.update(siblingChallenges).set({
          status: "FINISHED",
          finishedAt: new Date(),
          data: sql`jsonb_set(${siblingChallenges.data}::jsonb, '{outcome}', ${JSON.stringify(outcome)}::jsonb, true)::json`,
        }).where(and(eq(siblingChallenges.id, c.id), eq(siblingChallenges.status, "OPEN")));
      }
    }
    void pair;
    return this.result(childId, challengeId);
  }

  async result(childId: string, challengeId: string): Promise<SiblingResultView> {
    const { c, siblingId } = await this.load(childId, challengeId);
    const [me, sib] = await Promise.all([kid(childId), kid(siblingId)]);
    const d = dataOf(c);
    const [pair] = await db.select().from(siblingPairs).where(eq(siblingPairs.id, c.pairId));
    const sideView = (id: string, name: string) => {
      const s = d.sides?.[id];
      const played = !!s?.finishedAt;
      return {
        name,
        played,
        score: played ? s!.score ?? 0 : null,
        best: played ? s!.best : null,
        improvement: played ? (s!.score ?? 0) - s!.best : null,
        byParent: s?.actor === "parent",
      };
    };
    let team: SiblingResultView["team"] = null;
    let outcome: SiblingResultView["outcome"] = "pending";
    if (c.kind === "team") {
      const p = await teamProgress(c, pair);
      team = { goal: TEAM_GOAL, total: Math.min(p.total, TEAM_GOAL), mine: p.counts[childId] ?? 0, theirs: p.counts[siblingId] ?? 0 };
      outcome = c.status === "FINISHED" ? "team-done" : "pending";
    } else if (c.status === "EXPIRED") outcome = "not-finished";
    else if (c.status === "FINISHED") {
      if (d.outcome === "parent-played") outcome = "parent-played";
      else if (d.outcome === "tie") outcome = "tie";
      else outcome = d.outcome === childId ? "won" : "other-ahead";
    }

    // Treasures this challenge earned this child, shown against their treasure counts.
    const treasures: NewTreasure[] = [];
    if (tookPart(c, childId)) {
      const counts = await this.countsBefore(childId, c);
      const after = { ...counts, challenge_try: counts.challenge_try + 1 };
      treasures.push(...newTreasures(counts, after));
      if (wonExtra(c, childId)) {
        treasures.push(...newTreasures({ ...after, challenge_win: counts.challenge_win }, { ...after, challenge_win: counts.challenge_win + 1 }));
      }
    }
    const theirCheer = d.sides?.[siblingId]?.cheer as CheerId | undefined;
    return {
      id: c.id,
      kind: c.kind as SiblingKind,
      status: c.status,
      siblingName: sib.name,
      me: sideView(childId, me.name),
      sibling: sideView(siblingId, sib.name),
      outcome,
      team,
      treasures,
      cheersFromSibling: theirCheer && CHEERS.some((x) => x.id === theirCheer) ? [theirCheer] : [],
      myCheer: (d.sides?.[childId]?.cheer as CheerId | undefined) ?? null,
      canCheer: c.status === "FINISHED" && (c.kind === "team" ? tookPart(c, childId) || (d.contributors ?? []).length > 0 : !!d.sides?.[childId]?.finishedAt),
    };
  }

  /** The child's challenge treasure counts from everything except this challenge. */
  private async countsBefore(childId: string, c: SiblingChallenge): Promise<TreasureCounts> {
    const rounds = (await storage.getLearningSignalsByType(childId, "CHALLENGE_ROUND"))
      .map((s) => s.data as unknown as { status: string; startedBy: string; result?: string })
      .filter((r) => r.status === "FINISHED" && r.startedBy === "child");
    const wins = rounds.filter((r) => r.result !== "played").length;
    const pairs = await pairsFor(childId);
    const earlier = (await challengesOf(pairs.map((p) => p.id))).filter((x) => x.id !== c.id && +new Date(x.createdAt) < +new Date(c.createdAt));
    return {
      effort: 0,
      mastery: 0,
      challenge_win: wins + earlier.filter((x) => wonExtra(x, childId)).length,
      challenge_try: rounds.length - wins + earlier.filter((x) => tookPart(x, childId)).length,
    };
  }

  async cheer(childId: string, challengeId: string, cheer: CheerId, actor: Actor) {
    const { c } = await this.load(childId, challengeId);
    if (actor === "parent") throw new PlayError(403, "Only the child sends a cheer");
    const view = await this.result(childId, challengeId);
    if (!view.canCheer) throw new PlayError(409, "Cheers come after the challenge is done");
    if (!CHEERS.some((x) => x.id === cheer)) throw new PlayError(400, "Pick a picture cheer");
    const d = dataOf(c);
    const side = d.sides?.[childId] ?? { actor: "child", questions: [], best: 0 };
    const next = { ...side, cheer };
    await db.update(siblingChallenges).set({
      data: sql`jsonb_set(coalesce(${siblingChallenges.data}::jsonb, '{}'::jsonb), array['sides', ${childId}::text], ${JSON.stringify(next)}::jsonb, true)::json`,
    }).where(eq(siblingChallenges.id, c.id));
    return this.result(childId, challengeId);
  }
}

function fmt(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

export const siblingEngine = new SiblingEngine();
