import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { buildLessonGoal, repairLessonGoal } from "../../shared/lessonGoal";
import { optionAnswerMatches, questionOptions } from "../../shared/answerMatch";
import { countablesFromPrompt, withCountables } from "../../shared/countables";
import { flowerSizes, treeStage } from "../../shared/places";
import { playEffects, motivationEventSchema } from "../../shared/play";
import { TREASURES, earnedTreasures, newTreasures, type TreasureCounts } from "../../shared/treasures";
import { FALLBACK_SETS, fallbackCheckForDifficulty } from "../../server/difficultyQuestions";
import { lessonAccuracy } from "../../server/lessonAccuracy";
import { readMotivation } from "../../server/motivation";
import { pickInvitation, suggestionFor } from "../../server/worldEngine";
import { scoreRound } from "../../server/playEngine";

const DASHES = /[–—]/;

describe("lesson goals (shared/lessonGoal)", () => {
  const seeded = ["seedSkills.ts", "seedSkillsV2.ts", "seedCurriculum.ts"].flatMap((file) => {
    const source = readFileSync(path.resolve(import.meta.dirname, "../../server", file), "utf-8");
    return Array.from(source.matchAll(/description:\s*"([^"]+)"/g), (m) => m[1]);
  });

  it("writes a clean sentence for every seeded description", () => {
    expect(seeded.length).toBeGreaterThan(300);
    for (const description of seeded) {
      const goal = buildLessonGoal(description);
      expect(goal, description).toMatch(/^Today you will (learn|practice|work on) .+[^.]\.$/);
      expect(goal, description).not.toMatch(/\b(\w+)\s+\1\b(?!-)/i);
      expect(goal, description).not.toMatch(/learn (can|knows?|with prompting|count|add|read)\b/i);
      expect(goal, description).not.toMatch(DASHES);
      // Reading it back changes nothing.
      expect(repairLessonGoal(goal, description)).toBe(goal);
    }
  });

  it.each([
    ["Learn to share toys and materials with friends", "Today you will learn to share toys and materials with friends."],
    ["Count to 10", "Today you will learn to count to 10."],
    ["Can add simple numbers", "Today you will learn to add simple numbers."],
    ["Knows addition facts fluently", "Today you will learn addition facts fluently."],
    ["Learn letter-sound relationships", "Today you will learn letter-sound relationships."],
    ["Fluently add and subtract within 5", "Today you will learn to fluently add and subtract within 5."],
    ["With prompting, retell familiar stories including key details", "Today you will learn to retell familiar stories including key details."],
    ["Read common CVC words (cat, dog, run)", "Today you will learn to read common CVC words (cat, dog, run)."],
    ["the short a sound", "Today you will learn about the short a sound."],
    ["", "Today you will learn something new."],
  ])("%s", (objective, goal) => {
    expect(buildLessonGoal(objective)).toBe(goal);
  });

  it("repairs a stored broken goal and leaves a good one alone", () => {
    const objective = "Learn to share toys and materials with friends";
    const broken = `Today you will learn ${objective.toLowerCase()}.`;
    expect(repairLessonGoal(broken, objective)).toBe("Today you will learn to share toys and materials with friends.");
    expect(repairLessonGoal("Today you will learn learn to hop.", "Hop")).toBe("Today you will learn to hop.");
    const good = "Today you will learn how frogs jump so far!";
    expect(repairLessonGoal(good, objective)).toBe(good);
    expect(repairLessonGoal(null, objective)).toBeNull();
  });
});

describe("exact option matching (shared/answerMatch)", () => {
  it("never accepts a neighbor word or number", () => {
    expect(optionAnswerMatches("cat", "hat", ["hat", "cat", "sun"])).toBe(false);
    expect(optionAnswerMatches("19", "9", ["9", "19"])).toBe(false);
    expect(optionAnswerMatches("hat", "hat", ["hat", "cat"])).toBe(true);
    expect(optionAnswerMatches(" 5 ", 5, ["5", "8"])).toBe(true);
  });

  it("ignores case unless case is the question", () => {
    expect(optionAnswerMatches("Hat", "hat", ["hat", "cat"])).toBe(true);
    expect(optionAnswerMatches("b", "B", ["B", "b"])).toBe(false);
  });

  it("gives yes or no questions their two tiles", () => {
    const options = questionOptions({ type: "yes_no" });
    expect(optionAnswerMatches("No", "yes", options)).toBe(false);
    expect(optionAnswerMatches("Yes", "yes", options)).toBe(true);
  });
});

describe("honest accuracy (server/lessonAccuracy)", () => {
  const tries = (...results: Array<[string, boolean]>) =>
    results.map(([questionId, isCorrect]) => ({ questionId, isCorrect }));

  it("reads the first try, so retries neither raise nor lower it", () => {
    expect(lessonAccuracy(tries(["a", true], ["b", true]), ["a", "b"])).toBe(100);
    // A miss fixed on the second try stays a miss.
    expect(lessonAccuracy(tries(["a", false], ["a", true], ["b", true]), ["a", "b"])).toBe(50);
    // More misses on the same question cost nothing more.
    expect(lessonAccuracy(tries(["a", false], ["a", false], ["a", false], ["a", true], ["b", true]), ["a", "b"])).toBe(50);
    // A later slip on a question that was right first time changes nothing.
    expect(lessonAccuracy(tries(["a", true], ["b", true], ["a", false]), ["a", "b"])).toBe(100);
  });

  it("ignores tries on questions the child could not tap", () => {
    expect(lessonAccuracy(tries(["a", true], ["typed", false]), ["a"])).toBe(100);
    expect(lessonAccuracy(tries(["typed", true]), ["a"])).toBe(0);
  });

  it("counts a question nobody answered as not right", () => {
    expect(lessonAccuracy(tries(["a", true]), ["a", "b"])).toBe(50);
    expect(lessonAccuracy([], ["a", "b"])).toBe(0);
    expect(lessonAccuracy([], [])).toBe(0);
  });
});

describe("fallback question sets and countables", () => {
  const LEVELS = ["easy", "medium", "hard"] as const;

  it.each(["MATH", "READING", "CHARACTER", "SCIENCE"])("%s has fresh, tappable, answerable sets", (subject) => {
    expect(FALLBACK_SETS).toBeGreaterThanOrEqual(4);
    for (const level of LEVELS) {
      const sets = Array.from({ length: FALLBACK_SETS }, (_, i) => fallbackCheckForDifficulty(subject, "", level, i).questions);
      const questions = sets.flat();
      expect(new Set(questions.map((q) => q.prompt)).size).toBe(questions.length);
      expect(new Set(questions.map((q) => q.questionId)).size).toBe(questions.length);
      for (const q of questions) {
        expect(q.type).toBe("choice");
        expect(new Set(q.options).size).toBe(q.options!.length);
        expect(q.options).toContain(q.correctAnswer);
        expect(q.hint).toBeTruthy();
        expect(JSON.stringify(q)).not.toMatch(DASHES);
      }
      // The set number wraps, and leaving it out means the first set.
      expect(fallbackCheckForDifficulty(subject, "", level, FALLBACK_SETS)).toEqual({ questions: sets[0] });
      expect(fallbackCheckForDifficulty(subject, "", level)).toEqual({ questions: sets[0] });
    }
  });

  it("math sums carry objects that add up to the answer", () => {
    for (const level of LEVELS) {
      for (let set = 0; set < FALLBACK_SETS; set++) {
        for (const q of fallbackCheckForDifficulty("MATH", "", level, set).questions) {
          expect(q.countables!.groups.reduce((a, b) => a + b, 0)).toBe(Number(q.correctAnswer));
        }
      }
    }
  });

  it("reads a small sum from an older lesson, and nothing else", () => {
    expect(countablesFromPrompt("What is 2 + 1?")?.groups).toEqual([2, 1]);
    expect(countablesFromPrompt("What is 15 + 9?")).toBeUndefined();
    expect(countablesFromPrompt("What is 5 - 2?")).toBeUndefined();
    expect(countablesFromPrompt("Which word rhymes with 'cat'?")).toBeUndefined();
    const own = { prompt: "What is 2 + 1?", countables: { object: "duck", groups: [2, 1] } };
    expect(withCountables(own)).toBe(own);
  });
});

describe("growth", () => {
  it("adds a flower per finish, then makes one bigger per finish", () => {
    expect(flowerSizes(0)).toEqual([]);
    expect(flowerSizes(3)).toEqual([1, 1, 1]);
    expect(flowerSizes(20)).toHaveLength(20);
    expect(flowerSizes(21).filter((s) => s === 2)).toHaveLength(1);
    const total = (n: number) => flowerSizes(n).reduce((a, b) => a + b, 0);
    for (let n = 0; n < 70; n++) expect(total(n + 1)).toBe(total(n) + 1);
  });

  it("draws a tree only for practiced skills", () => {
    expect(["NOT_STARTED", "DEVELOPING", "PROFICIENT", "FLUENT", "TRANSFER"].map(treeStage)).toEqual([
      undefined, "sprout", "young", "tall", "fruit",
    ]);
  });
});

describe("invitation (pickInvitation)", () => {
  const now = new Date("2026-06-10T15:00:00Z");
  const ago = (days: number) => new Date(+now - days * 86_400_000);
  const stat = (subject: string, recent: number, first: number, last: number) => ({
    subject, total: Math.max(1, recent), recent, firstFinishedAt: ago(first), lastFinishedAt: ago(last),
  });
  const math = stat("MATH", 2, 2, 1);

  it("invites to the place untouched longest", () => {
    expect(pickInvitation(["MATH", "READING"], [math], [], now)).toBe("READING");
    const stats = [math, stat("READING", 0, 9, 5), stat("CHARACTER", 0, 9, 8)];
    expect(pickInvitation(["MATH", "READING", "CHARACTER"], stats, [], now)).toBe("CHARACTER");
  });

  it("stays quiet for a new child, on the first day, and with too few finishes", () => {
    expect(pickInvitation(["MATH", "READING"], [], [], now)).toBeNull();
    expect(pickInvitation(["MATH", "READING"], [stat("MATH", 2, 0, 0)], [], now)).toBeNull();
    expect(pickInvitation(["MATH", "READING"], [stat("MATH", 1, 2, 1)], [], now)).toBeNull();
  });

  it("asks once a day and never repeats an ignored invitation", () => {
    expect(pickInvitation(["MATH", "READING"], [math], [{ subject: "READING", at: now }], now)).toBeNull();
    expect(pickInvitation(["MATH", "READING"], [math], [{ subject: "READING", at: ago(1) }], now)).toBeNull();
    // Another quiet place may still be offered on another day.
    expect(pickInvitation(["MATH", "READING", "SCIENCE"], [math], [{ subject: "READING", at: ago(1) }], now)).toBe("SCIENCE");
    // Once the child has been there, it can be offered again some day.
    const visited = [math, stat("READING", 0, 9, 5)];
    expect(pickInvitation(["MATH", "READING"], visited, [{ subject: "READING", at: ago(8) }], now)).toBe("READING");
  });
});

describe("treasures (shared/treasures)", () => {
  const none: TreasureCounts = { effort: 0, mastery: 0, challenge_win: 0, challenge_try: 0 };

  it("has a clean catalog", () => {
    expect(TREASURES).toHaveLength(18);
    expect(new Set(TREASURES.map((t) => t.id)).size).toBe(18);
  });

  it("adds one treasure per finish, then sparkles, and never takes one away", () => {
    let before = earnedTreasures(none);
    expect(before).toEqual([]);
    for (let effort = 1; effort < 35; effort++) {
      const after = earnedTreasures({ ...none, effort });
      for (const t of before) {
        expect(after.find((a) => a.id === t.id)!.sparkles).toBeGreaterThanOrEqual(t.sparkles);
      }
      expect(after.reduce((n, t) => n + 1 + t.sparkles, 0)).toBe(effort);
      expect(newTreasures({ ...none, effort: effort - 1 }, { ...none, effort })).toHaveLength(1);
      before = after;
    }
    expect(newTreasures({ ...none, effort: 10 }, { ...none, effort: 11 })[0]).toMatchObject({ id: "kite", isSparkle: true });
  });
});

describe("play effects and events (shared/play)", () => {
  it("lets the parent's setting win", () => {
    for (const style of [null, "challenge", "rewards", "calm"] as const) {
      expect(playEffects("off", style, true)).toMatchObject({ flag: "hidden", offersPerDay: 0, offerMoments: [] });
      expect(playEffects("high", style, true)).toMatchObject({ flag: "big-glowing", offersPerDay: 3 });
      expect(playEffects("low", style, false).flag).toBe("hidden");
    }
  });

  it("at a little, offers once a day only to a child who loves challenges", () => {
    expect(playEffects("low", null, true)).toMatchObject({ flag: "normal", offersPerDay: 0 });
    expect(playEffects("low", "challenge", true)).toMatchObject({ flag: "glowing", offersPerDay: 1 });
    expect(playEffects("low", "calm", true)).toMatchObject({ flag: "quiet", offersPerDay: 0, treasureReveal: "soft" });
    expect(playEffects("low", "rewards", true)).toMatchObject({ treasureReveal: "big", peekNextTreasure: true });
  });

  it("accepts only the listed moments", () => {
    expect(motivationEventSchema.safeParse({ type: "CHEST_OPENED" }).success).toBe(true);
    for (const bad of [
      { type: "CHALLENGE_ACCEPTED" }, { type: "CHALLENGE_ROUND" }, { type: "anything" }, {},
      { type: "INVITATION_SHOWN" }, { type: "INVITATION_SHOWN", subject: "LATIN" }, { type: "CHEST_OPENED", score: 5 },
    ]) {
      expect(motivationEventSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });
});

describe("motivation read (readMotivation)", () => {
  const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000);
  const signal = (signalType: string, minutesAgo: number, data = {}) =>
    ({ signalType, createdAt: at(minutesAgo), data }) as any;
  const lesson = (minutesAgo: number) => ({ createdAt: at(minutesAgo), date: "", subject: "MATH" }) as any;
  const many = (n: number, make: (i: number) => any) => Array.from({ length: n }, (_, i) => make(i));
  const DAY = 24 * 60;

  it("waits for at least four moments", () => {
    expect(readMotivation(many(3, (i) => signal("CHALLENGE_ACCEPTED", i, { source: "flag" })), [])).toBeNull();
  });

  it("reads a child who takes on challenges", () => {
    const signals = [
      ...many(3, (i) => signal("CHALLENGE_ACCEPTED", i * DAY, { source: "flag" })),
      signal("CHALLENGE_REPLAYED", 1),
    ];
    expect(readMotivation(signals, [])?.style).toBe("challenge");
  });

  it("reads a child who opens treasures and keeps going", () => {
    const signals = many(3, (i) => signal("CHEST_OPENED", i * DAY + 20));
    expect(readMotivation(signals, [lesson(15), lesson(DAY + 15)])?.style).toBe("rewards");
    // Chest taps with nothing after them are not enough.
    expect(readMotivation(many(5, (i) => signal("CHEST_OPENED", i * DAY + 20)), [])).toBeNull();
  });

  it("reads a child who passes on challenges and keeps exploring", () => {
    const signals = many(2, (i) => signal("CHALLENGE_DECLINED", i * DAY));
    expect(readMotivation(signals, many(3, (i) => lesson(i * DAY + 5)))?.style).toBe("calm");
    // An offer left without an answer is a gentle no too.
    const ignored = many(2, (i) => signal("CHALLENGE_OFFERED", i * DAY));
    expect(readMotivation(ignored, many(3, (i) => lesson(i * DAY + 5)))?.style).toBe("calm");
  });

  it("does not guess from lessons alone", () => {
    expect(readMotivation([], many(9, (i) => lesson(i * DAY)))).toBeNull();
  });

  it("keeps the current style when two are level", () => {
    const signals = [
      ...many(4, (i) => signal("CHALLENGE_ACCEPTED", i + 100, { source: "flag" })),
      ...many(3, (i) => signal("CHEST_OPENED", i + 10)),
    ];
    const lessons = [lesson(5)];
    expect(readMotivation(signals, lessons)).toBeNull();
    expect(readMotivation(signals, lessons, "rewards")?.style).toBe("rewards");
  });
});

describe("challenge scoring and home ideas", () => {
  it("scores the first answer to each question", () => {
    const questions = [
      { questionId: "1", prompt: "", type: "choice" as const, options: ["hat", "cat"], correctAnswer: "hat" },
      { questionId: "2", prompt: "", type: "choice" as const, options: ["3", "7"], correctAnswer: 3 },
    ];
    const answers = [
      { questionId: "1", answer: "cat" }, { questionId: "1", answer: "hat" },
      { questionId: "2", answer: "3" }, { questionId: "made-up", answer: "3" },
    ];
    expect(scoreRound(questions, answers)).toBe(1);
  });

  it("suggests one fitting thing to try", () => {
    expect(suggestionFor("MATH", "Count to 10")).toMatch(/5 crackers/);
    expect(suggestionFor("MATH", "Add and Subtract within 5")).toMatch(/push them together/);
    expect(suggestionFor("READING", "Rhyming Words")).toMatch(/sound the same/);
    expect(suggestionFor("READING", "digraph_sh")).toMatch(/sound together/);
    expect(suggestionFor("CHARACTER", "Sharing with Others")).toMatch(/stuffed animals/);
    expect(suggestionFor("SCIENCE", "Weather Patterns")).toMatch(/short walk/);
  });
});
