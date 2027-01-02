import { gradeForSkillPicking, isOlderKidGrade } from "@shared/grade";
import { isFaithOnlySkill, middleSchoolQuestions } from "@shared/middleSchoolCurriculum";
import { storage } from "./storage";
import { adaptiveEngine } from "./adaptiveEngine";
import { fallbackCheckForDifficulty, FALLBACK_SETS } from "./difficultyQuestions";
import { isFeatureEnabled } from "./core/safety/flags";
import { shareInFlight } from "./core/inFlight";
import { optionAnswerMatches, questionOptions } from "@shared/answerMatch";
import { withCountables } from "@shared/countables";
import {
  CHALLENGE_LENGTH,
  playEffects,
  type CompetitionLevel,
  type MotivationEvent,
  type MotivationStyle,
  type PlayEffects,
  type PlaySignalType,
} from "@shared/play";
import {
  TREASURES,
  earnedTreasures,
  newTreasures,
  nextEffortTreasure,
  type EarnedTreasure,
  type NewTreasure,
  type TreasureCounts,
} from "@shared/treasures";
import type {
  ChildSkillProgress,
  LearningSignal,
  LessonInstance,
  LessonInstanceAssessment,
  PlacedTreasure,
} from "@shared/schema";

// ============================================
// TREASURES, BEAT YOUR BEST, MOTIVATION MOMENTS
// ============================================
// Nothing in here touches mastery: challenge answers live in learning_signals only and
// never reach progressionEngine. Moments made by a parent viewing as the child are
// played normally but never count as the child's own.

export type Actor = "child" | "parent";
type Question = LessonInstanceAssessment["questions"][number];

type RoundData = {
  status: "OPEN" | "FINISHED";
  startedBy: Actor;
  source: "flag" | "offer";
  questions: Question[];
  best: number;
  score?: number;
  result?: ChallengeResult;
  treasures?: NewTreasure[];
};

export type ChallengeResult = "beat" | "matched-perfect" | "played";

export type ChallengeRound = {
  id: string;
  questions: Question[];
  best: number;
  total: number;
  countsForChild: boolean;
};

export type ChallengeOutcome = {
  score: number;
  total: number;
  previousBest: number;
  best: number;
  result: ChallengeResult;
  treasures: NewTreasure[];
};

export type PlayView = {
  competitionLevel: CompetitionLevel;
  motivationStyle: MotivationStyle | null;
  effects: PlayEffects;
  challenge: {
    available: boolean;
    best: number;
    total: number;
    offersLeftToday: number;
  };
};

export type TreasureView = {
  earned: Array<EarnedTreasure & { placed: boolean; x?: number; y?: number }>;
  catalogSize: number;
  /** Set only when the child gets a peek at the next treasure. */
  next: NewTreasure | null;
};

/** A request the current state does not allow. The route turns it into this status. */
export class PlayError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const utcDay = (when: Date | string) => new Date(when).toISOString().slice(0, 10);
const roundData = (signal: LearningSignal) => signal.data as unknown as RoundData;

// Skills that passed the existing gates: one treasure at PROFICIENT, one more at FLUENT.
function promotions(progress: ChildSkillProgress): number {
  if (progress.firstFluentAt || ["FLUENT", "TRANSFER"].includes(progress.masteryLevel)) return 2;
  if (progress.firstProficientAt || progress.masteryLevel === "PROFICIENT") return 1;
  return 0;
}

/** Score a round from the child's first answer to each question. */
export function scoreRound(questions: Question[], answers: Array<{ questionId: string; answer: string }>): number {
  return questions.filter((q) => {
    const first = answers.find((a) => a.questionId === q.questionId);
    return !!first && optionAnswerMatches(first.answer, q.correctAnswer, questionOptions(q));
  }).length;
}

function challengeResult(score: number, best: number, total: number): ChallengeResult {
  if (score > best) return "beat";
  // A perfect best cannot be beaten, so another perfect round is a win too.
  return score === total && best === total ? "matched-perfect" : "played";
}

export class PlayEngine {
  // ---- Treasures ----

  private async treasureCounts(childId: string): Promise<{
    counts: TreasureCounts;
    effortLessonIds: string[];
    progress: ChildSkillProgress[];
  }> {
    const [effortLessonIds, progress, rounds] = await Promise.all([
      storage.getEffortLessonIds(childId),
      storage.getChildSkillProgress(childId),
      this.childRounds(childId),
    ]);
    const finished = rounds.filter((r) => r.status === "FINISHED");
    const wins = finished.filter((r) => r.result !== "played").length;
    // Sibling challenges: taking part earns a try treasure, a race win a small extra.
    const { siblingTreasureCounts } = await import("./siblingEngine");
    const sibling = await siblingTreasureCounts(childId);
    return {
      effortLessonIds,
      progress,
      counts: {
        effort: effortLessonIds.length,
        mastery: progress.reduce((sum, p) => sum + promotions(p), 0),
        challenge_win: wins + sibling.win,
        challenge_try: finished.length - wins + sibling.try,
      },
    };
  }

  /** What finishing this lesson earned. Call after it is marked complete. */
  async treasuresFromFinish(lesson: LessonInstance, skillId?: string): Promise<NewTreasure[]> {
    const { counts, effortLessonIds, progress } = await this.treasureCounts(lesson.childId);
    const before = { ...counts };
    if (effortLessonIds.includes(lesson.id)) before.effort -= 1;
    const skill = progress.find((p) => p.skillId === skillId);
    for (const reachedAt of [skill?.firstProficientAt, skill?.firstFluentAt]) {
      if (reachedAt && new Date(reachedAt) >= new Date(lesson.createdAt)) before.mastery -= 1;
    }
    return newTreasures(before, counts);
  }

  async getTreasures(childId: string, effects: PlayEffects): Promise<TreasureView> {
    const [{ counts }, state] = await Promise.all([
      this.treasureCounts(childId),
      storage.getChildAdaptationState(childId),
    ]);
    const placed = new Map((state?.placedTreasures ?? []).map((p) => [p.id, p]));
    return {
      earned: earnedTreasures(counts).map((t) => ({ ...t, ...placed.get(t.id), placed: placed.has(t.id) })),
      catalogSize: TREASURES.length,
      next: effects.peekNextTreasure ? nextEffortTreasure(counts) : null,
    };
  }

  async placeTreasure(
    childId: string,
    treasureId: string,
    placement: { placed: boolean; x?: number; y?: number },
    actor: Actor,
  ): Promise<PlacedTreasure[]> {
    if (!TREASURES.some((t) => t.id === treasureId)) throw new PlayError(404, "No such treasure");
    const { counts } = await this.treasureCounts(childId);
    if (!earnedTreasures(counts).some((t) => t.id === treasureId)) {
      throw new PlayError(409, "This treasure is not earned yet");
    }

    let isNew = false;
    const placed = await storage.editPlacedTreasures(childId, (current) => {
      const others = current.filter((p) => p.id !== treasureId);
      if (!placement.placed) return others;
      isNew = others.length === current.length;
      const { x, y } = placement;
      return [...others, { id: treasureId, ...(x !== undefined && y !== undefined ? { x, y } : {}) }];
    });
    if (isNew && actor === "child") await this.record(childId, "TREASURE_PLACED", { treasureId });
    return placed;
  }

  // ---- What the child gets on home ----

  async getPlay(childId: string): Promise<PlayView> {
    const [state, finishedLessons, rounds, offers] = await Promise.all([
      storage.getChildAdaptationState(childId),
      storage.countFinishedLessons(childId),
      this.childRounds(childId),
      storage.getLearningSignalsByType(childId, "CHALLENGE_OFFERED"),
    ]);
    const competitionLevel = (state?.competitionLevel ?? "low") as CompetitionLevel;
    const motivationStyle = (state?.motivationStyle ?? null) as MotivationStyle | null;
    const effects = playEffects(competitionLevel, motivationStyle, finishedLessons > 0);
    const today = utcDay(new Date());
    const offeredToday = offers.filter((o) => utcDay(o.createdAt) === today).length;
    return {
      competitionLevel,
      motivationStyle,
      effects,
      challenge: {
        available: effects.flag !== "hidden",
        best: this.bestOf(rounds),
        total: CHALLENGE_LENGTH,
        offersLeftToday: Math.max(0, effects.offersPerDay - offeredToday),
      },
    };
  }

  // ---- Beat your best ----

  // The child's own rounds, oldest first. Rounds a parent played are left out.
  private async childRounds(childId: string): Promise<Array<RoundData & { id: string; createdAt: Date }>> {
    const signals = await storage.getLearningSignalsByType(childId, "CHALLENGE_ROUND");
    return signals
      .map((s) => ({ ...roundData(s), id: s.id, createdAt: s.createdAt }))
      .filter((r) => r.startedBy === "child");
  }

  private bestOf(rounds: RoundData[]): number {
    return Math.max(0, ...rounds.map((r) => r.score ?? 0));
  }

  async startChallenge(childId: string, source: "flag" | "offer", actor: Actor): Promise<ChallengeRound> {
    return shareInFlight(`challenge:${childId}:${actor}`, async () => {
      const play = await this.getPlay(childId);
      if (play.competitionLevel === "off") throw new PlayError(403, "Challenges are turned off");
      if (!play.challenge.available) throw new PlayError(409, "Finish one activity first");

      const rounds = await this.childRounds(childId);
      const today = utcDay(new Date());
      const open = rounds.find((r) => r.status === "OPEN" && utcDay(r.createdAt) === today);
      const best = this.bestOf(rounds);
      if (open && actor === "child") {
        return { id: open.id, questions: open.questions, best, total: open.questions.length, countsForChild: true };
      }

      const questions = await this.pickQuestions(childId, rounds.length);
      const data: RoundData = { status: "OPEN", startedBy: actor, source, questions, best };
      const round = await this.record(childId, "CHALLENGE_ROUND", data);
      if (actor === "child") {
        await this.record(childId, "CHALLENGE_ACCEPTED", { source });
        const playedToday = rounds.some((r) => r.status === "FINISHED" && utcDay(r.createdAt) === today);
        if (playedToday && source === "flag") await this.record(childId, "CHALLENGE_REPLAYED", {});
      }
      return { id: round.id, questions, best, total: questions.length, countsForChild: actor === "child" };
    });
  }

  /** Questions for a sibling race: the child's own practiced work, at their own level. */
  async siblingQuestions(childId: string, roundNumber: number): Promise<Question[]> {
    return this.pickQuestions(childId, roundNumber);
  }

  // Five tappable questions from work the child already did: first from finished
  // lessons, then from the built-in sets for the same subjects.
  private async pickQuestions(childId: string, roundNumber: number): Promise<Question[]> {
    const lessons = await storage.getRecentFinishedLessons(childId, 20);
    let subjects = Array.from(new Set(lessons.map((l) => l.subject)));
    // A child with no finished lessons yet still gets questions from the built-in sets.
    if (subjects.length === 0) subjects = ["MATH", "READING"];

    const practiced = lessons.flatMap((l) => l.assessment?.questions ?? []);
    const levels = await Promise.all(subjects.map((s) => adaptiveEngine.previewDifficulty(childId, s)));
    const child = await storage.getChildById(childId);
    const older = !!child && isOlderKidGrade(child.grade);
    const builtIn = Array.from({ length: FALLBACK_SETS }).flatMap((_, set) =>
      subjects.flatMap((s, i) => fallbackCheckForDifficulty(s, "", levels[i].nudged, set, older).questions),
    );

    const seen = new Set<string>();
    const usable = (questions: Question[]) =>
      questions.filter((q) => {
        const options = questionOptions(q);
        if (options.length < 2 || !options.some((o) => optionAnswerMatches(o, q.correctAnswer, options))) return false;
        if (seen.has(q.prompt)) return false;
        seen.add(q.prompt);
        return true;
      });
    const olderHard = older && levels.every((l) => l.nudged === "hard");
    let pool = olderHard ? usable(builtIn) : [...usable(practiced), ...usable(builtIn)];

    // Grades 6 to 8 (NL-11 step 2): race questions come from the child's own grade's
    // skills, at the child's current difficulty for each subject, instead of the
    // general older-kid sets. Practiced questions from those skills come first.
    const raceGrade = child ? gradeForSkillPicking(child.grade) : "";
    if (raceGrade === "6" || raceGrade === "7" || raceGrade === "8") {
      const allSkills = await storage.getAllSkills();
      // Faith skills' questions never reach a VALUES_ONLY child, even in a race.
      const raceSettings = await storage.getChildSettings(childId);
      const hideFaith = raceSettings?.faithMode === "VALUES_ONLY";
      const gradeSkills = allSkills.filter((sk) => sk.gradeLevel === raceGrade && !(hideFaith && isFaithOnlySkill(sk)));
      const middleNames = new Set(gradeSkills.map((sk) => sk.name));
      const middleBuiltIn = gradeSkills.flatMap((sk) => {
        const i = subjects.indexOf(sk.subject);
        const level = i >= 0 ? levels[i].nudged : "hard";
        return middleSchoolQuestions(sk.name, level, roundNumber) ?? [];
      });
      if (middleBuiltIn.length > 0) {
        const practicedMiddle = lessons
          .filter((l) => l.targetSkillName && middleNames.has(l.targetSkillName))
          .flatMap((l) => l.assessment?.questions ?? [])
          .filter((q) => !String(q.questionId ?? "").startsWith("hands-"));
        seen.clear();
        pool = [...usable(practicedMiddle), ...usable(middleBuiltIn)];
      }
    }

    // Walk through the pool a round at a time, so rounds in a row ask different things.
    const start = (roundNumber * CHALLENGE_LENGTH) % pool.length;
    return Array.from({ length: Math.min(CHALLENGE_LENGTH, pool.length) }, (_, i) => {
      const q = withCountables(pool[(start + i) % pool.length]);
      return {
        questionId: `challenge-${i + 1}`,
        prompt: q.prompt,
        type: q.type,
        options: questionOptions(q),
        correctAnswer: q.correctAnswer,
        ...(q.hint ? { hint: q.hint } : {}),
        ...(q.countables ? { countables: q.countables } : {}),
      };
    });
  }

  async finishChallenge(
    childId: string,
    roundId: string,
    answers: Array<{ questionId: string; answer: string }>,
  ): Promise<ChallengeOutcome> {
    const signal = await storage.getLearningSignalById(roundId);
    if (!signal || signal.childId !== childId || signal.signalType !== "CHALLENGE_ROUND") {
      throw new PlayError(404, "No such challenge");
    }
    const round = roundData(signal);
    if (round.status === "FINISHED") return this.outcome(round);

    if (round.questions.some((q) => !answers.some((a) => a.questionId === q.questionId))) {
      throw new PlayError(400, "Answer every question before finishing");
    }

    // Best and treasures come from the server's own history, never from the request.
    const best = this.bestOf(await this.childRounds(childId));
    const total = round.questions.length;
    const score = scoreRound(round.questions, answers);
    const result = challengeResult(score, best, total);
    let treasures: NewTreasure[] = [];
    if (round.startedBy === "child") {
      const { counts } = await this.treasureCounts(childId);
      const earned = result === "played" ? "challenge_try" : "challenge_win";
      treasures = newTreasures(counts, { ...counts, [earned]: counts[earned] + 1 });
    }

    const finished: RoundData = { ...round, status: "FINISHED", best, score, result, treasures };
    const saved = await storage.finishChallengeRound(roundId, finished);
    if (saved) return this.outcome(finished);
    // Another tap finished it first. Give back what that one saved.
    return this.outcome(roundData((await storage.getLearningSignalById(roundId))!));
  }

  private outcome(round: RoundData): ChallengeOutcome {
    const score = round.score ?? 0;
    return {
      score,
      total: round.questions.length,
      previousBest: round.best,
      best: round.startedBy === "child" ? Math.max(round.best, score) : round.best,
      result: round.result ?? "played",
      treasures: round.treasures ?? [],
    };
  }

  // ---- Motivation moments ----

  /** Save one moment from the kid screen. False when it should not count. */
  async recordEvent(childId: string, event: MotivationEvent): Promise<boolean> {
    if (event.type === "CHALLENGE_OFFERED" || event.type === "CHALLENGE_DECLINED") {
      const { challenge } = await this.getPlay(childId);
      if (!challenge.available) return false;
      if (event.type === "CHALLENGE_OFFERED" && challenge.offersLeftToday === 0) return false;
    } else {
      // One open chest is one moment however often it is tapped, and one invitation a day.
      const last = (await storage.getLearningSignalsByType(childId, event.type)).at(-1);
      if (event.type === "CHEST_OPENED" && last && Date.now() - +new Date(last.createdAt) < 2 * 60 * 1000) return false;
      if (event.type === "INVITATION_SHOWN" && last && utcDay(last.createdAt) === utcDay(new Date())) return false;
    }
    await this.record(childId, event.type, event.type === "INVITATION_SHOWN" ? { subject: event.subject } : {});
    return true;
  }

  private record(childId: string, signalType: PlaySignalType, data: object): Promise<LearningSignal> {
    return storage.createLearningSignal({
      childId,
      signalType,
      channel: "disposition",
      data: data as LearningSignal["data"],
      createdAt: new Date(),
    });
  }
}

export const playEngine = new PlayEngine();

/**
 * May these two children play a friend challenge? A stub: friend challenges are not on
 * any screen yet. No unless community is on, both parents left competition on, and both
 * families approved the buddy link. Never strangers, never a public leaderboard.
 */
export async function canFriendChallenge(childId: string, friendId: string): Promise<boolean> {
  if (!isFeatureEnabled("COMMUNITY_ENABLED") || childId === friendId) return false;
  // No cross-family anything until legal review, whatever the community switch says.
  const [one, two] = await Promise.all([storage.getChildById(childId), storage.getChildById(friendId)]);
  if (!one || !two || one.parentId !== two.parentId) return false;
  const [link, ...states] = await Promise.all([
    storage.getBuddyLinkBetweenChildren(childId, friendId),
    storage.getChildAdaptationState(childId),
    storage.getChildAdaptationState(friendId),
  ]);
  return link?.status === "ACTIVE" && states.every((s) => (s?.competitionLevel ?? "low") !== "off");
}
