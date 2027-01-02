import { describe, expect, it } from "vitest";
import { K2_SKILL_NAMES, k2MathAnswer, k2Pool, k2Questions, type K2MathCheck } from "../../shared/k2Curriculum";
import {
  describeHandsOnAnswer,
  handsOnAnswerMatches,
  handsOnCorrectAnswer,
  handsOnSpokenPrompt,
  newHandsOnQuestionsFor,
} from "../../shared/handsOn";
import { PICTURE_NAMES } from "../../client/src/components/v2/art/pictureNames";
import fs from "node:fs";

const DRAWN = new Set([...PICTURE_NAMES, "star", "cat", "dog", "bunny", "pig"]);
const LEVELS = ["easy", "medium", "hard"] as const;

/** Independent recomputation of every math check, written separately from the source. */
function recompute(c: K2MathCheck): string {
  switch (c.kind) {
    case "value": return `${c.n}`;
    case "next": return `${c.n + c.step}`;
    case "before": return `${c.n - 1}`;
    case "add": return `${c.a + c.b}`;
    case "sub": return `${c.a - c.b}`;
    case "missingAddend": return `${c.total - c.a}`;
    case "compareBigger": return `${c.a > c.b ? c.a : c.b}`;
    case "compareSmaller": return `${c.a < c.b ? c.a : c.b}`;
    case "tens": return `${Math.floor(c.n / 10) % 10}`;
    case "ones": return `${c.n % 10}`;
    case "hundreds": return `${Math.floor(c.n / 100)}`;
    case "placeValue": return `${c.h * 100 + c.t * 10 + c.o}`;
    case "oddEven": return c.n % 2 === 0 ? "even" : "odd";
    case "array": return `${c.rows * c.cols}`;
    case "twoStep": return `${c.op === "++" ? c.a + c.b + c.c : c.op === "+-" ? c.a + c.b - c.c : c.a - c.b + c.c}`;
    case "lengthDiff": return `${Math.abs(c.a - c.b)}`;
    case "money": return `${c.coins.reduce((s, x) => s + x, 0)}`;
    case "sides": return `${({ circle: 0, triangle: 3, square: 4, rectangle: 4, hexagon: 6 } as Record<string, number>)[c.shape]}`;
  }
}

/** Checks a math question's marked answer against the prompt itself, where the prompt is numeric. */
function checkPrompt(prompt: string, answer: string, options: string[]): string | null {
  let m: RegExpMatchArray | null;
  if ((m = prompt.match(/^What is (\d+) \+ (\d+)\?$/))) return answer === `${+m[1] + +m[2]}` ? null : "add";
  if ((m = prompt.match(/^What is (\d+) - (\d+)\?$/))) return answer === `${+m[1] - +m[2]}` ? null : "sub";
  if ((m = prompt.match(/Which number is (bigger|smaller): (\d+) or (\d+)\?/))) {
    const a = +m[2], b = +m[3];
    return answer === `${m[1] === "bigger" ? Math.max(a, b) : Math.min(a, b)}` ? null : "compare";
  }
  if ((m = prompt.match(/^(\d+) and what make 10\?$/))) return answer === `${10 - +m[1]}` ? null : "make10";
  if ((m = prompt.match(/^(\d+) is (\d+) and what\?$/))) return answer === `${+m[1] - +m[2]}` ? null : "decompose";
  if ((m = prompt.match(/^(\d+) \+ \? = (\d+)/))) return answer === `${+m[2] - +m[1]}` ? null : "unknown";
  if ((m = prompt.match(/short hand points to (\d+)/))) return answer === `${m[1]} o'clock` ? null : "time";
  if ((m = prompt.match(/hour hand is on (\d+).*shows (\d+) minutes/))) return answer === `${m[1]}:${m[2].padStart(2, "0")}` ? null : "time5";
  if ((m = prompt.match(/red crayon is (\d+) cubes long\. A blue crayon is (\d+) cubes long\. Which crayon is (longer|shorter)/))) {
    const a = +m[1], b = +m[2];
    const want = m[3] === "longer" ? (a > b ? "the red crayon" : "the blue crayon") : a < b ? "the red crayon" : "the blue crayon";
    return answer === want ? null : "length";
  }
  if ((m = prompt.match(/red ribbon is (\d+) cubes long\. A blue ribbon is (\d+) cubes long\. How much longer is the (red|blue) ribbon/))) {
    const a = +m[1], b = +m[2];
    if ((m[3] === "red") !== a > b) return "ribbon named wrong";
    return answer === `${Math.abs(a - b)}` ? null : "ribbon diff";
  }
  if ((m = prompt.match(/How many (tens|ones) are in (\d+)\?$/))) {
    const n = +m[2];
    return answer === `${m[1] === "tens" ? Math.floor(n / 10) : n % 10}` ? null : "place";
  }
  if ((m = prompt.match(/^Is (\d+) odd or even\?$/))) return answer === (+m[1] % 2 === 0 ? "even" : "odd") ? null : "odd";
  if ((m = prompt.match(/There are (\d+) rows with (\d+) in each row/))) return answer === `${+m[1] * +m[2]}` ? null : "array";
  void options;
  return null;
}

describe("NL-17 K to 2 skill questions", () => {
  it("covers every seeded K to 2 skill", () => {
    const src = fs.readFileSync("server/seedSkills.ts", "utf8") + fs.readFileSync("server/seedSkillsV2.ts", "utf8");
    const seeded = Array.from(src.matchAll(/gradeLevel: "([K12])"[^\n]*name: "([^"]+)"/g)).map((m) => ({ gradeLevel: m[1], name: m[2] }));
    expect(seeded.length).toBeGreaterThan(100);
    for (const s of seeded) expect(K2_SKILL_NAMES, s.name).toContain(s.name);
  });

  it("gives every K to 2 skill at least 6 distinct questions per difficulty, all well formed", () => {
    for (const skill of K2_SKILL_NAMES) {
      for (const level of LEVELS) {
        const pool = k2Pool(skill, level);
        expect(pool.length, `${skill} ${level}`).toBeGreaterThanOrEqual(6);
        expect(new Set(pool.map((q) => q.prompt)).size, `${skill} ${level} prompts`).toBe(pool.length);
        for (const q of pool) {
          expect(q.options, `${skill}: ${q.prompt}`).toContain(q.correctAnswer);
          expect(new Set(q.options).size).toBe(q.options.length);
          expect(q.options.length).toBeGreaterThanOrEqual(2);
          expect(q.type).toBe("choice");
          expect(JSON.stringify(q)).not.toMatch(/[\u2013\u2014]/);
        }
      }
    }
  });

  it("marks the right answer on every math question (recomputed independently)", () => {
    let checked = 0;
    for (const skill of K2_SKILL_NAMES) {
      for (const level of LEVELS) {
        for (const q of k2Pool(skill, level)) {
          if (!q.check) continue;
          checked++;
          const expected = recompute(q.check);
          if (q.check.kind === "sides" && !q.prompt.startsWith("How many")) {
            expect(q.correctAnswer, `${skill}: ${q.prompt}`).toBe(q.check.shape);
          } else if (q.options.every((o) => o.startsWith("the ") && o.endsWith("crayon"))) {
            // checked from the prompt below
          } else if (q.options.some((o) => o.includes("o'clock") || /^\d+:\d\d$/.test(o))) {
            // checked from the prompt below
          } else {
            expect(q.correctAnswer, `${skill}: ${q.prompt}`).toBe(expected);
            expect(k2MathAnswer(q.check)).toBe(expected);
          }
          const bad = checkPrompt(q.prompt, q.correctAnswer, q.options);
          expect(bad, `${skill}: ${q.prompt} => ${q.correctAnswer}`).toBeNull();
        }
      }
    }
    expect(checked).toBeGreaterThan(500);
  });

  it("shows 3 questions per lesson and fresh ones on the next two lessons of the same skill", () => {
    for (const skill of K2_SKILL_NAMES) {
      for (const level of LEVELS) {
        const a = k2Questions(skill, level, 0)!;
        const b = k2Questions(skill, level, 1)!;
        const c = k2Questions(skill, level, 2)!;
        expect(a).toHaveLength(3);
        const first2 = [...a, ...b].map((q) => q.prompt);
        expect(new Set(first2).size, skill).toBe(first2.length);
        const all = [...a, ...b, ...c].map((q) => q.prompt);
        expect(new Set(all).size, skill).toBeGreaterThanOrEqual(Math.min(9, k2Pool(skill, level).length));
      }
    }
  });

  it("leaves other skills alone", () => {
    expect(k2Questions("counting_to_10", "easy", 0)).toBeNull();
    expect(k2Questions(null, "easy", 0)).toBeNull();
  });

  it("has no faith wording in K to 2 questions, so every faith mode sees the same questions", () => {
    const faith = /\b(god|jesus|bible|pray|prayer|lord|church|scripture)\b/i;
    for (const skill of K2_SKILL_NAMES) for (const level of LEVELS) for (const q of k2Pool(skill, level)) {
      expect(`${q.prompt} ${q.options.join(" ")} ${q.hint ?? ""}`, skill).not.toMatch(faith);
    }
  });
});

describe("NL-17 new hands-on activity types", () => {
  it("builds tens and ones, sound match and pattern activities with spoken prompts", () => {
    const kinds = new Set<string>();
    for (const subject of ["MATH", "READING", "CHARACTER", "SCIENCE"]) {
      for (let set = 0; set < 12; set++) {
        for (const q of newHandsOnQuestionsFor(subject, set, 2)) {
          kinds.add(q.activity.kind);
          expect(handsOnSpokenPrompt(q.activity, q.prompt).length).toBeGreaterThan(5);
          expect(handsOnAnswerMatches(q.activity, handsOnCorrectAnswer(q.activity))).toBe(true);
          expect(handsOnAnswerMatches(q.activity, "")).toBe(false);
          if (q.activity.kind !== "tens") {
            for (const it of q.activity.items) expect(DRAWN.has(it.picture), it.picture).toBe(true);
            if (q.activity.kind === "pattern") for (const p of q.activity.sequence) expect(DRAWN.has(p), p).toBe(true);
          }
        }
      }
    }
    expect([...kinds].sort()).toEqual(["pattern", "sound", "tens"]);
  });

  it("scores tens and ones by total, and describes the answer for parents", () => {
    const q = newHandsOnQuestionsFor("MATH", 0, 1)[0];
    expect(q.activity.kind).toBe("tens");
    if (q.activity.kind !== "tens") return;
    const t = q.activity.target;
    expect(handsOnAnswerMatches(q.activity, `0,${t}`)).toBe(true);
    expect(handsOnAnswerMatches(q.activity, `${Math.floor(t / 10)},${t % 10}`)).toBe(true);
    expect(handsOnAnswerMatches(q.activity, `${Math.floor(t / 10)},${t % 10 + 1}`)).toBe(false);
    expect(describeHandsOnAnswer(q.activity, "1,2")).toBe("1 ten and 2 ones (12)");
  });

  it("sound match answers really start with the sound", () => {
    for (let set = 0; set < 12; set++) {
      const q = newHandsOnQuestionsFor("READING", set, 1)[0];
      if (q.activity.kind !== "sound") throw new Error("expected sound");
      const answer = q.activity.items.find((it) => it.id === q.activity.answerId)!;
      expect(answer.picture[0].toUpperCase()).toBe(q.activity.letter);
      for (const it of q.activity.items) if (it.id !== q.activity.answerId) expect(it.picture[0].toUpperCase()).not.toBe(q.activity.letter);
    }
  });

  it("pattern answers continue the pattern", () => {
    for (let set = 0; set < 9; set++) {
      const q = newHandsOnQuestionsFor("CHARACTER", set, 1)[0];
      if (q.activity.kind !== "pattern") throw new Error("expected pattern");
      const seq = q.activity.sequence;
      const answer = q.activity.items.find((it) => it.id === q.activity.answerId)!.picture;
      const period = seq[0] === seq[1] ? 3 : 2;
      expect(answer).toBe(seq[seq.length - period]);
    }
  });
});
