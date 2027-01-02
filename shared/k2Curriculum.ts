/**
 * K to 2 skill questions (NL-17).
 *
 * Before this file, built-in questions were picked by subject only, so every math skill
 * asked "What is a + b?" and every reading skill asked the same letter sounds and rhymes.
 * A few reading skills used template banks that never changed between visits.
 *
 * Now each K to 2 skill has its own pool of at least 9 questions per difficulty. Each
 * lesson shows 3 of them, and the next lesson on that skill moves on by 3, so a skill
 * shows fresh questions for 3 lessons before the pool starts again.
 *
 * Pre-reader safe: every question is a spoken prompt with tappable choices (numbers,
 * letters, short words or pictures). Nothing needs typing.
 *
 * Math questions are built from numbers by code and carry a `check` formula so a test
 * can recompute the answer on its own. Reading, science and character questions are
 * written by hand or built from checked word lists.
 *
 * Pure data and pure functions, no database import.
 */
import type { DifficultyLevel } from "./schema";
import type { Countables } from "./countables";

export type K2Level = DifficultyLevel;
const LEVELS: K2Level[] = ["easy", "medium", "hard"];

export type K2MathCheck =
  | { kind: "value"; n: number } // the answer is n (counting, how many)
  | { kind: "next"; n: number; step: number } // counting on from n by step
  | { kind: "before"; n: number }
  | { kind: "add"; a: number; b: number }
  | { kind: "sub"; a: number; b: number }
  | { kind: "missingAddend"; a: number; total: number } // a + ? = total
  | { kind: "compareBigger"; a: number; b: number }
  | { kind: "compareSmaller"; a: number; b: number }
  | { kind: "tens"; n: number }
  | { kind: "ones"; n: number }
  | { kind: "hundreds"; n: number }
  | { kind: "placeValue"; h: number; t: number; o: number }
  | { kind: "oddEven"; n: number } // answer "odd" or "even"
  | { kind: "array"; rows: number; cols: number }
  | { kind: "twoStep"; a: number; b: number; c: number; op: "++" | "+-" | "-+" }
  | { kind: "lengthDiff"; a: number; b: number }
  | { kind: "money"; coins: number[] } // cents
  | { kind: "sides"; shape: string };

export interface K2Question {
  questionId: string;
  prompt: string;
  type: "choice";
  options: string[];
  correctAnswer: string;
  hint?: string;
  countables?: Countables;
  check?: K2MathCheck;
  why?: string;
}

export function k2MathAnswer(c: K2MathCheck): string {
  switch (c.kind) {
    case "value": return String(c.n);
    case "next": return String(c.n + c.step);
    case "before": return String(c.n - 1);
    case "add": return String(c.a + c.b);
    case "sub": return String(c.a - c.b);
    case "missingAddend": return String(c.total - c.a);
    case "compareBigger": return String(Math.max(c.a, c.b));
    case "compareSmaller": return String(Math.min(c.a, c.b));
    case "tens": return String(Math.floor(c.n / 10) % 10);
    case "ones": return String(c.n % 10);
    case "hundreds": return String(Math.floor(c.n / 100));
    case "placeValue": return String(c.h * 100 + c.t * 10 + c.o);
    case "oddEven": return c.n % 2 === 0 ? "even" : "odd";
    case "array": return String(c.rows * c.cols);
    case "twoStep": {
      if (c.op === "++") return String(c.a + c.b + c.c);
      if (c.op === "+-") return String(c.a + c.b - c.c);
      return String(c.a - c.b + c.c);
    }
    case "lengthDiff": return String(Math.abs(c.a - c.b));
    case "money": return String(c.coins.reduce((s, x) => s + x, 0));
    case "sides": return String(SHAPE_SIDES[c.shape]);
  }
}

const SHAPE_SIDES: Record<string, number> = { circle: 0, triangle: 3, square: 4, rectangle: 4, hexagon: 6 };

/** Small deterministic mixer so each skill and level gets its own steady order. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rotate<T>(list: T[], by: number): T[] {
  if (list.length === 0) return list;
  const k = ((by % list.length) + list.length) % list.length;
  return [...list.slice(k), ...list.slice(0, k)];
}

/** Number choices: the answer plus nearby wrong answers, all different and not negative. */
function numberOptions(answer: number, seed: number, spread: number[] = [1, 2, 3]): string[] {
  const opts = new Set<number>([answer]);
  const order = rotate(spread, seed);
  for (const d of order) {
    if (opts.size >= 3) break;
    const up = answer + d;
    const down = answer - d;
    const pick = (seed + d) % 2 === 0 ? [up, down] : [down, up];
    for (const p of pick) if (p >= 0 && !opts.has(p) && opts.size < 3) opts.add(p);
  }
  for (let d = 4; opts.size < 3; d++) if (!opts.has(answer + d)) opts.add(answer + d);
  return rotate(Array.from(opts).map(String), seed % 3);
}

const OBJECTS = ["apple", "star", "duck", "flower", "ball", "fish"];
const noun = (o: string, n: number) => (n === 1 ? o : o + "s");

type MQ = { prompt: string; check: K2MathCheck; hint: string; options?: string[]; countables?: Countables };

function mathQ(skill: string, level: K2Level, i: number, m: MQ): K2Question {
  const answer = k2MathAnswer(m.check);
  const options = m.options ?? numberOptions(Number(answer), hash(skill + level + i));
  return {
    questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
    prompt: m.prompt,
    type: "choice",
    options,
    correctAnswer: answer,
    hint: m.hint,
    ...(m.countables ? { countables: m.countables } : {}),
    check: m.check,
  };
}

type TextQ = [prompt: string, options: string[], answer: string, hint: string];

function textPool(skill: string, level: K2Level, items: TextQ[]): K2Question[] {
  return items.map(([prompt, options, correctAnswer, hint], i) => ({
    questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
    prompt,
    type: "choice",
    options,
    correctAnswer,
    hint,
  }));
}

const POOL = 9;
const CANDIDATES = 60;
const LESSON_SIZE = 3;

// ---------------------------------------------------------------- MATH

const L = (level: K2Level) => LEVELS.indexOf(level);

function countPool(skill: string, level: K2Level, mode: "howMany" | "next" | "before" | "write"): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const o = OBJECTS[(i + lv) % OBJECTS.length];
    if (mode === "howMany") {
      const max = [5, 10, 20][lv];
      const n = 1 + ((i + lv * 3) % max);
      return mathQ(skill, level, i, {
        prompt: Math.floor(i / max) % 2 === 1 ? `Count the ${noun(o, n)}. How many?` : `How many ${noun(o, n)} are there?`,
        check: { kind: "value", n },
        hint: `Touch each ${o} once as you count: 1, 2, 3.`,
        countables: { object: o, groups: [n] },
      });
    }
    if (mode === "write") {
      const max = [5, 10, 20][lv];
      const n = (i + lv * 3) % (max + 1);
      const alt = Math.floor(i / (max + 1)) % 2 === 1;
      return mathQ(skill, level, i, {
        prompt: alt ? `Find the number ${n}.` : `Which number is ${n}?`,
        check: { kind: "value", n },
        hint: `Count up from 0 until you reach ${n}.`,
      });
    }
    if (mode === "before") {
      const n = 2 + ((i + lv * 7) % [8, 18, 60][lv]);
      return mathQ(skill, level, i, {
        prompt: `What number comes just before ${n}?`,
        check: { kind: "before", n },
        hint: `Count: ${n - 2}, ${n - 1}, ${n}. Which one is just before ${n}?`,
      });
    }
    // next
    const byTens = lv === 2 && i % 2 === 1;
    const step = byTens ? 10 : 1;
    const n = byTens ? 10 * (1 + (Math.floor(i / 2) % 8)) : (i + lv * 5) % [10, 20, 99][lv];
    return mathQ(skill, level, i, {
      prompt: byTens ? `Count by tens: ${n}, ${n + 10}, what comes next?` : `What number comes next: ${n}, ${n + 1}, ...?`,
      check: { kind: "next", n: n + step, step },
      hint: byTens ? `Counting by tens adds 10 each time.` : `Count on one more: ${n + 1}, ${n + 2}.`,
    });
  });
}

function comparePool(skill: string, level: K2Level, written: boolean): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const top = written ? [10, 20, 99][lv] : [5, 10, 20][lv];
    let a = 1 + ((i * 3 + lv + 2) % top);
    let b = 1 + ((i * 5 + 4 + lv * 2) % top);
    if (a === b) b = a === top ? a - 1 : a + 1;
    const bigger = i % 2 === 0;
    const check: K2MathCheck = bigger ? { kind: "compareBigger", a, b } : { kind: "compareSmaller", a, b };
    return mathQ(skill, level, i, {
      prompt: `Which number is ${bigger ? "bigger" : "smaller"}: ${a} or ${b}?`,
      check,
      hint: `Count up. The number you say later is bigger.`,
      options: rotate([String(a), String(b)], i % 2),
    });
  });
}

function addPool(skill: string, level: K2Level, within: [number, number, number], story: boolean): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const max = within[lv];
    const pairs: Array<[number, number]> = [];
    for (let x = 1; x < max; x++) for (let y = 1; x + y <= max; y++) pairs.push([x, y]);
    const [a, b] = pairs[(i + lv * 3) % pairs.length];
    const o = OBJECTS[(i + 1) % OBJECTS.length];
    const small = a + b <= 20;
    return mathQ(skill, level, i, {
      prompt: story
        ? `You have ${a} ${noun(o, a)}. You get ${b} more. How many ${noun(o, a + b)} do you have now?`
        : `What is ${a} + ${b}?`,
      check: { kind: "add", a, b },
      hint: `Start at ${Math.max(a, b)} and count up ${Math.min(a, b)} more.`,
      ...(small && !story ? { countables: { object: o, groups: [a, b] } } : {}),
    });
  });
}

function subPool(skill: string, level: K2Level, within: [number, number, number], story: boolean): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const max = within[lv];
    const pairs: Array<[number, number]> = [];
    for (let x = 2; x <= max; x++) for (let y = 1; y < x; y++) pairs.push([x, y]);
    const [a, b] = pairs[(i + lv * 2) % pairs.length];
    const o = OBJECTS[(i + 3) % OBJECTS.length];
    return mathQ(skill, level, i, {
      prompt: story
        ? `You have ${a} ${noun(o, a)}. You give away ${b}. How many ${noun(o, a - b)} are left?`
        : `What is ${a} - ${b}?`,
      check: { kind: "sub", a, b },
      hint: `Start at ${a} and count back ${b}.`,
    });
  });
}

function addSubPool(skill: string, level: K2Level, within: [number, number, number]): K2Question[] {
  const adds = addPool(skill, level, within, false);
  const subs = subPool(skill, level, within, false);
  return Array.from({ length: CANDIDATES }, (_, i) => (i % 2 === 0 ? adds[i] : subs[i])).map((q, i) => ({
    ...q,
    questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
  }));
}

function makeTenPool(skill: string, level: K2Level, decompose: boolean): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    if (decompose) {
      const total = 3 + ((i + lv * 2) % 8);
      const part = 1 + ((i * 2 + lv) % (total - 1));
      return mathQ(skill, level, i, {
        prompt: `${total} is ${part} and what?`,
        check: { kind: "missingAddend", a: part, total },
        hint: `Put ${total} counters in a row. Cover ${part}. Count the rest.`,
      });
    }
    const a = lv === 0 ? 1 + (i % 9) : 1 + ((i * 4 + lv) % 9);
    return mathQ(skill, level, i, {
      prompt: `${a} and what make 10?`,
      check: { kind: "missingAddend", a, total: 10 },
      hint: `Hold up ${a} fingers. How many more fingers make 10?`,
    });
  });
}

function unknownAddendPool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const total = 4 + ((i + lv * 3) % [5, 7, 16][lv]);
    const a = 1 + ((i * 2) % (total - 1));
    return mathQ(skill, level, i, {
      prompt: `${a} + ? = ${total}. What is missing?`,
      check: { kind: "missingAddend", a, total },
      hint: `Count up from ${a} to ${total}. How many steps did you take?`,
    });
  });
}

function commutativePool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const a = 1 + ((i + lv) % [5, 9, 12][lv]);
    const b = 1 + ((Math.floor(i / 2) + 1 + lv) % [4, 8, 9][lv]);
    if (i % 3 === 2) {
      return mathQ(skill, level, i, {
        prompt: `${a} + ${b} = ${b} + what?`,
        check: { kind: "value", n: a },
        hint: `Swapping the two numbers gives the same sum. What number is missing?`,
      });
    }
    return mathQ(skill, level, i, {
      prompt: `${b} + ${a} is the same as ${a} + what?`,
      check: { kind: "value", n: b },
      hint: `Swapping the two numbers gives the same sum.`,
    });
  });
}

function tensOnesPool(skill: string, level: K2Level, hundreds: boolean): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    if (hundreds) {
      const h = 1 + ((i + lv) % 9);
      const t = (i * 3 + lv) % 10;
      const o = (i * 7 + 1) % 10;
      const n = h * 100 + t * 10 + o;
      const ask = i % 3;
      if (ask === 0) return mathQ(skill, level, i, { prompt: `How many hundreds are in ${n}?`, check: { kind: "hundreds", n }, hint: `Look at the first digit of ${n}.` });
      if (ask === 1) return mathQ(skill, level, i, { prompt: `How many tens are in the tens place of ${n}?`, check: { kind: "tens", n }, hint: `Look at the middle digit of ${n}.` });
      return mathQ(skill, level, i, {
        prompt: `${h} ${h === 1 ? "hundred" : "hundreds"}, ${t} ${t === 1 ? "ten" : "tens"} and ${o} ${o === 1 ? "one" : "ones"} make what number?`,
        check: { kind: "placeValue", h, t, o },
        hint: `Write the hundreds, then the tens, then the ones.`,
        options: rotate([String(n), String(h * 100 + o * 10 + t), String(t * 100 + h * 10 + o)].filter((v, k, arr) => arr.indexOf(v) === k), i).concat(
          new Set([String(n), String(h * 100 + o * 10 + t), String(t * 100 + h * 10 + o)]).size < 3 ? [String(n + 100)] : [],
        ),
      });
    }
    const t = 1 + ((i + lv) % 9);
    const o = (i * 3 + lv * 2) % 10;
    const n = t * 10 + o;
    const ask = i % 3;
    if (ask === 0) return mathQ(skill, level, i, { prompt: `How many tens are in ${n}?`, check: { kind: "tens", n }, hint: `The first digit tells how many tens.` });
    if (ask === 1) return mathQ(skill, level, i, { prompt: `How many ones are in ${n}?`, check: { kind: "ones", n }, hint: `The last digit tells how many ones.` });
    return mathQ(skill, level, i, {
      prompt: `${t} ${t === 1 ? "ten" : "tens"} and ${o} ${o === 1 ? "one" : "ones"} make what number?`,
      check: { kind: "placeValue", h: 0, t, o },
      hint: `${t} tens is ${t * 10}. Add ${o} ones.`,
      options: rotate(Array.from(new Set([String(n), String(o * 10 + t), String(n + 10)])), i).length === 3
        ? rotate(Array.from(new Set([String(n), String(o * 10 + t), String(n + 10)])), i)
        : rotate([String(n), String(n + 1), String(n + 10)], i),
    });
  });
}

function readWritePool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  const words = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  return Array.from({ length: CANDIDATES }, (_, i) => {
    if (lv === 0) {
      const n = (i + 1) % 11;
      return mathQ(skill, level, i, {
        prompt: `Which number is ${words[n]}?`,
        check: { kind: "value", n },
        hint: `Listen to the number word and find the digits.`,
      });
    }
    const h = lv === 1 ? 0 : 1 + (i % 9);
    const t = (i * 3 + 1) % 10;
    const o = (i * 7 + 2) % 10;
    const n = h * 100 + t * 10 + o;
    return mathQ(skill, level, i, {
      prompt: `${h > 0 ? `${h} ${h === 1 ? "hundred" : "hundreds"}, ` : ""}${t} ${t === 1 ? "ten" : "tens"} and ${o} ${o === 1 ? "one" : "ones"} make what number?`,
      check: { kind: "placeValue", h, t, o },
      hint: `Put the digits in order: hundreds, tens, ones.`,
    });
  });
}

const SHAPE_CLUES: Array<[string, string]> = [
  ["circle", "It is round and has no corners."],
  ["triangle", "It has 3 sides and 3 corners."],
  ["square", "It has 4 sides that are all the same length."],
  ["rectangle", "It has 4 sides, with 2 long sides and 2 short sides."],
  ["hexagon", "It has 6 sides."],
];

const SHAPE_CLUES_3: Record<string, string> = {
  circle: "You can roll it, and it has no straight sides.",
  triangle: "It has three straight sides.",
  square: "It has four equal sides and four corners.",
  rectangle: "It looks like a book cover.",
  hexagon: "Count its sides: it has six.",
};

const SHAPE_CLUES_2: Record<string, string> = {
  circle: "It looks like a ball or a coin.",
  triangle: "It looks like a slice of pizza.",
  square: "It looks like a window with equal sides.",
  rectangle: "It looks like a door.",
  hexagon: "It looks like one cell of a honeycomb.",
};

function shapePool(skill: string, level: K2Level, analyze: boolean): K2Question[] {
  const lv = L(level);
  const names = lv === 0 ? ["circle", "triangle", "square"] : lv === 1 ? ["circle", "triangle", "square", "rectangle"] : ["circle", "triangle", "square", "rectangle", "hexagon"];
  return Array.from({ length: CANDIDATES }, (_, i) => {
    if (!analyze && lv === 0 && i % 3 === 2 && i >= 9) {
      const shape = names[i % names.length];
      return mathQ(skill, level, i, {
        prompt: `How many sides does a ${shape} have?`,
        check: { kind: "sides", shape },
        hint: SHAPE_SIDES[shape] === 0 ? `A circle is round all the way around.` : `Trace around a ${shape} and count each straight side.`,
      });
    }
    if (i % 3 === 2) {
      const shape = names[(i + lv) % names.length];
      const corners = SHAPE_SIDES[shape];
      return mathQ(skill, level, i, {
        prompt: `How many corners does a ${shape} have?`,
        check: { kind: "sides", shape },
        hint: corners === 0 ? `A circle is round all the way around.` : `A corner is where two sides meet.`,
      });
    }
    if (analyze && i % 2 === 1) {
      const shape = names[(i + lv) % names.length];
      const sides = SHAPE_SIDES[shape];
      return mathQ(skill, level, i, {
        prompt: `How many sides does a ${shape} have?`,
        check: { kind: "sides", shape },
        hint: sides === 0 ? `A circle is round all the way around.` : `Trace around a ${shape} and count each straight side.`,
      });
    }
    const [shape, clue0] = SHAPE_CLUES.filter(([s]) => names.includes(s))[(i + lv) % names.length];
    const variant = Math.floor(i / names.length) % 3;
    const clue = variant === 1 && SHAPE_CLUES_2[shape] ? SHAPE_CLUES_2[shape] : variant === 2 && SHAPE_CLUES_3[shape] ? SHAPE_CLUES_3[shape] : clue0;
    const others = names.filter((s) => s !== shape);
    const options = rotate([shape, ...rotate(others, i).slice(0, lv === 0 ? 1 : 2)], i % 3);
    const q = mathQ(skill, level, i, {
      prompt: `Which shape is it? ${clue}`,
      check: { kind: "sides", shape },
      hint: clue,
      options,
    });
    return { ...q, correctAnswer: shape };
  }).map((q) => (q.prompt.startsWith("How many sides") && q.check?.kind === "sides" ? { ...q, correctAnswer: String(SHAPE_SIDES[q.check.shape]) } : q));
}

const POSITIONS: Array<[string, string]> = [
  ["on top of", "The cat is on top of the box."],
  ["under", "The ball is under the bed."],
  ["next to", "The dog sits next to the tree."],
  ["behind", "The duck is behind the rock."],
  ["in front of", "The bus is in front of the house."],
  ["inside", "The fish is inside the bowl."],
];
const POSITIONS_2: Record<string, string> = {
  "on top of": "The bird is on top of the rock.",
  under: "The puppy is under the table.",
  "next to": "The cup is next to the book.",
  behind: "The cat is behind the box.",
  "in front of": "The dog is in front of the tree.",
  inside: "The apple is inside the basket.",
};

function positionPool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const [word, scene0] = POSITIONS[(i + lv * 2) % POSITIONS.length];
    const scene = Math.floor((i + lv * 2) / POSITIONS.length) % 2 === 1 ? POSITIONS_2[word] : scene0;
    const others = POSITIONS.map(([w]) => w).filter((w) => w !== word);
    const options = rotate([word, ...rotate(others, i + lv).slice(0, lv === 0 ? 1 : 2)], i % 3);
    return {
      questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
      prompt: `Listen: ${scene} Where is it?`,
      type: "choice",
      options,
      correctAnswer: word,
      hint: `Listen again: ${scene}`,
    };
  });
}

function oddEvenPool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const n = 1 + ((i * 3 + lv * 4) % [10, 20, 60][lv]);
    return mathQ(skill, level, i, {
      prompt: `Is ${n} odd or even?`,
      check: { kind: "oddEven", n },
      hint: `Put ${n} in pairs of 2. If one is left alone, it is odd.`,
      options: rotate(["odd", "even"], i % 2),
    });
  });
}

function arrayPool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const rows = 2 + ((i + lv) % [2, 3, 4][lv]);
    const cols = 2 + ((Math.floor(i / [2, 3, 4][lv]) + lv) % [3, 4, 5][lv]);
    return mathQ(skill, level, i, {
      prompt: Math.floor(i / ([2, 3, 4][lv] * [3, 4, 5][lv])) % 2 === 1 ? `Count by ${cols}s: there are ${rows} groups of ${cols}. How many in all?` : `There are ${rows} rows with ${cols} in each row. How many are there?`,
      check: { kind: "array", rows, cols },
      hint: `Count by ${cols}s, ${rows} times.`,
    });
  });
}

function twoStepPool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const a = 3 + ((i * 2 + lv) % [6, 10, 20][lv]);
    const b = 1 + ((i + lv) % 5);
    const c = 1 + ((i * 3) % 4);
    const op: "++" | "+-" | "-+" = (["++", "+-", "-+"] as const)[i % 3];
    const o = OBJECTS[i % OBJECTS.length];
    const prompt =
      op === "++"
        ? `You have ${a} ${noun(o, a)}. You get ${b} more, then ${c} more. How many now?`
        : op === "+-"
          ? `You have ${a} ${noun(o, a)}. You get ${b} more, then give away ${c}. How many are left?`
          : `You have ${a} ${noun(o, a)}. You give away ${b}, then get ${c} more. How many now?`;
    return mathQ(skill, level, i, { prompt, check: { kind: "twoStep", a, b, c, op }, hint: `Do one step at a time.` });
  });
}

function lengthPool(skill: string, level: K2Level, diff: boolean): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    let a = 2 + ((i + lv) % [6, 10, 30][lv]);
    let b = 1 + ((Math.floor(i / 3) * 2 + i + 1) % [6, 10, 30][lv]);
    if (a === b) b += 1;
    if (diff) {
      return mathQ(skill, level, i, {
        prompt: `A red ribbon is ${a} cubes long. A blue ribbon is ${b} cubes long. How much longer is the ${a > b ? "red" : "blue"} ribbon?`,
        check: { kind: "lengthDiff", a, b },
        hint: `Find the difference between ${a} and ${b}.`,
      });
    }
    const longer = i % 2 === 0;
    return mathQ(skill, level, i, {
      prompt: `A red crayon is ${a} cubes long. A blue crayon is ${b} cubes long. Which crayon is ${longer ? "longer" : "shorter"}?`,
      check: { kind: "value", n: longer ? Math.max(a, b) : Math.min(a, b) },
      hint: `Compare ${a} and ${b}.`,
      options: rotate(["the red crayon", "the blue crayon"], i % 2),
    });
  }).map((q) => {
    if (q.check?.kind !== "value" || !q.options.includes("the red crayon")) return q;
    const m = q.prompt.match(/red crayon is (\d+) cubes long\. A blue crayon is (\d+) cubes long\. Which crayon is (longer|shorter)/);
    if (!m) return q;
    const a = Number(m[1]);
    const b = Number(m[2]);
    const want = Number(q.correctAnswer);
    const red = a === want && (a !== b);
    return { ...q, correctAnswer: red ? "the red crayon" : "the blue crayon" };
  });
}

function measureUnitsPool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const n = 2 + ((i + lv) % [5, 8, 12][lv]);
    const o = ["paper clip", "cube", "block"][i % 3];
    return mathQ(skill, level, i, {
      prompt: `A pencil is as long as ${n} ${o}s. How many ${o}s long is the pencil?`,
      check: { kind: "value", n },
      hint: `Count the ${o}s from one end to the other.`,
    });
  });
}

function timePool(skill: string, level: K2Level, fiveMin: boolean): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const h = 1 + ((i + lv * 3) % 12);
    if (!fiveMin || lv === 0) {
      const answer = `${h} o'clock`;
      const options = rotate([answer, `${(h % 12) + 1} o'clock`, `${((h + 10) % 12) + 1} o'clock`], i % 3);
      return mathQ(skill, level, i, {
        prompt: `The short hand points to ${h} and the long hand points to 12. What time is it?`,
        check: { kind: "value", n: h },
        hint: `When the long hand is on 12, it is o'clock. Read the short hand.`,
        options,
      });
    }
    const m = lv === 1 ? (i % 2 === 0 ? 30 : 0) : 5 * (1 + (i % 11));
    const mm = String(m).padStart(2, "0");
    const answer = `${h}:${mm}`;
    const other1 = `${h}:${String((m + 15) % 60).padStart(2, "0")}`;
    const other2 = `${(h % 12) + 1}:${mm}`;
    return mathQ(skill, level, i, {
      prompt: `The hour hand is on ${h}${m === 0 ? "" : ", and it is past " + h}. The minute hand shows ${m} minutes. What time is it?`,
      check: { kind: "value", n: m },
      hint: `Count the minutes by fives around the clock.`,
      options: rotate([answer, other1, other2], i % 3),
    });
  }).map((q) => {
    const oclock = q.prompt.match(/short hand points to (\d+)/);
    if (oclock) return { ...q, correctAnswer: `${oclock[1]} o'clock` };
    const h = q.prompt.match(/hour hand is on (\d+)/);
    const mins = q.prompt.match(/shows (\d+) minutes/);
    if (h && mins) return { ...q, correctAnswer: `${h[1]}:${mins[1].padStart(2, "0")}` };
    return q;
  });
}

const COIN_NAMES: Record<number, string> = { 1: "penny", 5: "nickel", 10: "dime", 25: "quarter" };

function moneyPool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    let coins: number[];
    if (lv === 0) coins = Array.from({ length: 1 + (i % 9) }, () => 1);
    else if (lv === 1) {
      const k = i % 3;
      coins = k === 0 ? Array.from({ length: 1 + (Math.floor(i / 3) % 3) }, () => 5).concat(Array.from({ length: i % 4 }, () => 1))
        : k === 1 ? [10, ...Array.from({ length: Math.floor(i / 3) % 5 }, () => 1)]
        : [10, 5, ...Array.from({ length: Math.floor(i / 3) % 3 }, () => 1)];
    } else {
      const k = i % 4;
      const q = 1 + (Math.floor(i / 4) % 2);
      coins = k === 0 ? [...Array.from({ length: q }, () => 25), 10, ...Array.from({ length: i % 3 }, () => 5)]
        : k === 1 ? [...Array.from({ length: q }, () => 25), ...Array.from({ length: 1 + (Math.floor(i / 4) % 4) }, () => 1)]
        : k === 2 ? [...Array.from({ length: q }, () => 25), 5, 10]
        : [...Array.from({ length: q }, () => 25), 10, 10, ...Array.from({ length: i % 2 }, () => 1)];
    }
    const counts = new Map<number, number>();
    for (const c of coins) counts.set(c, (counts.get(c) ?? 0) + 1);
    const said = Array.from(counts).map(([c, k]) => `${k} ${k > 1 ? (c === 1 ? "pennies" : COIN_NAMES[c] + "s") : COIN_NAMES[c]}`).join(" and ");
    const total = coins.reduce((s, x) => s + x, 0);
    return mathQ(skill, level, i, {
      prompt: `You have ${said}. How many cents is that?`,
      check: { kind: "money", coins },
      hint: `A penny is 1 cent, a nickel is 5, a dime is 10 and a quarter is 25.`,
      options: numberOptions(total, i + lv, lv === 0 ? [1, 2] : [5, 1, 10]),
    });
  });
}

// ---------------------------------------------------------------- READING

/** Words with a picture, grouped by first sound. Only sounds with 2 or more pictures. */
const SOUND_PICTURES: Record<string, { sound: string; words: string[] }> = {
  b: { sound: "buh", words: ["ball", "bus", "bed", "book", "bunny"] },
  s: { sound: "sss", words: ["sun", "star", "seed"] },
  f: { sound: "fff", words: ["fish", "flower", "fox"] },
  h: { sound: "huh", words: ["hat", "heart"] },
  m: { sound: "mmm", words: ["map", "mop"] },
  d: { sound: "duh", words: ["duck", "dog"] },
  c: { sound: "kuh", words: ["cup", "cat"] },
  t: { sound: "tuh", words: ["tree"] },
  p: { sound: "puh", words: ["pig", "puppy"] },
  r: { sound: "rrr", words: ["rock"] },
  l: { sound: "lll", words: ["lantern"] },
  w: { sound: "wuh", words: ["water"] },
};
const SOUND_KEYS = Object.keys(SOUND_PICTURES);

function pickDistractors(answer: string, pool: string[], seed: number, count: number): string[] {
  const others = pool.filter((w) => w !== answer);
  return rotate(others, seed).slice(0, count);
}

function beginningSoundPool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  const letters = ["b", "s", "f", "m", "d", "c", "h", "p", "t"];
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const letter = letters[(i + lv * 3) % letters.length];
    const info = SOUND_PICTURES[letter];
    const word = info.words[i % info.words.length];
    const others = letters.filter((l) => l !== letter);
    const options = rotate([letter.toUpperCase(), ...pickDistractors(letter, others, i + lv, lv === 0 ? 1 : 2).map((l) => l.toUpperCase())], i % 3);
    return {
      questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
      prompt: `Which letter does '${word}' start with?`,
      type: "choice",
      options,
      correctAnswer: letter.toUpperCase(),
      hint: `Say '${word}' slowly. The first sound is ${info.sound}.`,
    };
  });
}

function letterSoundPool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  const letters = ["s", "m", "b", "f", "t", "d", "p", "h", "c", "r", "l", "w"];
  const sounds: Record<string, string> = { s: "sss", m: "mmm", b: "buh", f: "fff", t: "tuh", d: "duh", p: "puh", h: "huh", c: "kuh", r: "rrr", l: "lll", w: "wuh" };
  return Array.from({ length: CANDIDATES }, (_, i) => {
    if (lv === 2 && i % 2 === 1) {
      // Hard: hear the letter and pick the picture that starts with its sound.
      const letter = ["b", "s", "f", "m", "d", "c", "h", "p"][i % 8];
      const info = SOUND_PICTURES[letter];
      const answer = info.words[i % info.words.length];
      const otherKeys = SOUND_KEYS.filter((k) => k !== letter);
      const wrong = pickDistractors(letter, otherKeys, i, 2).map((k) => SOUND_PICTURES[k].words[0]);
      return {
        questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
        prompt: `Which picture starts with the ${sounds[letter]} sound, like the letter ${letter.toUpperCase()}?`,
        type: "choice",
        options: rotate([answer, ...wrong], i % 3),
        correctAnswer: answer,
        hint: `${letter.toUpperCase()} says ${sounds[letter]}. Say each picture's name and listen to the start.`,
      };
    }
    const letter = letters[(i + lv) % letters.length];
    const others = letters.filter((l) => l !== letter);
    return {
      questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
      prompt: `Which letter makes the ${sounds[letter]} sound?`,
      type: "choice",
      options: rotate([letter.toUpperCase(), ...pickDistractors(letter, others, i, lv === 0 ? 1 : 2).map((l) => l.toUpperCase())], i % 3),
      correctAnswer: letter.toUpperCase(),
      hint: `The letter ${letter.toUpperCase()} says ${sounds[letter]}.`,
    };
  });
}

const RHYMES: Array<[string, string, string[]]> = [
  ["cat", "hat", ["dog", "sun", "pig"]],
  ["pig", "dig", ["cup", "bed", "map"]],
  ["sun", "run", ["map", "leg", "bed"]],
  ["hop", "mop", ["bed", "fish", "sun"]],
  ["red", "bed", ["cup", "pig", "map"]],
  ["bug", "hug", ["cat", "ten", "sun"]],
  ["fan", "van", ["fox", "bus", "pig"]],
  ["cake", "lake", ["cup", "dog", "bed"]],
  ["star", "car", ["sun", "hat", "pig"]],
  ["king", "ring", ["cat", "mop", "bed"]],
  ["boat", "coat", ["fish", "sun", "pig"]],
  ["ball", "tall", ["bed", "cup", "sun"]],
];

function rhymePool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const [word, rhyme, wrong] = RHYMES[(i + lv * 3) % RHYMES.length];
    return {
      questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
      prompt: `Which word rhymes with '${word}'?`,
      type: "choice",
      options: rotate([rhyme, ...wrong.slice(0, lv === 0 ? 1 : 2)], i % 3),
      correctAnswer: rhyme,
      hint: `Rhyming words end with the same sound. Say '${word}' and listen to the end.`,
    };
  });
}

const SYLLABLES: Array<[string, number]> = [
  ["cat", 1], ["dog", 1], ["apple", 2], ["happy", 2], ["banana", 3], ["elephant", 3],
  ["sun", 1], ["rabbit", 2], ["butterfly", 3], ["tiger", 2], ["fish", 1], ["umbrella", 3],
  ["dinosaur", 3], ["puppy", 2], ["book", 1], ["computer", 3], ["monkey", 2], ["octopus", 3],
];

function syllablePool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const [word, n] = SYLLABLES[(i * 2 + lv * 5) % SYLLABLES.length];
    return {
      questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
      prompt: `Clap the beats in '${word}'. How many beats?`,
      type: "choice",
      options: rotate(Array.from(new Set([String(n), String(n === 1 ? 2 : n - 1), String(n + 1)])), i % 3),
      correctAnswer: String(n),
      hint: `Say '${word}' slowly and clap each beat.`,
    };
  });
}

const CVC: Array<[string, string, string[]]> = [
  ["c-a-t", "cat", ["cot", "cut"]],
  ["d-o-g", "dog", ["dig", "dug"]],
  ["s-u-n", "sun", ["sin", "sit"]],
  ["p-i-g", "pig", ["peg", "pug"]],
  ["h-a-t", "hat", ["hot", "hut"]],
  ["b-e-d", "bed", ["bad", "bid"]],
  ["m-a-p", "map", ["mop", "mud"]],
  ["b-u-s", "bus", ["boss", "bass"]],
  ["c-u-p", "cup", ["cap", "cop"]],
  ["h-e-n", "hen", ["hat", "hit"]],
  ["f-o-x", "fox", ["fix", "fax"]],
  ["v-a-n", "van", ["vine", "vet"]],
];

function cvcPool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const [sounds, word, wrong] = CVC[(i + lv * 4) % CVC.length];
    if (lv === 0) {
      return {
        questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
        prompt: `Put the sounds together: ${sounds}. What word is it?`,
        type: "choice",
        options: rotate([word, wrong[0]], i % 2),
        correctAnswer: word,
        hint: `Say each sound, then slide them together: ${sounds}.`,
      };
    }
    return {
      questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
      prompt: lv === 1 ? `Put the sounds together: ${sounds}. What word is it?` : `Which word is made of the sounds ${sounds}?`,
      type: "choice",
      options: rotate([word, ...wrong], i % 3),
      correctAnswer: word,
      hint: `Say each sound, then slide them together: ${sounds}.`,
    };
  });
}

const SHORT_VOWELS: Array<[string, string]> = [["a", "apple"], ["e", "egg"], ["i", "igloo"], ["o", "octopus"], ["u", "umbrella"]];

function shortVowelPool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  const vowels = SHORT_VOWELS.map(([v]) => v);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    if (lv >= 1 && i % 2 === 1) {
      const [sounds, word] = CVC[(i + lv) % CVC.length];
      const mid = sounds.split("-")[1];
      return {
        questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
        prompt: `Which vowel do you hear in the middle of '${word}'?`,
        type: "choice",
        options: rotate([mid, ...pickDistractors(mid, vowels, i, lv === 1 ? 1 : 2)], i % 3),
        correctAnswer: mid,
        hint: `Say '${word}' slowly and listen to the middle sound.`,
      };
    }
    const [v, word] = SHORT_VOWELS[(i + lv) % SHORT_VOWELS.length];
    if (lv === 0 && i >= SHORT_VOWELS.length) {
      return {
        questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
        prompt: `'${word}' starts with which vowel sound?`,
        type: "choice",
        options: rotate([v, ...pickDistractors(v, vowels, i + 2, 1)], i % 2),
        correctAnswer: v,
        hint: `Say '${word}'. Listen to the first sound.`,
      };
    }
    return {
      questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
      prompt: `Which letter makes the short sound in '${word}'?`,
      type: "choice",
      options: rotate([v, ...pickDistractors(v, vowels, i + 1, lv === 0 ? 1 : 2)], i % 3),
      correctAnswer: v,
      hint: `'${word}' starts with the short ${v} sound.`,
    };
  });
}

const SOUND_ISOLATION: Array<[string, "first" | "last", string]> = [
  ["sun", "first", "s"], ["sun", "last", "n"], ["map", "first", "m"], ["map", "last", "p"],
  ["dog", "last", "g"], ["fish", "first", "f"], ["hat", "last", "t"], ["bus", "first", "b"],
  ["cup", "last", "p"], ["red", "first", "r"], ["pig", "last", "g"], ["top", "first", "t"],
  ["bed", "last", "d"], ["fox", "first", "f"], ["cat", "last", "t"], ["log", "first", "l"],
];

function soundIsolationPool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  const letters = ["s", "n", "m", "p", "g", "f", "t", "b", "r", "d", "l"];
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const [word, pos, letter] = SOUND_ISOLATION[(i + lv * 5) % SOUND_ISOLATION.length];
    return {
      questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
      prompt: `What is the ${pos} sound in '${word}'? Pick the letter.`,
      type: "choice",
      options: rotate([letter.toUpperCase(), ...pickDistractors(letter, letters, i, lv === 0 ? 1 : 2).map((l) => l.toUpperCase())], i % 3),
      correctAnswer: letter.toUpperCase(),
      hint: `Say '${word}' slowly and listen to the ${pos === "first" ? "beginning" : "end"}.`,
    };
  });
}

const LONG_SHORT: Array<[string, "long" | "short"]> = [
  ["cake", "long"], ["cat", "short"], ["bike", "long"], ["pig", "short"], ["rope", "long"], ["hop", "short"],
  ["cute", "long"], ["cup", "short"], ["feet", "long"], ["bed", "short"], ["rain", "long"], ["map", "short"],
];

function phonemePool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const [word, kind] = LONG_SHORT[(i + lv * 4) % LONG_SHORT.length];
    return {
      questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
      prompt: `Does '${word}' have a long vowel sound or a short vowel sound?`,
      type: "choice",
      options: rotate(["long", "short"], i % 2),
      correctAnswer: kind,
      hint: `A long vowel says its own name, like the a in 'cake'.`,
    };
  });
}

// Digraph words: [word, where the digraph is]. Only words whose sound matches the digraph.
const DIGRAPHS: Record<string, { sound: string; words: string[] }> = {
  sh: { sound: "shh", words: ["ship", "shop", "shell", "shoe", "fish", "wish", "shut", "dish", "brush"] },
  ch: { sound: "ch", words: ["chip", "chop", "chin", "chick", "lunch", "beach", "cheese", "bench", "peach"] },
  th: { sound: "th", words: ["thin", "thick", "bath", "math", "thumb", "think", "moth", "teeth", "three"] },
  wh: { sound: "wh", words: ["whale", "wheel", "white", "whisk", "when", "whip", "wheat", "whistle"] },
  ck: { sound: "k", words: ["duck", "back", "rock", "sock", "kick", "neck", "lock", "chick", "black"] },
};
const DIGRAPH_KEYS = Object.keys(DIGRAPHS);

function digraphPool(skill: string, level: K2Level, only?: string): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const dg = only ?? DIGRAPH_KEYS[(i + lv) % DIGRAPH_KEYS.length];
    const info = DIGRAPHS[dg];
    const word = info.words[(i + lv * 2) % info.words.length];
    if (only && i % 3 === 2) {
      // "Which word has the sh sound?" with this digraph's word as the answer.
      const wrong = pickDistractors(dg, DIGRAPH_KEYS, i + 1, lv === 0 ? 1 : 2).map((k) => DIGRAPHS[k].words[(i + 2) % DIGRAPHS[k].words.length]);
      return {
        questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
        prompt: dg === "ck" ? `Which word ends with the c k spelling? Listen: ${word}.` : `Which word has the ${info.sound} sound? Listen: ${word}.`,
        type: "choice",
        options: rotate([word, ...wrong], i % 3),
        correctAnswer: word,
        hint: dg === "ck" ? `Listen for the k sound at the end, spelled c k.` : `Listen for the ${info.sound} sound.`,
      };
    }
    if (only && i % 3 === 1 && lv > 0) {
      const others = DIGRAPH_KEYS.filter((k) => k !== dg);
      return {
        questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
        prompt: `Listen: ${word}. Which letters spell the ${dg === "ck" ? "k" : info.sound} sound in '${word}'?`,
        type: "choice",
        options: rotate([dg, ...pickDistractors(dg, others, i, 2)], i % 3),
        correctAnswer: dg,
        hint: `Say '${word}' slowly.`,
      };
    }
    if (lv === 0 || i % 2 === 0) {
      const others = DIGRAPH_KEYS.filter((k) => k !== dg);
      return {
        questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
        prompt: `Which two letters make the sound in '${word}'? Listen: ${word}.`,
        type: "choice",
        options: rotate([dg, ...pickDistractors(dg, others, i, lv === 0 ? 1 : 2)], i % 3),
        correctAnswer: dg,
        hint: dg === "ck" ? `'${word}' ends with the k sound, spelled c k.` : `Listen for the ${info.sound} sound in '${word}'.`,
      };
    }
    const wrong = pickDistractors(dg, DIGRAPH_KEYS, i + 1, 2).map((k) => DIGRAPHS[k].words[(i + 1) % DIGRAPHS[k].words.length]);
    return {
      questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
      prompt: dg === "ck" ? `Which word has the c k spelling, like 'duck'?` : `Which word has the ${info.sound} sound, spelled ${dg}?`,
      type: "choice",
      options: rotate([word, ...wrong], i % 3),
      correctAnswer: word,
      hint: `Say each word slowly and listen for ${dg}.`,
    };
  });
}

const FINAL_E: Array<[string, string]> = [["cap", "cape"], ["kit", "kite"], ["hop", "hope"], ["cub", "cube"], ["pin", "pine"], ["tap", "tape"], ["rid", "ride"], ["not", "note"], ["cut", "cute"], ["bit", "bite"]];

function finalEPool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const [short, long] = FINAL_E[(i + lv * 3) % FINAL_E.length];
    const askLong = i % 2 === 0;
    const answer = askLong ? long : short;
    const extra = FINAL_E[(i + 4) % FINAL_E.length][i % 2];
    const options = lv === 0 ? [short, long] : [short, long, extra === short || extra === long ? FINAL_E[(i + 6) % FINAL_E.length][1] : extra];
    return {
      questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
      prompt: `Which word is '${answer}'? Listen: ${answer}.`,
      type: "choice",
      options: rotate(Array.from(new Set(options)), i % 2),
      correctAnswer: answer,
      hint: `A silent e at the end makes the vowel say its name.`,
    };
  });
}

const VOWEL_TEAMS: Array<[string, string]> = [["rain", "ai"], ["boat", "oa"], ["feet", "ee"], ["seed", "ee"], ["play", "ay"], ["team", "ea"], ["soap", "oa"], ["tail", "ai"], ["tree", "ee"], ["day", "ay"], ["leaf", "ea"], ["goat", "oa"]];

function vowelTeamPool(skill: string, level: K2Level, pattern: boolean): K2Question[] {
  const lv = L(level);
  const teams = ["ai", "oa", "ee", "ay", "ea"];
  return Array.from({ length: CANDIDATES }, (_, i) => {
    if (pattern && i % 3 === 2) {
      const [short, long] = FINAL_E[(i + lv) % FINAL_E.length];
      return {
        questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
        prompt: `Which word has a silent e: '${short}' or '${long}'?`,
        type: "choice",
        options: rotate([short, long], i % 2),
        correctAnswer: long,
        hint: `Look at the last letter.`,
      };
    }
    const [word, team] = VOWEL_TEAMS[(i + lv * 4) % VOWEL_TEAMS.length];
    return {
      questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
      prompt: `Which two letters make the vowel sound in '${word}'? Listen: ${word}.`,
      type: "choice",
      options: rotate([team, ...pickDistractors(team, teams, i, lv === 0 ? 1 : 2)], i % 3),
      correctAnswer: team,
      hint: `Two vowels together often say the long sound of the first one.`,
    };
  });
}

const DIPHTHONGS: Array<[string, string]> = [["cow", "ow"], ["boy", "oy"], ["coin", "oi"], ["out", "ou"], ["toy", "oy"], ["cloud", "ou"], ["town", "ow"], ["soil", "oi"], ["owl", "ow"], ["loud", "ou"], ["joy", "oy"], ["boil", "oi"]];

function diphthongPool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  const teams = ["ow", "oy", "oi", "ou"];
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const [word, team] = DIPHTHONGS[(i + lv * 4) % DIPHTHONGS.length];
    return {
      questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
      prompt: `Which two letters make the vowel sound in '${word}'? Listen: ${word}.`,
      type: "choice",
      options: rotate([team, ...pickDistractors(team, teams, i, lv === 0 ? 1 : 2)], i % 3),
      correctAnswer: team,
      hint: `Listen to the vowel sound in '${word}'. It glides from one sound to another.`,
    };
  });
}

const TWO_SYLLABLE: Array<[string, string, string]> = [
  ["rabbit", "rab", "bit"], ["sunset", "sun", "set"], ["napkin", "nap", "kin"], ["basket", "bas", "ket"],
  ["picnic", "pic", "nic"], ["magnet", "mag", "net"], ["kitten", "kit", "ten"], ["muffin", "muf", "fin"],
  ["robot", "ro", "bot"], ["tiger", "ti", "ger"],
];

function twoSyllablePool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const [word, a, b] = TWO_SYLLABLE[(i + lv * 3) % TWO_SYLLABLE.length];
    const [w2, c, d] = TWO_SYLLABLE[(i + 3) % TWO_SYLLABLE.length];
    const [w3, e, f] = TWO_SYLLABLE[(i + 6) % TWO_SYLLABLE.length];
    const answer = `${a}-${b}`;
    const options = Array.from(new Set([answer, `${c}-${d}`, `${e}-${f}`]));
    while (options.length < 3) options.push(`${a}-${d}${options.length}`);
    return {
      questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
      prompt: `Which shows the two beats in '${word}'?`,
      type: "choice",
      options: rotate(options, i % 3),
      correctAnswer: answer,
      hint: `Clap '${word}': ${a}, ${b}.`,
    };
  });
}

const AFFIXES: Array<[string, string, string]> = [
  ["unhappy", "un", "not"], ["redo", "re", "again"], ["jumping", "ing", "happening now"], ["cats", "s", "more than one"],
  ["replay", "re", "again"], ["unkind", "un", "not"], ["playing", "ing", "happening now"], ["dogs", "s", "more than one"],
  ["refill", "re", "again"], ["unlock", "un", "not"], ["singing", "ing", "happening now"], ["books", "s", "more than one"],
];

function affixPool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  const meanings = ["not", "again", "happening now", "more than one"];
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const [word, affix, meaning] = AFFIXES[(i + lv * 4) % AFFIXES.length];
    if (i % 2 === 0) {
      const affixes = ["un", "re", "ing", "s"];
      return {
        questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
        prompt: `Which word part is added in '${word}'?`,
        type: "choice",
        options: rotate([affix, ...pickDistractors(affix, affixes, i, lv === 0 ? 1 : 2)], i % 3),
        correctAnswer: affix,
        hint: `Look at the start or the end of '${word}' for an extra part.`,
      };
    }
    return {
      questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
      prompt: `In '${word}', what does '${affix}' mean?`,
      type: "choice",
      options: rotate([meaning, ...pickDistractors(meaning, meanings, i, lv === 0 ? 1 : 2)], i % 3),
      correctAnswer: meaning,
      hint: `'${affix}' changes the meaning of the word.`,
    };
  });
}

const SIGHT: string[] = ["the", "and", "you", "said", "was", "are", "they", "have", "come", "some", "what", "where", "there", "here", "look", "see", "like", "play"];
const SIGHT_WRONG: Record<string, string[]> = {
  the: ["they", "this"], and: ["an", "are"], you: ["your", "yes"], said: ["sad", "sand"], was: ["saw", "way"],
  are: ["and", "ate"], they: ["the", "them"], have: ["has", "gave"], come: ["came", "some"], some: ["come", "same"],
  what: ["that", "want"], where: ["were", "when"], there: ["three", "here"], here: ["her", "there"], look: ["book", "lock"],
  see: ["sea", "she"], like: ["lake", "lick"], play: ["plan", "pay"],
};

function sightPool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const word = SIGHT[(i * 2 + lv * 3) % SIGHT.length];
    return {
      questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
      prompt: `Which word is '${word}'? Listen: ${word}.`,
      type: "choice",
      options: rotate([word, ...SIGHT_WRONG[word].slice(0, lv === 0 ? 1 : 2)], i % 3),
      correctAnswer: word,
      hint: `Look at the letters and listen for '${word}'.`,
    };
  });
}

const IRREGULAR: Array<[string, string[]]> = [
  ["said", ["sad", "sand"]], ["was", ["saw", "wasp"]], ["one", ["on", "once"]], ["two", ["tow", "too"]],
  ["who", ["how", "why"]], ["does", ["goes", "dose"]], ["been", ["bean", "ben"]], ["friend", ["fiend", "freed"]],
  ["because", ["become", "before"]], ["again", ["against", "began"]],
];

function irregularPool(skill: string, level: K2Level): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const [word, wrong] = IRREGULAR[(i + lv * 3) % IRREGULAR.length];
    return {
      questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
      prompt: `Which word is '${word}'? Listen: ${word}.`,
      type: "choice",
      options: rotate([word, ...wrong.slice(0, lv === 0 ? 1 : 2)], i % 3),
      correctAnswer: word,
      hint: `'${word}' is a tricky word. Look at all its letters.`,
    };
  });
}

// Story questions: a short story is read aloud, then a spoken question. Answers are pictures or short words.
type StoryQ = [story: string, question: string, options: string[], answer: string, hint: string];

const STORIES_K: StoryQ[] = [
  ["The little duck lost her ball. The frog found it in the pond.", "Who found the ball?", ["frog", "duck", "fish"], "frog", "Listen again: The frog found it in the pond."],
  ["Sam planted a seed. He gave it water and sun. Soon a flower grew.", "What grew from the seed?", ["flower", "rock", "fish"], "flower", "Sam gave the seed water and sun."],
  ["Mia has a red hat and a blue cup.", "What color is Mia's hat?", ["red", "blue", "green"], "red", "Mia has a red hat."],
  ["The cat sat on the bed. The dog sat by the tree.", "Where did the cat sit?", ["bed", "tree", "bus"], "bed", "The cat sat on the bed."],
  ["Ben made a big tower. It fell down. Ben laughed and built it again.", "What did Ben build?", ["tower", "boat", "cake"], "tower", "Ben made a big tower."],
  ["It rained all morning. Lily put on her boots and jumped in the puddles.", "What did Lily jump in?", ["puddles", "leaves", "sand"], "puddles", "Lily jumped in the puddles."],
  ["The bunny ate a carrot. Then the bunny took a nap.", "What did the bunny eat?", ["carrot", "apple", "fish"], "carrot", "The bunny ate a carrot."],
  ["Mom read a book to Ava at bedtime.", "When did Mom read the book?", ["bedtime", "lunch", "morning"], "bedtime", "Mom read a book at bedtime."],
  ["The fish swam fast. The turtle walked slow.", "Who swam fast?", ["fish", "turtle", "duck"], "fish", "The fish swam fast."],
  ["Leo found three apples under the tree.", "How many apples did Leo find?", ["3", "2", "5"], "3", "Leo found three apples."],
  ["The sun came up. The rooster said cock-a-doodle-doo.", "What came up?", ["sun", "moon", "star"], "sun", "The sun came up."],
  ["Ana and her dad baked bread. The bread smelled good.", "What did Ana and her dad bake?", ["bread", "soup", "cake"], "bread", "They baked bread."],
];

const STORIES_MID: StoryQ[] = [
  ["Kim lost her puppy. She looked in the yard and under the porch. She found him sleeping in the basket.", "Where was the puppy?", ["in the basket", "in the yard", "under the porch"], "in the basket", "She found him sleeping in the basket."],
  ["The three pigs built houses. The first used straw. The second used sticks. The third used bricks.", "What did the third pig use?", ["bricks", "straw", "sticks"], "bricks", "The third used bricks."],
  ["Jay wanted to fly a kite, but there was no wind. He waited. After lunch the wind blew and the kite flew high.", "Why did Jay wait?", ["there was no wind", "it was raining", "the kite broke"], "there was no wind", "There was no wind at first."],
  ["Rosa fed the birds every day. One day a blue bird sang her a song.", "What did the blue bird do?", ["sang a song", "flew away", "ate a seed"], "sang a song", "A blue bird sang her a song."],
  ["The little engine huffed up the hill. It said, I think I can. At last it reached the top.", "Where did the engine go?", ["up the hill", "down the hill", "into the water"], "up the hill", "The engine huffed up the hill."],
  ["Max had a new puppy. The puppy chewed his shoe. Max was sad, but he gave the puppy a chew toy.", "What did the puppy chew?", ["shoe", "toy", "book"], "shoe", "The puppy chewed his shoe."],
  ["On Saturday, Tess and her mom went to the farm. They picked apples and saw baby goats.", "When did they go to the farm?", ["Saturday", "Monday", "Sunday"], "Saturday", "On Saturday they went to the farm."],
  ["The caterpillar ate and ate. It made a cocoon. Later, a butterfly came out.", "What came out of the cocoon?", ["butterfly", "caterpillar", "bird"], "butterfly", "A butterfly came out."],
  ["Grandpa told a story about the stars. Then we looked up and counted them.", "What did we count?", ["stars", "birds", "trees"], "stars", "We looked up and counted them."],
  ["The fox wanted the grapes. He jumped and jumped but could not reach them. He walked away.", "What did the fox want?", ["grapes", "apples", "berries"], "grapes", "The fox wanted the grapes."],
  ["Ella shared her crayons with a new girl. The new girl smiled and said thank you.", "What did Ella share?", ["crayons", "blocks", "books"], "crayons", "Ella shared her crayons."],
  ["The snow fell all night. In the morning, Omar built a snowman with his sister.", "What did Omar build?", ["snowman", "sandcastle", "fort"], "snowman", "Omar built a snowman."],
];

function storyPool(skill: string, level: K2Level, focus: "detail" | "who" | "retell" | "moral" | "structure" | "response" | "picture" | "message" | "purpose" | "fluency"): K2Question[] {
  const lv = L(level);
  return Array.from({ length: CANDIDATES }, (_, i) => {
    const list = lv === 0 ? STORIES_K : STORIES_MID;
    const [story, question, options, answer, hint] = list[(i + lv * 2) % list.length];
    let q = question;
    let opts = options;
    let ans = answer;
    if (focus === "who" && /Who/.test(question) === false && i % 2 === 0) {
      q = question;
    }
    if (focus === "moral") {
      const morals: TextQ[] = [
        ["The little engine kept trying and got up the hill. What is the lesson?", ["Keep trying", "Give up fast", "Never help"], "Keep trying", "The engine did not stop trying."],
        ["The lion helped the mouse, and later the mouse helped the lion. What is the lesson?", ["Be kind, even to small friends", "Only help big animals", "Never ask for help"], "Be kind, even to small friends", "The little mouse could help too."],
        ["The boy who cried wolf lied, and then no one came when he needed help. What is the lesson?", ["Tell the truth", "Always shout", "Hide from wolves"], "Tell the truth", "People stopped believing him."],
        ["The tortoise kept going slowly and won the race. What is the lesson?", ["Keep going and do not give up", "Run as fast as you can", "Take a nap"], "Keep going and do not give up", "The tortoise never stopped."],
        ["The ant worked all summer and had food in winter. What is the lesson?", ["Work and plan ahead", "Play all the time", "Sleep all summer"], "Work and plan ahead", "The ant was ready for winter."],
        ["A girl shared her lunch with a hungry friend. What is the lesson?", ["Sharing is kind", "Keep everything", "Never eat lunch"], "Sharing is kind", "Her friend was glad."],
        ["The wind and the sun tried to take off a man's coat. The gentle sun did it. What is the lesson?", ["Gentle ways can work best", "Be loud and strong", "Never wear a coat"], "Gentle ways can work best", "The gentle sun warmed him."],
        ["Two goats met on a narrow bridge and pushed until both fell. What is the lesson?", ["Take turns and be patient", "Push harder", "Never cross bridges"], "Take turns and be patient", "If they took turns, both could cross."],
        ["A dog dropped his bone to grab the bone he saw in the water, and lost both. What is the lesson?", ["Be thankful for what you have", "Always grab more", "Do not drink water"], "Be thankful for what you have", "He wanted more and lost what he had."],
      ];
      const m = morals[(i + lv * 3) % morals.length];
      return { questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`, prompt: m[0], type: "choice", options: m[1], correctAnswer: m[2], hint: m[3] };
    }
    if (focus === "structure") {
      const parts: TextQ[] = [
        [`Listen: ${story} Is this the beginning, middle, or end of the story?`, ["beginning", "middle", "end"], "beginning", "The story is just starting."],
        ["The last part of a story, where things get solved, is called the...", ["end", "beginning", "title"], "end", "Stories finish at the end."],
        ["The first part of a story, where we meet the characters, is called the...", ["beginning", "end", "middle"], "beginning", "Stories start at the beginning."],
        ["What do we call the people or animals a story is about?", ["characters", "pages", "covers"], "characters", "Characters are who the story is about."],
        ["What do we call where a story happens?", ["setting", "ending", "title"], "setting", "The setting is the place and time."],
        ["The problem in a story is usually solved in the...", ["end", "beginning", "cover"], "end", "The end is where things get solved."],
        ["What is the name of a story called?", ["title", "setting", "ending"], "title", "The title is on the cover."],
        ["In the gingerbread story, the gingerbread man runs away. Is that the beginning or the middle?", ["middle", "beginning", "end"], "middle", "It happens after the story starts and before it ends."],
        ["Which comes first in a story?", ["beginning", "middle", "end"], "beginning", "First, next, last."],
      ];
      const m = parts[(i + lv * 3) % parts.length];
      return { questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`, prompt: m[0], type: "choice", options: m[1], correctAnswer: m[2], hint: m[3] };
    }
    if (focus === "retell") {
      q = `Listen to the story. ${question}`;
    }
    if (focus === "picture") {
      const pics: TextQ[] = [
        ["A picture shows a dog sleeping on a bed. What is the dog doing?", ["sleeping", "running", "eating"], "sleeping", "Look at the dog's closed eyes."],
        ["A picture shows rain falling and a girl with an umbrella. What is the weather?", ["rainy", "sunny", "snowy"], "rainy", "The girl has an umbrella."],
        ["A picture shows a boy blowing out candles on a cake. What day is it?", ["his birthday", "picture day", "the first day of school"], "his birthday", "Birthday cakes have candles."],
        ["A picture shows a cat up in a tree and a firefighter with a ladder. What will happen next?", ["The cat gets help down", "The cat flies away", "The tree falls"], "The cat gets help down", "The ladder helps reach the cat."],
        ["A picture shows children in coats and snow on the ground. What season is it?", ["winter", "summer", "spring"], "winter", "Snow and coats mean winter."],
        ["A picture shows a girl smiling and holding a trophy. How does she feel?", ["happy", "sad", "angry"], "happy", "Look at her smile."],
        ["A picture shows a fish bowl with two fish. How many fish are there?", ["2", "1", "3"], "2", "Count the fish."],
        ["A picture shows a seed, then a sprout, then a flower. What is the picture about?", ["how a plant grows", "how to bake", "how to swim"], "how a plant grows", "The seed becomes a flower."],
        ["A picture shows a boy with a frown and a broken toy. How does he feel?", ["sad", "happy", "sleepy"], "sad", "Look at his frown."],
      ];
      const m = pics[(i + lv * 3) % pics.length];
      return { questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`, prompt: m[0], type: "choice", options: m[1], correctAnswer: m[2], hint: m[3] };
    }
    if (focus === "message" || focus === "purpose") {
      const msgs: TextQ[] = [
        ["A book tells how to plant a seed, step by step. Why was it written?", ["to teach how to do something", "to tell a make-believe story", "to tell a joke"], "to teach how to do something", "Step by step books teach us."],
        ["A story is about a dragon who shares his treasure. Is it real or make-believe?", ["make-believe", "real", "a list"], "make-believe", "Dragons are make-believe."],
        ["A book tells true facts about sharks. Is it real or make-believe?", ["real", "make-believe", "a song"], "real", "Sharks are real animals."],
        ["A poem has rhyming words and a beat. Why do people read poems?", ["to enjoy the sounds and words", "to fix a bike", "to find a phone number"], "to enjoy the sounds and words", "Poems are fun to hear."],
        ["The story says the fox was selfish and did not share. What is the message?", ["Sharing is good", "Foxes are fast", "Forests are green"], "Sharing is good", "The story shows why being selfish is not good."],
        ["A recipe book tells how to make soup. Why would you read it?", ["to learn how to make soup", "to hear a fairy tale", "to count stars"], "to learn how to make soup", "Recipes give steps."],
        ["The story is about friends who help each other. What is the message?", ["Helping friends is good", "Friends are boring", "Never help"], "Helping friends is good", "The friends help each other."],
        ["A book about the moon tells what the moon is made of. Is it real or make-believe?", ["real", "make-believe", "a riddle"], "real", "The moon is real."],
        ["A sign says: Wash your hands. Why is the sign there?", ["to tell you what to do", "to tell a story", "to sing"], "to tell you what to do", "Signs give directions."],
      ];
      const m = msgs[(i + lv * 3) % msgs.length];
      return { questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`, prompt: m[0], type: "choice", options: m[1], correctAnswer: m[2], hint: m[3] };
    }
    if (focus === "fluency") {
      const fl: TextQ[] = [
        ["Read with me: I see a dog. Which word is 'dog'?", ["dog", "dig", "dot"], "dog", "Listen: dog."],
        ["Read with me: The sun is hot. Which word is 'sun'?", ["sun", "sit", "sad"], "sun", "Listen: sun."],
        ["Read with me: We can play. Which word is 'play'?", ["play", "plan", "pay"], "play", "Listen: play."],
        ["Read with me: My cat is big. Which word is 'cat'?", ["cat", "cot", "cap"], "cat", "Listen: cat."],
        ["Read with me: Look at the fish. Which word is 'fish'?", ["fish", "dish", "fist"], "fish", "Listen: fish."],
        ["When we read, we read from...", ["left to right", "right to left", "bottom to top"], "left to right", "Start at the left side of the page."],
        ["When we finish a line, we go to the...", ["next line", "cover", "last page"], "next line", "Move down to the next line."],
        ["A good reader reads at a pace that sounds like...", ["talking", "shouting fast", "sleeping"], "talking", "Reading should sound smooth, like talking."],
        ["Read with me: The pig is in the mud. Which word is 'mud'?", ["mud", "mug", "mad"], "mud", "Listen: mud."],
        ["What does a period at the end of a sentence tell us?", ["stop and rest", "go faster", "sing"], "stop and rest", "A period means the sentence is done."],
      ];
      const m = fl[(i + lv * 3) % fl.length];
      return { questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`, prompt: m[0], type: "choice", options: m[1], correctAnswer: m[2], hint: m[3] };
    }
    if (focus === "response") {
      const rs: TextQ[] = [
        [`Listen: ${story} How do you think the characters felt at the end?`, ["happy", "angry", "scared"], "happy", "Think about what happened at the end."],
        ["In a story, a little bird falls out of the nest. What could the bird's mom do?", ["help the bird", "fly away", "laugh"], "help the bird", "A mom bird cares for her baby."],
        ["A boy loses his favorite toy. How might he feel?", ["sad", "proud", "silly"], "sad", "Losing something you love feels sad."],
        ["A girl wins a race she worked hard for. How might she feel?", ["proud", "sad", "bored"], "proud", "Working hard and winning feels proud."],
        ["A character shares her snack with a friend. Was that kind or unkind?", ["kind", "unkind"], "kind", "Sharing is kind."],
        ["A character takes a toy without asking. Was that kind or unkind?", ["unkind", "kind"], "unkind", "Taking without asking is not kind."],
        ["A character says sorry after bumping a friend. Was that a good choice?", ["yes", "no"], "yes", "Saying sorry is a good choice."],
        ["A bear is scared of the dark. What could help the bear?", ["a small light", "a loud noise", "hiding the moon"], "a small light", "A small light makes the dark less scary."],
        ["A rabbit wants to make a new friend. What could the rabbit say?", ["Will you play with me?", "Go away!", "You cannot play."], "Will you play with me?", "Asking kindly helps make friends."],
      ];
      const m = rs[(i + lv * 3) % rs.length];
      return { questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`, prompt: m[0], type: "choice", options: m[1], correctAnswer: m[2], hint: m[3] };
    }
    return {
      questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
      prompt: `Listen: ${story} ${q}`,
      type: "choice",
      options: rotate(opts, i % opts.length),
      correctAnswer: ans,
      hint,
    };
  });
}

// ---------------------------------------------------------------- SCIENCE and CHARACTER

const SCIENCE_POOLS: Record<string, TextQ[]> = {
  "Living Things Need": [
    ["What do plants need to grow?", ["water", "toys", "shoes"], "water", "Think about what you pour on a garden."],
    ["What do animals need to breathe?", ["air", "rocks", "sand"], "air", "You breathe it in every moment."],
    ["What do living things need to eat?", ["food", "paper", "coins"], "food", "Food gives living things energy."],
    ["Which one is a living thing?", ["tree", "rock", "cup"], "tree", "Living things grow and need food or water."],
    ["Which one is not living?", ["rock", "dog", "flower"], "rock", "A rock does not grow or eat."],
    ["What do plants get from the sun?", ["light", "sound", "seeds"], "light", "Sunlight helps plants make food."],
    ["Where do fish get the air they need?", ["from the water", "from the sand", "from the sky"], "from the water", "Fish use gills to get air from water."],
    ["What happens to a plant with no water?", ["it wilts", "it grows taller", "it turns to stone"], "it wilts", "Plants droop when they are thirsty."],
    ["Which one needs food to live?", ["puppy", "chair", "spoon"], "puppy", "Animals need food."],
    ["What do people need to drink?", ["water", "paint", "glue"], "water", "Water keeps our bodies working."],
  ],
  "Humans Use Resources": [
    ["What do we get from trees to build houses?", ["wood", "glass", "plastic"], "wood", "Wood comes from trees."],
    ["What do we drink that comes from rivers and lakes?", ["water", "milk", "juice"], "water", "Clean water comes from rivers, lakes and wells."],
    ["What can we do with paper we are done with?", ["recycle it", "throw it in a river", "burn it inside"], "recycle it", "Recycling lets paper be used again."],
    ["Which one comes from a plant?", ["apple", "rock", "coin"], "apple", "Apples grow on trees."],
    ["What do we use from sheep to make sweaters?", ["wool", "wood", "metal"], "wool", "Sheep grow wool."],
    ["How can we save water?", ["turn off the tap", "leave the tap running", "pour it on the floor"], "turn off the tap", "Turning off the tap saves water."],
    ["What gives us light from the sky in the daytime?", ["sun", "moon", "clouds"], "sun", "The sun lights our day."],
    ["Which one is made from wood?", ["table", "window glass", "spoon made of steel"], "table", "Many tables are made of wood."],
    ["What do bees make that people eat?", ["honey", "milk", "bread"], "honey", "Bees make honey."],
    ["Where does milk come from?", ["cows", "trees", "rocks"], "cows", "Cows give milk."],
  ],
  "Weather Patterns": [
    ["What falls from the clouds when it rains?", ["water", "sand", "leaves"], "water", "Rain is water."],
    ["What falls from the sky when it is cold and snows?", ["snow", "rain", "rocks"], "snow", "Snow is soft and cold."],
    ["What do you see in the sky on a sunny day?", ["sun", "boat", "fish"], "sun", "The sun is bright and warm."],
    ["What do you wear on a rainy day?", ["raincoat", "swimsuit", "shorts"], "raincoat", "A raincoat keeps you dry."],
    ["What season is usually the coldest?", ["winter", "summer", "spring"], "winter", "Winter can bring snow and ice."],
    ["What season is usually the hottest?", ["summer", "winter", "fall"], "summer", "Summer days are warm."],
    ["What moves the leaves on a windy day?", ["wind", "rain", "sun"], "wind", "Wind is moving air."],
    ["What are clouds made of?", ["tiny drops of water", "cotton", "smoke"], "tiny drops of water", "Clouds are tiny water drops floating together."],
    ["What do you wear on a snowy day?", ["warm coat", "swimsuit", "sandals"], "warm coat", "Snow is cold."],
    ["What can you see in the sky after rain when the sun shines?", ["rainbow", "snowman", "kite"], "rainbow", "Sunlight through raindrops makes a rainbow."],
  ],
  "Severe Weather": [
    ["What should you do in a thunderstorm?", ["go inside", "stand under a tree", "swim in a pool"], "go inside", "Inside is safer during a storm."],
    ["What loud sound comes with lightning?", ["thunder", "music", "whistling"], "thunder", "Thunder rumbles after lightning."],
    ["What is a very big storm with strong spinning wind called?", ["hurricane", "breeze", "fog"], "hurricane", "Hurricanes are big storms."],
    ["What is a spinning column of air called?", ["tornado", "rainbow", "cloud"], "tornado", "A tornado spins very fast."],
    ["What is a big storm with lots of snow and wind called?", ["blizzard", "heat wave", "drizzle"], "blizzard", "Blizzards bring heavy snow and wind."],
    ["What flashes in the sky during a storm?", ["lightning", "stars", "rainbow"], "lightning", "Lightning is a bright flash."],
    ["Who can tell you if a storm is coming?", ["a grown-up checking the weather", "a toy", "a pillow"], "a grown-up checking the weather", "Grown-ups check the weather to keep us safe."],
    ["Where is a safe place during a tornado?", ["a basement or inside room", "outside in a field", "under a tall tree"], "a basement or inside room", "A low inside room is safer."],
    ["What can heavy rain cause?", ["floods", "snowmen", "rainbows only"], "floods", "Too much rain can flood streets."],
    ["What should you do if you hear thunder?", ["go indoors", "keep swimming", "climb a tree"], "go indoors", "When thunder roars, go indoors."],
  ],
  "Push and Pull": [
    ["What do you do to a door to open it toward you?", ["pull", "push", "spin"], "pull", "You pull a door toward you."],
    ["What do you do to a wagon to bring it closer?", ["pull", "push", "drop"], "pull", "You pull the handle toward you."],
    ["What do you do to a ball to make it roll away?", ["push", "pull", "hug"], "push", "A push moves it away."],
    ["What is a push?", ["moving something away", "moving something closer", "holding still"], "moving something away", "A push moves things away from you."],
    ["What is a pull?", ["moving something closer", "moving something away", "making noise"], "moving something closer", "A pull brings things closer."],
    ["How do you move a swing to start it?", ["push it", "melt it", "fold it"], "push it", "A push starts the swing."],
    ["What do you do to a drawer to open it?", ["pull", "push", "tap"], "pull", "You pull a drawer out."],
    ["What do you do to a button on a toy to make it work?", ["push", "pull", "lick"], "push", "You push a button."],
    ["How do you move a sled up a hill with a rope?", ["pull it", "push it from behind only", "blow on it"], "pull it", "You pull the rope."],
    ["What do you do to a shopping cart to move it forward?", ["push", "pull", "lift"], "push", "You push the cart forward."],
  ],
  "Motion Prediction": [
    ["If you push a ball harder, what happens?", ["it rolls farther", "it stops", "it floats"], "it rolls farther", "A bigger push makes it go farther."],
    ["Which one rolls down a hill?", ["ball", "box", "book"], "ball", "Round things roll."],
    ["What happens when a rolling ball hits a wall?", ["it stops or bounces back", "it goes through", "it grows"], "it stops or bounces back", "The wall stops the ball."],
    ["If you drop a rock, which way does it go?", ["down", "up", "sideways"], "down", "Gravity pulls things down."],
    ["Which ramp makes a car go faster?", ["a steep ramp", "a flat ramp", "no ramp"], "a steep ramp", "A steeper ramp makes cars go faster."],
    ["What happens to a toy car on a bumpy rug?", ["it slows down", "it speeds up", "it flies"], "it slows down", "Bumps and roughness slow things down."],
    ["Which one can slide down a slide?", ["a child", "a cloud", "the sun"], "a child", "Children slide down slides."],
    ["If two balls roll toward each other and bump, what can happen?", ["they bounce apart", "they disappear", "they stick forever"], "they bounce apart", "Bumps can change the way things move."],
    ["What happens if you let go of a balloon filled with air?", ["it zooms around", "it sinks like a rock", "it turns into water"], "it zooms around", "The air rushing out pushes it."],
    ["Which surface lets a toy car roll farther?", ["a smooth floor", "thick carpet", "sand"], "a smooth floor", "Smooth surfaces slow the car less."],
  ],
  "Ask Questions": [
    ["Which question can a scientist ask?", ["Why is the sky blue?", "Please pass the milk.", "I like dogs."], "Why is the sky blue?", "Questions often start with why, how or what."],
    ["Which word starts a question?", ["How", "The", "And"], "How", "How, why and what start questions."],
    ["You see a snail on a leaf. What could you ask?", ["What does the snail eat?", "The snail is slow.", "I see a leaf."], "What does the snail eat?", "Asking what, why or how helps us learn."],
    ["What do scientists do to learn about things?", ["ask questions", "guess and stop", "close their eyes"], "ask questions", "Questions start investigations."],
    ["Which is a question?", ["Where do birds sleep?", "Birds can fly.", "Birds have wings."], "Where do birds sleep?", "A question asks something."],
    ["You wonder why ice melts. What can you do?", ["test it and watch", "ignore it", "hide the ice"], "test it and watch", "Testing helps answer questions."],
    ["Which question is about plants?", ["How do seeds grow?", "How do cars drive?", "How do fish swim?"], "How do seeds grow?", "Seeds grow into plants."],
    ["What can help you answer a question about bugs?", ["watch the bugs closely", "never look", "run away"], "watch the bugs closely", "Looking closely helps answer questions."],
    ["Which is a question?", ["Why do cats purr?", "Cats purr.", "Cats are soft."], "Why do cats purr?", "It asks why."],
    ["What do you do first when you want to learn something new?", ["ask a question", "stop thinking", "forget it"], "ask a question", "Learning starts with a question."],
  ],
  "Make Observations": [
    ["What do you use to smell a flower?", ["nose", "ears", "feet"], "nose", "Take a big sniff."],
    ["What do you use to see a rainbow?", ["eyes", "nose", "hands"], "eyes", "You see with your eyes."],
    ["What do you use to hear a bird sing?", ["ears", "eyes", "nose"], "ears", "You hear with your ears."],
    ["What do you use to taste a lemon?", ["tongue", "ears", "elbow"], "tongue", "Your tongue tastes."],
    ["What do you use to feel if ice is cold?", ["touch", "hearing", "smell"], "touch", "Touch tells you hot or cold."],
    ["Which one feels cold?", ["ice", "soup", "fire"], "ice", "Ice is frozen water."],
    ["Which one feels rough?", ["tree bark", "glass", "silk"], "tree bark", "Bark has bumps."],
    ["What helps you see tiny things bigger?", ["magnifying glass", "spoon", "hat"], "magnifying glass", "A magnifying glass makes things look bigger."],
    ["Which sense tells you a bell is ringing?", ["hearing", "taste", "smell"], "hearing", "You hear sounds."],
    ["Which one is smooth?", ["glass", "sandpaper", "pinecone"], "glass", "Glass feels smooth."],
  ],
};

function genericScience(skill: string): TextQ[] {
  return SCIENCE_POOLS[skill] ?? [];
}

const MORE_SCIENCE: Record<string, TextQ[]> = {
  "Parent and Offspring": [
    ["What is a baby dog called?", ["puppy", "kitten", "chick"], "puppy", "A baby dog is a puppy."],
    ["What is a baby cat called?", ["kitten", "puppy", "calf"], "kitten", "A baby cat is a kitten."],
    ["What is a baby cow called?", ["calf", "foal", "lamb"], "calf", "A baby cow is a calf."],
    ["What is a baby sheep called?", ["lamb", "calf", "chick"], "lamb", "A baby sheep is a lamb."],
    ["What is a baby horse called?", ["foal", "lamb", "cub"], "foal", "A baby horse is a foal."],
    ["What is a baby bear called?", ["cub", "foal", "calf"], "cub", "A baby bear is a cub."],
    ["What is a baby chicken called?", ["chick", "puppy", "lamb"], "chick", "A baby chicken is a chick."],
    ["What is a baby frog called?", ["tadpole", "chick", "cub"], "tadpole", "A tadpole grows into a frog."],
    ["What is a baby goat called?", ["kid", "foal", "cub"], "kid", "A baby goat is a kid."],
    ["Baby animals often look like their...", ["parents", "toys", "food"], "parents", "Offspring look a lot like their parents."],
  ],
  "Animal Behaviors": [
    ["What do birds do to stay warm in winter?", ["some fly to warmer places", "they swim in ice", "they turn into fish"], "some fly to warmer places", "Many birds migrate to warmer places."],
    ["What do bears do in winter?", ["sleep a lot", "fly south", "plant gardens"], "sleep a lot", "Bears rest for much of the winter."],
    ["How do bees help flowers?", ["carry pollen", "eat the roots", "paint them"], "carry pollen", "Bees carry pollen from flower to flower."],
    ["What do squirrels do in the fall?", ["store nuts", "build nests in the ocean", "lay eggs"], "store nuts", "Squirrels save nuts for winter."],
    ["Why do dogs pant?", ["to cool down", "to sleep", "to grow"], "to cool down", "Panting helps dogs cool off."],
    ["What do beavers build?", ["dams", "nests in trees", "caves"], "dams", "Beavers build dams in streams."],
    ["Why do birds build nests?", ["to keep eggs safe", "to swim", "to hide food"], "to keep eggs safe", "Nests hold eggs and babies."],
    ["What do cats do when they are happy?", ["purr", "bark", "moo"], "purr", "Cats purr when they are content."],
    ["How do fireflies talk to each other?", ["with flashes of light", "with songs", "with smells only"], "with flashes of light", "Fireflies flash light to signal."],
    ["Why do animals make sounds?", ["to warn or call others", "to grow taller", "to change color"], "to warn or call others", "Animal sounds send messages."],
  ],
  "Inherited Traits": [
    ["A puppy looks a lot like its...", ["parents", "owner's shoes", "food bowl"], "parents", "Young animals get traits from their parents."],
    ["Which trait can you get from your parents?", ["eye color", "your favorite song", "your shoes"], "eye color", "Eye color is inherited."],
    ["A kitten has fur like its mother. This is...", ["an inherited trait", "a learned trick", "a toy"], "an inherited trait", "Fur color is passed from parents."],
    ["Which one is learned, not inherited?", ["riding a bike", "hair color", "eye color"], "riding a bike", "You learn to ride a bike."],
    ["Plants grow from seeds of the same kind of...", ["plant", "rock", "animal"], "plant", "Apple seeds grow into apple trees."],
    ["What grows from an acorn?", ["oak tree", "pine tree", "flower"], "oak tree", "Acorns grow into oak trees."],
    ["Baby elephants have...", ["trunks like their parents", "wings", "shells"], "trunks like their parents", "Elephants inherit trunks."],
    ["Which trait is inherited?", ["hair color", "knowing how to read", "your name"], "hair color", "Hair color comes from parents."],
    ["A baby plant looks like the plant its...", ["seed came from", "pot came from", "water came from"], "seed came from", "Seeds grow into the same kind of plant."],
    ["Children can have the same smile as their...", ["parents", "teachers", "toys"], "parents", "Smiles and faces can be inherited."],
  ],
  "Sun and Moon Patterns": [
    ["What do you see in the sky in the daytime?", ["sun", "moon only", "stars only"], "sun", "The sun shines in the day."],
    ["What can you often see in the sky at night?", ["moon", "rainbow", "kite"], "moon", "The moon is often seen at night."],
    ["When can you see many stars?", ["at night", "at lunch", "in the morning"], "at night", "The sky must be dark."],
    ["Where does the sun seem to rise?", ["in the east", "in the west", "in the north"], "in the east", "The sun rises in the east."],
    ["Where does the sun seem to set?", ["in the west", "in the east", "straight up"], "in the west", "The sun sets in the west."],
    ["The moon sometimes looks like a...", ["banana shape", "square", "triangle"], "banana shape", "A crescent moon looks like a banana."],
    ["Does the moon make its own light?", ["no, it reflects sunlight", "yes, it burns", "yes, it glows like fire"], "no, it reflects sunlight", "Moonlight is sunlight bouncing off the moon."],
    ["What comes after night?", ["day", "winter", "rain"], "day", "Day follows night."],
    ["The sun, moon and stars are in the...", ["sky", "ocean", "ground"], "sky", "Look up to see them."],
    ["How long does it take for day and night to happen once?", ["one day", "one year", "one hour"], "one day", "Day and night repeat every day."],
  ],
  "Daylight Changes": [
    ["Which season has the longest days?", ["summer", "winter", "fall"], "summer", "Summer days have more daylight."],
    ["Which season has the shortest days?", ["winter", "summer", "spring"], "winter", "Winter days have less daylight."],
    ["In winter, it gets dark...", ["earlier", "later", "never"], "earlier", "Winter evenings get dark sooner."],
    ["In summer, it stays light...", ["later", "less", "never"], "later", "Summer evenings stay light longer."],
    ["What do we call the time when the sun goes down?", ["sunset", "sunrise", "noon"], "sunset", "Sunset is when the sun goes down."],
    ["What do we call the time when the sun comes up?", ["sunrise", "sunset", "midnight"], "sunrise", "Sunrise is when the sun comes up."],
    ["Is the amount of daylight the same all year?", ["no, it changes", "yes, always", "only on Mondays"], "no, it changes", "Daylight changes with the seasons."],
    ["When is the sun highest in the sky?", ["around noon", "at midnight", "at sunset"], "around noon", "The sun is highest near midday."],
    ["What can you use to measure daylight?", ["a clock", "a spoon", "a pillow"], "a clock", "A clock tells the time."],
    ["Longer days happen in...", ["summer", "winter", "the middle of the night"], "summer", "Summer has longer days."],
  ],
  "Sound Vibrations": [
    ["What makes a drum sound?", ["it shakes very fast", "it sleeps", "it melts"], "it shakes very fast", "Tap a drum and feel it wiggle."],
    ["What is a fast back and forth shake called?", ["vibration", "melting", "freezing"], "vibration", "Vibrations make sound."],
    ["What do you feel in your throat when you hum?", ["a buzz", "cold", "nothing ever"], "a buzz", "Your vocal cords vibrate."],
    ["How is sound made?", ["by things vibrating", "by things sleeping", "by things freezing"], "by things vibrating", "Sound comes from vibrations."],
    ["What happens to a guitar string when it plays?", ["it vibrates", "it melts", "it grows"], "it vibrates", "The string shakes fast."],
    ["Which one makes a sound?", ["a ringing bell", "a still rock", "a soft pillow"], "a ringing bell", "A bell vibrates when rung."],
    ["If you stop a vibrating tuning fork, the sound...", ["stops", "gets louder", "turns to light"], "stops", "No vibration, no sound."],
    ["What can you put on a drum to see it vibrate?", ["rice", "water only", "paint"], "rice", "Rice jumps on a vibrating drum."],
    ["Loud sounds come from...", ["bigger vibrations", "smaller vibrations", "no vibrations"], "bigger vibrations", "Bigger vibrations make louder sounds."],
    ["What do you use to hear sounds?", ["ears", "nose", "eyes"], "ears", "Ears hear sounds."],
  ],
  "Light and Materials": [
    ["Which one lets light shine through?", ["clear glass", "wood", "brick"], "clear glass", "Clear glass is transparent."],
    ["Which one blocks light?", ["cardboard", "clear glass", "clear water"], "cardboard", "Cardboard is opaque."],
    ["What do you see when your body blocks light?", ["shadow", "rainbow", "cloud"], "shadow", "A shadow forms where light is blocked."],
    ["Which material makes a mirror?", ["shiny metal or glass", "paper", "cloth"], "shiny metal or glass", "Mirrors reflect light."],
    ["What happens to light through wax paper?", ["some light gets through", "no light gets through", "it turns to water"], "some light gets through", "Wax paper is translucent."],
    ["Which one is a source of light?", ["flashlight", "rock", "book"], "flashlight", "A flashlight makes light."],
    ["Can you see through a brick wall?", ["no", "yes", "only at night"], "no", "Bricks block light."],
    ["Sunglasses make light...", ["dimmer", "brighter", "louder"], "dimmer", "Sunglasses block some light."],
    ["Which one can you see through?", ["clear plastic wrap", "a wooden door", "a metal pan"], "clear plastic wrap", "Clear plastic lets light through."],
    ["What does a shadow need?", ["light and something blocking it", "water", "sound"], "light and something blocking it", "Shadows form when something blocks light."],
  ],
  "Communication with Light/Sound": [
    ["What light tells cars to stop?", ["red light", "green light", "blue light"], "red light", "Red means stop."],
    ["What light tells cars to go?", ["green light", "red light", "yellow light"], "green light", "Green means go."],
    ["What sound warns people of a fire?", ["fire alarm", "lullaby", "whisper"], "fire alarm", "A fire alarm is loud so everyone hears."],
    ["What do lighthouses use to warn ships?", ["light", "smell", "taste"], "light", "Lighthouses shine bright lights."],
    ["How do people who cannot hear talk with their hands?", ["sign language", "whistling", "clapping only"], "sign language", "Sign language uses hand shapes."],
    ["What sound does an ambulance make?", ["siren", "song", "beep of a microwave"], "siren", "Sirens warn people to move aside."],
    ["What can a flashlight be used for?", ["sending signals", "cooking", "watering plants"], "sending signals", "Flashes of light can send messages."],
    ["What does a school bell tell you?", ["it is time to change classes", "it is snowing", "it is your birthday"], "it is time to change classes", "Bells signal time."],
    ["How do traffic lights help people?", ["keep roads safe", "make music", "water plants"], "keep roads safe", "Traffic lights tell cars when to stop and go."],
    ["What do phones use to send messages far away?", ["signals", "paper only", "wind"], "signals", "Phones send signals."],
  ],
  "Simple Investigations": [
    ["What do you do first in an investigation?", ["ask a question", "write the answer", "go home"], "ask a question", "Investigations start with a question."],
    ["What is a guess about what will happen called?", ["prediction", "memory", "recipe"], "prediction", "A prediction says what you think will happen."],
    ["What do you use to find out if your prediction is right?", ["a test", "a nap", "a song"], "a test", "Testing checks predictions."],
    ["How do you keep track of what you see?", ["write or draw it", "forget it", "hide it"], "write or draw it", "Recording helps you remember."],
    ["What should you do if a test does not work?", ["try again", "give up forever", "hide it"], "try again", "Scientists try again."],
    ["What tool measures how long something is?", ["ruler", "clock", "scale"], "ruler", "A ruler measures length."],
    ["What tool measures time?", ["clock", "ruler", "spoon"], "clock", "A clock measures time."],
    ["What tool measures how heavy something is?", ["scale", "ruler", "thermometer"], "scale", "A scale measures weight."],
    ["What should you be when you observe?", ["careful", "careless", "sleepy"], "careful", "Careful looking gives good information."],
    ["At the end of an investigation, you...", ["share what you learned", "throw away your notes", "forget it"], "share what you learned", "Scientists share results."],
  ],
  "Analyze Data": [
    ["A chart shows 3 dogs and 5 cats. Which are there more of?", ["cats", "dogs", "same"], "cats", "5 is more than 3."],
    ["A chart shows 4 sunny days and 2 rainy days. Which were there more of?", ["sunny days", "rainy days", "same"], "sunny days", "4 is more than 2."],
    ["A chart shows 6 apples and 6 oranges. Are they the same?", ["yes", "no"], "yes", "6 and 6 are the same."],
    ["A chart shows 1 bird and 7 fish. Which are there fewer of?", ["birds", "fish", "same"], "birds", "1 is fewer than 7."],
    ["What helps us compare information?", ["a chart", "a pillow", "a shoe"], "a chart", "Charts show data."],
    ["A chart shows 5 red cars and 3 blue cars. How many more red cars?", ["2", "3", "5"], "2", "5 minus 3 is 2."],
    ["A chart shows 2 cats, 4 dogs and 1 fish. Which has the most?", ["dogs", "cats", "fish"], "dogs", "4 is the most."],
    ["A chart shows 2 cats, 4 dogs and 1 fish. Which has the fewest?", ["fish", "dogs", "cats"], "fish", "1 is the fewest."],
    ["What do we call facts and numbers we collect?", ["data", "toys", "snacks"], "data", "Data is information we collect."],
    ["A chart shows 8 stars and 4 moons. How many stars?", ["8", "4", "12"], "8", "The chart shows 8 stars."],
  ],
};

const GRADE2_SCIENCE: Record<string, TextQ[]> = {
  "Plant Growth": [
    ["What does a seed need to start growing?", ["water", "toys", "music"], "water", "Seeds need water to sprout."],
    ["What grows first from a seed?", ["a sprout", "a flower", "fruit"], "a sprout", "A tiny sprout comes first."],
    ["Which part of a plant takes in water from the soil?", ["roots", "petals", "leaves"], "roots", "Roots drink water."],
    ["Which part of a plant makes food using sunlight?", ["leaves", "roots", "seeds"], "leaves", "Leaves use sunlight to make food."],
    ["What do flowers help make?", ["seeds", "rocks", "soil"], "seeds", "Flowers make seeds."],
    ["What do plants need from the sun?", ["light", "sound", "wind"], "light", "Plants need light."],
    ["Which comes first?", ["seed", "flower", "fruit"], "seed", "Plants start as seeds."],
    ["What happens to a plant kept in the dark?", ["it grows weak", "it grows faster", "it turns into a rock"], "it grows weak", "Plants need light to grow strong."],
    ["What holds a plant in the ground?", ["roots", "flowers", "fruit"], "roots", "Roots hold the plant."],
    ["What can a plant grow toward?", ["light", "dark", "noise"], "light", "Plants grow toward light."],
  ],
  "Seed Dispersal": [
    ["How do seeds with fluff travel?", ["the wind blows them", "they swim", "they walk"], "the wind blows them", "Think of a dandelion."],
    ["How can animals carry seeds?", ["on their fur", "in their ears", "on their wings only"], "on their fur", "Burrs stick to fur."],
    ["How can a coconut seed travel?", ["float on water", "fly", "roll uphill"], "float on water", "Coconuts float."],
    ["What is it called when seeds move to new places?", ["seed dispersal", "seed sleeping", "seed melting"], "seed dispersal", "Dispersal means spreading out."],
    ["Why do seeds need to move away from the parent plant?", ["to find room and light", "to hide", "to stay dry"], "to find room and light", "New places give room to grow."],
    ["Which seed is carried by the wind?", ["dandelion seed", "coconut", "acorn"], "dandelion seed", "Dandelion seeds have fluff."],
    ["What eats fruit and drops seeds somewhere else?", ["birds", "rocks", "clouds"], "birds", "Birds eat fruit and drop seeds."],
    ["Which seed sticks to animal fur?", ["burr", "dandelion fluff", "coconut"], "burr", "Burrs have hooks."],
    ["Can water move seeds?", ["yes", "no", "only in winter"], "yes", "Streams carry seeds."],
    ["What helps maple seeds spin in the wind?", ["wings", "legs", "fins"], "wings", "Maple seeds have wings."],
  ],
  "Habitats": [
    ["Where does a fish live?", ["water", "desert", "tree"], "water", "Fish live in water."],
    ["Where does a camel live?", ["desert", "ocean", "pond"], "desert", "Camels live in deserts."],
    ["Where does a polar bear live?", ["Arctic ice", "jungle", "desert"], "Arctic ice", "Polar bears live where it is icy."],
    ["What is a habitat?", ["the place where a living thing lives", "a kind of food", "a toy"], "the place where a living thing lives", "A habitat gives food, water and shelter."],
    ["Where do monkeys often live?", ["forest", "ocean", "Arctic"], "forest", "Many monkeys live in forests."],
    ["What does a habitat give animals?", ["food, water and shelter", "toys", "money"], "food, water and shelter", "Habitats meet animals' needs."],
    ["Where does a frog live?", ["near ponds", "in the desert sand", "in the snow"], "near ponds", "Frogs live near water."],
    ["Where does a worm live?", ["in the soil", "in the sky", "in fire"], "in the soil", "Worms live in soil."],
    ["Which animal lives in the ocean?", ["whale", "lion", "camel"], "whale", "Whales live in the ocean."],
    ["What happens if a habitat is destroyed?", ["animals may lose their homes", "animals get new toys", "nothing"], "animals may lose their homes", "Animals need their habitats."],
  ],
  "Earth Changes": [
    ["What can wind and rain do to rocks over time?", ["wear them down", "make them grow", "turn them into wood"], "wear them down", "Wind and rain slowly wear away rock."],
    ["What is it called when wind or water wears away rock and soil?", ["erosion", "freezing", "melting"], "erosion", "Erosion moves earth away."],
    ["What can a flood do?", ["move soil and rocks", "make snow", "stop rivers"], "move soil and rocks", "Flood water carries earth."],
    ["What can a volcano do?", ["change the land quickly", "make ice", "grow trees"], "change the land quickly", "Volcanoes can change land fast."],
    ["What can make a canyon over a very long time?", ["a river", "a bird", "a cloud"], "a river", "Rivers carve canyons slowly."],
    ["What happens to soil on a bare hill in heavy rain?", ["it can wash away", "it turns to gold", "it floats up"], "it can wash away", "Rain washes away loose soil."],
    ["What can help stop soil from washing away?", ["plant roots", "pavement only", "nothing"], "plant roots", "Roots hold soil."],
    ["What can an earthquake do?", ["shake the ground", "make it rain", "cool the sun"], "shake the ground", "Earthquakes shake the ground."],
    ["Do earth changes always happen slowly?", ["no, some happen fast", "yes, always", "never"], "no, some happen fast", "Volcanoes and earthquakes are fast."],
    ["What breaks rocks apart when water freezes in cracks?", ["ice", "sand", "wind only"], "ice", "Freezing water expands and cracks rock."],
  ],
  "Land and Water": [
    ["Which one is water?", ["ocean", "mountain", "desert"], "ocean", "Oceans are water."],
    ["Which one is land?", ["mountain", "lake", "river"], "mountain", "Mountains are land."],
    ["What is a large body of salt water called?", ["ocean", "pond", "hill"], "ocean", "Oceans are salty."],
    ["What is a small body of water called?", ["pond", "mountain", "desert"], "pond", "Ponds are small."],
    ["What is water that flows to the sea called?", ["river", "hill", "valley"], "river", "Rivers flow."],
    ["Which one is land?", ["island", "lake", "ocean"], "island", "An island is land with water around it."],
    ["What covers most of the Earth?", ["water", "land", "ice"], "water", "Most of Earth is covered by water."],
    ["What is a very dry land with little rain called?", ["desert", "ocean", "lake"], "desert", "Deserts are dry."],
    ["What is land with lots of tall grass called?", ["plain", "ocean", "river"], "plain", "Plains are flat grasslands."],
    ["Which one flows?", ["river", "mountain", "rock"], "river", "River water flows."],
  ],
  "Mapping Land and Water": [
    ["What shows where land and water are?", ["a map", "a spoon", "a pillow"], "a map", "Maps show places."],
    ["On many maps, what color is water?", ["blue", "green", "red"], "blue", "Water is often blue on maps."],
    ["What does a map key tell you?", ["what the symbols mean", "the weather", "the time"], "what the symbols mean", "A key explains symbols."],
    ["What is a model of the Earth called?", ["globe", "ruler", "clock"], "globe", "A globe is round like Earth."],
    ["Which direction is at the top of most maps?", ["north", "south", "east"], "north", "Most maps put north at the top."],
    ["What shape is a globe?", ["sphere", "cube", "flat circle"], "sphere", "A globe is a sphere."],
    ["What can a map help you do?", ["find places", "cook dinner", "sleep"], "find places", "Maps help us find places."],
    ["On a map, a blue area usually means...", ["water", "forest", "desert"], "water", "Blue stands for water."],
    ["What is a drawing of a place from above called?", ["map", "song", "story"], "map", "Maps show places from above."],
    ["Which is bigger, a map of your town or a globe of Earth?", ["the globe shows more", "the town map shows more", "same"], "the globe shows more", "A globe shows the whole Earth."],
  ],
  "Material Properties": [
    ["Which material is soft?", ["cotton", "rock", "metal"], "cotton", "Cotton is soft."],
    ["Which material is hard?", ["rock", "cotton", "sponge"], "rock", "Rocks are hard."],
    ["Which material bends easily?", ["rubber", "glass", "brick"], "rubber", "Rubber bends."],
    ["Which material soaks up water?", ["sponge", "plastic", "metal"], "sponge", "Sponges soak up water."],
    ["Which material is see-through?", ["glass", "wood", "brick"], "glass", "Glass is transparent."],
    ["Which material can a magnet pull?", ["steel paper clip", "paper cup", "leaf"], "steel paper clip", "Magnets pull some metals."],
    ["Which material floats?", ["wood", "rock", "steel coin"], "wood", "Wood floats on water."],
    ["Which material feels rough?", ["sandpaper", "glass", "silk"], "sandpaper", "Sandpaper is rough."],
    ["Which material is shiny?", ["metal spoon", "paper", "cloth"], "metal spoon", "Metal can be shiny."],
    ["Which material keeps you warm?", ["wool", "ice", "water"], "wool", "Wool keeps heat in."],
  ],
  "Testing Materials": [
    ["How can you test if something floats?", ["put it in water", "freeze it", "paint it"], "put it in water", "Floating is tested in water."],
    ["How can you test if a material is strong?", ["see how much it can hold", "smell it", "sing to it"], "see how much it can hold", "Strength is tested by holding weight."],
    ["How can you test if a material soaks up water?", ["drop water on it", "shake it", "hide it"], "drop water on it", "Watch if the water soaks in."],
    ["What should you do to make a fair test?", ["change only one thing", "change everything", "not look"], "change only one thing", "Fair tests change one thing."],
    ["How can you test if something is magnetic?", ["hold a magnet near it", "taste it", "freeze it"], "hold a magnet near it", "A magnet shows if it pulls."],
    ["What do you do with test results?", ["record them", "forget them", "hide them"], "record them", "Recording keeps results."],
    ["How can you test which paper towel soaks up more?", ["dip both in the same water", "burn them", "fold them"], "dip both in the same water", "Test both the same way."],
    ["What tool can test if something is heavy?", ["scale", "ruler", "clock"], "scale", "A scale measures weight."],
    ["Why do scientists test materials?", ["to see what they can do", "to break them for fun", "to hide them"], "to see what they can do", "Tests show how materials work."],
    ["How can you test if a material bends?", ["try to bend it gently", "eat it", "paint it"], "try to bend it gently", "Bending shows flexibility."],
  ],
  "Heating and Cooling": [
    ["What happens to ice in the warm sun?", ["it melts", "it grows", "it sings"], "it melts", "Ice melts when warm."],
    ["What happens to water when it gets very cold?", ["it turns to ice", "it turns to sand", "it turns green"], "it turns to ice", "Cold water freezes."],
    ["What happens to water when it boils?", ["it turns to steam", "it turns to ice", "it turns to rock"], "it turns to steam", "Boiling water becomes steam."],
    ["What makes ice melt faster?", ["heat", "cold", "darkness"], "heat", "Heat melts ice."],
    ["Where do we put food to keep it cold?", ["refrigerator", "oven", "stove"], "refrigerator", "A refrigerator keeps food cold."],
    ["What do we use to heat food?", ["oven", "freezer", "refrigerator"], "oven", "An oven heats food."],
    ["What happens to chocolate in a warm hand?", ["it melts", "it freezes", "it grows"], "it melts", "Warmth melts chocolate."],
    ["What happens to melted ice when it gets very cold again?", ["it freezes", "it boils", "it disappears"], "it freezes", "Cold makes water freeze."],
    ["What tool measures how hot or cold something is?", ["thermometer", "ruler", "scale"], "thermometer", "A thermometer measures temperature."],
    ["What happens to butter in a hot pan?", ["it melts", "it freezes", "it turns hard"], "it melts", "Heat melts butter."],
  ],
  "Reversible Changes": [
    ["Which change can be undone?", ["melting ice", "burning paper", "baking a cake"], "melting ice", "Melted ice can freeze again."],
    ["Can melted chocolate become solid again?", ["yes, by cooling it", "no, never", "only in summer"], "yes, by cooling it", "Cooling makes it solid again."],
    ["Which change cannot be undone?", ["burning wood", "melting ice", "freezing water"], "burning wood", "Burning makes ash that cannot become wood."],
    ["What can you do to water to make ice?", ["freeze it", "heat it", "shake it"], "freeze it", "Freezing makes ice."],
    ["Is folding paper a reversible change?", ["yes, you can unfold it", "no", "only at night"], "yes, you can unfold it", "Folded paper can be unfolded."],
    ["Is cutting paper a reversible change?", ["no", "yes", "sometimes"], "no", "Cut pieces cannot become one sheet again easily."],
    ["What is a reversible change?", ["a change that can be undone", "a change that is permanent", "no change"], "a change that can be undone", "Reversible means it can go back."],
    ["Can a melted crayon be made solid again?", ["yes, by cooling", "no", "only by burning"], "yes, by cooling", "Cooling makes wax solid."],
    ["Which one can be reversed?", ["freezing water", "cooking an egg", "burning a candle down"], "freezing water", "Ice can melt again."],
    ["Can you unbake a cake?", ["no", "yes", "only on Sunday"], "no", "Baking is not reversible."],
  ],
  "Use Math in Science": [
    ["You count 4 birds and 3 more birds. How many birds?", ["7", "6", "8"], "7", "4 plus 3 is 7."],
    ["A plant grows 2 inches, then 3 more inches. How many inches did it grow?", ["5", "4", "6"], "5", "2 plus 3 is 5."],
    ["You see 6 bugs. 2 hop away. How many bugs are left?", ["4", "3", "5"], "4", "6 minus 2 is 4."],
    ["There are 5 seeds in each of 2 pots. How many seeds?", ["10", "7", "8"], "10", "5 plus 5 is 10."],
    ["A snail moves 3 inches on Monday and 4 inches on Tuesday. How far in all?", ["7", "6", "8"], "7", "3 plus 4 is 7."],
    ["You have 10 rocks and give away 4. How many are left?", ["6", "5", "7"], "6", "10 minus 4 is 6."],
    ["A chart shows 7 sunny days and 3 cloudy days. How many days in all?", ["10", "9", "11"], "10", "7 plus 3 is 10."],
    ["There are 8 leaves. Half blow away. How many are left?", ["4", "3", "5"], "4", "Half of 8 is 4."],
    ["You measure a worm at 5 centimeters and another at 2 centimeters. How much longer is the first?", ["3", "2", "4"], "3", "5 minus 2 is 3."],
    ["There are 3 nests with 2 eggs each. How many eggs?", ["6", "5", "7"], "6", "3 groups of 2 is 6."],
  ],
  "Simple Explanations": [
    ["Why do we wear coats in winter?", ["to stay warm", "to stay wet", "to fly"], "to stay warm", "Coats keep heat in."],
    ["Why do plants need sunlight?", ["to make food", "to sleep", "to make noise"], "to make food", "Plants use light to make food."],
    ["Why does ice melt on a warm day?", ["the heat warms it", "the cold freezes it", "the wind paints it"], "the heat warms it", "Heat melts ice."],
    ["Why do we see shadows?", ["something blocks the light", "the ground is wet", "the wind blows"], "something blocks the light", "Light cannot pass through you."],
    ["Why do puddles dry up?", ["the water evaporates", "the water freezes", "the water turns to sand"], "the water evaporates", "Water dries into the air."],
    ["Why do birds have wings?", ["to fly", "to swim", "to dig"], "to fly", "Wings help birds fly."],
    ["Why do fish have fins?", ["to swim", "to fly", "to climb"], "to swim", "Fins help fish swim."],
    ["Why does a ball roll down a hill?", ["gravity pulls it down", "it is pushed up", "it is cold"], "gravity pulls it down", "Gravity pulls things down."],
    ["Why do we water plants?", ["plants need water to live", "plants like mud only", "water makes them cold"], "plants need water to live", "Plants need water."],
    ["Why is the sky dark at night?", ["our part of Earth faces away from the sun", "the sun turns off", "clouds cover everything"], "our part of Earth faces away from the sun", "Earth spins, so night comes."],
  ],
};

const CHARACTER_POOLS: Record<string, TextQ[]> = {
  "Showing Kindness": [
    ["Your friend drops their crayons. What is kind?", ["Help pick them up", "Walk away", "Laugh"], "Help pick them up", "Helping shows kindness."],
    ["A new kid looks lost. What is kind?", ["Offer to show them around", "Ignore them", "Point and laugh"], "Offer to show them around", "Helping someone new is kind."],
    ["Your sister feels sad. What is kind?", ["Sit with her", "Run away", "Tell her to stop"], "Sit with her", "Being there shows you care."],
    ["Someone shares their snack with you. What can you say?", ["Thank you", "Give me more", "Nothing"], "Thank you", "Thank you is a kind reply."],
    ["A friend falls down. What is kind?", ["Ask if they are okay", "Laugh", "Keep running"], "Ask if they are okay", "Checking on them is kind."],
    ["Your friend is proud of their drawing. What is kind?", ["Say something nice about it", "Say it is ugly", "Tear it"], "Say something nice about it", "Kind words encourage."],
    ["Which words are kind?", ["Can I help you?", "Go away!", "You cannot play."], "Can I help you?", "Offering help is kind."],
    ["A classmate forgot their pencil. What is kind?", ["Lend them one", "Hide yours", "Laugh at them"], "Lend them one", "Sharing helps."],
    ["Your pet looks hungry. What is kind?", ["Feed your pet", "Ignore your pet", "Tease your pet"], "Feed your pet", "Caring for animals is kind."],
    ["Someone bumps into you by accident. What is kind?", ["Say it is okay", "Push them", "Yell"], "Say it is okay", "Accidents happen."],
  ],
  "Sharing with Others": [
    ["You and a friend both want the same toy. What is fair?", ["Take turns", "Grab it", "Hide the toy"], "Take turns", "Taking turns lets both play."],
    ["You have two apples and your friend has none. What is sharing?", ["Give your friend one", "Eat both", "Hide them"], "Give your friend one", "Sharing means giving some."],
    ["Your friend wants to use the crayons too. What can you do?", ["Share the crayons", "Keep them all", "Throw them"], "Share the crayons", "Sharing crayons is kind."],
    ["It is your turn on the swing and a friend is waiting. What is fair?", ["Let them have a turn soon", "Stay on all day", "Tell them to leave"], "Let them have a turn soon", "Everyone gets a turn."],
    ["You have a big cookie. What is sharing?", ["Break it and share", "Eat it all", "Hide it"], "Break it and share", "Sharing a treat is kind."],
    ["A friend asks to read your book with you. What is sharing?", ["Read it together", "Say no and walk away", "Hide the book"], "Read it together", "Reading together is sharing."],
    ["Which one is sharing?", ["Letting a friend use your blocks", "Taking all the blocks", "Hiding the blocks"], "Letting a friend use your blocks", "Sharing lets others use things too."],
    ["Your brother wants to play your game. What is fair?", ["Invite him to play", "Say never", "Hide the game"], "Invite him to play", "Inviting others is sharing."],
    ["You have many stickers. A friend has none. What is kind?", ["Give a few stickers", "Keep them all", "Brag"], "Give a few stickers", "Sharing makes friends happy."],
    ["Two friends want to be first in line. What is fair?", ["Take turns being first", "Push", "Yell"], "Take turns being first", "Taking turns is fair."],
  ],
  "Helping at Home": [
    ["Mom is carrying heavy bags. What is helpful?", ["Hold the door", "Run away", "Hide"], "Hold the door", "Holding the door helps."],
    ["It is time to clean up toys. What is helpful?", ["Put the toys away", "Make a bigger mess", "Hide"], "Put the toys away", "Cleaning up helps your family."],
    ["Dad is setting the table. What can you do?", ["Help set the table", "Watch TV", "Mess it up"], "Help set the table", "Helping makes the job easier."],
    ["Your room is messy. What is helpful?", ["Put things where they belong", "Leave it", "Add more mess"], "Put things where they belong", "A tidy room helps everyone."],
    ["The laundry is clean. What can you do?", ["Help fold small clothes", "Throw it around", "Hide it"], "Help fold small clothes", "Folding helps at home."],
    ["Dinner is over. What is helpful?", ["Carry your plate to the sink", "Leave it", "Drop it"], "Carry your plate to the sink", "Clearing your plate helps."],
    ["Your little sibling cannot reach a book. What is helpful?", ["Get the book for them", "Laugh", "Ignore them"], "Get the book for them", "Helping siblings is kind."],
    ["The dog needs water. What can you do?", ["Ask to help fill the bowl", "Ignore the dog", "Spill the water"], "Ask to help fill the bowl", "Caring for pets helps at home."],
    ["Mom asks for help watering plants. What is helpful?", ["Help water the plants", "Say no and run", "Spill the water"], "Help water the plants", "Helping when asked is good."],
    ["Groceries need to be put away. What is helpful?", ["Help put them away", "Eat them all", "Leave them"], "Help put them away", "Putting groceries away helps."],
  ],
  "Following Instructions": [
    ["Your teacher says, line up at the door. What do you do?", ["Line up at the door", "Keep playing", "Hide"], "Line up at the door", "Following directions keeps everyone safe."],
    ["Mom says, wash your hands before dinner. What do you do?", ["Wash your hands", "Ignore her", "Run outside"], "Wash your hands", "Washing hands keeps you healthy."],
    ["Dad says, put on your shoes. What do you do?", ["Put on your shoes", "Take off your shoes", "Hide the shoes"], "Put on your shoes", "Doing what is asked is following instructions."],
    ["The teacher says, listen quietly. What do you do?", ["Listen quietly", "Shout", "Talk loudly"], "Listen quietly", "Listening helps you learn."],
    ["You hear, stop at the curb. What do you do?", ["Stop at the curb", "Run into the street", "Keep going"], "Stop at the curb", "Stopping keeps you safe."],
    ["Mom says, put your coat on. It is cold. What do you do?", ["Put your coat on", "Leave it", "Throw it"], "Put your coat on", "Your coat keeps you warm."],
    ["The coach says, wait for your turn. What do you do?", ["Wait for your turn", "Cut in line", "Push"], "Wait for your turn", "Waiting is following the rule."],
    ["Dad says, brush your teeth. What do you do?", ["Brush your teeth", "Hide the brush", "Go play"], "Brush your teeth", "Brushing keeps teeth healthy."],
    ["If you do not understand directions, what can you do?", ["Ask for help", "Guess and run", "Ignore them"], "Ask for help", "Asking helps you follow them right."],
    ["The teacher says, put the scissors away safely. What do you do?", ["Put them away safely", "Run with them", "Leave them out"], "Put them away safely", "Safe hands follow directions."],
  ],
  "Respecting Adults": [
    ["Grandma is talking. What is respectful?", ["Listen quietly", "Interrupt", "Walk away"], "Listen quietly", "Listening shows respect."],
    ["Your teacher asks a question. What is respectful?", ["Raise your hand", "Shout out", "Ignore it"], "Raise your hand", "Raising your hand is respectful."],
    ["An adult says hello. What is respectful?", ["Say hello back", "Ignore them", "Make a face"], "Say hello back", "Greeting back is polite."],
    ["Mom asks you to wait a minute. What is respectful?", ["Wait patiently", "Yell", "Pull on her"], "Wait patiently", "Waiting shows respect."],
    ["Which words are respectful?", ["Yes, please", "No way!", "Whatever"], "Yes, please", "Polite words show respect."],
    ["Dad is on the phone. What is respectful?", ["Wait until he is done", "Shout", "Grab the phone"], "Wait until he is done", "Waiting is respectful."],
    ["A grown-up gives you a gift. What is respectful?", ["Say thank you", "Say nothing", "Throw it"], "Say thank you", "Thank you shows respect."],
    ["Your teacher is explaining. What is respectful?", ["Look and listen", "Talk to a friend", "Play"], "Look and listen", "Listening shows respect."],
    ["Grandpa needs a chair. What is respectful?", ["Offer him your chair", "Sit down fast", "Laugh"], "Offer him your chair", "Offering a seat is respectful."],
    ["An adult asks you to use indoor voices. What is respectful?", ["Use a quiet voice", "Yell louder", "Scream"], "Use a quiet voice", "Quiet voices are respectful inside."],
  ],
  "Saying Thank You": [
    ["Grandma gives you a snack. What can you say?", ["Thank you", "Nothing", "Yuck"], "Thank you", "Thank you shows you are glad."],
    ["A friend lets you use their crayons. What can you say?", ["Thanks!", "Mine!", "Nothing"], "Thanks!", "Thanks shows you noticed."],
    ["Dad makes your favorite dinner. What can you say?", ["Thank you, Dad", "I want something else", "Nothing"], "Thank you, Dad", "Thanking him shows gratitude."],
    ["Someone holds the door for you. What can you say?", ["Thank you", "Move", "Nothing"], "Thank you", "A thank you is polite."],
    ["Your teacher helps you tie your shoe. What can you say?", ["Thank you", "Hurry up", "Nothing"], "Thank you", "Thank you shows you are grateful."],
    ["You get a birthday gift. What can you say?", ["Thank you!", "I wanted a different one", "Nothing"], "Thank you!", "Thanking the giver is kind."],
    ["Mom reads you a story. What can you say?", ["Thank you for reading", "Read faster", "Nothing"], "Thank you for reading", "Thank you shows you enjoyed it."],
    ["A neighbor gives you a flower. What can you say?", ["Thank you", "Why?", "Nothing"], "Thank you", "Thank you is kind."],
    ["Which words show thanks?", ["Thank you so much", "Give me more", "No"], "Thank you so much", "Thank you shows thanks."],
    ["Your brother shares his toy. What can you say?", ["Thanks for sharing", "It is mine now", "Nothing"], "Thanks for sharing", "Thanks makes sharing feel good."],
  ],
  "Thankful Heart": [
    ["What can you be thankful for?", ["Your family", "Nothing", "Being mean"], "Your family", "Family is a gift to be thankful for."],
    ["You have a warm bed. How can you show a thankful heart?", ["Be glad for it", "Complain", "Kick it"], "Be glad for it", "Being glad shows thankfulness."],
    ["It is a sunny day to play. What shows a thankful heart?", ["Enjoy it and be glad", "Complain", "Stay grumpy"], "Enjoy it and be glad", "Enjoying good things shows thanks."],
    ["A friend helps you. What shows a thankful heart?", ["Thank them and smile", "Ignore them", "Complain"], "Thank them and smile", "Thanks shows a thankful heart."],
    ["Which shows a thankful heart?", ["Saying what you are glad for", "Only saying what you want", "Complaining"], "Saying what you are glad for", "Naming good things shows thanks."],
    ["You get food for dinner. What shows a thankful heart?", ["Be thankful for the food", "Throw it", "Complain"], "Be thankful for the food", "Food is something to be thankful for."],
    ["Your friend invites you to play. What shows a thankful heart?", ["Say thank you for inviting me", "Say no rudely", "Ignore them"], "Say thank you for inviting me", "Thanks shows you care."],
    ["What can you do with a thankful heart?", ["Notice good things", "Only notice bad things", "Complain"], "Notice good things", "Noticing good things helps thankfulness."],
    ["Someone makes you a card. What shows a thankful heart?", ["Keep it and say thanks", "Tear it", "Lose it on purpose"], "Keep it and say thanks", "Caring for gifts shows thanks."],
    ["At bedtime, what can you do with a thankful heart?", ["Think of one good thing from today", "Complain about today", "Yell"], "Think of one good thing from today", "Remembering good things shows thanks."],
  ],
  "Telling the Truth": [
    ["You spill water by accident. What is a good thing to do?", ["Tell someone and help clean up", "Hide it", "Blame a friend"], "Tell someone and help clean up", "Telling the truth helps."],
    ["You break a cup by accident. What is honest?", ["Tell a grown-up", "Hide the pieces", "Blame your sister"], "Tell a grown-up", "Honesty means telling what happened."],
    ["You forgot your homework. What is honest?", ["Tell the teacher the truth", "Say the dog ate it", "Hide it"], "Tell the teacher the truth", "The truth is best."],
    ["You ate a cookie before dinner. Mom asks. What is honest?", ["Say yes, I ate one", "Say no", "Blame the cat"], "Say yes, I ate one", "Telling the truth is honest."],
    ["Which one is telling the truth?", ["Saying what really happened", "Making up a story", "Blaming someone"], "Saying what really happened", "Truth is what really happened."],
    ["You find money that is not yours. What is honest?", ["Give it to a grown-up", "Keep it", "Hide it"], "Give it to a grown-up", "Returning it is honest."],
    ["Your friend asks if you took their crayon. You did. What is honest?", ["Say yes and give it back", "Say no", "Hide it"], "Say yes and give it back", "Owning up is honest."],
    ["Why is telling the truth good?", ["People can trust you", "You get in more trouble", "It is not good"], "People can trust you", "Truth builds trust."],
    ["You knocked over a plant. What is honest?", ["Tell what happened", "Say the wind did it", "Walk away"], "Tell what happened", "Honesty is telling what happened."],
    ["You did not finish your chore. Dad asks. What is honest?", ["Say not yet, and finish it", "Say yes I did", "Hide"], "Say not yet, and finish it", "Telling the truth and finishing is good."],
  ],
};

const CHARACTER_G1: Record<string, TextQ[]> = {
  "Compassion for Others": [
    ["A friend is crying because they lost their toy. What shows compassion?", ["Help look for it", "Laugh", "Walk away"], "Help look for it", "Compassion means caring about how others feel."],
    ["A classmate is hurt on the playground. What shows compassion?", ["Get a grown-up to help", "Ignore them", "Keep playing"], "Get a grown-up to help", "Getting help shows you care."],
    ["Your friend is scared of the dog. What shows compassion?", ["Stay with them and be gentle", "Laugh at them", "Push them closer"], "Stay with them and be gentle", "Being gentle helps."],
    ["A new student eats lunch alone. What shows compassion?", ["Sit with them", "Ignore them", "Point"], "Sit with them", "Sitting with them shows care."],
    ["Your grandma is tired. What shows compassion?", ["Let her rest and be quiet", "Make loud noise", "Ask her to play tag"], "Let her rest and be quiet", "Thinking of her needs is compassion."],
    ["A bird has a hurt wing. What shows compassion?", ["Tell a grown-up", "Poke it", "Chase it"], "Tell a grown-up", "A grown-up can help safely."],
    ["Your brother is sick. What shows compassion?", ["Bring him a book or blanket", "Jump on his bed", "Ignore him"], "Bring him a book or blanket", "Caring for someone sick is compassion."],
    ["A friend lost a game and feels bad. What shows compassion?", ["Say good game and be kind", "Brag", "Laugh"], "Say good game and be kind", "Kind words help."],
    ["What does compassion mean?", ["Caring about others' feelings", "Winning", "Being loud"], "Caring about others' feelings", "Compassion is caring."],
    ["Someone drops their lunch. What shows compassion?", ["Offer to share yours", "Laugh", "Walk by"], "Offer to share yours", "Sharing helps."],
  ],
  "Including Others": [
    ["Someone is sitting alone. What is kind?", ["Ask them to play", "Ignore them", "Walk away"], "Ask them to play", "Including them is kind."],
    ["Your group is playing tag. A new kid watches. What is including?", ["Invite them to play", "Say no", "Run away"], "Invite them to play", "Inviting others includes them."],
    ["A friend does not know the game. What is including?", ["Teach them how to play", "Leave them out", "Laugh"], "Teach them how to play", "Teaching them lets them join."],
    ["You are picking teams. What is fair?", ["Make sure everyone is picked", "Pick only best friends", "Leave someone out"], "Make sure everyone is picked", "Everyone should get to play."],
    ["A classmate speaks a different language. What is including?", ["Smile and invite them", "Ignore them", "Make fun"], "Smile and invite them", "A smile welcomes them."],
    ["Which words include someone?", ["Do you want to join us?", "You cannot play.", "Go away."], "Do you want to join us?", "Inviting words include others."],
    ["Your friends are drawing. Someone wants to draw too. What is including?", ["Make room at the table", "Take their paper", "Say no"], "Make room at the table", "Making room includes them."],
    ["A kid uses a wheelchair. What is including?", ["Invite them to join the game", "Leave them out", "Ignore them"], "Invite them to join the game", "Everyone can be included."],
    ["Why is including others good?", ["Everyone feels welcome", "Only some get to play", "It is not good"], "Everyone feels welcome", "Including helps everyone feel welcome."],
    ["At lunch, there is an empty seat by you. A lonely kid walks by. What is including?", ["Invite them to sit", "Put your bag there", "Look away"], "Invite them to sit", "Inviting them is kind."],
  ],
  "Encouraging Words": [
    ["Your friend is trying to tie their shoes. What is encouraging?", ["You can do it!", "You will never do it", "That is silly"], "You can do it!", "Encouraging words help people keep trying."],
    ["A friend is nervous about a test. What can you say?", ["You worked hard, you can do it", "You will fail", "Good luck failing"], "You worked hard, you can do it", "Kind words calm nerves."],
    ["Your sister made a mistake. What is encouraging?", ["That is okay, try again", "You always mess up", "Ha ha"], "That is okay, try again", "Encouraging words help after mistakes."],
    ["Which words are encouraging?", ["Great try!", "That is bad", "Give up"], "Great try!", "Great try cheers people on."],
    ["A friend is learning to ride a bike. What can you say?", ["Keep going, you are getting it!", "You look funny", "Stop"], "Keep going, you are getting it!", "Cheering helps."],
    ["Your team lost. What is encouraging?", ["We tried hard, good job team", "We are the worst", "It is your fault"], "We tried hard, good job team", "Encouraging the team is kind."],
    ["A classmate is shy about reading aloud. What is encouraging?", ["You are doing well", "Hurry up", "That sounds bad"], "You are doing well", "Kind words build courage."],
    ["Your brother built a block tower. What is encouraging?", ["That is a great tower!", "It will fall", "Mine is better"], "That is a great tower!", "Noticing good work encourages."],
    ["What do encouraging words do?", ["Help people feel brave", "Make people sad", "Nothing"], "Help people feel brave", "Encouragement builds courage."],
    ["A friend is sad about a drawing. What can you say?", ["I like the colors you used", "It is ugly", "Throw it away"], "I like the colors you used", "Finding something good encourages."],
  ],
  "Patience": [
    ["You are waiting in line. What shows patience?", ["Wait calmly", "Push", "Yell"], "Wait calmly", "Waiting calmly is patience."],
    ["Your cookies are baking. What shows patience?", ["Wait until they are ready", "Open the oven", "Complain loudly"], "Wait until they are ready", "Waiting is patience."],
    ["A friend is talking slowly. What shows patience?", ["Listen until they finish", "Interrupt", "Walk away"], "Listen until they finish", "Listening is patience."],
    ["It is raining and you want to play outside. What shows patience?", ["Play inside until it stops", "Cry", "Run out anyway"], "Play inside until it stops", "Waiting for the rain to stop is patience."],
    ["Your turn is next. What shows patience?", ["Wait for your turn", "Cut in", "Grab it"], "Wait for your turn", "Waiting for your turn is fair."],
    ["A puzzle is hard. What shows patience?", ["Keep trying calmly", "Throw the pieces", "Quit"], "Keep trying calmly", "Patience helps with hard things."],
    ["Mom is busy. What shows patience?", ["Wait until she is free", "Pull on her", "Shout"], "Wait until she is free", "Waiting shows patience."],
    ["What does patience mean?", ["Waiting calmly", "Rushing", "Giving up"], "Waiting calmly", "Patience is waiting calmly."],
    ["Your plant has not sprouted yet. What shows patience?", ["Keep watering and wait", "Dig it up", "Throw it away"], "Keep watering and wait", "Plants take time."],
    ["The computer is loading. What shows patience?", ["Wait for it", "Hit it", "Yell"], "Wait for it", "Waiting calmly is patience."],
  ],
  "Managing Emotions": [
    ["You feel angry. What can help?", ["Take a deep breath", "Hit someone", "Throw things"], "Take a deep breath", "Breathing helps calm anger."],
    ["You feel frustrated. What can help?", ["Ask for help calmly", "Scream", "Break it"], "Ask for help calmly", "Asking calmly helps."],
    ["You feel sad. What can help?", ["Talk to someone you trust", "Hide forever", "Be mean"], "Talk to someone you trust", "Talking helps."],
    ["You feel worried. What can help?", ["Tell a grown-up", "Keep it inside", "Panic"], "Tell a grown-up", "Sharing worries helps."],
    ["Your block tower falls down. What can you do?", ["Take a breath and try again", "Throw the blocks", "Give up"], "Take a breath and try again", "Staying calm helps you try again."],
    ["Someone takes your turn. What can you do?", ["Use calm words to say it was your turn", "Push", "Yell"], "Use calm words to say it was your turn", "Calm words solve problems."],
    ["What is a feeling?", ["Happy", "Table", "Shoe"], "Happy", "Happy is a feeling."],
    ["You are excited and want to shout. What can help?", ["Use an indoor voice", "Scream", "Run wildly"], "Use an indoor voice", "You can be excited and calm."],
    ["You lose a game and feel upset. What can help?", ["Say good game", "Knock the pieces", "Cry and quit forever"], "Say good game", "Good sportsmanship helps."],
    ["Which is a calm way to show anger?", ["Say I feel angry", "Hit", "Kick"], "Say I feel angry", "Naming feelings helps."],
  ],
  "Thinking Before Acting": [
    ["You want to grab a toy from a friend. What should you do first?", ["Stop and think, then ask", "Grab it", "Push"], "Stop and think, then ask", "Thinking first helps you choose well."],
    ["You are mad and want to yell. What should you do first?", ["Pause and take a breath", "Yell", "Throw something"], "Pause and take a breath", "Pausing helps."],
    ["You see a ball roll into the street. What should you do?", ["Stop and ask a grown-up", "Run into the street", "Chase it"], "Stop and ask a grown-up", "Stopping keeps you safe."],
    ["You want to say something mean. What should you do?", ["Think if it is kind first", "Say it", "Shout it"], "Think if it is kind first", "Thinking first keeps words kind."],
    ["Before crossing the street, what should you do?", ["Stop, look and listen", "Run", "Close your eyes"], "Stop, look and listen", "Looking first keeps you safe."],
    ["You want to eat a cookie before dinner. What should you do?", ["Think and ask first", "Eat it secretly", "Grab two"], "Think and ask first", "Asking first is wise."],
    ["A friend bumps you. What should you do first?", ["Pause and think if it was an accident", "Push back", "Yell"], "Pause and think if it was an accident", "Pausing helps you respond well."],
    ["What does thinking before acting help you do?", ["Make better choices", "Make more mistakes", "Nothing"], "Make better choices", "Thinking first helps choices."],
    ["You are about to jump off a tall rock. What should you do?", ["Stop and check if it is safe", "Jump", "Close your eyes"], "Stop and check if it is safe", "Checking first is safe."],
    ["You feel like quitting a hard puzzle. What should you do?", ["Pause, breathe and try one more piece", "Throw it", "Quit"], "Pause, breathe and try one more piece", "Pausing helps you keep going."],
  ],
  "Caring for Belongings": [
    ["You finish coloring. What shows care?", ["Put the crayons back", "Leave them", "Break them"], "Put the crayons back", "Putting things away cares for them."],
    ["Your coat is on the floor. What shows care?", ["Hang it up", "Step on it", "Leave it"], "Hang it up", "Hanging it up keeps it nice."],
    ["You borrow a library book. What shows care?", ["Keep it clean and return it", "Tear pages", "Lose it"], "Keep it clean and return it", "Caring for borrowed things matters."],
    ["Your shoes are muddy. What shows care?", ["Wipe them off", "Wear them to bed", "Throw them"], "Wipe them off", "Cleaning them cares for them."],
    ["You finish playing with blocks. What shows care?", ["Put them in the bin", "Leave them out", "Kick them"], "Put them in the bin", "Putting toys away cares for them."],
    ["Your backpack is messy. What shows care?", ["Organize it", "Stuff trash in it", "Throw it"], "Organize it", "Organizing cares for it."],
    ["A friend lends you a toy. What shows care?", ["Treat it gently", "Break it", "Lose it"], "Treat it gently", "Gentle hands care for things."],
    ["Your water bottle is empty. What shows care?", ["Put it away or refill it", "Throw it", "Leave it on the floor"], "Put it away or refill it", "Caring for it keeps it ready."],
    ["Why should we care for our belongings?", ["So they last and stay nice", "So they break", "No reason"], "So they last and stay nice", "Care helps things last."],
    ["You spill juice near your book. What shows care?", ["Move the book and clean up", "Leave it", "Wipe it on the book"], "Move the book and clean up", "Protecting the book shows care."],
  ],
  "Completing Tasks": [
    ["You start cleaning your room. What shows finishing?", ["Keep going until it is done", "Stop halfway", "Leave it"], "Keep going until it is done", "Finishing means doing it all."],
    ["You have a worksheet. What shows finishing?", ["Finish each part", "Do one and stop", "Skip it"], "Finish each part", "Finishing the work is good."],
    ["You are asked to feed the dog. What shows finishing?", ["Feed the dog", "Forget", "Play instead"], "Feed the dog", "Doing the job finishes it."],
    ["You start a puzzle. What shows finishing?", ["Finish the puzzle", "Leave pieces out", "Quit"], "Finish the puzzle", "Finishing completes it."],
    ["Your chore is to put away dishes. What shows finishing?", ["Put all the dishes away", "Put one away", "Leave them"], "Put all the dishes away", "All of them means finished."],
    ["You get distracted while tidying. What helps?", ["Go back and finish", "Forget it", "Play"], "Go back and finish", "Going back finishes the task."],
    ["What does completing a task mean?", ["Doing it all the way", "Starting only", "Skipping it"], "Doing it all the way", "Complete means all done."],
    ["You finish your drawing. What can you do next?", ["Put supplies away", "Leave them out", "Throw them"], "Put supplies away", "Cleaning up finishes the job."],
    ["Mom asks you to brush your teeth. What shows finishing?", ["Brush them well", "Pretend", "Skip it"], "Brush them well", "Doing it well finishes it."],
    ["A task feels long. What helps you finish?", ["Do it one step at a time", "Give up", "Complain"], "Do it one step at a time", "Steps help you finish."],
  ],
  "Admitting Mistakes": [
    ["You knock over a friend's blocks. What is honest?", ["Say sorry and help rebuild", "Blame someone", "Run away"], "Say sorry and help rebuild", "Admitting it and helping is good."],
    ["You wrote the wrong answer. What can you do?", ["Fix it and learn", "Hide it", "Blame the pencil"], "Fix it and learn", "Mistakes help us learn."],
    ["You said something unkind. What is good?", ["Say sorry", "Say it again", "Laugh"], "Say sorry", "Sorry helps fix it."],
    ["You spilled paint. What is honest?", ["Tell a grown-up and help clean", "Hide it", "Blame a friend"], "Tell a grown-up and help clean", "Admitting helps."],
    ["What does admitting a mistake mean?", ["Saying you made it", "Hiding it", "Blaming others"], "Saying you made it", "Admitting means owning it."],
    ["You forgot to feed the fish. What is honest?", ["Tell the truth and feed them now", "Say you did", "Hide"], "Tell the truth and feed them now", "Honesty and fixing it is good."],
    ["Why is admitting mistakes good?", ["It helps fix things and builds trust", "It makes things worse", "It is bad"], "It helps fix things and builds trust", "Admitting helps trust."],
    ["You broke a rule by accident. What is good?", ["Tell the truth", "Lie", "Blame someone"], "Tell the truth", "Truth is best."],
    ["Your friend says you took their seat. You did. What is good?", ["Say sorry and move", "Say no", "Stay"], "Say sorry and move", "Admitting and fixing is kind."],
    ["Everyone makes mistakes. What can mistakes help you do?", ["Learn", "Give up", "Hide"], "Learn", "Mistakes teach us."],
  ],
  "Keeping Promises": [
    ["You promise to clean your room. What keeps the promise?", ["Clean your room", "Forget it", "Play instead"], "Clean your room", "Keeping a promise means doing it."],
    ["You promise to share your snack. What keeps the promise?", ["Share it", "Eat it all", "Hide it"], "Share it", "Doing what you said keeps it."],
    ["You promise to meet a friend at recess. What keeps the promise?", ["Meet them", "Go somewhere else", "Forget"], "Meet them", "Showing up keeps the promise."],
    ["What is a promise?", ["Something you say you will do", "A toy", "A song"], "Something you say you will do", "A promise is a commitment."],
    ["You promise to return a borrowed book. What keeps the promise?", ["Return it", "Keep it", "Lose it"], "Return it", "Returning it keeps the promise."],
    ["Why keep promises?", ["People can trust you", "It does not matter", "To trick people"], "People can trust you", "Promises build trust."],
    ["You promise to help Mom after lunch. What keeps the promise?", ["Help after lunch", "Forget", "Hide"], "Help after lunch", "Doing it keeps the promise."],
    ["You cannot keep a promise. What is good?", ["Tell the person and say sorry", "Ignore it", "Lie"], "Tell the person and say sorry", "Being honest helps."],
    ["You promise to be gentle with the puppy. What keeps the promise?", ["Be gentle", "Pull its tail", "Chase it"], "Be gentle", "Being gentle keeps it."],
    ["You promise to finish your homework. What keeps the promise?", ["Finish it", "Skip it", "Lose it"], "Finish it", "Finishing keeps the promise."],
  ],
};

const CHARACTER_G2: Record<string, TextQ[]> = {
  "Serving Others": [
    ["A neighbor is carrying groceries. How can you serve?", ["Offer to help carry", "Ignore them", "Laugh"], "Offer to help carry", "Serving means helping others."],
    ["Your class is cleaning the playground. How can you serve?", ["Pick up trash", "Make a mess", "Sit out"], "Pick up trash", "Helping clean serves others."],
    ["A friend is hungry and forgot lunch. How can you serve?", ["Share your snack", "Eat in front of them", "Hide it"], "Share your snack", "Sharing serves your friend."],
    ["Grandpa needs help in the garden. How can you serve?", ["Help him plant", "Watch TV", "Complain"], "Help him plant", "Helping serves him."],
    ["What does serving others mean?", ["Helping others", "Only helping yourself", "Being served"], "Helping others", "Serving is helping."],
    ["A classmate dropped their books. How can you serve?", ["Help pick them up", "Step over them", "Laugh"], "Help pick them up", "Helping serves them."],
    ["Your family is setting up for dinner guests. How can you serve?", ["Help set the table", "Hide", "Mess it up"], "Help set the table", "Helping serves your family."],
    ["A younger child cannot open a door. How can you serve?", ["Open it for them", "Push past", "Ignore"], "Open it for them", "Helping serves them."],
    ["Why serve others?", ["It helps people and shows kindness", "To get prizes", "No reason"], "It helps people and shows kindness", "Serving shows kindness."],
    ["Your teacher needs papers handed out. How can you serve?", ["Offer to help", "Say no", "Throw them"], "Offer to help", "Offering help serves."],
  ],
  "Forgiving Others": [
    ["A friend bumps you by accident and says sorry. What is forgiving?", ["Say it is okay", "Stay mad", "Bump them back"], "Say it is okay", "Forgiving lets go of anger."],
    ["Your brother breaks your crayon and apologizes. What is forgiving?", ["Forgive him", "Break his", "Yell"], "Forgive him", "Forgiving is kind."],
    ["What does forgiving mean?", ["Letting go of being mad", "Getting even", "Staying angry"], "Letting go of being mad", "Forgiveness lets go."],
    ["A friend forgets your turn. What is forgiving?", ["Remind them kindly and move on", "Never play again", "Yell"], "Remind them kindly and move on", "Kind reminders help."],
    ["Someone says something mean and is sorry. What is forgiving?", ["Accept the sorry", "Say something mean back", "Hold a grudge"], "Accept the sorry", "Accepting sorry is forgiving."],
    ["Why forgive?", ["It helps friendships heal", "It hurts more", "No reason"], "It helps friendships heal", "Forgiveness heals."],
    ["You feel mad at a friend. What can help you forgive?", ["Take a breath and talk kindly", "Stay mad", "Ignore them forever"], "Take a breath and talk kindly", "Calming down helps."],
    ["Your sister knocks down your tower by accident. What is forgiving?", ["Say it is okay and rebuild", "Knock hers down", "Cry and blame"], "Say it is okay and rebuild", "Forgiving and rebuilding is good."],
    ["A classmate takes your pencil and gives it back. What is forgiving?", ["Say thanks and forgive", "Take theirs", "Stay angry"], "Say thanks and forgive", "Forgiving moves on."],
    ["Which shows forgiveness?", ["I forgive you", "I will never forgive you", "Go away"], "I forgive you", "Saying I forgive you shows it."],
  ],
  "Standing Up for Others": [
    ["Someone is being teased. What can you do?", ["Tell a grown-up and be kind to them", "Join in", "Laugh"], "Tell a grown-up and be kind to them", "Getting help and being kind stands up for them."],
    ["A kid is left out of a game. What can you do?", ["Invite them to play", "Ignore it", "Laugh"], "Invite them to play", "Including them helps."],
    ["Someone takes a smaller kid's toy. What can you do?", ["Tell a grown-up", "Take it too", "Walk away"], "Tell a grown-up", "A grown-up can help."],
    ["Friends are saying unkind things about someone. What can you do?", ["Say something kind about them", "Join in", "Laugh"], "Say something kind about them", "Kind words stand up for others."],
    ["What does standing up for others mean?", ["Helping when someone is treated unfairly", "Being mean", "Ignoring"], "Helping when someone is treated unfairly", "It means helping."],
    ["A new student is being laughed at. What can you do?", ["Sit with them and be friendly", "Laugh too", "Ignore"], "Sit with them and be friendly", "Being friendly helps."],
    ["Someone is called a mean name. What can you do?", ["Tell them to stop or get help", "Repeat it", "Laugh"], "Tell them to stop or get help", "Speaking up helps."],
    ["Why stand up for others?", ["Everyone deserves kindness", "To be popular", "No reason"], "Everyone deserves kindness", "Kindness is for everyone."],
    ["A friend is blamed for something they did not do. What can you do?", ["Tell the truth about what happened", "Stay quiet", "Blame them too"], "Tell the truth about what happened", "Truth helps."],
    ["You see someone being pushed. What is safe to do?", ["Get a grown-up", "Push back", "Join"], "Get a grown-up", "Grown-ups help keep everyone safe."],
  ],
  "Trying New Things": [
    ["You have never tried a new food. What shows trying?", ["Take a small bite", "Refuse", "Throw it"], "Take a small bite", "Trying a bite is brave."],
    ["A new game looks hard. What shows trying?", ["Give it a try", "Say never", "Walk away"], "Give it a try", "Trying helps you learn."],
    ["You are nervous to join art class. What helps?", ["Try one project", "Skip it", "Hide"], "Try one project", "Starting small helps."],
    ["What can trying new things help you do?", ["Learn and grow", "Stay the same", "Nothing"], "Learn and grow", "New things teach us."],
    ["You have never ridden a scooter. What shows trying?", ["Try with a helmet and help", "Never try", "Say no"], "Try with a helmet and help", "Trying safely is good."],
    ["A friend invites you to a new sport. What shows trying?", ["Try it once", "Say no right away", "Laugh"], "Try it once", "Trying once lets you see."],
    ["You feel scared of a new activity. What can help?", ["Ask a grown-up to try with you", "Hide", "Cry and quit"], "Ask a grown-up to try with you", "Help makes trying easier."],
    ["You try something new and it is hard. What can you do?", ["Keep trying", "Give up", "Quit"], "Keep trying", "Practice helps."],
    ["Which shows trying new things?", ["Learning a new song", "Only doing old things", "Refusing"], "Learning a new song", "Learning new things is trying."],
    ["Why try new things?", ["You might find something you love", "It is bad", "No reason"], "You might find something you love", "Trying opens new joys."],
  ],
  "Standing for Truth": [
    ["Your friends say a story that is not true. What stands for truth?", ["Kindly say what really happened", "Agree with them", "Add to it"], "Kindly say what really happened", "Truth matters."],
    ["Someone says you cheated, but you did not. What stands for truth?", ["Calmly tell the truth", "Lie", "Cheat next time"], "Calmly tell the truth", "Truth clears things up."],
    ["You see someone blamed wrongly. What stands for truth?", ["Tell what you saw", "Stay quiet", "Blame them"], "Tell what you saw", "Telling what you saw helps."],
    ["What does standing for truth mean?", ["Telling and defending what is true", "Lying", "Hiding"], "Telling and defending what is true", "Truth is what is real."],
    ["A friend wants you to lie to a grown-up. What stands for truth?", ["Tell the truth", "Lie", "Hide"], "Tell the truth", "Truth is right."],
    ["Why is truth important?", ["People can trust each other", "It causes trouble", "It is not"], "People can trust each other", "Truth builds trust."],
    ["You made a mistake and someone asks. What stands for truth?", ["Admit it", "Lie", "Blame"], "Admit it", "Admitting is truthful."],
    ["Someone spreads a rumor. What stands for truth?", ["Do not repeat it", "Repeat it", "Add more"], "Do not repeat it", "Not repeating rumors helps truth."],
    ["Your team says they won, but they did not. What stands for truth?", ["Say what really happened", "Agree", "Brag"], "Say what really happened", "Truth is fair."],
    ["Which is truthful?", ["Saying what really happened", "Making it up", "Hiding it"], "Saying what really happened", "Truth is real."],
  ],
  "Facing Fears": [
    ["You are scared to speak in front of the class. What helps?", ["Take a breath and try", "Never speak", "Hide"], "Take a breath and try", "Trying helps face fear."],
    ["You are scared of the dark. What helps?", ["Use a small light and a grown-up", "Panic", "Hide forever"], "Use a small light and a grown-up", "Help makes fear smaller."],
    ["You are nervous about swimming. What helps?", ["Start in shallow water with a grown-up", "Never go", "Jump in alone"], "Start in shallow water with a grown-up", "Small safe steps help."],
    ["What does facing fears mean?", ["Doing something even when scared", "Running away", "Hiding"], "Doing something even when scared", "Facing fear is brave."],
    ["You are scared of a big dog. What is safe?", ["Stay calm and ask a grown-up", "Run and scream", "Hit it"], "Stay calm and ask a grown-up", "Calm and help are safe."],
    ["You feel nervous on the first day. What helps?", ["Take a breath and say hello", "Hide", "Cry all day"], "Take a breath and say hello", "Small brave steps help."],
    ["Why face fears?", ["You can grow braver", "It is bad", "No reason"], "You can grow braver", "Facing fears builds courage."],
    ["You are scared to try the tall slide. What helps?", ["Watch others and try when ready", "Never try", "Push someone"], "Watch others and try when ready", "Going at your pace helps."],
    ["Who can help when you are scared?", ["A trusted grown-up", "No one", "A stranger"], "A trusted grown-up", "Trusted grown-ups help."],
    ["You are nervous about a doctor visit. What helps?", ["Ask questions and hold a hand", "Run away", "Panic"], "Ask questions and hold a hand", "Knowing more helps."],
  ],
  "Not Giving Up": [
    ["Your tower keeps falling. What shows not giving up?", ["Try building it again", "Quit", "Throw blocks"], "Try building it again", "Trying again keeps going."],
    ["A puzzle is hard. What shows not giving up?", ["Keep trying", "Give up", "Throw it"], "Keep trying", "Persistence solves puzzles."],
    ["You cannot tie your shoes yet. What helps?", ["Practice", "Quit", "Cry"], "Practice", "Practice helps."],
    ["What does not giving up mean?", ["Keep trying", "Stop", "Quit"], "Keep trying", "It means keep trying."],
    ["You miss the ball in a game. What shows not giving up?", ["Try again next time", "Quit", "Blame"], "Try again next time", "Trying again is good."],
    ["Reading a hard word. What helps?", ["Sound it out and try again", "Skip reading", "Give up"], "Sound it out and try again", "Trying again helps reading."],
    ["You lose a race. What shows not giving up?", ["Practice and try again", "Never race", "Quit"], "Practice and try again", "Practice helps."],
    ["Why keep trying?", ["You get better", "It is useless", "No reason"], "You get better", "Practice makes progress."],
    ["A math problem is tricky. What helps?", ["Try a different way", "Give up", "Guess and stop"], "Try a different way", "New ways can help."],
    ["You fall while learning to skate. What shows not giving up?", ["Get up and try again", "Quit", "Cry and leave"], "Get up and try again", "Getting up keeps going."],
  ],
  "Learning from Mistakes": [
    ["You spell a word wrong. What helps you learn?", ["Look at the right spelling and try again", "Hide it", "Give up"], "Look at the right spelling and try again", "Mistakes show what to practice."],
    ["You forget your lunch. What can you learn?", ["Check your bag before leaving", "Blame someone", "Forget again"], "Check your bag before leaving", "Mistakes teach habits."],
    ["Your answer was wrong. What helps?", ["Ask why and learn", "Get mad", "Quit"], "Ask why and learn", "Asking why helps learning."],
    ["What can mistakes help you do?", ["Learn", "Give up", "Hide"], "Learn", "Mistakes teach."],
    ["You trip because your shoes are untied. What can you learn?", ["Tie your shoes", "Never walk", "Blame shoes"], "Tie your shoes", "Fixing the cause helps."],
    ["You lose a game by rushing. What can you learn?", ["Slow down next time", "Never play", "Blame others"], "Slow down next time", "Learning from it helps."],
    ["You break a crayon by pressing too hard. What can you learn?", ["Press gently", "Break more", "Quit coloring"], "Press gently", "Gentler hands help."],
    ["Why talk about mistakes?", ["To understand and do better", "To feel bad", "No reason"], "To understand and do better", "Talking helps learning."],
    ["You forget a promise. What can you learn?", ["Write it down or remember next time", "Make more promises", "Ignore it"], "Write it down or remember next time", "Reminders help."],
    ["A friend corrects you kindly. What helps?", ["Listen and try again", "Get angry", "Ignore"], "Listen and try again", "Listening helps you learn."],
  ],
  "Celebrating Others": [
    ["Your friend wins a race. What is kind?", ["Say congratulations", "Say you are better", "Ignore"], "Say congratulations", "Congratulating celebrates them."],
    ["Your sister gets a good grade. What celebrates her?", ["Say well done", "Say it is easy", "Ignore"], "Say well done", "Well done celebrates."],
    ["A classmate shares their art. What celebrates them?", ["Say something nice", "Laugh", "Ignore"], "Say something nice", "Kind words celebrate."],
    ["What does celebrating others mean?", ["Being happy for them", "Being jealous", "Ignoring"], "Being happy for them", "It means being happy for them."],
    ["Your brother learns to ride a bike. What celebrates him?", ["Cheer for him", "Say it is easy", "Ignore"], "Cheer for him", "Cheering celebrates."],
    ["A friend finishes a hard puzzle. What celebrates them?", ["Say great job", "Knock it down", "Ignore"], "Say great job", "Great job celebrates."],
    ["Why celebrate others?", ["It makes them feel valued", "It is mean", "No reason"], "It makes them feel valued", "Celebrating shows care."],
    ["Your team wins. What celebrates everyone?", ["Cheer for the whole team", "Brag only about yourself", "Ignore"], "Cheer for the whole team", "Cheering for all celebrates."],
    ["A friend is proud of their song. What celebrates them?", ["Clap and smile", "Cover your ears", "Laugh"], "Clap and smile", "Clapping celebrates."],
    ["Someone else gets the prize. What is kind?", ["Be happy for them", "Be jealous and mean", "Complain"], "Be happy for them", "Being happy for others is kind."],
  ],
  "Accepting Help": [
    ["A hard problem is stuck. What shows accepting help?", ["Say yes when someone offers help", "Say no and get mad", "Hide it"], "Say yes when someone offers help", "Accepting help is okay."],
    ["You cannot reach a high shelf. What helps?", ["Ask a grown-up for help", "Climb dangerously", "Give up"], "Ask a grown-up for help", "Asking is smart."],
    ["A friend offers to help clean up. What shows accepting help?", ["Say thank you and let them", "Say go away", "Refuse rudely"], "Say thank you and let them", "Accepting help kindly is good."],
    ["What does accepting help mean?", ["Letting someone help you", "Refusing", "Doing it alone always"], "Letting someone help you", "It means letting others help."],
    ["You are learning to tie shoes. Someone offers help. What is good?", ["Let them show you", "Say never", "Hide"], "Let them show you", "Help teaches you."],
    ["Why accept help?", ["It helps you learn and finish", "It is weak", "No reason"], "It helps you learn and finish", "Help helps."],
    ["You drop many papers. Someone offers to help. What is good?", ["Say thank you", "Say no", "Walk away"], "Say thank you", "Thanks accepts help kindly."],
    ["You feel stuck on homework. What helps?", ["Ask for help", "Give up", "Hide it"], "Ask for help", "Asking helps."],
    ["Is it okay to need help?", ["Yes, everyone needs help sometimes", "No, never", "Only babies"], "Yes, everyone needs help sometimes", "Everyone needs help sometimes."],
    ["A grown-up offers to help carry your bag. What is good?", ["Say yes, thank you", "Say no rudely", "Run"], "Say yes, thank you", "Accepting help is polite."],
  ],
};

// ---------------------------------------------------------------- skill map

type PoolBuilder = (skill: string, level: K2Level) => K2Question[];

function textBuilder(pools: Record<string, TextQ[]>): PoolBuilder {
  return (skill, level) => {
    const items = pools[skill] ?? [];
    const lv = L(level);
    // Difficulty changes how many choices there are: 2 at easy, 3 at medium and hard.
    return items.map(([prompt, options, answer, hint], i) => {
      const wrong = options.filter((o) => o !== answer);
      const keep = lv === 0 ? wrong.slice(0, 1) : wrong;
      return {
        questionId: `k2-${hash(skill).toString(36)}-${level}-${i + 1}`,
        prompt,
        type: "choice" as const,
        options: rotate([answer, ...keep], (i + lv) % (keep.length + 1)),
        correctAnswer: answer,
        hint,
      };
    });
  };
}

const story = (focus: Parameters<typeof storyPool>[2]): PoolBuilder => (skill, level) => storyPool(skill, level, focus);

const SKILL_POOLS: Record<string, PoolBuilder> = {
  // MATH K
  "Count to 100": (s, l) => countPool(s, l, "next"),
  "Count Forward": (s, l) => countPool(s, l, "next"),
  "Write Numbers 0-20": (s, l) => countPool(s, l, "write"),
  "One-to-One Correspondence": (s, l) => countPool(s, l, "howMany"),
  "Count Objects to 20": (s, l) => countPool(s, l, "howMany"),
  "Compare Numbers": (s, l) => comparePool(s, l, false),
  "Compare Written Numbers": (s, l) => comparePool(s, l, true),
  "Addition Stories": (s, l) => addPool(s, l, [5, 10, 10], true),
  "Subtraction Stories": (s, l) => subPool(s, l, [5, 10, 10], true),
  "Decompose Numbers to 10": (s, l) => makeTenPool(s, l, true),
  "Make 10": (s, l) => makeTenPool(s, l, false),
  "Add and Subtract within 5": (s, l) => addSubPool(s, l, [5, 5, 10]),
  "Position Words": positionPool,
  "2D Shape Names": (s, l) => shapePool(s, l, false),
  "Analyze Shapes": (s, l) => shapePool(s, l, true),
  // MATH 1
  "Add within 20": (s, l) => addPool(s, l, [10, 15, 20], false),
  "Subtract within 20": (s, l) => subPool(s, l, [10, 15, 20], false),
  "Commutative Property": commutativePool,
  "Subtraction as Unknown Addend": unknownAddendPool,
  "Fluency within 10": (s, l) => addSubPool(s, l, [5, 8, 10]),
  "Tens and Ones": (s, l) => tensOnesPool(s, l, false),
  "Compare Two-Digit Numbers": (s, l) => comparePool(s, l, true),
  "Add within 100": (s, l) => addPool(s, l, [20, 50, 100], false),
  "Order by Length": (s, l) => lengthPool(s, l, false),
  "Measure with Units": measureUnitsPool,
  "Tell Time to Hour": (s, l) => timePool(s, l, false),
  // MATH 2
  "Two-Step Word Problems": twoStepPool,
  "Fluency within 20": (s, l) => addSubPool(s, l, [10, 15, 20]),
  "Odd and Even": oddEvenPool,
  "Arrays and Repeated Addition": arrayPool,
  "Hundreds, Tens, Ones": (s, l) => tensOnesPool(s, l, true),
  "Read and Write to 1000": readWritePool,
  "Fluently Add within 100": (s, l) => addPool(s, l, [20, 50, 100], false),
  "Add and Subtract within 1000": (s, l) => addSubPool(s, l, [20, 100, 500]),
  "Measure with Standard Units": measureUnitsPool,
  "Word Problems with Length": (s, l) => lengthPool(s, l, true),
  "Tell Time to 5 Minutes": (s, l) => timePool(s, l, true),
  "Money Skills": moneyPool,
  // READING K
  "Rhyme Recognition": rhymePool,
  "Syllable Counting": syllablePool,
  "Beginning Sounds": beginningSoundPool,
  "Sound Isolation": soundIsolationPool,
  "Letter-Sound Correspondence": letterSoundPool,
  "Short Vowel Sounds": shortVowelPool,
  "CVC Word Reading": cvcPool,
  "Emergent Reader Behaviors": story("fluency"),
  "Story Questions": story("detail"),
  "Story Retelling": story("retell"),
  "Character Identification": story("who"),
  // READING 1
  "Phoneme Distinction": phonemePool,
  Digraphs: (s, l) => digraphPool(s, l),
  digraph_sh: (s, l) => digraphPool(s, l, "sh"),
  digraph_ch: (s, l) => digraphPool(s, l, "ch"),
  digraph_th: (s, l) => digraphPool(s, l, "th"),
  digraph_wh: (s, l) => digraphPool(s, l, "wh"),
  digraph_ck: (s, l) => digraphPool(s, l, "ck"),
  sight_words_first_25: sightPool,
  "Final -e Pattern": finalEPool,
  "Vowel Teams": (s, l) => vowelTeamPool(s, l, false),
  "Syllable Types": irregularPool,
  "Purpose and Understanding": story("purpose"),
  "Oral Reading Fluency": story("fluency"),
  "Key Details": story("detail"),
  "Central Message": story("message"),
  "Story Elements": story("structure"),
  "Text-Illustration Connection": story("picture"),
  // READING 2
  "Long Vowel Patterns": (s, l) => vowelTeamPool(s, l, true),
  "Vowel Diphthongs": diphthongPool,
  "Two-Syllable Words": twoSyllablePool,
  "Prefixes and Suffixes": affixPool,
  "Grade-Level Fluency": story("fluency"),
  "Who What Where When": story("detail"),
  "Lesson or Moral": story("moral"),
  "Character Response": story("response"),
  "Story Structure": story("structure"),
  // SCIENCE
  ...Object.fromEntries(Object.keys(SCIENCE_POOLS).map((k) => [k, textBuilder(SCIENCE_POOLS)])),
  ...Object.fromEntries(Object.keys(MORE_SCIENCE).map((k) => [k, textBuilder(MORE_SCIENCE)])),
  ...Object.fromEntries(Object.keys(GRADE2_SCIENCE).map((k) => [k, textBuilder(GRADE2_SCIENCE)])),
  // CHARACTER
  ...Object.fromEntries(Object.keys(CHARACTER_POOLS).map((k) => [k, textBuilder(CHARACTER_POOLS)])),
  ...Object.fromEntries(Object.keys(CHARACTER_G1).map((k) => [k, textBuilder(CHARACTER_G1)])),
  ...Object.fromEntries(Object.keys(CHARACTER_G2).map((k) => [k, textBuilder(CHARACTER_G2)])),
};

export const K2_SKILL_NAMES: string[] = Object.keys(SKILL_POOLS);

export function isK2Skill(skillName: string | null | undefined): boolean {
  return !!skillName && Object.prototype.hasOwnProperty.call(SKILL_POOLS, skillName);
}

/** Every question in a skill's pool at one difficulty. */
export function k2Pool(skillName: string, level: K2Level): K2Question[] {
  const build = SKILL_POOLS[skillName];
  if (!build) return [];
  const seen = new Set<string>();
  const out: K2Question[] = [];
  for (const q of build(skillName, level)) {
    if (seen.has(q.prompt)) continue;
    seen.add(q.prompt);
    out.push({ ...q, questionId: `k2-${hash(skillName).toString(36)}-${level}-${out.length + 1}` });
    if (out.length >= POOL) break;
  }
  return out;
}

/**
 * Questions for one K to 2 lesson on this skill, or null when the skill is not a K to 2
 * skill. Shows LESSON_SIZE questions, moving on by LESSON_SIZE each finished lesson so
 * the next lesson on the skill is fresh.
 */
export function k2Questions(skillName: string | null | undefined, difficulty: DifficultyLevel, setIndex = 0): K2Question[] | null {
  if (!isK2Skill(skillName)) return null;
  const level: K2Level = LEVELS.includes(difficulty) ? difficulty : "medium";
  const pool = k2Pool(skillName!, level);
  if (pool.length === 0) return null;
  const start = (((Math.trunc(setIndex) || 0) * LESSON_SIZE) % pool.length + pool.length) % pool.length;
  const ordered = rotate(pool, start);
  return ordered.slice(0, Math.min(LESSON_SIZE, pool.length));
}
