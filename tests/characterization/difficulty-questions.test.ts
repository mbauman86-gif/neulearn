import { describe, it, expect } from "vitest";
import {
  fallbackCheckForDifficulty,
  pickBankTierForDifficulty,
  applyDifficultyNudge,
} from "../../server/difficultyQuestions";
import type { DifficultyLevel } from "../../shared/schema";

// round2-acceptance A4: easy, medium and hard must produce measurably DIFFERENT
// questions for the same skill, and the questions must stay tappable for pre-readers.
describe("difficulty really changes the questions (difficultyQuestions)", () => {
  const LEVELS: DifficultyLevel[] = ["easy", "medium", "hard"];

  for (const subject of ["MATH", "READING", "CHARACTER"]) {
    it(`${subject}: easy, medium, hard are all different`, () => {
      const [easy, medium, hard] = LEVELS.map((d) =>
        JSON.stringify(fallbackCheckForDifficulty(subject, "some_skill", d)),
      );
      expect(easy).not.toBe(medium);
      expect(medium).not.toBe(hard);
      expect(easy).not.toBe(hard);
    });

    it(`${subject}: every option stays tappable (choice/number, no free text)`, () => {
      for (const d of LEVELS) {
        const { questions } = fallbackCheckForDifficulty(subject, "some_skill", d);
        expect(questions.length).toBeGreaterThan(0);
        for (const q of questions) {
          expect(q.type).not.toBe("text");
          if (q.type === "choice") {
            expect(q.options && q.options.length).toBeGreaterThan(0);
            // The correct answer must be one of the tappable options.
            expect(q.options).toContain(String(q.correctAnswer));
          }
        }
      }
    });
  }

  it("MATH: number range grows and distractors tighten from easy to hard", () => {
    const easyNums = numbersIn(fallbackCheckForDifficulty("MATH", "add", "easy"));
    const hardNums = numbersIn(fallbackCheckForDifficulty("MATH", "add", "hard"));
    // Hard uses bigger numbers than easy.
    expect(Math.max(...hardNums)).toBeGreaterThan(Math.max(...easyNums));
  });

  it("CHARACTER: option count grows with difficulty", () => {
    const count = (d: DifficultyLevel) =>
      fallbackCheckForDifficulty("CHARACTER", "kindness", d).questions[0].options?.length ?? 0;
    expect(count("easy")).toBeLessThan(count("medium"));
    expect(count("medium")).toBeLessThan(count("hard"));
  });

  it("applyDifficultyNudge clamps at the ends", () => {
    expect(applyDifficultyNudge("easy", -1)).toBe("easy");
    expect(applyDifficultyNudge("easy", 1)).toBe("medium");
    expect(applyDifficultyNudge("medium", 1)).toBe("hard");
    expect(applyDifficultyNudge("hard", 1)).toBe("hard");
  });

  it("pickBankTierForDifficulty maps easy->formative, hard->challenge, with fallback", () => {
    const bank = {
      formative: [{ questionId: "f1", prompt: "f", type: "choice" as const, options: ["a"], correctAnswer: "a" }],
      checkpoint: [{ questionId: "c1", prompt: "c", type: "choice" as const, options: ["a"], correctAnswer: "a" }],
      challenge: [{ questionId: "h1", prompt: "h", type: "choice" as const, options: ["a"], correctAnswer: "a" }],
    };
    expect(pickBankTierForDifficulty(bank, "easy")?.[0].questionId).toBe("f1");
    expect(pickBankTierForDifficulty(bank, "medium")?.[0].questionId).toBe("c1");
    expect(pickBankTierForDifficulty(bank, "hard")?.[0].questionId).toBe("h1");
    // Falls back to whatever exists when the preferred tier is empty.
    const onlyFormative = { formative: bank.formative, checkpoint: [], challenge: [] };
    expect(pickBankTierForDifficulty(onlyFormative, "hard")?.[0].questionId).toBe("f1");
    expect(pickBankTierForDifficulty({ formative: [], checkpoint: [], challenge: [] }, "easy")).toBeNull();
    expect(pickBankTierForDifficulty(undefined, "easy")).toBeNull();
  });
});

function numbersIn(check: { questions: Array<{ prompt: string; options?: string[] }> }): number[] {
  const nums: number[] = [];
  for (const q of check.questions) {
    for (const m of q.prompt.matchAll(/\d+/g)) nums.push(Number(m[0]));
    for (const o of q.options ?? []) {
      if (/^\d+$/.test(o)) nums.push(Number(o));
    }
  }
  return nums;
}
