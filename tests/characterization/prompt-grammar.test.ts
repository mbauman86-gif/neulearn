import { describe, it, expect } from "vitest";
import { COUNTABLE_OBJECTS } from "../../shared/countables";
import { nounForCount, withArticle } from "../../shared/grammar";
import {
  HANDS_ON_BASKET_OBJECTS, MATCH_DISPLAY_PROMPT, basketQuestion, describeHandsOnAnswer,
  handsOnDisplayPrompt, handsOnItemNames, handsOnQuestionsFor, handsOnSpokenPrompt, withHandsOnWording,
} from "../../shared/handsOn";
import { FALLBACK_SETS, fallbackCheckForDifficulty } from "../../server/difficultyQuestions";

// Written out independently so a new item must have its expected plural checked here.
const PLURALS: Record<string, string> = {
  apple: "apples", star: "stars", duck: "ducks", flower: "flowers", ball: "balls", fish: "fish",
  "red circle": "red circles", "blue square": "blue squares", "red star": "red stars", "blue circle": "blue circles",
  "yellow circle": "yellow circles", "green square": "green squares", "purple circle": "purple circles", "orange square": "orange squares", "yellow square": "yellow squares",
  "green triangle": "green triangles", "yellow star": "yellow stars",
  sun: "suns", map: "maps", mop: "mops", bus: "buses",
  dog: "dogs", cat: "cats", hat: "hats", cup: "cups", tree: "trees", bed: "beds",
  sheep: "sheep", mouse: "mice", strawberry: "strawberries", box: "boxes", fox: "foxes",
  peach: "peaches", dish: "dishes", leaf: "leaves", child: "children", goose: "geese",
  tooth: "teeth", foot: "feet", deer: "deer", bunny: "bunnies", butterfly: "butterflies",
  key: "keys", glass: "glasses", berry: "berries", tomato: "tomatoes",
};

function collectHandsOn() {
  return ["MATH", "READING", "SCIENCE", "CHARACTER"].flatMap((subject) =>
    Array.from({ length: 60 }, (_, i) => handsOnQuestionsFor(subject, i, 3)).flat(),
  );
}

function badGrammar(text: string): string[] {
  const found: string[] = [];
  const words = text.toLowerCase();
  for (const [one, many] of Object.entries(PLURALS)) {
    if (one !== many && new RegExp("(?:^|[^a-z0-9])(?:1|one) " + many + "(?:$|[^a-z])").test(words)) found.push(text);
  }
  for (const m of words.matchAll(/(?:^|[^a-z-])(a|an) ([a-z]+)/g)) {
    const vowel = /^[aeiou]/.test(m[2]);
    if ((m[1] === "a" && vowel && !["one", "once", "unicorn"].includes(m[2])) || (m[1] === "an" && !vowel && !["hour", "honest"].includes(m[2]))) found.push(m[0].trim());
  }
  return found;
}

describe("hands-on and lesson grammar", () => {
  it("gives every countable and hands-on item its right singular and plural", () => {
    const items = new Set<string>([...COUNTABLE_OBJECTS, ...HANDS_ON_BASKET_OBJECTS, ...handsOnItemNames()]);
    expect(items.size).toBeGreaterThan(COUNTABLE_OBJECTS.length);
    for (const item of Array.from(items)) {
      expect(PLURALS[item], "expected plural for " + item).toBeDefined();
      for (const n of [0, 1, 2, 5]) {
        const noun = PLURALS[item];
        const expected = n === 1 ? item : noun;
        expect(nounForCount(item, n)).toBe(expected);
        const q = basketQuestion("test", n, item);
        expect(q.prompt).toBe("Put " + n + " " + expected + " in the basket.");
        expect(handsOnSpokenPrompt(q.activity, q.prompt)).toBe(q.prompt);
        expect(handsOnDisplayPrompt(q.activity, q.prompt)).toBe(q.prompt);
        expect(describeHandsOnAnswer(q.activity, String(n))).toBe(n + " " + expected + " in the basket");
      }
      const adding = basketQuestion("test", 3, item, [1, 2]);
      expect(adding.prompt).toBe("Put 1 " + item + " in the basket, then 2 more.");
      const addingMany = basketQuestion("test", 3, item, [2, 1]);
      expect(addingMany.prompt).toBe("Put 2 " + PLURALS[item] + " in the basket, then 1 more.");
    }
  });

  it("handles irregular plurals and articles by sound", () => {
    for (const [one, many] of Object.entries(PLURALS)) {
      expect(nounForCount(one, 1)).toBe(one);
      expect(nounForCount(one, 3)).toBe(many);
    }
    expect(withArticle("apple")).toBe("an apple");
    expect(withArticle("cat")).toBe("a cat");
    expect(withArticle("unicorn")).toBe("a unicorn");
    expect(withArticle("hour")).toBe("an hour");
    expect(withArticle("orange square")).toBe("an orange square");
  });

  it("repairs the wording of saved lessons without changing the question or answer", () => {
    const original = basketQuestion("saved", 5, "fish");
    const saved = { ...original, prompt: "Put 5 fishs in the basket." };
    const fixed = withHandsOnWording(saved);
    expect(fixed.prompt).toBe("Put 5 fish in the basket.");
    expect(fixed.activity).toBe(saved.activity);
    expect(fixed.correctAnswer).toBe(saved.correctAnswer);
    expect(fixed.questionId).toBe(saved.questionId);
    expect(saved.prompt).toBe("Put 5 fishs in the basket.");

    const apple = handsOnQuestionsFor("READING", 3, 1)[0];
    expect(apple.activity.kind).toBe("match");
    const oldApple = { ...apple, hint: "Listen again: apple. Which picture is a apple?" };
    expect(withHandsOnWording(oldApple).hint).toBe("Listen again: apple. Which picture is an apple?");
    const tile = { questionId: "q1", prompt: "What is 1 + 1?" };
    expect(withHandsOnWording(tile)).toBe(tile);
  });

  it("shows only a listening instruction for every match question and still speaks the word", () => {
    const matches = collectHandsOn().filter((q) => q.activity.kind === "match");
    expect(matches.length).toBeGreaterThan(0);
    for (const q of matches) {
      if (q.activity.kind !== "match") continue;
      const word = q.activity.word;
      const shown = handsOnDisplayPrompt(q.activity, q.prompt);
      expect(shown).toBe(MATCH_DISPLAY_PROMPT);
      expect(shown.toLowerCase()).not.toContain(word.toLowerCase());
      expect(handsOnSpokenPrompt(q.activity, q.prompt)).toContain(word);
      expect(q.hint).toBe("Listen again: " + word + ". Which picture is " + (word === "apple" ? "an " : "a ") + word + "?");
    }
  });

  it("keeps article and count errors out of hands-on and built-in lesson prompts", () => {
    const texts: string[] = [];
    for (const q of collectHandsOn()) texts.push(q.prompt, q.hint);
    for (const subject of ["MATH", "READING", "SCIENCE", "CHARACTER"]) {
      for (const level of ["easy", "medium", "hard"] as const) {
        for (let set = 0; set < FALLBACK_SETS; set++) {
          for (const q of fallbackCheckForDifficulty(subject, "", level, set).questions) {
            texts.push(q.prompt, q.hint ?? "");
            if (q.countables) expect(COUNTABLE_OBJECTS as readonly string[]).toContain(q.countables.object);
          }
        }
      }
    }
    expect(texts.length).toBeGreaterThan(0);
    expect(badGrammar("Put 1 apples and a apple and an cat.")).toEqual(["Put 1 apples and a apple and an cat.", "a apple", "an cat"]);
    for (const text of texts) expect(badGrammar(text), text).toEqual([]);
  });
});
