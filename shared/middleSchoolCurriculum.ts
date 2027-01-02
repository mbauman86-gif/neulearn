/**
 * Grades 6 to 8 curriculum (NL-11 step 1).
 *
 * The skill curriculum stopped at grade 5, so a 12 year old was offered grade 5 work.
 * This file holds the grades 6, 7 and 8 skills for math, reading, science and
 * character, plus the faith skills (strand "faith", shown only when the parent's
 * faith mode is not VALUES_ONLY), their built-in easy, medium and hard questions,
 * and year-end goals for grades 4 to 8.
 *
 * Pure data and pure functions: no database import, so tests can check every skill,
 * prerequisite and math answer without a database. server/seedMiddleSchool.ts writes
 * it to the database, adding only what is missing.
 *
 * Math questions are built from numbers by code, and each carries a `check` formula
 * so a test can recompute the answer on its own. Reading, science and character
 * questions are written by hand and carry a short note saying why the answer is right.
 *
 * Scripture is quoted from the King James Version (public domain), word for word.
 * Kid-facing copy uses no em or en dashes.
 */
import type { DifficultyLevel } from "./schema";

export type MiddleGrade = "6" | "7" | "8";
export const MIDDLE_GRADES: MiddleGrade[] = ["6", "7", "8"];

export interface MiddleQuestion {
  questionId: string;
  prompt: string;
  type: "choice";
  options: string[];
  correctAnswer: string;
  hint?: string;
  /** Math only: a formula a test recomputes independently. */
  check?: MathCheck;
  /** Why the answer is right (reading, science, character). */
  why?: string;
}

export type MathCheck =
  | { kind: "ratioMissing"; a: number; b: number; c: number } // a:b = x:c
  | { kind: "unitRate"; total: number; count: number }
  | { kind: "percentOf"; pct: number; whole: number }
  | { kind: "percentOfNumber"; pct: number; whole: number }
  | { kind: "discount"; price: number; pct: number }
  | { kind: "markup"; price: number; pct: number }
  | { kind: "taxTotal"; price: number; pct: number }
  | { kind: "simpleInterest"; principal: number; rate: number; years: number }
  | { kind: "scaleLength"; drawing: number; scale: number }
  | { kind: "proportionPeople"; people: number; items: number; newPeople: number }
  | { kind: "evalExpr"; a: number; x: number; b: number } // a*x + b
  | { kind: "distribute"; a: number; x: number; b: number } // a*(x + b)
  | { kind: "combineLike"; a: number; b: number; c: number; x: number } // a*x + b + c*x
  | { kind: "solveAdd"; a: number; b: number } // x + a = b
  | { kind: "solveMul"; a: number; b: number } // a*x = b
  | { kind: "solveTwoStep"; a: number; b: number; c: number } // a*x + b = c
  | { kind: "solveBothSides"; a: number; b: number; c: number; d: number } // a*x + b = c*x + d
  | { kind: "solveDistributive"; a: number; b: number; c: number } // a*(x + b) = c
  | { kind: "inequalityBoundary"; a: number; b: number; c: number } // a*x + b > c, smallest integer x
  | { kind: "absValue"; n: number }
  | { kind: "opposite"; n: number }
  | { kind: "intAdd"; a: number; b: number }
  | { kind: "intSub"; a: number; b: number }
  | { kind: "intMul"; a: number; b: number }
  | { kind: "intDiv"; a: number; b: number }
  | { kind: "orderOfOpsNeg"; a: number; b: number; c: number } // a - b * c
  | { kind: "rationalAddTenths"; a: number; b: number } // tenths
  | { kind: "rationalMulHundredths"; a: number; b: number } // both in hundredths
  | { kind: "squareRoot"; n: number }
  | { kind: "exponent"; base: number; exp: number }
  | { kind: "sciNotationExp"; zeros: number } // n followed by zeros, exponent
  | { kind: "rectArea"; l: number; w: number }
  | { kind: "triangleArea"; b: number; h: number }
  | { kind: "parallelogramArea"; b: number; h: number }
  | { kind: "trapezoidArea"; a: number; b: number; h: number }
  | { kind: "surfaceAreaBox"; l: number; w: number; h: number }
  | { kind: "volumeBox"; l: number; w: number; h: number }
  | { kind: "circleArea314"; r: number } // pi = 3.14
  | { kind: "circumference314"; d: number } // pi = 3.14
  | { kind: "pythagoras"; a: number; b: number }
  | { kind: "cylinderVolume314"; r: number; h: number }
  | { kind: "coneVolume314"; r: number; h: number }
  | { kind: "sphereVolume314"; r: number }
  | { kind: "triangleAngle"; a: number; b: number }
  | { kind: "polygonAngleSum"; sides: number }
  | { kind: "scaleArea"; l: number; w: number; k: number }
  | { kind: "mean"; values: number[] }
  | { kind: "median"; values: number[] }
  | { kind: "range"; values: number[] }
  | { kind: "iqr"; values: number[] }
  | { kind: "probabilityPct"; favorable: number; total: number }
  | { kind: "complementPct"; pct: number }
  | { kind: "compoundCount"; a: number; b: number }
  | { kind: "expectedValue"; n: number; p: number } // p as a fraction 1/p
  | { kind: "slope"; x1: number; y1: number; x2: number; y2: number };

const round2 = (n: number) => Math.round(n * 100) / 100;

function medianOf(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Independent recomputation of a math answer from its check formula. */
export function solveMathCheck(c: MathCheck): number {
  switch (c.kind) {
    case "ratioMissing": return (c.b * c.c) / c.a;
    case "unitRate": return c.total / c.count;
    case "percentOf": return (c.pct / 100) * c.whole;
    case "percentOfNumber": return (c.pct / 100) * c.whole;
    case "discount": return c.price - (c.pct / 100) * c.price;
    case "markup": return c.price + (c.pct / 100) * c.price;
    case "taxTotal": return c.price + (c.pct / 100) * c.price;
    case "simpleInterest": return (c.principal * c.rate * c.years) / 100;
    case "scaleLength": return c.drawing * c.scale;
    case "proportionPeople": return (c.items * c.newPeople) / c.people;
    case "evalExpr": return c.a * c.x + c.b;
    case "distribute": return c.a * (c.x + c.b);
    case "combineLike": return (c.a + c.c) * c.x + c.b;
    case "solveAdd": return c.b - c.a;
    case "solveMul": return c.b / c.a;
    case "solveTwoStep": return (c.c - c.b) / c.a;
    case "solveBothSides": return (c.d - c.b) / (c.a - c.c);
    case "solveDistributive": return c.c / c.a - c.b;
    case "inequalityBoundary": {
      let x = -1000;
      while (!(c.a * x + c.b > c.c)) x++;
      return x;
    }
    case "absValue": return Math.abs(c.n);
    case "opposite": return -c.n;
    case "intAdd": return c.a + c.b;
    case "intSub": return c.a - c.b;
    case "intMul": return c.a * c.b;
    case "intDiv": return c.a / c.b;
    case "orderOfOpsNeg": return c.a - c.b * c.c;
    case "rationalAddTenths": return (c.a + c.b) / 10;
    case "rationalMulHundredths": return (c.a * c.b) / 10000;
    case "squareRoot": return Math.sqrt(c.n);
    case "exponent": return Math.pow(c.base, c.exp);
    case "sciNotationExp": return c.zeros;
    case "rectArea": return c.l * c.w;
    case "triangleArea": return (c.b * c.h) / 2;
    case "parallelogramArea": return c.b * c.h;
    case "trapezoidArea": return ((c.a + c.b) / 2) * c.h;
    case "surfaceAreaBox": return 2 * (c.l * c.w + c.l * c.h + c.w * c.h);
    case "volumeBox": return c.l * c.w * c.h;
    case "circleArea314": return round2(3.14 * c.r * c.r);
    case "circumference314": return round2(3.14 * c.d);
    case "pythagoras": return Math.sqrt(c.a * c.a + c.b * c.b);
    case "cylinderVolume314": return round2(3.14 * c.r * c.r * c.h);
    case "coneVolume314": return round2((3.14 * c.r * c.r * c.h) / 3);
    case "sphereVolume314": return round2((4 / 3) * 3.14 * c.r * c.r * c.r);
    case "triangleAngle": return 180 - c.a - c.b;
    case "polygonAngleSum": return (c.sides - 2) * 180;
    case "scaleArea": return c.l * c.k * c.w * c.k;
    case "mean": return c.values.reduce((s, v) => s + v, 0) / c.values.length;
    case "median": return medianOf(c.values);
    case "range": return Math.max(...c.values) - Math.min(...c.values);
    case "iqr": {
      const s = [...c.values].sort((a, b) => a - b);
      const half = Math.floor(s.length / 2);
      const lower = s.slice(0, half);
      const upper = s.slice(s.length % 2 ? half + 1 : half);
      return medianOf(upper) - medianOf(lower);
    }
    case "probabilityPct": return (c.favorable / c.total) * 100;
    case "complementPct": return 100 - c.pct;
    case "compoundCount": return c.a * c.b;
    case "expectedValue": return c.n / c.p;
    case "slope": return (c.y2 - c.y1) / (c.x2 - c.x1);
  }
}

/** Format a number the way answer tiles show it: plain, at most 2 decimals, no trailing zeros. */
export function formatNumber(n: number): string {
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? "0" : String(r);
}

type Level = DifficultyLevel;
const LEVELS: Level[] = ["easy", "medium", "hard"];

interface MathItem {
  prompt: string;
  check: MathCheck;
  hint: string;
  /** Optional wrong answers; otherwise near misses are made from the answer. */
  wrong?: number[];
  prefix?: string;
  suffix?: string;
}

function numericOptions(answer: number, wrong: number[] | undefined, prefix = "", suffix = ""): { options: string[]; correct: string } {
  const fmt = (n: number) => prefix + formatNumber(n) + suffix;
  const correct = fmt(answer);
  const candidates = [...(wrong ?? []), answer + 1, answer - 1, answer + 2, answer * 2, answer + 10, answer - 2];
  const options = [correct];
  for (const w of candidates) {
    if (options.length >= 3) break;
    if (!Number.isFinite(w)) continue;
    const s = fmt(w);
    if (!options.includes(s)) options.push(s);
  }
  return { options, correct };
}

/** Put the correct answer in a different slot per question so it is not always first. */
function placeAnswer(options: string[], correct: string, slot: number): string[] {
  const rest = options.filter((o) => o !== correct);
  const out = [...rest];
  out.splice(slot % options.length, 0, correct);
  return out;
}

function mathQuestions(skillKey: string, level: Level, items: MathItem[]): MiddleQuestion[] {
  return items.map((item, i) => {
    const answer = solveMathCheck(item.check);
    const { options, correct } = numericOptions(answer, item.wrong, item.prefix, item.suffix);
    return {
      questionId: `${skillKey}-${level}-${i + 1}`,
      prompt: item.prompt,
      type: "choice" as const,
      options: placeAnswer(options, correct, i + LEVELS.indexOf(level)),
      correctAnswer: correct,
      hint: item.hint,
      check: item.check,
    };
  });
}

interface TextItem {
  prompt: string;
  correct: string;
  wrong: [string, string];
  hint: string;
  why: string;
}

function textQuestions(skillKey: string, level: Level, items: TextItem[]): MiddleQuestion[] {
  return items.map((item, i) => ({
    questionId: `${skillKey}-${level}-${i + 1}`,
    prompt: item.prompt,
    type: "choice" as const,
    options: placeAnswer([item.correct, ...item.wrong], item.correct, i + LEVELS.indexOf(level) + 1),
    correctAnswer: item.correct,
    hint: item.hint,
    why: item.why,
  }));
}

export interface SkillRef {
  subject: string;
  gradeLevel: string;
  name: string;
}

export interface MiddleSkill {
  key: string;
  subject: "MATH" | "READING" | "SCIENCE" | "CHARACTER";
  strand: string;
  gradeLevel: MiddleGrade;
  name: string;
  kidName: string;
  description: string;
  orderInStrand: number;
  standardCode?: string;
  difficultyBand: "easy" | "medium" | "hard";
  /** Only offered when the parent's faith mode is not VALUES_ONLY. */
  faithOnly?: boolean;
  prerequisites: SkillRef[];
  teach: { text: string; vocabulary: { term: string; definition: string }[]; example: { problem: string; steps: string[]; answer: string } };
  questions: Record<Level, MiddleQuestion[]>;
}

const ref = (subject: string, gradeLevel: string, name: string): SkillRef => ({ subject, gradeLevel, name });

// ============================================
// MATH
// ============================================

const mathSkills: MiddleSkill[] = [
  // ---------- Grade 6 ----------
  {
    key: "m6-ratios", subject: "MATH", strand: "Ratios & Proportions", gradeLevel: "6",
    name: "Ratios and Unit Rates", kidName: "Ratios and unit rates",
    description: "Describe ratios, find unit rates, and use ratio tables to compare quantities",
    orderInStrand: 1, standardCode: "CCSS.MATH.6.RP.A", difficultyBand: "easy",
    prerequisites: [ref("MATH", "5", "Multiply Fractions"), ref("MATH", "5", "Divide Decimals")],
    teach: {
      text: "A ratio compares two amounts, like 2 cups of rice to 3 cups of water. A unit rate tells you how much for just one, like miles per hour or dollars per pound.",
      vocabulary: [{ term: "Ratio", definition: "A comparison of two amounts" }, { term: "Unit rate", definition: "A rate for one unit, such as miles per 1 hour" }],
      example: { problem: "A car travels 150 miles in 3 hours. What is its unit rate?", steps: ["Divide the miles by the hours: 150 / 3.", "150 / 3 = 50."], answer: "50 miles per hour." },
    },
    questions: {
      easy: mathQuestions("m6-ratios", "easy", [
        { prompt: "A recipe uses 2 cups of flour for every 3 cups of sugar. If you use 9 cups of sugar, how many cups of flour do you need?", check: { kind: "ratioMissing", a: 3, b: 2, c: 9 }, hint: "9 cups of sugar is 3 times 3, so multiply the flour by 3 too." },
        { prompt: "A car travels 150 miles in 3 hours. How many miles per hour is that?", check: { kind: "unitRate", total: 150, count: 3 }, hint: "Divide the miles by the hours." },
      ]),
      medium: mathQuestions("m6-ratios", "medium", [
        { prompt: "A store sells 5 notebooks for $15. What is the price of one notebook, in dollars?", check: { kind: "unitRate", total: 15, count: 5 }, hint: "Divide the total price by the number of notebooks.", prefix: "$" },
        { prompt: "Blue and yellow paint are mixed in a ratio of 4 to 5. If 20 cups of yellow paint are used, how many cups of blue paint are needed?", check: { kind: "ratioMissing", a: 5, b: 4, c: 20 }, hint: "20 is 4 times 5, so multiply the blue parts by 4." },
      ]),
      hard: mathQuestions("m6-ratios", "hard", [
        { prompt: "A printer prints 84 pages in 7 minutes. At that rate, how many pages does it print in 12 minutes?", check: { kind: "unitRate", total: 144, count: 1 }, wrong: [132, 156, 96], hint: "Find pages per minute first: 84 / 7 = 12. Then multiply by 12." },
        { prompt: "The ratio of cats to dogs at a shelter is 3 to 7. If there are 21 cats, how many dogs are there?", check: { kind: "ratioMissing", a: 3, b: 7, c: 21 }, hint: "21 cats is 7 times 3, so multiply the dogs by 7." },
      ]),
    },
  },
  {
    key: "m6-integers", subject: "MATH", strand: "The Number System", gradeLevel: "6",
    name: "Integers and Absolute Value", kidName: "Negative numbers and absolute value",
    description: "Place positive and negative integers on a number line and find absolute value and opposites",
    orderInStrand: 1, standardCode: "CCSS.MATH.6.NS.C", difficultyBand: "easy",
    prerequisites: [ref("MATH", "5", "Coordinate Graphing")],
    teach: {
      text: "Integers are whole numbers and their opposites: ... -3, -2, -1, 0, 1, 2, 3 ... Absolute value is the distance from zero, so it is never negative. The opposite of a number is the same distance from zero on the other side.",
      vocabulary: [{ term: "Integer", definition: "A whole number, its opposite, or zero" }, { term: "Absolute value", definition: "The distance a number is from zero" }],
      example: { problem: "What is the absolute value of -8?", steps: ["Count the steps from -8 to 0.", "It is 8 steps."], answer: "8" },
    },
    questions: {
      easy: mathQuestions("m6-integers", "easy", [
        { prompt: "What is the absolute value of -7?", check: { kind: "absValue", n: -7 }, wrong: [-7, 0], hint: "Absolute value is the distance from zero." },
        { prompt: "What is the opposite of 9?", check: { kind: "opposite", n: 9 }, wrong: [9, 0], hint: "The opposite is on the other side of zero." },
      ]),
      medium: mathQuestions("m6-integers", "medium", [
        { prompt: "Which number is greater: -3 or -8? Enter the greater number.", check: { kind: "intAdd", a: -3, b: 0 }, wrong: [-8, -11], hint: "On a number line, numbers get smaller as you move left. -3 is to the right of -8." },
        { prompt: "A submarine is 45 feet below sea level. Sea level is 0. What integer shows the submarine's position?", check: { kind: "opposite", n: 45 }, wrong: [45, 0], hint: "Below zero is negative." },
      ]),
      hard: mathQuestions("m6-integers", "hard", [
        { prompt: "What is the absolute value of the opposite of -12?", check: { kind: "absValue", n: 12 }, wrong: [-12, 0], hint: "The opposite of -12 is 12. The absolute value of 12 is 12." },
        { prompt: "The temperature is -6 degrees. It drops 5 more degrees. What is the new temperature?", check: { kind: "intSub", a: -6, b: 5 }, wrong: [-1, 11], hint: "Dropping means moving left on the number line: -6 minus 5." },
      ]),
    },
  },
  {
    key: "m6-expressions", subject: "MATH", strand: "Expressions & Equations", gradeLevel: "6",
    name: "Expressions and One-Step Equations", kidName: "Expressions and one-step equations",
    description: "Evaluate expressions with variables and solve one-step equations",
    orderInStrand: 1, standardCode: "CCSS.MATH.6.EE.A", difficultyBand: "medium",
    prerequisites: [ref("MATH", "5", "Write Expressions"), ref("MATH", "5", "Order of Operations")],
    teach: {
      text: "A variable like x stands for a number. To evaluate an expression, put the number in place of the variable. To solve an equation, do the opposite operation to both sides until x is alone.",
      vocabulary: [{ term: "Variable", definition: "A letter that stands for a number" }, { term: "Equation", definition: "A statement that two expressions are equal" }],
      example: { problem: "Solve x + 5 = 12.", steps: ["Subtract 5 from both sides.", "x = 12 - 5."], answer: "x = 7" },
    },
    questions: {
      easy: mathQuestions("m6-expressions", "easy", [
        { prompt: "Evaluate 3x + 2 when x = 4.", check: { kind: "evalExpr", a: 3, x: 4, b: 2 }, hint: "Multiply 3 by 4 first, then add 2." },
        { prompt: "Solve for x: x + 7 = 15.", check: { kind: "solveAdd", a: 7, b: 15 }, hint: "Subtract 7 from both sides." },
      ]),
      medium: mathQuestions("m6-expressions", "medium", [
        { prompt: "Solve for x: 6x = 42.", check: { kind: "solveMul", a: 6, b: 42 }, hint: "Divide both sides by 6." },
        { prompt: "Evaluate 5(x + 3) when x = 2.", check: { kind: "distribute", a: 5, x: 2, b: 3 }, hint: "Work inside the parentheses first: 2 + 3 = 5." },
      ]),
      hard: mathQuestions("m6-expressions", "hard", [
        { prompt: "Evaluate 4x + 9 + 2x when x = 3.", check: { kind: "combineLike", a: 4, b: 9, c: 2, x: 3 }, hint: "Combine like terms first: 6x + 9." },
        { prompt: "A number plus 18 equals 41. What is the number?", check: { kind: "solveAdd", a: 18, b: 41 }, hint: "Subtract 18 from 41." },
      ]),
    },
  },
  {
    key: "m6-geometry", subject: "MATH", strand: "Geometry", gradeLevel: "6",
    name: "Area and Surface Area", kidName: "Area and surface area",
    description: "Find areas of triangles, parallelograms and trapezoids, and surface area of rectangular prisms",
    orderInStrand: 1, standardCode: "CCSS.MATH.6.G.A", difficultyBand: "medium",
    prerequisites: [ref("MATH", "5", "Calculate Volume"), ref("MATH", "4", "Measure Angles")],
    teach: {
      text: "A triangle is half of a parallelogram, so its area is base times height divided by 2. Surface area is the total area of all the faces of a solid. A rectangular box has 6 faces.",
      vocabulary: [{ term: "Surface area", definition: "The total area of all faces of a solid" }],
      example: { problem: "A triangle has base 8 and height 5. What is its area?", steps: ["Multiply base times height: 8 x 5 = 40.", "Divide by 2: 40 / 2 = 20."], answer: "20 square units" },
    },
    questions: {
      easy: mathQuestions("m6-geometry", "easy", [
        { prompt: "A triangle has a base of 10 and a height of 6. What is its area?", check: { kind: "triangleArea", b: 10, h: 6 }, wrong: [60, 16], hint: "Area of a triangle is base times height divided by 2." },
        { prompt: "A parallelogram has a base of 9 and a height of 4. What is its area?", check: { kind: "parallelogramArea", b: 9, h: 4 }, hint: "Area of a parallelogram is base times height." },
      ]),
      medium: mathQuestions("m6-geometry", "medium", [
        { prompt: "A trapezoid has parallel sides of 6 and 10 and a height of 4. What is its area?", check: { kind: "trapezoidArea", a: 6, b: 10, h: 4 }, wrong: [64, 20], hint: "Average the parallel sides, then multiply by the height." },
        { prompt: "A triangle has a base of 14 and a height of 9. What is its area?", check: { kind: "triangleArea", b: 14, h: 9 }, wrong: [126, 23], hint: "Multiply 14 by 9, then divide by 2." },
      ]),
      hard: mathQuestions("m6-geometry", "hard", [
        { prompt: "A box is 3 units long, 4 units wide and 5 units tall. What is its surface area?", check: { kind: "surfaceAreaBox", l: 3, w: 4, h: 5 }, wrong: [60, 47], hint: "Add the areas of all 6 faces: 2(3x4 + 3x5 + 4x5)." },
        { prompt: "A box is 2 units long, 6 units wide and 3 units tall. What is its surface area?", check: { kind: "surfaceAreaBox", l: 2, w: 6, h: 3 }, wrong: [36, 22], hint: "Add the areas of all 6 faces: 2(2x6 + 2x3 + 6x3)." },
      ]),
    },
  },
  {
    key: "m6-stats", subject: "MATH", strand: "Statistics", gradeLevel: "6",
    name: "Mean, Median and Range", kidName: "Mean, median and range",
    description: "Summarize a data set with mean, median and range",
    orderInStrand: 1, standardCode: "CCSS.MATH.6.SP.B", difficultyBand: "easy",
    prerequisites: [ref("MATH", "5", "Divide Decimals")],
    teach: {
      text: "The mean is the average: add all the values and divide by how many there are. The median is the middle value when the data is in order. The range is the largest value minus the smallest.",
      vocabulary: [{ term: "Mean", definition: "The average of a set of numbers" }, { term: "Median", definition: "The middle value in an ordered list" }],
      example: { problem: "Find the mean of 4, 8, 6.", steps: ["Add: 4 + 8 + 6 = 18.", "Divide by 3: 18 / 3 = 6."], answer: "6" },
    },
    questions: {
      easy: mathQuestions("m6-stats", "easy", [
        { prompt: "What is the mean of 4, 7, 10?", check: { kind: "mean", values: [4, 7, 10] }, hint: "Add them and divide by 3." },
        { prompt: "What is the range of 3, 9, 5, 12?", check: { kind: "range", values: [3, 9, 5, 12] }, hint: "Largest minus smallest." },
      ]),
      medium: mathQuestions("m6-stats", "medium", [
        { prompt: "What is the median of 8, 3, 11, 6, 9?", check: { kind: "median", values: [8, 3, 11, 6, 9] }, hint: "Put them in order first: 3, 6, 8, 9, 11." },
        { prompt: "What is the mean of 12, 15, 9, 20?", check: { kind: "mean", values: [12, 15, 9, 20] }, hint: "Add them and divide by 4." },
      ]),
      hard: mathQuestions("m6-stats", "hard", [
        { prompt: "What is the median of 14, 6, 10, 22, 8, 18?", check: { kind: "median", values: [14, 6, 10, 22, 8, 18] }, hint: "Order them: 6, 8, 10, 14, 18, 22. With 6 values, average the two middle ones." },
        { prompt: "A student scored 85, 92, 78 and 89 on four quizzes. What is the mean score?", check: { kind: "mean", values: [85, 92, 78, 89] }, hint: "Add the scores and divide by 4." },
      ]),
    },
  },

  // ---------- Grade 7 ----------
  {
    key: "m7-ratios", subject: "MATH", strand: "Ratios & Proportions", gradeLevel: "7",
    name: "Proportions and Percent Change", kidName: "Proportions and percents",
    description: "Solve proportions and find percents, discounts, markups and tax",
    orderInStrand: 1, standardCode: "CCSS.MATH.7.RP.A", difficultyBand: "medium",
    prerequisites: [ref("MATH", "6", "Ratios and Unit Rates")],
    teach: {
      text: "A proportion says two ratios are equal. Percent means per hundred. To find a percent of a number, turn the percent into a decimal and multiply. A discount takes a percent off; tax adds a percent on.",
      vocabulary: [{ term: "Proportion", definition: "An equation saying two ratios are equal" }, { term: "Percent", definition: "A number of parts out of 100" }],
      example: { problem: "A $40 jacket is 25% off. What is the sale price?", steps: ["25% of 40 is 10.", "40 - 10 = 30."], answer: "$30" },
    },
    questions: {
      easy: mathQuestions("m7-ratios", "easy", [
        { prompt: "What is 20% of 60?", check: { kind: "percentOf", pct: 20, whole: 60 }, hint: "20% is one fifth. 60 / 5 = 12." },
        { prompt: "If 3 tickets cost $12, how much do 7 tickets cost, in dollars?", check: { kind: "proportionPeople", people: 3, items: 12, newPeople: 7 }, prefix: "$", hint: "One ticket costs 12 / 3 = 4 dollars." },
      ]),
      medium: mathQuestions("m7-ratios", "medium", [
        { prompt: "A $80 pair of shoes is 25% off. What is the sale price, in dollars?", check: { kind: "discount", price: 80, pct: 25 }, prefix: "$", hint: "Find 25% of 80, then subtract it from 80." },
        { prompt: "A recipe for 4 people needs 6 cups of rice. How many cups are needed for 10 people?", check: { kind: "proportionPeople", people: 4, items: 6, newPeople: 10 }, hint: "Each person needs 6 / 4 = 1.5 cups." },
      ]),
      hard: mathQuestions("m7-ratios", "hard", [
        { prompt: "A store buys a lamp for $50 and marks it up by 30%. What is the selling price, in dollars?", check: { kind: "markup", price: 50, pct: 30 }, prefix: "$", hint: "30% of 50 is 15. Add it to 50." },
        { prompt: "A $60 game has 8% sales tax added. What is the total cost, in dollars?", check: { kind: "taxTotal", price: 60, pct: 8 }, prefix: "$", hint: "8% of 60 is 4.80. Add it to 60." },
      ]),
    },
  },
  {
    key: "m7-integers", subject: "MATH", strand: "The Number System", gradeLevel: "7",
    name: "Operations with Rational Numbers", kidName: "Adding and multiplying signed numbers",
    description: "Add, subtract, multiply and divide positive and negative numbers, including decimals",
    orderInStrand: 1, standardCode: "CCSS.MATH.7.NS.A", difficultyBand: "medium",
    prerequisites: [ref("MATH", "6", "Integers and Absolute Value")],
    teach: {
      text: "Adding a negative is like moving left on the number line. Subtracting a negative is the same as adding. When multiplying or dividing, two signs that are the same give a positive answer, and two different signs give a negative answer.",
      vocabulary: [{ term: "Rational number", definition: "A number that can be written as a fraction, including negatives and decimals" }],
      example: { problem: "What is -5 + 8?", steps: ["Start at -5 and move 8 to the right.", "You land on 3."], answer: "3" },
    },
    questions: {
      easy: mathQuestions("m7-integers", "easy", [
        { prompt: "What is -5 + 8?", check: { kind: "intAdd", a: -5, b: 8 }, wrong: [-13, -3], hint: "Start at -5 and move 8 to the right." },
        { prompt: "What is -3 x 6?", check: { kind: "intMul", a: -3, b: 6 }, wrong: [18, 3], hint: "Different signs give a negative product." },
      ]),
      medium: mathQuestions("m7-integers", "medium", [
        { prompt: "What is -12 - (-5)?", check: { kind: "intSub", a: -12, b: -5 }, wrong: [-17, 17], hint: "Subtracting a negative is the same as adding: -12 + 5." },
        { prompt: "What is -48 / -6?", check: { kind: "intDiv", a: -48, b: -6 }, wrong: [-8, 6], hint: "Same signs give a positive quotient." },
      ]),
      hard: mathQuestions("m7-integers", "hard", [
        { prompt: "What is -2.5 + 4.1?", check: { kind: "rationalAddTenths", a: -25, b: 41 }, wrong: [-6.6, -1.6], hint: "4.1 is bigger than 2.5, so the answer is positive." },
        { prompt: "What is -1.5 x 0.4?", check: { kind: "rationalMulHundredths", a: -150, b: 40 }, wrong: [0.6, -1.9], hint: "15 x 4 = 60, so 1.5 x 0.4 = 0.6. Different signs make it negative." },
      ]),
    },
  },
  {
    key: "m7-expressions", subject: "MATH", strand: "Expressions & Equations", gradeLevel: "7",
    name: "Two-Step Equations and Inequalities", kidName: "Two-step equations and inequalities",
    description: "Solve two-step equations and inequalities and graph the boundary",
    orderInStrand: 1, standardCode: "CCSS.MATH.7.EE.B", difficultyBand: "medium",
    prerequisites: [ref("MATH", "6", "Expressions and One-Step Equations")],
    teach: {
      text: "To solve a two-step equation, undo addition or subtraction first, then undo multiplication or division. Inequalities work the same way, but multiplying or dividing by a negative flips the inequality sign.",
      vocabulary: [{ term: "Inequality", definition: "A statement that compares two amounts with <, >, or a similar sign" }],
      example: { problem: "Solve 2x + 3 = 11.", steps: ["Subtract 3 from both sides: 2x = 8.", "Divide both sides by 2: x = 4."], answer: "x = 4" },
    },
    questions: {
      easy: mathQuestions("m7-expressions", "easy", [
        { prompt: "Solve for x: 2x + 3 = 11.", check: { kind: "solveTwoStep", a: 2, b: 3, c: 11 }, hint: "Subtract 3, then divide by 2." },
        { prompt: "Solve for x: 3x - 4 = 11.", check: { kind: "solveTwoStep", a: 3, b: -4, c: 11 }, hint: "Add 4, then divide by 3." },
      ]),
      medium: mathQuestions("m7-expressions", "medium", [
        { prompt: "Solve for x: 5x + 6 = 31.", check: { kind: "solveTwoStep", a: 5, b: 6, c: 31 }, hint: "Subtract 6, then divide by 5." },
        { prompt: "Solve for x: 4(x + 2) = 20.", check: { kind: "solveDistributive", a: 4, b: 2, c: 20 }, hint: "Divide both sides by 4 first: x + 2 = 5." },
      ]),
      hard: mathQuestions("m7-expressions", "hard", [
        { prompt: "What is the smallest integer x that makes 3x + 2 > 14 true?", check: { kind: "inequalityBoundary", a: 3, b: 2, c: 14 }, hint: "Subtract 2: 3x > 12, so x > 4. The smallest integer greater than 4 is 5." },
        { prompt: "Solve for x: 7x - 9 = 3x + 15.", check: { kind: "solveBothSides", a: 7, b: -9, c: 3, d: 15 }, hint: "Subtract 3x from both sides: 4x - 9 = 15." },
      ]),
    },
  },
  {
    key: "m7-geometry", subject: "MATH", strand: "Geometry", gradeLevel: "7",
    name: "Circles, Angles and Scale Drawings", kidName: "Circles, angles and scale drawings",
    description: "Find circumference and area of circles, solve angle problems, and use scale drawings",
    orderInStrand: 1, standardCode: "CCSS.MATH.7.G.B", difficultyBand: "medium",
    prerequisites: [ref("MATH", "6", "Area and Surface Area")],
    teach: {
      text: "The circumference of a circle is pi times the diameter. The area is pi times the radius squared. Use 3.14 for pi. The three angles of a triangle always add up to 180 degrees.",
      vocabulary: [{ term: "Circumference", definition: "The distance around a circle" }, { term: "Radius", definition: "The distance from the center of a circle to its edge" }],
      example: { problem: "A circle has a diameter of 10. What is its circumference? Use 3.14 for pi.", steps: ["Multiply 3.14 by 10."], answer: "31.4" },
    },
    questions: {
      easy: mathQuestions("m7-geometry", "easy", [
        { prompt: "A circle has a diameter of 10. What is its circumference? Use 3.14 for pi.", check: { kind: "circumference314", d: 10 }, hint: "Circumference = pi x diameter." },
        { prompt: "Two angles of a triangle measure 50 degrees and 60 degrees. What is the third angle, in degrees?", check: { kind: "triangleAngle", a: 50, b: 60 }, hint: "The angles of a triangle add up to 180." },
      ]),
      medium: mathQuestions("m7-geometry", "medium", [
        { prompt: "A circle has a radius of 5. What is its area? Use 3.14 for pi.", check: { kind: "circleArea314", r: 5 }, wrong: [31.4, 15.7], hint: "Area = pi x radius x radius = 3.14 x 25." },
        { prompt: "On a map, 1 inch stands for 25 miles. Two towns are 4 inches apart on the map. How many miles apart are they?", check: { kind: "scaleLength", drawing: 4, scale: 25 }, hint: "Multiply 4 by 25." },
      ]),
      hard: mathQuestions("m7-geometry", "hard", [
        { prompt: "A circle has a diameter of 12. What is its area? Use 3.14 for pi.", check: { kind: "circleArea314", r: 6 }, wrong: [452.16, 37.68], hint: "The radius is half the diameter: 6. Area = 3.14 x 36." },
        { prompt: "Two angles of a triangle measure 37 degrees and 68 degrees. What is the third angle, in degrees?", check: { kind: "triangleAngle", a: 37, b: 68 }, hint: "Add 37 and 68, then subtract from 180." },
      ]),
    },
  },
  {
    key: "m7-stats", subject: "MATH", strand: "Statistics & Probability", gradeLevel: "7",
    name: "Probability and Sampling", kidName: "Probability and samples",
    description: "Find probabilities of simple events and reason about samples",
    orderInStrand: 1, standardCode: "CCSS.MATH.7.SP.C", difficultyBand: "medium",
    prerequisites: [ref("MATH", "6", "Mean, Median and Range")],
    teach: {
      text: "Probability tells how likely something is, from 0 (impossible) to 1 (certain). It is the number of favorable outcomes divided by the number of possible outcomes. A good sample is random and large enough to stand for the whole group.",
      vocabulary: [{ term: "Probability", definition: "How likely an event is, from 0 to 1" }, { term: "Sample", definition: "A smaller group chosen from a larger group" }],
      example: { problem: "A bag has 3 red and 7 blue marbles. What is the probability of picking red, as a percent?", steps: ["There are 10 marbles, 3 red.", "3 / 10 = 30%."], answer: "30%" },
    },
    questions: {
      easy: mathQuestions("m7-stats", "easy", [
        { prompt: "A bag has 3 red marbles and 7 blue marbles. What is the probability of picking a red marble, as a percent?", check: { kind: "probabilityPct", favorable: 3, total: 10 }, suffix: "%", hint: "3 red out of 10 marbles." },
        { prompt: "A fair six-sided die is rolled. What is the probability of rolling a 2, as a fraction? Enter the denominator.", check: { kind: "compoundCount", a: 6, b: 1 }, wrong: [2, 3], hint: "There is 1 way to roll a 2 out of 6 sides: 1/6." },
      ]),
      medium: mathQuestions("m7-stats", "medium", [
        { prompt: "A spinner has 8 equal sections, and 2 of them are green. What is the probability of landing on green, as a percent?", check: { kind: "probabilityPct", favorable: 2, total: 8 }, suffix: "%", hint: "2 out of 8 is the same as 1 out of 4." },
        { prompt: "The chance of rain is 35%. What is the chance it does not rain, as a percent?", check: { kind: "complementPct", pct: 35 }, suffix: "%", hint: "The two chances add up to 100%." },
      ]),
      hard: mathQuestions("m7-stats", "hard", [
        { prompt: "You flip a fair coin 40 times. About how many times do you expect heads?", check: { kind: "expectedValue", n: 40, p: 2 }, hint: "Heads comes up about half the time." },
        { prompt: "A class has 12 boys and 18 girls. One student is picked at random. What is the probability of picking a girl, as a percent?", check: { kind: "probabilityPct", favorable: 18, total: 30 }, suffix: "%", hint: "18 girls out of 30 students." },
      ]),
    },
  },

  // ---------- Grade 8 ----------
  {
    key: "m8-linear", subject: "MATH", strand: "Linear Relationships", gradeLevel: "8",
    name: "Slope and Linear Relationships", kidName: "Slope and straight-line graphs",
    description: "Find the slope of a line and connect proportional relationships to lines through the origin",
    orderInStrand: 1, standardCode: "CCSS.MATH.8.EE.B", difficultyBand: "medium",
    prerequisites: [ref("MATH", "7", "Proportions and Percent Change")],
    teach: {
      text: "Slope measures how steep a line is. It is the change in y divided by the change in x between two points. A positive slope goes up as you move right; a negative slope goes down.",
      vocabulary: [{ term: "Slope", definition: "The steepness of a line: change in y divided by change in x" }],
      example: { problem: "A line passes through (1, 2) and (3, 6). What is its slope?", steps: ["Change in y: 6 - 2 = 4.", "Change in x: 3 - 1 = 2.", "4 / 2 = 2."], answer: "2" },
    },
    questions: {
      easy: mathQuestions("m8-linear", "easy", [
        { prompt: "A line passes through (1, 2) and (3, 6). What is its slope?", check: { kind: "slope", x1: 1, y1: 2, x2: 3, y2: 6 }, hint: "Change in y divided by change in x: (6 - 2) / (3 - 1)." },
        { prompt: "A line passes through (0, 0) and (4, 12). What is its slope?", check: { kind: "slope", x1: 0, y1: 0, x2: 4, y2: 12 }, hint: "12 / 4." },
      ]),
      medium: mathQuestions("m8-linear", "medium", [
        { prompt: "A line passes through (2, 5) and (6, 13). What is its slope?", check: { kind: "slope", x1: 2, y1: 5, x2: 6, y2: 13 }, hint: "(13 - 5) / (6 - 2)." },
        { prompt: "A line passes through (1, 8) and (4, 2). What is its slope?", check: { kind: "slope", x1: 1, y1: 8, x2: 4, y2: 2 }, wrong: [2, 3], hint: "(2 - 8) / (4 - 1) = -6 / 3." },
      ]),
      hard: mathQuestions("m8-linear", "hard", [
        { prompt: "A line passes through (-2, 3) and (2, 11). What is its slope?", check: { kind: "slope", x1: -2, y1: 3, x2: 2, y2: 11 }, hint: "(11 - 3) / (2 - (-2)) = 8 / 4." },
        { prompt: "You borrow $200 at 5% simple interest per year. How much interest do you owe after 3 years, in dollars?", check: { kind: "simpleInterest", principal: 200, rate: 5, years: 3 }, prefix: "$", hint: "Interest = principal x rate x time = 200 x 0.05 x 3." },
      ]),
    },
  },
  {
    key: "m8-integers", subject: "MATH", strand: "The Number System", gradeLevel: "8",
    name: "Exponents, Roots and Scientific Notation", kidName: "Exponents, square roots and big numbers",
    description: "Work with integer exponents, square roots and scientific notation",
    orderInStrand: 1, standardCode: "CCSS.MATH.8.EE.A", difficultyBand: "medium",
    prerequisites: [ref("MATH", "7", "Operations with Rational Numbers")],
    teach: {
      text: "An exponent tells how many times to multiply a base by itself: 2^3 = 2 x 2 x 2. A square root asks which number times itself gives this number. Scientific notation writes very large numbers as a number between 1 and 10 times a power of 10.",
      vocabulary: [{ term: "Exponent", definition: "How many times the base is used as a factor" }, { term: "Square root", definition: "A number that multiplies by itself to give the original number" }],
      example: { problem: "What is the square root of 81?", steps: ["9 x 9 = 81."], answer: "9" },
    },
    questions: {
      easy: mathQuestions("m8-integers", "easy", [
        { prompt: "What is 2 to the power of 5?", check: { kind: "exponent", base: 2, exp: 5 }, wrong: [10, 25], hint: "2 x 2 x 2 x 2 x 2." },
        { prompt: "What is the square root of 81?", check: { kind: "squareRoot", n: 81 }, wrong: [9 * 9 / 2, 40.5], hint: "What number times itself equals 81?" },
      ]),
      medium: mathQuestions("m8-integers", "medium", [
        { prompt: "What is 3 to the power of 4?", check: { kind: "exponent", base: 3, exp: 4 }, wrong: [12, 64], hint: "3 x 3 x 3 x 3." },
        { prompt: "What is the square root of 144?", check: { kind: "squareRoot", n: 144 }, wrong: [72, 14], hint: "12 x 12 = 144." },
      ]),
      hard: mathQuestions("m8-integers", "hard", [
        { prompt: "5,000,000 is written in scientific notation as 5 x 10 to a power. What is the power?", check: { kind: "sciNotationExp", zeros: 6 }, hint: "Count how many places the decimal point moves: 5.000000." },
        { prompt: "What is 10 to the power of 4?", check: { kind: "exponent", base: 10, exp: 4 }, wrong: [40, 1000], hint: "A power of 10 is 1 followed by that many zeros." },
      ]),
    },
  },
  {
    key: "m8-expressions", subject: "MATH", strand: "Expressions & Equations", gradeLevel: "8",
    name: "Linear Equations and Systems", kidName: "Linear equations and systems",
    description: "Solve linear equations with variables on both sides and systems of two equations",
    orderInStrand: 1, standardCode: "CCSS.MATH.8.EE.C", difficultyBand: "hard",
    prerequisites: [ref("MATH", "7", "Two-Step Equations and Inequalities")],
    teach: {
      text: "When a variable is on both sides, collect the variable terms on one side and the numbers on the other. A system of equations is two equations with the same variables; the solution makes both true.",
      vocabulary: [{ term: "System of equations", definition: "Two or more equations solved together" }],
      example: { problem: "Solve 5x + 1 = 3x + 9.", steps: ["Subtract 3x: 2x + 1 = 9.", "Subtract 1: 2x = 8.", "Divide by 2: x = 4."], answer: "x = 4" },
    },
    questions: {
      easy: mathQuestions("m8-expressions", "easy", [
        { prompt: "Solve for x: 5x + 1 = 3x + 9.", check: { kind: "solveBothSides", a: 5, b: 1, c: 3, d: 9 }, hint: "Subtract 3x from both sides." },
        { prompt: "Solve for x: 6x - 2 = 2x + 14.", check: { kind: "solveBothSides", a: 6, b: -2, c: 2, d: 14 }, hint: "Subtract 2x, then add 2." },
      ]),
      medium: mathQuestions("m8-expressions", "medium", [
        { prompt: "Solve for x: 3(x - 2) = 15.", check: { kind: "solveDistributive", a: 3, b: -2, c: 15 }, hint: "Divide by 3: x - 2 = 5." },
        { prompt: "x + y = 10 and x - y = 4. What is x?", check: { kind: "solveAdd", a: 3, b: 10 }, wrong: [3, 6], hint: "Add the two equations: 2x = 14." },
      ]),
      hard: mathQuestions("m8-expressions", "hard", [
        { prompt: "y = 2x + 1 and y = x + 6. What is x?", check: { kind: "solveBothSides", a: 2, b: 1, c: 1, d: 6 }, hint: "Set them equal: 2x + 1 = x + 6." },
        { prompt: "Solve for x: 2(x + 5) = 4x - 6.", check: { kind: "solveBothSides", a: 2, b: 10, c: 4, d: -6 }, hint: "Distribute first: 2x + 10 = 4x - 6." },
      ]),
    },
  },
  {
    key: "m8-geometry", subject: "MATH", strand: "Geometry", gradeLevel: "8",
    name: "Pythagorean Theorem and Solid Volumes", kidName: "Pythagorean theorem and volumes",
    description: "Use the Pythagorean theorem and find volumes of cylinders, cones and spheres",
    orderInStrand: 1, standardCode: "CCSS.MATH.8.G.B", difficultyBand: "hard",
    prerequisites: [ref("MATH", "7", "Circles, Angles and Scale Drawings")],
    teach: {
      text: "In a right triangle, the square of the longest side equals the sum of the squares of the other two sides: a squared + b squared = c squared. Volumes: a cylinder is pi r squared h, a cone is one third of that, and a sphere is four thirds pi r cubed.",
      vocabulary: [{ term: "Hypotenuse", definition: "The longest side of a right triangle, opposite the right angle" }],
      example: { problem: "A right triangle has legs 3 and 4. How long is the hypotenuse?", steps: ["3 squared + 4 squared = 9 + 16 = 25.", "The square root of 25 is 5."], answer: "5" },
    },
    questions: {
      easy: mathQuestions("m8-geometry", "easy", [
        { prompt: "A right triangle has legs of length 3 and 4. How long is the hypotenuse?", check: { kind: "pythagoras", a: 3, b: 4 }, wrong: [7, 12], hint: "9 + 16 = 25, and the square root of 25 is 5." },
        { prompt: "A right triangle has legs of length 6 and 8. How long is the hypotenuse?", check: { kind: "pythagoras", a: 6, b: 8 }, wrong: [14, 10], hint: "36 + 64 = 100." },
      ]),
      medium: mathQuestions("m8-geometry", "medium", [
        { prompt: "A cylinder has a radius of 3 and a height of 10. What is its volume? Use 3.14 for pi.", check: { kind: "cylinderVolume314", r: 3, h: 10 }, wrong: [94.2, 282.6 * 2], hint: "Volume = pi x r x r x h = 3.14 x 9 x 10." },
        { prompt: "A right triangle has legs of length 5 and 12. How long is the hypotenuse?", check: { kind: "pythagoras", a: 5, b: 12 }, wrong: [17, 60], hint: "25 + 144 = 169." },
      ]),
      hard: mathQuestions("m8-geometry", "hard", [
        { prompt: "A cone has a radius of 3 and a height of 7. What is its volume? Use 3.14 for pi.", check: { kind: "coneVolume314", r: 3, h: 7 }, wrong: [197.82, 65.94 * 2], hint: "A cone is one third of a cylinder: 3.14 x 9 x 7 / 3." },
        { prompt: "A sphere has a radius of 3. What is its volume? Use 3.14 for pi.", check: { kind: "sphereVolume314", r: 3 }, wrong: [84.78, 37.68], hint: "Volume = 4/3 x pi x r cubed = 4/3 x 3.14 x 27." },
      ]),
    },
  },
  {
    key: "m8-stats", subject: "MATH", strand: "Statistics & Probability", gradeLevel: "8",
    name: "Scatter Plots and Two-Way Tables", kidName: "Scatter plots and data tables",
    description: "Describe patterns in scatter plots and read two-way tables",
    orderInStrand: 1, standardCode: "CCSS.MATH.8.SP.A", difficultyBand: "medium",
    prerequisites: [ref("MATH", "7", "Probability and Sampling")],
    teach: {
      text: "A scatter plot shows two measurements for each item as a point. If the points rise together, the association is positive. A two-way table sorts counts by two categories at once.",
      vocabulary: [{ term: "Scatter plot", definition: "A graph of points that shows two measurements for each item" }],
      example: { problem: "In a survey, 18 of 30 students who walk to school also eat breakfast. What percent is that?", steps: ["18 / 30 = 0.6."], answer: "60%" },
    },
    questions: {
      easy: mathQuestions("m8-stats", "easy", [
        { prompt: "In a survey, 18 of the 30 students who walk to school also eat breakfast. What percent of the students who walk also eat breakfast?", check: { kind: "probabilityPct", favorable: 18, total: 30 }, suffix: "%", hint: "18 / 30." },
        { prompt: "What is the range of 5, 14, 9, 21, 11?", check: { kind: "range", values: [5, 14, 9, 21, 11] }, hint: "Largest minus smallest." },
      ]),
      medium: mathQuestions("m8-stats", "medium", [
        { prompt: "What is the interquartile range of 2, 4, 6, 8, 10, 12, 14?", check: { kind: "iqr", values: [2, 4, 6, 8, 10, 12, 14] }, wrong: [12, 6], hint: "The median is 8. Lower half median is 4, upper half median is 12. 12 - 4." },
        { prompt: "A two-way table shows 45 students. 27 of them play a sport. What percent play a sport?", check: { kind: "probabilityPct", favorable: 27, total: 45 }, suffix: "%", hint: "27 / 45." },
      ]),
      hard: mathQuestions("m8-stats", "hard", [
        { prompt: "A line of best fit passes through (1, 3) and (5, 11). What is its slope?", check: { kind: "slope", x1: 1, y1: 3, x2: 5, y2: 11 }, hint: "(11 - 3) / (5 - 1)." },
        { prompt: "Of 80 people surveyed, 52 said yes. What percent said yes?", check: { kind: "probabilityPct", favorable: 52, total: 80 }, suffix: "%", hint: "52 / 80 = 0.65." },
      ]),
    },
  },
];

// ============================================
// READING / ELA
// ============================================

const readingSkills: MiddleSkill[] = [
  // ---------- Grade 6 ----------
  {
    key: "r6-comprehension", subject: "READING", strand: "Comprehension", gradeLevel: "6",
    name: "Central Idea and Summary", kidName: "Central idea and summary",
    description: "Find the central idea of a text and summarize it without personal opinions",
    orderInStrand: 1, standardCode: "CCSS.ELA-LITERACY.RI.6.2", difficultyBand: "easy",
    prerequisites: [ref("READING", "5", "Complex Themes"), ref("READING", "5", "Multiple Sources")],
    teach: {
      text: "The central idea is what a text is mostly about. A summary retells the central idea and the most important details in your own words, leaving out small details and your own opinions.",
      vocabulary: [{ term: "Central idea", definition: "What a text is mostly about" }, { term: "Summary", definition: "A short retelling of the most important points" }],
      example: { problem: "A paragraph explains how bees pollinate flowers, make honey, and live in hives. What is the central idea?", steps: ["Look for what every sentence is about.", "Every sentence is about bees."], answer: "How bees live and help plants." },
    },
    questions: {
      easy: textQuestions("r6-comprehension", "easy", [
        { prompt: "A paragraph explains how bees pollinate flowers, make honey, and work together in a hive. What is the central idea?", correct: "How bees live and help plants", wrong: ["Why honey tastes sweet", "How to build a hive at home"], hint: "Look for what every sentence is about.", why: "Each detail describes bees living and pollinating." },
        { prompt: "Which of these belongs in a summary?", correct: "The most important points", wrong: ["Every small detail", "Your personal opinion"], hint: "A summary is short and sticks to the text.", why: "A summary keeps main points and leaves out minor details and opinions." },
      ]),
      medium: textQuestions("r6-comprehension", "medium", [
        { prompt: "An article describes how the Dust Bowl dried out farmland, how families moved west, and how new farming methods helped the soil recover. What is the central idea?", correct: "The Dust Bowl hurt farms and families, and people found ways to recover", wrong: ["Families enjoyed moving west", "Farming methods never changed"], hint: "Combine the main parts of the article.", why: "The article covers the damage and the recovery." },
        { prompt: "Read: 'Maya practiced piano every day after school. At first the songs sounded clumsy, but by spring she played them smoothly.' What can you infer about Maya?", correct: "Practice helped her improve", wrong: ["She stopped playing piano", "She never made mistakes"], hint: "Compare how she played at first and by spring.", why: "She went from clumsy to smooth after daily practice." },
      ]),
      hard: textQuestions("r6-comprehension", "hard", [
        { prompt: "A passage says a town built a new library, and afterward more children joined reading clubs and test scores in reading rose. Which statement is the best objective summary?", correct: "After the library opened, more children joined reading clubs and reading scores rose", wrong: ["The library is the best building in town", "Every child in town now loves reading"], hint: "An objective summary uses only what the passage says.", why: "It restates the facts without opinion or exaggeration." },
        { prompt: "Read: 'The old bridge had carried wagons, then cars, for a hundred years. Last winter, inspectors found cracks in its supports, and the town closed it.' What is the central idea?", correct: "An old bridge was closed after inspectors found cracks", wrong: ["Wagons were once common", "Winter is the coldest season"], hint: "What is the whole passage about?", why: "The passage is about the bridge and why it closed." },
      ]),
    },
  },
  {
    key: "r6-vocab", subject: "READING", strand: "Vocabulary & Roots", gradeLevel: "6",
    name: "Greek and Latin Roots", kidName: "Word roots from Greek and Latin",
    description: "Use Greek and Latin roots and affixes to determine the meaning of words",
    orderInStrand: 1, standardCode: "CCSS.ELA-LITERACY.L.6.4", difficultyBand: "easy",
    prerequisites: [ref("READING", "5", "Advanced Greek Roots"), ref("READING", "4", "Latin Roots")],
    teach: {
      text: "Many English words are built from Greek and Latin roots. If you know the root, you can often work out a new word. For example, 'bio' means life, so biology is the study of life.",
      vocabulary: [{ term: "Root", definition: "The base part of a word that carries its core meaning" }],
      example: { problem: "The root 'aud' means hear. What does 'audible' mean?", steps: ["Find the root aud.", "It means hear."], answer: "Able to be heard." },
    },
    questions: {
      easy: textQuestions("r6-vocab", "easy", [
        { prompt: "The root 'bio' means life. What does 'biology' mean?", correct: "The study of living things", wrong: ["The study of rocks", "The study of stars"], hint: "Bio means life.", why: "Biology is the study of life." },
        { prompt: "The root 'aud' means hear. What does 'audience' mean?", correct: "People who listen or watch", wrong: ["People who cook", "People who travel"], hint: "Aud means hear.", why: "An audience listens." },
      ]),
      medium: textQuestions("r6-vocab", "medium", [
        { prompt: "The Latin root 'port' means carry. Which word means to carry goods into a country?", correct: "import", wrong: ["report", "portable"], hint: "Im means in, port means carry.", why: "Import means to carry in." },
        { prompt: "The Greek root 'tele' means far. Which word means a device for seeing things that are far away?", correct: "telescope", wrong: ["telephone", "microscope"], hint: "Scope means to look.", why: "Tele (far) plus scope (look) is a telescope." },
      ]),
      hard: textQuestions("r6-vocab", "hard", [
        { prompt: "The Latin root 'bene' means good, and 'dict' means say. What does 'benediction' mean?", correct: "A blessing, or good words said over someone", wrong: ["A harsh criticism", "A long journey"], hint: "Bene means good, dict means say.", why: "Good plus say gives a blessing." },
        { prompt: "The root 'chron' means time. Which word means a record of events in the order they happened?", correct: "chronicle", wrong: ["chronic pain", "synchronize"], hint: "Think of events listed by time.", why: "A chronicle records events in time order." },
      ]),
    },
  },
  {
    key: "r6-figurative", subject: "READING", strand: "Figurative Language", gradeLevel: "6",
    name: "Figurative Language in Context", kidName: "Figurative language",
    description: "Interpret figures of speech such as similes, metaphors, personification and idioms",
    orderInStrand: 1, standardCode: "CCSS.ELA-LITERACY.L.6.5", difficultyBand: "medium",
    prerequisites: [ref("READING", "5", "Word Relationships"), ref("READING", "4", "Figurative Language Advanced")],
    teach: {
      text: "Figurative language says something other than the literal meaning to make writing stronger. A simile compares with like or as. A metaphor says one thing is another. Personification gives human actions to something not human. An idiom is a phrase whose meaning is different from its words.",
      vocabulary: [{ term: "Simile", definition: "A comparison using like or as" }, { term: "Metaphor", definition: "A comparison that says one thing is another" }],
      example: { problem: "'Her smile was as bright as the sun.' What kind of figurative language is this?", steps: ["Look for like or as.", "It uses as."], answer: "A simile." },
    },
    questions: {
      easy: textQuestions("r6-figurative", "easy", [
        { prompt: "'Her smile was as bright as the sun.' What kind of figurative language is this?", correct: "A simile", wrong: ["A metaphor", "Personification"], hint: "Look for like or as.", why: "It compares using as." },
        { prompt: "'Time is a thief.' What kind of figurative language is this?", correct: "A metaphor", wrong: ["A simile", "An idiom"], hint: "It says one thing is another, without like or as.", why: "It directly calls time a thief." },
      ]),
      medium: textQuestions("r6-figurative", "medium", [
        { prompt: "'The old floorboards groaned under our feet.' What does this sentence do?", correct: "It gives the floorboards a human action", wrong: ["It compares the floor with like or as", "It states an exact measurement"], hint: "Can floorboards really groan?", why: "Groaning is a human action, so this is personification." },
        { prompt: "What does the idiom 'break the ice' mean?", correct: "To make people feel more comfortable", wrong: ["To crack frozen water", "To end a friendship"], hint: "Think about meeting new people.", why: "Breaking the ice means easing awkwardness." },
      ]),
      hard: textQuestions("r6-figurative", "hard", [
        { prompt: "Read: 'After the long hike, Jordan's legs were jelly.' What does this tell you about Jordan?", correct: "Jordan's legs felt weak and shaky", wrong: ["Jordan ate jelly on the hike", "Jordan wanted to keep hiking"], hint: "What is jelly like?", why: "Jelly is soft and wobbly, so the legs feel weak." },
        { prompt: "'The classroom was a zoo during the fire drill.' What does the metaphor suggest?", correct: "The classroom was loud and chaotic", wrong: ["Animals were kept in the classroom", "The classroom was quiet and calm"], hint: "What is a zoo often like?", why: "A zoo suggests noise and disorder." },
      ]),
    },
  },
  {
    key: "r6-argument", subject: "READING", strand: "Argument & Evidence", gradeLevel: "6",
    name: "Claims and Evidence", kidName: "Claims and evidence",
    description: "Trace and evaluate the argument and specific claims in a text, noting which are supported by evidence",
    orderInStrand: 1, standardCode: "CCSS.ELA-LITERACY.RI.6.8", difficultyBand: "medium",
    prerequisites: [ref("READING", "5", "Evaluate Arguments"), ref("READING", "5", "Draw on Evidence")],
    teach: {
      text: "A claim is a statement someone wants you to believe. Evidence is the facts, examples or data that support the claim. A strong argument backs each claim with evidence. An opinion without support is not evidence.",
      vocabulary: [{ term: "Claim", definition: "A statement an author wants the reader to believe" }, { term: "Evidence", definition: "Facts or examples that support a claim" }],
      example: { problem: "Claim: Recess helps students focus. Which is evidence?", steps: ["Look for a fact that supports the claim."], answer: "A study found students focused better after recess." },
    },
    questions: {
      easy: textQuestions("r6-argument", "easy", [
        { prompt: "Claim: 'Recess helps students focus in class.' Which sentence is evidence for this claim?", correct: "A study found students paid attention better after recess", wrong: ["Recess is my favorite part of the day", "Some students like soccer"], hint: "Evidence is a fact that supports the claim.", why: "The study result supports the claim." },
        { prompt: "What is a claim in an argument?", correct: "A statement the author wants you to believe", wrong: ["A list of every detail in a story", "The title of a book"], hint: "Think about what the author is trying to prove.", why: "A claim is the point being argued." },
      ]),
      medium: textQuestions("r6-argument", "medium", [
        { prompt: "Claim: 'Our town should add more bike lanes.' Which piece of evidence best supports this claim?", correct: "Bike accidents in town dropped 40% on streets that added bike lanes", wrong: ["Bikes come in many colors", "My neighbor owns two bikes"], hint: "Look for facts about safety and bike lanes.", why: "The drop in accidents supports adding bike lanes." },
        { prompt: "Which sentence is an opinion rather than evidence?", correct: "Chocolate is the best flavor of ice cream", wrong: ["The survey had 200 responses", "The library opens at 9 a.m."], hint: "An opinion cannot be proven true or false.", why: "Best flavor is a personal judgment." },
      ]),
      hard: textQuestions("r6-argument", "hard", [
        { prompt: "An author claims video games improve problem solving but gives only one friend's story as support. What is the weakness in this argument?", correct: "The evidence is too limited to support the claim", wrong: ["The claim is about video games", "The author used a complete sentence"], hint: "Is one story enough?", why: "A single example is weak evidence for a broad claim." },
        { prompt: "Claim: 'School should start later.' Which evidence is most relevant?", correct: "Research shows teens who sleep more are more alert in morning classes", wrong: ["Many schools have blue lockers", "The cafeteria serves pizza on Fridays"], hint: "Relevant evidence connects directly to the claim.", why: "Sleep and alertness relate to start times." },
      ]),
    },
  },
  {
    key: "r6-writing", subject: "READING", strand: "Writing", gradeLevel: "6",
    name: "Organizing Informative Writing", kidName: "Organizing your writing",
    description: "Organize informative writing with an introduction, supporting details and a conclusion, using transitions",
    orderInStrand: 1, standardCode: "CCSS.ELA-LITERACY.W.6.2", difficultyBand: "medium",
    prerequisites: [ref("READING", "5", "Author Purpose")],
    teach: {
      text: "Good informative writing has an introduction that presents the topic, body paragraphs with details grouped by idea, and a conclusion. Transition words like 'for example', 'however' and 'finally' connect ideas.",
      vocabulary: [{ term: "Transition", definition: "A word or phrase that connects ideas" }],
      example: { problem: "Which sentence best introduces a report about volcanoes?", steps: ["An introduction names the topic."], answer: "Volcanoes are openings in the Earth that can erupt with lava and ash." },
    },
    questions: {
      easy: textQuestions("r6-writing", "easy", [
        { prompt: "Which sentence best introduces a report about volcanoes?", correct: "Volcanoes are openings in the Earth that can erupt with lava and ash", wrong: ["The end.", "My favorite color is green"], hint: "An introduction names the topic.", why: "It presents the topic of volcanoes." },
        { prompt: "Which part of an essay wraps up the main ideas?", correct: "The conclusion", wrong: ["The introduction", "The title page"], hint: "It comes at the end.", why: "The conclusion closes the essay." },
      ]),
      medium: textQuestions("r6-writing", "medium", [
        { prompt: "Which transition word best shows a contrast?", correct: "However", wrong: ["Also", "For example"], hint: "Contrast means showing a difference.", why: "However signals a contrast." },
        { prompt: "In an informative essay, where do supporting details belong?", correct: "In the body paragraphs", wrong: ["Only in the title", "Only in the conclusion"], hint: "The middle of the essay develops the topic.", why: "Body paragraphs hold the details." },
      ]),
      hard: textQuestions("r6-writing", "hard", [
        { prompt: "A paragraph is about how to care for a dog, but one sentence describes a trip to the beach. What should the writer do?", correct: "Remove the sentence because it is off topic", wrong: ["Add more sentences about the beach", "Move the sentence to the title"], hint: "Every sentence should support the topic.", why: "Off-topic sentences weaken organization." },
        { prompt: "Which transition best introduces an example?", correct: "For instance", wrong: ["In contrast", "Meanwhile"], hint: "Look for the phrase that means 'as an example'.", why: "For instance introduces an example." },
      ]),
    },
  },

  // ---------- Grade 7 ----------
  {
    key: "r7-comprehension", subject: "READING", strand: "Comprehension", gradeLevel: "7",
    name: "Analyzing How Ideas Develop", kidName: "How ideas develop in a text",
    description: "Analyze how central ideas develop and interact over the course of a text",
    orderInStrand: 1, standardCode: "CCSS.ELA-LITERACY.RI.7.2", difficultyBand: "medium",
    prerequisites: [ref("READING", "6", "Central Idea and Summary")],
    teach: {
      text: "In longer texts, ideas grow and change. Authors introduce an idea, add examples, compare it with other ideas, and sometimes change direction. Tracking how an idea develops helps you understand the whole text.",
      vocabulary: [{ term: "Develop", definition: "To grow or build on an idea as a text continues" }],
      example: { problem: "An article starts with one inventor's idea and then shows how others improved it. How does the idea develop?", steps: ["Follow the idea from start to end."], answer: "It grows as others build on it." },
    },
    questions: {
      easy: textQuestions("r7-comprehension", "easy", [
        { prompt: "An article introduces the idea of recycling, then gives examples of recycling at home and at school. How does the idea develop?", correct: "It is explained and then supported with examples", wrong: ["It is dropped after the first sentence", "It changes to a story about sports"], hint: "Follow the idea from start to finish.", why: "Examples build on the introduced idea." },
        { prompt: "What does it mean to analyze how an idea develops in a text?", correct: "To track how the idea is introduced, built on, and connected to other ideas", wrong: ["To count the words in the text", "To memorize the author's name"], hint: "Develop means grow.", why: "Analysis follows how the idea grows." },
      ]),
      medium: textQuestions("r7-comprehension", "medium", [
        { prompt: "A biography describes a scientist's early failures, then her persistence, then her discovery. How does the idea of persistence develop?", correct: "It is shown through her response to failure and leads to her discovery", wrong: ["It is mentioned once and never again", "It proves she never failed"], hint: "Connect the failures, persistence and discovery.", why: "Persistence links her failures to her success." },
        { prompt: "Two central ideas in a passage are freedom and responsibility. What does it mean that they interact?", correct: "The text shows how each idea affects the other", wrong: ["The ideas are in alphabetical order", "Only one idea appears in the text"], hint: "Interact means affect each other.", why: "Interacting ideas influence one another." },
      ]),
      hard: textQuestions("r7-comprehension", "hard", [
        { prompt: "An essay begins by praising a new invention, then presents problems it caused, and ends by weighing both sides. How does the author's idea develop?", correct: "It moves from praise to problems and ends with a balanced view", wrong: ["It stays exactly the same throughout", "It ends by ignoring the problems"], hint: "Notice how the view changes.", why: "The essay shifts from praise to a balanced judgment." },
        { prompt: "A chapter explains a drought, then shows how farmers changed crops, then describes the results. Which sentence best describes the development?", correct: "The problem is presented, a response is shown, and the results follow", wrong: ["The chapter lists unrelated facts", "The chapter begins with the results"], hint: "Look at the order: problem, response, results.", why: "The ideas follow cause, response and outcome." },
      ]),
    },
  },
  {
    key: "r7-vocab", subject: "READING", strand: "Vocabulary & Roots", gradeLevel: "7",
    name: "Context Clues and Word Roots", kidName: "Context clues and roots",
    description: "Use context, roots and affixes to determine the meaning of words and phrases",
    orderInStrand: 1, standardCode: "CCSS.ELA-LITERACY.L.7.4", difficultyBand: "medium",
    prerequisites: [ref("READING", "6", "Greek and Latin Roots")],
    teach: {
      text: "When you meet an unfamiliar word, look at the words around it for clues, and look inside the word for roots and affixes. Both strategies together help you figure out meaning.",
      vocabulary: [{ term: "Context clue", definition: "Information around a word that hints at its meaning" }],
      example: { problem: "'The arid desert had no rain for months.' What does arid mean?", steps: ["The clue is 'no rain'."], answer: "Very dry." },
    },
    questions: {
      easy: textQuestions("r7-vocab", "easy", [
        { prompt: "'The arid desert had no rain for months, and the ground was cracked.' What does 'arid' mean?", correct: "Very dry", wrong: ["Very wet", "Very cold"], hint: "The clue is 'no rain'.", why: "No rain and cracked ground show dryness." },
        { prompt: "The prefix 'anti' means against. What does 'antisocial' mean?", correct: "Not friendly toward others", wrong: ["Very friendly toward others", "Good at sports"], hint: "Anti means against.", why: "Against social means not friendly." },
      ]),
      medium: textQuestions("r7-vocab", "medium", [
        { prompt: "'Unlike her talkative brother, Lena was reserved and rarely spoke in class.' What does 'reserved' mean?", correct: "Quiet and keeping to oneself", wrong: ["Loud and outgoing", "Angry and rude"], hint: "'Unlike' signals an opposite, and 'rarely spoke' is a clue.", why: "Reserved contrasts with talkative." },
        { prompt: "The Latin root 'rupt' means break. What does 'disrupt' mean?", correct: "To break apart or interrupt", wrong: ["To repair carefully", "To celebrate"], hint: "Rupt means break.", why: "Disrupt means to break up or interrupt." },
      ]),
      hard: textQuestions("r7-vocab", "hard", [
        { prompt: "'The committee reached a consensus; every member agreed on the plan.' What does 'consensus' mean?", correct: "General agreement", wrong: ["A heated argument", "A secret vote"], hint: "The clue is 'every member agreed'.", why: "Consensus means agreement." },
        { prompt: "The root 'cred' means believe. Which word means able to be believed or trusted?", correct: "credible", wrong: ["incredible", "discredit"], hint: "Cred means believe. Credible means believable.", why: "Credible means able to be believed or trusted." },
      ]),
    },
  },
  {
    key: "r7-figurative", subject: "READING", strand: "Figurative Language", gradeLevel: "7",
    name: "Figurative and Connotative Meaning", kidName: "Figurative and connotative meaning",
    description: "Interpret figurative language, including allusions, and analyze the connotative meanings of words",
    orderInStrand: 1, standardCode: "CCSS.ELA-LITERACY.L.7.5", difficultyBand: "medium",
    prerequisites: [ref("READING", "6", "Figurative Language in Context"), ref("READING", "5", "Connotation and Denotation")],
    teach: {
      text: "Connotation is the feeling a word carries beyond its dictionary meaning. 'Slim' and 'scrawny' both mean thin, but they feel different. An allusion is a reference to a well-known person, story or event.",
      vocabulary: [{ term: "Connotation", definition: "The feeling or idea a word suggests beyond its literal meaning" }, { term: "Allusion", definition: "A reference to a well-known person, story or event" }],
      example: { problem: "Which word has a more negative connotation: curious or nosy?", steps: ["Think about how each word feels."], answer: "Nosy." },
    },
    questions: {
      easy: textQuestions("r7-figurative", "easy", [
        { prompt: "Which word has a more negative connotation?", correct: "nosy", wrong: ["curious", "interested"], hint: "Which word sounds like a criticism?", why: "Nosy suggests prying, while curious is neutral or positive." },
        { prompt: "'He had the strength of Hercules.' What is this an example of?", correct: "An allusion", wrong: ["A simile", "An idiom"], hint: "It refers to a famous figure from myth.", why: "Referring to Hercules is an allusion." },
      ]),
      medium: textQuestions("r7-figurative", "medium", [
        { prompt: "Which word has the most positive connotation for describing a smell?", correct: "fragrant", wrong: ["odor", "stench"], hint: "Which word would you use for flowers?", why: "Fragrant suggests a pleasant smell." },
        { prompt: "Read: 'The news spread like wildfire through the school.' What does this mean?", correct: "The news spread very quickly", wrong: ["A fire started at the school", "The news was kept secret"], hint: "How fast does wildfire spread?", why: "Wildfire spreads fast, so the news spread fast." },
      ]),
      hard: textQuestions("r7-figurative", "hard", [
        { prompt: "A writer calls a messy room a 'disaster zone' instead of 'untidy'. What effect does 'disaster zone' create?", correct: "It makes the mess sound much more extreme", wrong: ["It makes the room sound neat", "It gives an exact measurement"], hint: "Think about how strong the phrase is.", why: "Disaster zone exaggerates the mess." },
        { prompt: "'She met her Waterloo in the chess final.' What does this allusion suggest?", correct: "She suffered a decisive defeat", wrong: ["She traveled to Belgium", "She won easily"], hint: "Waterloo was Napoleon's final defeat.", why: "Waterloo refers to a final defeat." },
      ]),
    },
  },
  {
    key: "r7-argument", subject: "READING", strand: "Argument & Evidence", gradeLevel: "7",
    name: "Evaluating Arguments and Reasoning", kidName: "Evaluating arguments",
    description: "Trace and evaluate an argument, assessing whether the reasoning is sound and the evidence is relevant and sufficient",
    orderInStrand: 1, standardCode: "CCSS.ELA-LITERACY.RI.7.8", difficultyBand: "hard",
    prerequisites: [ref("READING", "6", "Claims and Evidence")],
    teach: {
      text: "To evaluate an argument, check three things: Is the evidence relevant to the claim? Is there enough of it? Does the reasoning connect the evidence to the claim without mistakes?",
      vocabulary: [{ term: "Relevant", definition: "Closely connected to the topic" }, { term: "Sufficient", definition: "Enough" }],
      example: { problem: "Is 'My cousin likes it' sufficient evidence that a movie is popular?", steps: ["One person is not enough."], answer: "No." },
    },
    questions: {
      easy: textQuestions("r7-argument", "easy", [
        { prompt: "An author claims a movie is popular because 'my cousin likes it.' What is wrong with this evidence?", correct: "It is not enough evidence to support the claim", wrong: ["It is a fact about the movie's budget", "It proves the claim completely"], hint: "Is one person enough?", why: "One person's opinion is insufficient." },
        { prompt: "What does it mean for evidence to be relevant?", correct: "It is closely connected to the claim", wrong: ["It is very long", "It is written by a famous person"], hint: "Relevant means connected.", why: "Relevant evidence relates to the claim." },
      ]),
      medium: textQuestions("r7-argument", "medium", [
        { prompt: "Claim: 'Our school should add a garden.' Evidence: 'Gardens are pretty.' Why is this evidence weak?", correct: "It is an opinion and does not show a benefit to the school", wrong: ["It mentions gardens", "It is a complete sentence"], hint: "Does it give a reason the school benefits?", why: "A personal opinion about looks does not support the school decision well." },
        { prompt: "Which evidence would best support the claim that reading every day improves vocabulary?", correct: "A study of 500 students found daily readers learned more new words", wrong: ["Books have covers", "One student likes comics"], hint: "Look for a large study with results.", why: "A large study gives sufficient, relevant evidence." },
      ]),
      hard: textQuestions("r7-argument", "hard", [
        { prompt: "An author writes: 'Everyone who exercises is healthy, so if you are healthy, you must exercise.' What is the flaw in this reasoning?", correct: "It reverses the claim; healthy people might be healthy for other reasons", wrong: ["It uses the word healthy", "It is too short to be an argument"], hint: "Does being healthy prove someone exercises?", why: "The reasoning reverses the original statement." },
        { prompt: "An argument against school uniforms cites only that one student dislikes them. Which best describes the evidence?", correct: "It is relevant but not sufficient", wrong: ["It is sufficient and convincing", "It is completely unrelated"], hint: "Is it connected? Is it enough?", why: "One opinion relates to uniforms but is not enough." },
      ]),
    },
  },
  {
    key: "r7-writing", subject: "READING", strand: "Writing", gradeLevel: "7",
    name: "Writing Arguments with Reasons", kidName: "Writing arguments with reasons",
    description: "Write arguments that introduce a claim, support it with logical reasons and relevant evidence, and use credible sources",
    orderInStrand: 1, standardCode: "CCSS.ELA-LITERACY.W.7.1", difficultyBand: "medium",
    prerequisites: [ref("READING", "6", "Organizing Informative Writing")],
    teach: {
      text: "An argument essay states a clear claim, gives reasons, and supports each reason with evidence from credible sources. It also acknowledges the other side and ends with a conclusion that supports the claim.",
      vocabulary: [{ term: "Credible source", definition: "A trustworthy source of information" }],
      example: { problem: "Which is a clear claim?", steps: ["A claim takes a position."], answer: "Schools should offer more art classes." },
    },
    questions: {
      easy: textQuestions("r7-writing", "easy", [
        { prompt: "Which sentence is a clear argument claim?", correct: "Schools should offer more art classes", wrong: ["Art classes exist in some schools", "What time does art class start?"], hint: "A claim takes a position.", why: "It states a position that can be argued." },
        { prompt: "What should follow a reason in an argument essay?", correct: "Evidence that supports the reason", wrong: ["A new unrelated topic", "A list of spelling words"], hint: "Reasons need support.", why: "Evidence backs up reasons." },
      ]),
      medium: textQuestions("r7-writing", "medium", [
        { prompt: "Which source is most credible for a report on climate science?", correct: "A peer-reviewed study by climate scientists", wrong: ["An anonymous comment online", "A joke from a cartoon"], hint: "Credible means trustworthy and expert.", why: "Peer-reviewed expert research is credible." },
        { prompt: "Why might a writer acknowledge the opposing side in an argument?", correct: "To show fairness and answer objections", wrong: ["To confuse the reader", "To avoid stating a claim"], hint: "Think about how readers respond to fairness.", why: "Addressing counterarguments strengthens an argument." },
      ]),
      hard: textQuestions("r7-writing", "hard", [
        { prompt: "A writer claims the town needs a new park, gives the reason that parks improve health, but offers no evidence. What should the writer add?", correct: "Data or expert sources showing parks improve health", wrong: ["A description of the writer's favorite food", "More exclamation points"], hint: "What supports a reason?", why: "Evidence is needed to support the reason." },
        { prompt: "Which conclusion best ends an argument essay?", correct: "A restatement of the claim that ties the reasons together", wrong: ["A brand new claim not discussed in the essay", "A question with no answer"], hint: "A conclusion wraps up the argument.", why: "It reinforces the claim and reasons." },
      ]),
    },
  },

  // ---------- Grade 8 ----------
  {
    key: "r8-comprehension", subject: "READING", strand: "Comprehension", gradeLevel: "8",
    name: "Analyzing Conflicting Information", kidName: "Comparing different accounts",
    description: "Analyze where texts disagree on matters of fact or interpretation, and cite evidence that supports an analysis",
    orderInStrand: 1, standardCode: "CCSS.ELA-LITERACY.RI.8.9", difficultyBand: "hard",
    prerequisites: [ref("READING", "7", "Analyzing How Ideas Develop"), ref("READING", "5", "Compare Accounts")],
    teach: {
      text: "Different authors can describe the same event differently. Sometimes they disagree about facts, and sometimes about what the facts mean. A careful reader compares the accounts and uses evidence from each.",
      vocabulary: [{ term: "Interpretation", definition: "An explanation of what something means" }],
      example: { problem: "Two articles describe a storm. One says winds reached 90 mph, the other says 70 mph. What kind of disagreement is this?", steps: ["The numbers are facts."], answer: "A disagreement about fact." },
    },
    questions: {
      easy: textQuestions("r8-comprehension", "easy", [
        { prompt: "Two articles describe a storm. One says the winds reached 90 mph, and the other says 70 mph. What kind of disagreement is this?", correct: "A disagreement about fact", wrong: ["A disagreement about interpretation", "No disagreement at all"], hint: "Wind speed is a measurable fact.", why: "The articles give different facts." },
        { prompt: "When you cite evidence, what are you doing?", correct: "Pointing to specific words or details from the text", wrong: ["Giving only your opinion", "Copying the title"], hint: "Cite means to refer to.", why: "Citing evidence means referring to the text." },
      ]),
      medium: textQuestions("r8-comprehension", "medium", [
        { prompt: "Two historians agree on what happened in a battle but disagree about why the winning side won. What kind of disagreement is this?", correct: "A disagreement about interpretation", wrong: ["A disagreement about the date", "A disagreement about who fought"], hint: "They agree on the facts but not the meaning.", why: "Explaining why is interpretation." },
        { prompt: "Which question best helps compare two accounts of the same event?", correct: "Where do the accounts agree, and where do they differ?", wrong: ["Which account has more pages?", "Which author has a longer name?"], hint: "Comparing means looking at similarities and differences.", why: "It focuses on agreement and difference." },
      ]),
      hard: textQuestions("r8-comprehension", "hard", [
        { prompt: "Article A says a new law reduced traffic. Article B says traffic stayed the same and credits better buses. What should a careful reader do first?", correct: "Check what evidence each article uses for its claim", wrong: ["Believe the longer article", "Ignore both articles"], hint: "Evidence helps judge conflicting claims.", why: "Comparing evidence helps evaluate conflicting accounts." },
        { prompt: "A novel's narrator says the town was peaceful, but the events show frequent fights. What does this conflict suggest?", correct: "The narrator may be unreliable", wrong: ["The fights did not happen", "The town had no people"], hint: "Compare what is said with what happens.", why: "A mismatch between narration and events suggests unreliability." },
      ]),
    },
  },
  {
    key: "r8-vocab", subject: "READING", strand: "Vocabulary & Roots", gradeLevel: "8",
    name: "Analogies and Nuances in Word Meaning", kidName: "Word analogies and shades of meaning",
    description: "Understand analogies and the nuances of word meanings, using roots and context",
    orderInStrand: 1, standardCode: "CCSS.ELA-LITERACY.L.8.5", difficultyBand: "medium",
    prerequisites: [ref("READING", "7", "Context Clues and Word Roots")],
    teach: {
      text: "An analogy shows a relationship between pairs of words, like 'hot is to cold as up is to down'. Nuance is a small difference in meaning, like the difference between 'ask' and 'demand'.",
      vocabulary: [{ term: "Analogy", definition: "A comparison that shows a relationship between pairs" }, { term: "Nuance", definition: "A small difference in meaning" }],
      example: { problem: "Puppy is to dog as kitten is to what?", steps: ["A puppy is a young dog."], answer: "Cat." },
    },
    questions: {
      easy: textQuestions("r8-vocab", "easy", [
        { prompt: "Puppy is to dog as kitten is to...", correct: "cat", wrong: ["paw", "fur"], hint: "A puppy is a young dog.", why: "A kitten is a young cat." },
        { prompt: "Hot is to cold as up is to...", correct: "down", wrong: ["high", "warm"], hint: "The relationship is opposites.", why: "Down is the opposite of up." },
      ]),
      medium: textQuestions("r8-vocab", "medium", [
        { prompt: "Which word is the strongest, showing the greatest degree?", correct: "furious", wrong: ["annoyed", "bothered"], hint: "Think about shades of anger.", why: "Furious is stronger than annoyed or bothered." },
        { prompt: "Author is to book as composer is to...", correct: "music", wrong: ["paint", "library"], hint: "An author creates a book.", why: "A composer creates music." },
      ]),
      hard: textQuestions("r8-vocab", "hard", [
        { prompt: "What is the nuance between 'ask' and 'demand'?", correct: "Demand is stronger and expects compliance", wrong: ["They mean exactly the same thing", "Ask is stronger than demand"], hint: "Which one sounds more forceful?", why: "Demand carries more force than ask." },
        { prompt: "Scalpel is to surgeon as telescope is to...", correct: "astronomer", wrong: ["carpenter", "chef"], hint: "A scalpel is a surgeon's tool.", why: "A telescope is an astronomer's tool." },
      ]),
    },
  },
  {
    key: "r8-figurative", subject: "READING", strand: "Figurative Language", gradeLevel: "8",
    name: "Irony, Puns and Verbal Irony", kidName: "Irony and wordplay",
    description: "Interpret figures of speech such as verbal irony and puns in context",
    orderInStrand: 1, standardCode: "CCSS.ELA-LITERACY.L.8.5", difficultyBand: "hard",
    prerequisites: [ref("READING", "7", "Figurative and Connotative Meaning")],
    teach: {
      text: "Verbal irony is when someone says the opposite of what they mean, often to be funny or pointed. A pun is a joke that plays on words with similar sounds or more than one meaning.",
      vocabulary: [{ term: "Verbal irony", definition: "Saying the opposite of what is meant" }, { term: "Pun", definition: "A joke using words with similar sounds or multiple meanings" }],
      example: { problem: "During a downpour, someone says, 'What lovely weather!' What is this?", steps: ["They mean the opposite."], answer: "Verbal irony." },
    },
    questions: {
      easy: textQuestions("r8-figurative", "easy", [
        { prompt: "During a heavy downpour, Mia looks outside and says, 'What lovely weather!' What is this an example of?", correct: "Verbal irony", wrong: ["A fact", "A simile"], hint: "Does she really think the weather is lovely?", why: "She says the opposite of what she means." },
        { prompt: "'The math teacher was a real angle lover.' Why is this a pun?", correct: "It plays on the word angle and the idea of loving something", wrong: ["It compares two things with like", "It gives a definition"], hint: "Think about angles in math.", why: "It plays on the math word angle." },
      ]),
      medium: textQuestions("r8-figurative", "medium", [
        { prompt: "After failing a test, Leo says, 'Well, that went great.' What does Leo most likely mean?", correct: "The test went badly", wrong: ["The test went very well", "He did not take a test"], hint: "Look at the situation.", why: "He says the opposite of what happened, which is verbal irony." },
        { prompt: "Which sentence contains a pun?", correct: "The bicycle could not stand on its own because it was two tired", wrong: ["The bicycle was red and fast", "The bicycle leaned against the wall"], hint: "Look for a word with two meanings or sounds.", why: "Two tired sounds like too tired and refers to two tires." },
      ]),
      hard: textQuestions("r8-figurative", "hard", [
        { prompt: "A character says 'Oh, brilliant!' after a teammate drops the ball. What clue tells you this is verbal irony?", correct: "The situation is bad, but the words are positive", wrong: ["The sentence ends with punctuation", "The character uses a long word"], hint: "Compare the words with what happened.", why: "Positive words about a bad event signal irony." },
        { prompt: "Why might an author use verbal irony in a story?", correct: "To add humor or criticism by saying the opposite of what is meant", wrong: ["To list facts in order", "To define a vocabulary word"], hint: "Think about the effect on the reader.", why: "Irony creates humor or criticism." },
      ]),
    },
  },
  {
    key: "r8-argument", subject: "READING", strand: "Argument & Evidence", gradeLevel: "8",
    name: "Evaluating Evidence and Fallacies", kidName: "Spotting weak reasoning",
    description: "Delineate and evaluate the argument and specific claims in a text, assessing whether reasoning is sound and evidence is relevant and sufficient",
    orderInStrand: 1, standardCode: "CCSS.ELA-LITERACY.RI.8.8", difficultyBand: "hard",
    prerequisites: [ref("READING", "7", "Evaluating Arguments and Reasoning")],
    teach: {
      text: "A fallacy is a mistake in reasoning. Common ones include attacking the person instead of the idea, claiming everyone believes something, and saying one event caused another just because it came first.",
      vocabulary: [{ term: "Fallacy", definition: "A mistake in reasoning" }],
      example: { problem: "'Everyone knows this game is the best.' What is the problem?", steps: ["No evidence is given."], answer: "It relies on popularity instead of evidence." },
    },
    questions: {
      easy: textQuestions("r8-argument", "easy", [
        { prompt: "'Everyone knows this game is the best, so it must be.' What is the problem with this reasoning?", correct: "It relies on popularity instead of evidence", wrong: ["It gives too many statistics", "It quotes an expert"], hint: "Does 'everyone knows' prove anything?", why: "Popularity is not evidence of quality." },
        { prompt: "What is a fallacy?", correct: "A mistake in reasoning", wrong: ["A type of poem", "A strong piece of evidence"], hint: "Fallacy relates to faulty logic.", why: "A fallacy is faulty reasoning." },
      ]),
      medium: textQuestions("r8-argument", "medium", [
        { prompt: "'Don't listen to her plan for the park; she is bad at soccer.' What is wrong with this argument?", correct: "It attacks the person instead of the idea", wrong: ["It gives strong evidence about parks", "It compares two park plans"], hint: "Does soccer skill relate to park plans?", why: "Attacking the person avoids the idea." },
        { prompt: "'I wore my lucky socks and our team won, so the socks caused the win.' What is the flaw?", correct: "It assumes one event caused another just because it happened before", wrong: ["It uses too much data", "It is a scientific proof"], hint: "Did the socks really cause the win?", why: "Sequence alone does not prove cause." },
      ]),
      hard: textQuestions("r8-argument", "hard", [
        { prompt: "'We must ban all sugar, or our health will be ruined forever.' What kind of faulty reasoning is this?", correct: "It presents only two extreme choices when others exist", wrong: ["It cites a careful study", "It defines sugar clearly"], hint: "Are there options in between?", why: "It is a false choice between extremes." },
        { prompt: "An author supports a claim about teen sleep with one survey of 15 students from a single club. What is the best critique?", correct: "The sample is too small and narrow to support a broad claim", wrong: ["The author used a survey", "The claim is about sleep"], hint: "Think about sample size and who was surveyed.", why: "A small, narrow sample is insufficient." },
      ]),
    },
  },
  {
    key: "r8-writing", subject: "READING", strand: "Writing", gradeLevel: "8",
    name: "Research and Citing Sources", kidName: "Research and citing sources",
    description: "Gather information from multiple sources, assess credibility, quote accurately, and avoid plagiarism",
    orderInStrand: 1, standardCode: "CCSS.ELA-LITERACY.W.8.8", difficultyBand: "medium",
    prerequisites: [ref("READING", "7", "Writing Arguments with Reasons")],
    teach: {
      text: "Research writing uses information from several sources. Good researchers check whether a source is credible, take notes in their own words, quote exactly when needed, and give credit to avoid plagiarism.",
      vocabulary: [{ term: "Plagiarism", definition: "Using someone else's words or ideas without giving credit" }, { term: "Citation", definition: "A note that tells where information came from" }],
      example: { problem: "What is plagiarism?", steps: ["Think about using someone else's work."], answer: "Using someone else's words or ideas without credit." },
    },
    questions: {
      easy: textQuestions("r8-writing", "easy", [
        { prompt: "What is plagiarism?", correct: "Using someone else's words or ideas without giving credit", wrong: ["Writing a rough draft", "Using a dictionary"], hint: "It involves not giving credit.", why: "Plagiarism is using others' work without credit." },
        { prompt: "What does a citation tell the reader?", correct: "Where the information came from", wrong: ["How many pages the essay has", "The writer's favorite book"], hint: "Cite means to refer to a source.", why: "A citation names the source." },
      ]),
      medium: textQuestions("r8-writing", "medium", [
        { prompt: "Which is the best way to avoid plagiarism when taking notes?", correct: "Write ideas in your own words and note the source", wrong: ["Copy every sentence exactly without noting the source", "Leave out all sources"], hint: "Think about credit and your own words.", why: "Paraphrasing and noting sources avoids plagiarism." },
        { prompt: "Why should a researcher use multiple sources?", correct: "To compare information and check accuracy", wrong: ["To make the paper longer only", "To avoid reading"], hint: "More sources can confirm facts.", why: "Multiple sources help verify information." },
      ]),
      hard: textQuestions("r8-writing", "hard", [
        { prompt: "A website about health is written by an unknown author and sells supplements. What should a researcher consider?", correct: "The source may be biased and less credible", wrong: ["The source must be reliable because it is online", "The source is peer reviewed"], hint: "Think about who wrote it and why.", why: "Unknown authorship and sales suggest possible bias." },
        { prompt: "When should a writer use quotation marks around information from a source?", correct: "When using the source's exact words", wrong: ["When summarizing in their own words", "When writing their own opinion"], hint: "Quotation marks show exact wording.", why: "Exact words need quotation marks." },
      ]),
    },
  },
];

// ============================================
// SCIENCE
// ============================================

const scienceSkills: MiddleSkill[] = [
  // ---------- Grade 6 ----------
  {
    key: "s6-life", subject: "SCIENCE", strand: "Life Science", gradeLevel: "6",
    name: "Cells and Living Systems", kidName: "Cells and body systems",
    description: "Understand that cells are the basic unit of life and that body systems work together",
    orderInStrand: 1, difficultyBand: "easy",
    prerequisites: [ref("SCIENCE", "2", "Habitats"), ref("SCIENCE", "2", "Plant Growth")],
    teach: {
      text: "All living things are made of cells. Some organisms are one cell, and others, like you, are made of trillions. Cells form tissues, tissues form organs, and organs work together in systems such as the digestive and circulatory systems.",
      vocabulary: [{ term: "Cell", definition: "The basic unit of life" }, { term: "Organ system", definition: "A group of organs that work together" }],
      example: { problem: "What is the basic unit of life?", steps: ["All living things are made of it."], answer: "The cell." },
    },
    questions: {
      easy: textQuestions("s6-life", "easy", [
        { prompt: "What is the basic unit of all living things?", correct: "The cell", wrong: ["The atom", "The organ"], hint: "All living things are made of these.", why: "Cells are the basic unit of life." },
        { prompt: "Which tool do scientists use to see most cells?", correct: "A microscope", wrong: ["A telescope", "A thermometer"], hint: "Cells are very small.", why: "Microscopes magnify tiny cells." },
      ]),
      medium: textQuestions("s6-life", "medium", [
        { prompt: "Which part of a plant cell captures sunlight to make food?", correct: "Chloroplast", wrong: ["Nucleus", "Cell membrane"], hint: "It contains chlorophyll.", why: "Chloroplasts carry out photosynthesis." },
        { prompt: "Which body system moves blood through the body?", correct: "The circulatory system", wrong: ["The digestive system", "The skeletal system"], hint: "It includes the heart.", why: "The circulatory system pumps and carries blood." },
      ]),
      hard: textQuestions("s6-life", "hard", [
        { prompt: "Which list shows levels of organization from smallest to largest?", correct: "Cell, tissue, organ, organ system", wrong: ["Organ, cell, tissue, organ system", "Organ system, organ, tissue, cell"], hint: "Start with the basic unit of life.", why: "Cells form tissues, tissues form organs, organs form systems." },
        { prompt: "How are plant cells different from animal cells?", correct: "Plant cells have a cell wall and chloroplasts", wrong: ["Plant cells have no nucleus", "Animal cells have a cell wall"], hint: "Think about what helps plants stand and make food.", why: "Plant cells have cell walls and chloroplasts." },
      ]),
    },
  },
  {
    key: "s6-earth", subject: "SCIENCE", strand: "Earth Science", gradeLevel: "6",
    name: "Weather, Climate and the Water Cycle", kidName: "Weather, climate and water",
    description: "Distinguish weather from climate and explain the water cycle",
    orderInStrand: 1, difficultyBand: "easy",
    prerequisites: [ref("SCIENCE", "2", "Earth Changes"), ref("SCIENCE", "2", "Land and Water")],
    teach: {
      text: "Weather is what the atmosphere is like right now or over a few days. Climate is the average weather of a place over many years. In the water cycle, water evaporates, condenses into clouds, and falls as precipitation.",
      vocabulary: [{ term: "Climate", definition: "The average weather of a place over many years" }, { term: "Evaporation", definition: "When liquid water changes into water vapor" }],
      example: { problem: "Is 'It rained today' about weather or climate?", steps: ["Today is a short time."], answer: "Weather." },
    },
    questions: {
      easy: textQuestions("s6-earth", "easy", [
        { prompt: "'It rained in our town today.' Is this a statement about weather or climate?", correct: "Weather", wrong: ["Climate", "Neither"], hint: "Today is a short time.", why: "Weather describes short-term conditions." },
        { prompt: "What is evaporation?", correct: "Liquid water changing into water vapor", wrong: ["Water vapor changing into liquid", "Water freezing into ice"], hint: "Think about puddles drying in the sun.", why: "Evaporation turns liquid into vapor." },
      ]),
      medium: textQuestions("s6-earth", "medium", [
        { prompt: "Which statement describes climate?", correct: "This desert usually gets less than 10 inches of rain each year", wrong: ["It is sunny outside right now", "A thunderstorm is coming this afternoon"], hint: "Climate is about long-term averages.", why: "A yearly average describes climate." },
        { prompt: "What happens during condensation in the water cycle?", correct: "Water vapor cools and forms tiny liquid droplets in clouds", wrong: ["Liquid water turns into vapor", "Rain falls to the ground"], hint: "Condensation forms clouds.", why: "Cooling vapor forms droplets." },
      ]),
      hard: textQuestions("s6-earth", "hard", [
        { prompt: "Why do coastal areas often have milder temperatures than inland areas at the same latitude?", correct: "Water heats up and cools down more slowly than land", wrong: ["The ocean blocks all sunlight", "Coastal areas have no atmosphere"], hint: "Think about how quickly water changes temperature.", why: "Water moderates temperature because it changes temperature slowly." },
        { prompt: "Which process returns water from plants to the atmosphere?", correct: "Transpiration", wrong: ["Precipitation", "Infiltration"], hint: "Plants release water vapor through their leaves.", why: "Transpiration releases water vapor from plants." },
      ]),
    },
  },
  {
    key: "s6-physical", subject: "SCIENCE", strand: "Physical Science", gradeLevel: "6",
    name: "Matter, Energy and Forces", kidName: "Matter, energy and forces",
    description: "Describe states of matter, forms of energy, and how forces change motion",
    orderInStrand: 1, difficultyBand: "easy",
    prerequisites: [ref("SCIENCE", "2", "Material Properties"), ref("SCIENCE", "2", "Heating and Cooling")],
    teach: {
      text: "Matter is anything that has mass and takes up space. It can be solid, liquid or gas. Energy can be kinetic (motion) or potential (stored). A force is a push or pull that can change how something moves.",
      vocabulary: [{ term: "Matter", definition: "Anything that has mass and takes up space" }, { term: "Force", definition: "A push or a pull" }],
      example: { problem: "What state of matter is ice?", steps: ["Ice has a fixed shape."], answer: "Solid." },
    },
    questions: {
      easy: textQuestions("s6-physical", "easy", [
        { prompt: "What state of matter is ice?", correct: "Solid", wrong: ["Liquid", "Gas"], hint: "Ice keeps its shape.", why: "Ice is solid water." },
        { prompt: "What is a force?", correct: "A push or a pull", wrong: ["A type of light", "A kind of liquid"], hint: "Forces can move objects.", why: "A force is a push or pull." },
      ]),
      medium: textQuestions("s6-physical", "medium", [
        { prompt: "A ball rolling down a hill has which kind of energy?", correct: "Kinetic energy", wrong: ["Stored chemical energy only", "No energy"], hint: "Kinetic relates to motion.", why: "Moving objects have kinetic energy." },
        { prompt: "What happens to the particles in a liquid when it is heated and becomes a gas?", correct: "They move faster and spread farther apart", wrong: ["They stop moving", "They become solid"], hint: "Heating adds energy.", why: "Heat increases particle motion." },
      ]),
      hard: textQuestions("s6-physical", "hard", [
        { prompt: "A book sits still on a table. Which statement best describes the forces on it?", correct: "Gravity pulls it down and the table pushes it up with equal force", wrong: ["No forces act on it", "Only gravity acts on it"], hint: "If forces were unbalanced, it would move.", why: "Balanced forces keep it at rest." },
        { prompt: "A stretched rubber band that has not been released has which kind of energy?", correct: "Potential energy", wrong: ["Kinetic energy", "Sound energy"], hint: "The energy is stored.", why: "A stretched rubber band stores elastic potential energy." },
      ]),
    },
  },

  // ---------- Grade 7 ----------
  {
    key: "s7-life", subject: "SCIENCE", strand: "Life Science", gradeLevel: "7",
    name: "Ecosystems and Energy Flow", kidName: "Ecosystems and food webs",
    description: "Explain how energy flows through ecosystems and how organisms interact",
    orderInStrand: 1, difficultyBand: "medium",
    prerequisites: [ref("SCIENCE", "6", "Cells and Living Systems")],
    teach: {
      text: "An ecosystem includes living things and their environment. Energy enters from the sun and flows from producers, like plants, to consumers, like animals. Food webs show these feeding relationships.",
      vocabulary: [{ term: "Producer", definition: "An organism that makes its own food, like a plant" }, { term: "Consumer", definition: "An organism that eats other organisms" }],
      example: { problem: "In a food chain, what is a plant?", steps: ["Plants make their own food."], answer: "A producer." },
    },
    questions: {
      easy: textQuestions("s7-life", "easy", [
        { prompt: "In a food chain, what is a plant called?", correct: "A producer", wrong: ["A consumer", "A decomposer"], hint: "Plants make their own food.", why: "Plants produce their own food." },
        { prompt: "Where does most energy in an ecosystem come from?", correct: "The sun", wrong: ["The moon", "Rocks"], hint: "Plants use sunlight.", why: "Sunlight powers photosynthesis." },
      ]),
      medium: textQuestions("s7-life", "medium", [
        { prompt: "What is the role of decomposers, such as fungi and bacteria?", correct: "They break down dead organisms and return nutrients to the soil", wrong: ["They make food from sunlight", "They hunt large animals"], hint: "Think about fallen leaves rotting.", why: "Decomposers recycle nutrients." },
        { prompt: "In the food chain grass, rabbit, fox, what is the rabbit?", correct: "A primary consumer", wrong: ["A producer", "A top predator"], hint: "The rabbit eats the producer.", why: "Animals that eat producers are primary consumers." },
      ]),
      hard: textQuestions("s7-life", "hard", [
        { prompt: "If a disease killed most of the rabbits in an area, what would most likely happen to the foxes that eat rabbits?", correct: "The fox population would decrease", wrong: ["The fox population would increase", "The foxes would become producers"], hint: "Foxes depend on rabbits for food.", why: "Less prey means less food for foxes." },
        { prompt: "Why is there less energy available at each higher level of a food chain?", correct: "Organisms use energy for life processes and release some as heat", wrong: ["The sun stops shining at higher levels", "Producers eat the consumers"], hint: "Energy is used and lost as heat.", why: "Energy is used and lost at each level." },
      ]),
    },
  },
  {
    key: "s7-earth", subject: "SCIENCE", strand: "Earth Science", gradeLevel: "7",
    name: "Plate Tectonics and Earth's Layers", kidName: "Plate tectonics and Earth's layers",
    description: "Describe Earth's layers and how plate movement causes earthquakes, volcanoes and mountains",
    orderInStrand: 1, difficultyBand: "medium",
    prerequisites: [ref("SCIENCE", "6", "Weather, Climate and the Water Cycle")],
    teach: {
      text: "Earth has layers: crust, mantle, outer core and inner core. The crust is broken into plates that move slowly. Where plates meet, earthquakes, volcanoes and mountains can form.",
      vocabulary: [{ term: "Plate", definition: "A large section of Earth's outer layer" }],
      example: { problem: "Which layer of Earth do we live on?", steps: ["The outermost layer."], answer: "The crust." },
    },
    questions: {
      easy: textQuestions("s7-earth", "easy", [
        { prompt: "Which layer of Earth do we live on?", correct: "The crust", wrong: ["The mantle", "The inner core"], hint: "It is the outermost layer.", why: "The crust is Earth's outer layer." },
        { prompt: "What causes most earthquakes?", correct: "Movement of tectonic plates", wrong: ["Ocean tides", "Cloud formation"], hint: "Plates can slip past each other.", why: "Plate movement releases energy as earthquakes." },
      ]),
      medium: textQuestions("s7-earth", "medium", [
        { prompt: "Which layer of Earth is liquid and made mostly of iron and nickel?", correct: "The outer core", wrong: ["The crust", "The inner core"], hint: "The inner core is solid.", why: "The outer core is liquid metal." },
        { prompt: "What often forms where two continental plates collide?", correct: "Mountains", wrong: ["Deserts", "Hurricanes"], hint: "The land is pushed upward.", why: "Colliding plates push up mountains." },
      ]),
      hard: textQuestions("s7-earth", "hard", [
        { prompt: "What evidence supports the idea that continents were once joined?", correct: "Matching fossils and rock formations are found on continents now separated by oceans", wrong: ["Continents have different names", "Oceans contain salt"], hint: "Look for matching clues across oceans.", why: "Matching fossils and rocks suggest continents were joined." },
        { prompt: "At a mid-ocean ridge, plates move apart. What happens there?", correct: "Magma rises and forms new crust", wrong: ["Old crust is pushed deep into the mantle", "The ocean freezes"], hint: "Moving apart leaves a gap.", why: "Magma fills the gap and forms new crust." },
      ]),
    },
  },
  {
    key: "s7-physical", subject: "SCIENCE", strand: "Physical Science", gradeLevel: "7",
    name: "Atoms, Elements and Chemical Reactions", kidName: "Atoms, elements and reactions",
    description: "Describe atoms and elements and identify signs of chemical reactions",
    orderInStrand: 1, difficultyBand: "medium",
    prerequisites: [ref("SCIENCE", "6", "Matter, Energy and Forces")],
    teach: {
      text: "All matter is made of atoms. An element is made of only one kind of atom. In a chemical reaction, substances change into new substances. Signs can include a color change, gas bubbles, a temperature change, or a new solid forming.",
      vocabulary: [{ term: "Atom", definition: "The smallest unit of an element" }, { term: "Element", definition: "A substance made of only one kind of atom" }],
      example: { problem: "Is oxygen an element?", steps: ["Oxygen is made of one kind of atom."], answer: "Yes." },
    },
    questions: {
      easy: textQuestions("s7-physical", "easy", [
        { prompt: "What is the smallest unit of an element?", correct: "An atom", wrong: ["A cell", "A rock"], hint: "Matter is made of these tiny particles.", why: "Atoms are the smallest units of elements." },
        { prompt: "Which of these is an element?", correct: "Oxygen", wrong: ["Water", "Salt water"], hint: "An element has only one kind of atom.", why: "Oxygen is an element; water is a compound." },
      ]),
      medium: textQuestions("s7-physical", "medium", [
        { prompt: "Which is a sign that a chemical reaction may have happened?", correct: "Gas bubbles form when vinegar is mixed with baking soda", wrong: ["Ice melts into water", "A piece of paper is torn"], hint: "A chemical change makes a new substance.", why: "Bubbles show a new gas formed." },
        { prompt: "What is a compound?", correct: "A substance made of two or more elements chemically joined", wrong: ["A single atom", "A mixture that can be separated by hand"], hint: "Water is an example.", why: "Compounds are chemically joined elements." },
      ]),
      hard: textQuestions("s7-physical", "hard", [
        { prompt: "Why is melting ice a physical change rather than a chemical change?", correct: "The water is still H2O; only its state changed", wrong: ["New substances are formed", "The atoms change into different elements"], hint: "Does the substance become something new?", why: "Melting changes state, not composition." },
        { prompt: "In the periodic table, what do elements in the same column often share?", correct: "Similar chemical properties", wrong: ["The same number of protons", "The same mass"], hint: "Columns are called groups.", why: "Elements in a group have similar properties." },
      ]),
    },
  },

  // ---------- Grade 8 ----------
  {
    key: "s8-life", subject: "SCIENCE", strand: "Life Science", gradeLevel: "8",
    name: "Heredity, Genes and Natural Selection", kidName: "Genes and natural selection",
    description: "Explain how traits are inherited and how natural selection leads to changes in populations",
    orderInStrand: 1, difficultyBand: "hard",
    prerequisites: [ref("SCIENCE", "7", "Ecosystems and Energy Flow")],
    teach: {
      text: "Genes carry instructions for traits and are passed from parents to offspring. Natural selection happens when individuals with traits that help them survive and reproduce pass those traits on more often, so populations can change over time.",
      vocabulary: [{ term: "Gene", definition: "A section of DNA that carries instructions for a trait" }, { term: "Natural selection", definition: "The process by which helpful traits become more common in a population" }],
      example: { problem: "What carries instructions for traits?", steps: ["They are passed from parents."], answer: "Genes." },
    },
    questions: {
      easy: textQuestions("s8-life", "easy", [
        { prompt: "What carries instructions for inherited traits?", correct: "Genes", wrong: ["Muscles", "Bones"], hint: "They are passed from parents to offspring.", why: "Genes carry trait instructions." },
        { prompt: "Where in a cell is DNA found?", correct: "In the nucleus", wrong: ["In the cell wall", "Outside the cell"], hint: "The control center of the cell.", why: "DNA is stored in the nucleus." },
      ]),
      medium: textQuestions("s8-life", "medium", [
        { prompt: "What is natural selection?", correct: "The process in which organisms with helpful traits survive and reproduce more often", wrong: ["People choosing which animals to breed", "A sudden change in the weather"], hint: "Nature 'selects' helpful traits.", why: "Helpful traits become more common over generations." },
        { prompt: "Which trait is inherited rather than learned?", correct: "Eye color", wrong: ["Riding a bicycle", "Speaking a language"], hint: "Which one are you born with?", why: "Eye color is genetic." },
      ]),
      hard: textQuestions("s8-life", "hard", [
        { prompt: "In a population of beetles, green beetles are easier for birds to see than brown beetles. Over many generations, what is most likely?", correct: "Brown beetles become more common", wrong: ["Green beetles become more common", "All beetles turn green"], hint: "Which beetles are more likely to survive?", why: "Brown beetles survive and reproduce more." },
        { prompt: "A plant with two copies of a dominant tall gene and a plant with two recessive short genes are crossed. If T is dominant, what are the offspring?", correct: "All tall", wrong: ["All short", "Half tall and half short"], hint: "Each offspring gets one T and one t.", why: "Tt offspring show the dominant tall trait." },
      ]),
    },
  },
  {
    key: "s8-earth", subject: "SCIENCE", strand: "Earth and Space Science", gradeLevel: "8",
    name: "Earth, Moon and Solar System", kidName: "Earth, the Moon and the solar system",
    description: "Explain seasons, moon phases, eclipses and gravity in the solar system",
    orderInStrand: 1, difficultyBand: "medium",
    prerequisites: [ref("SCIENCE", "7", "Plate Tectonics and Earth's Layers")],
    teach: {
      text: "Earth's tilted axis causes seasons as Earth orbits the sun. The Moon's phases happen because we see different amounts of its sunlit side as it orbits Earth. Gravity keeps planets in orbit around the sun.",
      vocabulary: [{ term: "Axis", definition: "The imaginary line Earth spins around" }, { term: "Orbit", definition: "The path of one object around another" }],
      example: { problem: "What causes the seasons?", steps: ["Think about Earth's tilt."], answer: "The tilt of Earth's axis." },
    },
    questions: {
      easy: textQuestions("s8-earth", "easy", [
        { prompt: "What causes the seasons on Earth?", correct: "The tilt of Earth's axis", wrong: ["Earth's distance from the Moon", "Changes in the Sun's size"], hint: "Earth leans as it orbits.", why: "Axial tilt causes seasons." },
        { prompt: "What force keeps the planets in orbit around the Sun?", correct: "Gravity", wrong: ["Magnetism", "Friction"], hint: "It pulls objects toward each other.", why: "Gravity holds planets in orbit." },
      ]),
      medium: textQuestions("s8-earth", "medium", [
        { prompt: "Why does the Moon appear to change shape over a month?", correct: "We see different amounts of the Moon's sunlit side as it orbits Earth", wrong: ["Earth's shadow covers part of the Moon every night", "The Moon changes its actual shape"], hint: "The Moon does not make its own light.", why: "Phases come from viewing angles of the lit side." },
        { prompt: "How long does it take Earth to orbit the Sun once?", correct: "About 365 days", wrong: ["About 24 hours", "About 28 days"], hint: "Think of one year.", why: "One orbit is one year." },
      ]),
      hard: textQuestions("s8-earth", "hard", [
        { prompt: "When does a solar eclipse happen?", correct: "When the Moon passes between the Sun and Earth", wrong: ["When Earth passes between the Sun and the Moon", "When the Sun passes behind Mars"], hint: "Something blocks the Sun.", why: "The Moon blocks sunlight from reaching part of Earth." },
        { prompt: "It is summer in the Northern Hemisphere. What season is it in the Southern Hemisphere?", correct: "Winter", wrong: ["Summer", "Spring"], hint: "The hemispheres tilt in opposite ways toward the Sun.", why: "Opposite tilts mean opposite seasons." },
      ]),
    },
  },
  {
    key: "s8-physical", subject: "SCIENCE", strand: "Physical Science", gradeLevel: "8",
    name: "Forces, Motion and Waves", kidName: "Forces, motion and waves",
    description: "Apply Newton's laws of motion and describe properties of waves",
    orderInStrand: 1, difficultyBand: "hard",
    prerequisites: [ref("SCIENCE", "7", "Atoms, Elements and Chemical Reactions")],
    teach: {
      text: "Newton's first law says an object keeps doing what it is doing unless a force acts on it. His second law says force equals mass times acceleration. His third law says every action has an equal and opposite reaction. Waves carry energy, and their frequency and wavelength describe them.",
      vocabulary: [{ term: "Acceleration", definition: "A change in speed or direction" }, { term: "Frequency", definition: "The number of waves that pass a point each second" }],
      example: { problem: "A 2 kg cart accelerates at 3 m/s squared. What force acts on it?", steps: ["Force = mass x acceleration = 2 x 3."], answer: "6 newtons." },
    },
    questions: {
      easy: textQuestions("s8-physical", "easy", [
        { prompt: "According to Newton's first law, what happens to a moving object if no unbalanced force acts on it?", correct: "It keeps moving at the same speed in the same direction", wrong: ["It stops immediately", "It speeds up"], hint: "Objects resist changes in motion.", why: "Inertia keeps motion unchanged without unbalanced forces." },
        { prompt: "What do waves transfer from one place to another?", correct: "Energy", wrong: ["Mass", "Matter only"], hint: "Think about sound and light.", why: "Waves carry energy." },
      ]),
      medium: textQuestions("s8-physical", "medium", [
        { prompt: "A 2 kg cart accelerates at 3 meters per second squared. What force acts on it?", correct: "6 newtons", wrong: ["5 newtons", "1.5 newtons"], hint: "Force = mass x acceleration.", why: "2 x 3 = 6 newtons." },
        { prompt: "When you push against a wall, the wall pushes back on you. Which law explains this?", correct: "Newton's third law", wrong: ["Newton's first law", "The law of reflection"], hint: "Action and reaction.", why: "Every action has an equal and opposite reaction." },
      ]),
      hard: textQuestions("s8-physical", "hard", [
        { prompt: "Why does a heavier object need more force than a lighter object to reach the same acceleration?", correct: "Force equals mass times acceleration, so greater mass needs greater force", wrong: ["Heavier objects have no mass", "Lighter objects cannot accelerate"], hint: "Use F = m x a.", why: "For the same acceleration, more mass requires more force." },
        { prompt: "If a wave's frequency increases while its speed stays the same, what happens to its wavelength?", correct: "It decreases", wrong: ["It increases", "It stays the same"], hint: "Speed = frequency x wavelength.", why: "Higher frequency means shorter wavelength at constant speed." },
      ]),
    },
  },
];

// ============================================
// CHARACTER (values for every family) AND FAITH (faith modes only)
// ============================================

const characterSkills: MiddleSkill[] = [
  // ---------- Grade 6 ----------
  {
    key: "c6-integrity", subject: "CHARACTER", strand: "Integrity", gradeLevel: "6",
    name: "Integrity Under Pressure", kidName: "Integrity under pressure",
    description: "Do the right thing even when it is hard or no one is watching",
    orderInStrand: 1, difficultyBand: "medium",
    prerequisites: [ref("CHARACTER", "2", "Standing for Truth")],
    teach: {
      text: "Integrity means being honest and doing what is right, even when it is hard or no one is watching. People with integrity keep their word and own their choices.",
      vocabulary: [{ term: "Integrity", definition: "Doing what is right even when no one is watching" }],
      example: { problem: "You find a wallet with money in it. What shows integrity?", steps: ["Think about what is right."], answer: "Trying to return it to its owner." },
    },
    questions: {
      easy: textQuestions("c6-integrity", "easy", [
        { prompt: "You find a wallet with money in it on the playground. What choice shows integrity?", correct: "Try to find the owner and return it", wrong: ["Keep it and tell no one", "Hide it for later"], hint: "Think about what is right for the owner.", why: "Returning it respects the owner." },
        { prompt: "What does integrity mean?", correct: "Doing what is right even when no one is watching", wrong: ["Doing what is easy", "Following the crowd"], hint: "It is about honesty and doing right.", why: "Integrity is consistent right action." },
      ]),
      medium: textQuestions("c6-integrity", "medium", [
        { prompt: "A cashier gives you too much change back. What is the honest choice?", correct: "Tell the cashier and return the extra money", wrong: ["Keep it because it was their mistake", "Spend it quickly"], hint: "The extra money is not yours.", why: "Returning it is honest." },
        { prompt: "You promised a friend you would help them study, but a better invitation comes up. What shows integrity?", correct: "Keep your promise to your friend", wrong: ["Ignore your friend without saying anything", "Blame your friend for asking"], hint: "Integrity includes keeping your word.", why: "Keeping promises shows integrity." },
      ]),
      hard: textQuestions("c6-integrity", "hard", [
        { prompt: "Your group project gets a high grade, but you know a teammate copied part of it. What is the best choice?", correct: "Talk honestly with your teammate and teacher about what happened", wrong: ["Say nothing because the grade is good", "Blame another teammate"], hint: "Integrity means facing the truth.", why: "Honesty addresses the problem." },
        { prompt: "Why can integrity be hard?", correct: "Doing the right thing sometimes costs something or is unpopular", wrong: ["It is always the easiest choice", "It never affects anyone"], hint: "Think about pressure from others.", why: "Right choices can carry a cost." },
      ]),
    },
  },
  {
    key: "c6-respect", subject: "CHARACTER", strand: "Respect", gradeLevel: "6",
    name: "Respecting Differences", kidName: "Respecting differences",
    description: "Treat people with respect even when they think, look or live differently",
    orderInStrand: 1, difficultyBand: "easy",
    prerequisites: [ref("CHARACTER", "2", "Standing Up for Others")],
    teach: {
      text: "Respect means treating others as valuable. People have different backgrounds, abilities and opinions. You can disagree with someone and still treat them with kindness.",
      vocabulary: [{ term: "Respect", definition: "Treating others as valuable and worthy of kindness" }],
      example: { problem: "A classmate has a different opinion. What shows respect?", steps: ["Listen first."], answer: "Listening and responding kindly." },
    },
    questions: {
      easy: textQuestions("c6-respect", "easy", [
        { prompt: "A classmate shares an opinion you disagree with. What shows respect?", correct: "Listen and respond kindly", wrong: ["Laugh at them", "Interrupt loudly"], hint: "You can disagree kindly.", why: "Listening kindly shows respect." },
        { prompt: "What does respect mean?", correct: "Treating others as valuable", wrong: ["Always getting your way", "Ignoring people"], hint: "Respect values others.", why: "Respect treats others as valuable." },
      ]),
      medium: textQuestions("c6-respect", "medium", [
        { prompt: "A new student speaks with an accent and some kids imitate it. What is the respectful response?", correct: "Be friendly to the new student and not join in the mocking", wrong: ["Join in so you fit in", "Ignore the new student"], hint: "Think about how the new student feels.", why: "Kindness and refusing to mock show respect." },
        { prompt: "Which action shows respect for someone's belongings?", correct: "Ask before borrowing and return it in good condition", wrong: ["Take it without asking", "Keep it if you like it"], hint: "Think about permission.", why: "Asking and returning shows respect." },
      ]),
      hard: textQuestions("c6-respect", "hard", [
        { prompt: "During a debate, your teammate gets frustrated and insults the other side. What is a respectful response?", correct: "Calmly refocus on the ideas and speak politely", wrong: ["Join the insults", "Walk away and refuse to talk again"], hint: "Respect focuses on ideas, not insults.", why: "Calm, polite focus keeps the debate respectful." },
        { prompt: "Why is it possible to disagree with someone and still respect them?", correct: "Respect is about how you treat people, not whether you agree", wrong: ["Disagreement always means disrespect", "Respect means agreeing with everyone"], hint: "Separate the person from the opinion.", why: "Respect is shown through treatment." },
      ]),
    },
  },
  {
    key: "f6-wisdom", subject: "CHARACTER", strand: "faith", gradeLevel: "6",
    name: "Trusting God for Wisdom", kidName: "Trusting God for wisdom",
    description: "Learn to trust God and ask Him for wisdom",
    orderInStrand: 2, difficultyBand: "easy", faithOnly: true,
    prerequisites: [ref("CHARACTER", "2", "Serving Others")],
    teach: {
      text: "Proverbs 3:5 says, \"Trust in the LORD with all thine heart; and lean not unto thine own understanding.\" James 1:5 says, \"If any of you lack wisdom, let him ask of God.\" God invites us to trust Him and ask Him for wisdom.",
      vocabulary: [{ term: "Wisdom", definition: "Knowing what is right and good to do" }],
      example: { problem: "According to James 1:5, what can you do if you lack wisdom?", steps: ["Read the verse."], answer: "Ask God." },
    },
    questions: {
      easy: textQuestions("f6-wisdom", "easy", [
        { prompt: "James 1:5 says, 'If any of you lack wisdom, let him ask of...' whom?", correct: "God", wrong: ["A stranger", "No one"], hint: "The verse says to ask of God.", why: "James 1:5 says let him ask of God." },
        { prompt: "Proverbs 3:5 says, 'Trust in the LORD with all thine...'", correct: "heart", wrong: ["money", "plans"], hint: "The verse says all thine heart.", why: "The verse says heart." },
      ]),
      medium: textQuestions("f6-wisdom", "medium", [
        { prompt: "Proverbs 3:5 says, 'lean not unto thine own...'", correct: "understanding", wrong: ["strength", "family"], hint: "The verse says understanding.", why: "The verse says understanding." },
        { prompt: "You have a hard decision to make. Based on James 1:5, what is a wise first step?", correct: "Pray and ask God for wisdom", wrong: ["Decide without thinking", "Copy whatever friends do"], hint: "James says to ask God.", why: "James 1:5 encourages asking God for wisdom." },
      ]),
      hard: textQuestions("f6-wisdom", "hard", [
        { prompt: "Psalm 119:105 says, 'Thy word is a lamp unto my feet, and a light unto my...'", correct: "path", wrong: ["house", "hands"], hint: "The verse ends with path.", why: "The verse says path." },
        { prompt: "How does trusting God with all your heart connect to making choices?", correct: "It means relying on God and His Word instead of only your own understanding", wrong: ["It means never making any choices", "It means ignoring advice from parents"], hint: "Look at Proverbs 3:5.", why: "Proverbs 3:5 contrasts trusting God with leaning on your own understanding." },
      ]),
    },
  },

  // ---------- Grade 7 ----------
  {
    key: "c7-responsibility", subject: "CHARACTER", strand: "Responsibility", gradeLevel: "7",
    name: "Owning Your Responsibilities", kidName: "Owning your responsibilities",
    description: "Follow through on commitments and take ownership of results",
    orderInStrand: 1, difficultyBand: "medium",
    prerequisites: [ref("CHARACTER", "2", "Completing Tasks"), ref("CHARACTER", "2", "Accepting Consequences")],
    teach: {
      text: "Responsibility means doing what you are counted on to do and owning the results, good or bad. Responsible people plan ahead, follow through, and do not make excuses.",
      vocabulary: [{ term: "Responsibility", definition: "Doing what you are counted on to do" }],
      example: { problem: "You forgot an assignment. What shows responsibility?", steps: ["Own it."], answer: "Admitting it and making a plan to finish." },
    },
    questions: {
      easy: textQuestions("c7-responsibility", "easy", [
        { prompt: "You forgot to turn in an assignment. What shows responsibility?", correct: "Admit it and make a plan to finish it", wrong: ["Blame your teacher", "Pretend it never happened"], hint: "Own the result.", why: "Owning it and planning shows responsibility." },
        { prompt: "What does responsibility mean?", correct: "Doing what you are counted on to do", wrong: ["Waiting for others to do your work", "Avoiding hard tasks"], hint: "It is about being counted on.", why: "Responsibility is doing what you are counted on to do." },
      ]),
      medium: textQuestions("c7-responsibility", "medium", [
        { prompt: "You are in charge of bringing supplies for a group project. What is the responsible choice?", correct: "Plan ahead and bring the supplies on time", wrong: ["Hope someone else remembers", "Bring them late and make excuses"], hint: "Others are counting on you.", why: "Planning and following through is responsible." },
        { prompt: "Which habit helps someone be more responsible?", correct: "Keeping a list of tasks and deadlines", wrong: ["Ignoring reminders", "Starting everything at the last minute"], hint: "Planning helps follow through.", why: "Lists help track responsibilities." },
      ]),
      hard: textQuestions("c7-responsibility", "hard", [
        { prompt: "Your team lost a game after you missed an easy shot. A teammate asks what happened. What shows responsibility?", correct: "Acknowledge the miss and focus on improving", wrong: ["Blame the referee", "Say it was someone else's fault"], hint: "Owning results builds trust.", why: "Acknowledging and improving shows responsibility." },
        { prompt: "Why does taking responsibility build trust with others?", correct: "People learn they can count on you to follow through and be honest", wrong: ["It lets you avoid work", "It makes excuses unnecessary to explain"], hint: "Trust grows when people can rely on you.", why: "Reliability builds trust." },
      ]),
    },
  },
  {
    key: "c7-courage", subject: "CHARACTER", strand: "Courage", gradeLevel: "7",
    name: "Courage to Stand for Others", kidName: "Courage to stand up for others",
    description: "Show courage by standing up for others and doing what is right",
    orderInStrand: 1, difficultyBand: "medium",
    prerequisites: [ref("CHARACTER", "2", "Facing Fears"), ref("CHARACTER", "2", "Standing Up for Others")],
    teach: {
      text: "Courage is not the absence of fear. It is doing what is right even when you feel afraid. Standing up for someone who is being treated unfairly takes courage.",
      vocabulary: [{ term: "Courage", definition: "Doing what is right even when it is scary" }],
      example: { problem: "Someone is being teased. What is a courageous choice?", steps: ["Think about helping."], answer: "Speak up kindly or get help from an adult." },
    },
    questions: {
      easy: textQuestions("c7-courage", "easy", [
        { prompt: "You see a student being teased. What is a courageous choice?", correct: "Speak up kindly or get help from an adult", wrong: ["Join in the teasing", "Pretend you did not see it"], hint: "Courage helps others.", why: "Helping takes courage." },
        { prompt: "What is courage?", correct: "Doing what is right even when it is scary", wrong: ["Never feeling afraid", "Doing whatever friends do"], hint: "Courage can include feeling afraid.", why: "Courage is right action despite fear." },
      ]),
      medium: textQuestions("c7-courage", "medium", [
        { prompt: "Your friends want you to share a rumor about someone. What shows courage?", correct: "Refuse to spread the rumor", wrong: ["Share it to fit in", "Add more details"], hint: "Doing right may be unpopular.", why: "Refusing peer pressure takes courage." },
        { prompt: "Which statement about courage is true?", correct: "You can feel afraid and still act courageously", wrong: ["Courage means you never feel fear", "Courage means taking any risk"], hint: "Fear and courage can happen together.", why: "Courage is acting rightly despite fear." },
      ]),
      hard: textQuestions("c7-courage", "hard", [
        { prompt: "You notice a friend being excluded online. Speaking up might make others turn on you. What is a courageous and wise response?", correct: "Reach out to your friend and tell a trusted adult if it continues", wrong: ["Join the exclusion", "Post an angry insult back"], hint: "Courage can be calm and involve help.", why: "Supporting the friend and seeking help is courageous and wise." },
        { prompt: "Why is courage different from recklessness?", correct: "Courage acts for what is right, while recklessness ignores danger without a good reason", wrong: ["They are exactly the same", "Recklessness is always safer"], hint: "Think about purpose and care.", why: "Courage has a good purpose." },
      ]),
    },
  },
  {
    key: "f7-love", subject: "CHARACTER", strand: "faith", gradeLevel: "7",
    name: "Loving Others as Christ Loved", kidName: "Loving others as Christ loved",
    description: "Learn Jesus' command to love one another",
    orderInStrand: 2, difficultyBand: "medium", faithOnly: true,
    prerequisites: [ref("CHARACTER", "6", "Trusting God for Wisdom")],
    teach: {
      text: "John 13:34 says, \"A new commandment I give unto you, That ye love one another; as I have loved you.\" Jesus showed love by serving others, and He calls us to love the same way.",
      vocabulary: [{ term: "Commandment", definition: "An instruction from God" }],
      example: { problem: "In John 13:34, how does Jesus say to love one another?", steps: ["Read the end of the verse."], answer: "As He has loved us." },
    },
    questions: {
      easy: textQuestions("f7-love", "easy", [
        { prompt: "John 13:34 says, 'A new commandment I give unto you, That ye love...'", correct: "one another", wrong: ["only yourselves", "only your friends"], hint: "The verse says one another.", why: "Jesus says love one another." },
        { prompt: "Who spoke the words, 'That ye love one another; as I have loved you'?", correct: "Jesus", wrong: ["Moses", "David"], hint: "John 13 records Jesus speaking to His disciples.", why: "Jesus spoke these words." },
      ]),
      medium: textQuestions("f7-love", "medium", [
        { prompt: "In John 13:34, Jesus says to love one another 'as I have loved you.' What does that mean?", correct: "To love others the way Jesus loved", wrong: ["To love only when it is easy", "To love only people who agree with you"], hint: "Look at the phrase 'as I have loved you.'", why: "Jesus sets His own love as the example." },
        { prompt: "Micah 6:8 says to 'do justly, and to love mercy, and to walk humbly with thy...'", correct: "God", wrong: ["friends", "neighbors"], hint: "The verse ends with God.", why: "The verse says thy God." },
      ]),
      hard: textQuestions("f7-love", "hard", [
        { prompt: "A classmate who often annoys you needs help carrying books. How could you live out John 13:34?", correct: "Offer to help, showing love even when it is not easy", wrong: ["Walk past and laugh", "Help only if others are watching"], hint: "Love one another as Jesus loved.", why: "Helping shows Christlike love." },
        { prompt: "Proverbs 15:1 says, 'A soft answer turneth away wrath.' What does this teach about loving others?", correct: "Gentle words can calm anger and show love", wrong: ["Angry words solve problems best", "It is better never to answer"], hint: "Soft means gentle.", why: "Gentle answers turn away wrath." },
      ]),
    },
  },

  // ---------- Grade 8 ----------
  {
    key: "c8-perseverance", subject: "CHARACTER", strand: "Perseverance", gradeLevel: "8",
    name: "Perseverance Toward Long-Term Goals", kidName: "Perseverance toward big goals",
    description: "Keep working toward long-term goals through setbacks",
    orderInStrand: 1, difficultyBand: "medium",
    prerequisites: [ref("CHARACTER", "2", "Not Giving Up"), ref("CHARACTER", "2", "Learning from Mistakes")],
    teach: {
      text: "Perseverance means continuing even when something is hard or takes a long time. Big goals are reached through steady effort, learning from setbacks, and adjusting plans.",
      vocabulary: [{ term: "Perseverance", definition: "Continuing to work toward a goal despite difficulty" }],
      example: { problem: "You fail a quiz after studying. What shows perseverance?", steps: ["Learn and keep going."], answer: "Review mistakes and keep studying." },
    },
    questions: {
      easy: textQuestions("c8-perseverance", "easy", [
        { prompt: "You fail a quiz even though you studied. What shows perseverance?", correct: "Review your mistakes and keep studying", wrong: ["Give up on the subject", "Decide studying is useless"], hint: "Keep going and learn.", why: "Learning and continuing shows perseverance." },
        { prompt: "What is perseverance?", correct: "Continuing to work toward a goal despite difficulty", wrong: ["Quitting when things get hard", "Doing only easy tasks"], hint: "It means not giving up.", why: "Perseverance is continuing despite difficulty." },
      ]),
      medium: textQuestions("c8-perseverance", "medium", [
        { prompt: "You want to run a 5K in three months. Which plan shows perseverance?", correct: "Train a little most days and track progress", wrong: ["Wait until the week before to start", "Quit after the first hard run"], hint: "Big goals take steady effort.", why: "Steady training builds toward the goal." },
        { prompt: "How can setbacks help someone reach a long-term goal?", correct: "They can show what to change and build resilience", wrong: ["They prove the goal is impossible", "They mean effort is wasted"], hint: "Setbacks can teach.", why: "Setbacks offer lessons." },
      ]),
      hard: textQuestions("c8-perseverance", "hard", [
        { prompt: "After months of practice, you are not chosen for the team you wanted. What is a persevering response?", correct: "Ask for feedback, keep practicing, and set a new goal", wrong: ["Stop practicing completely", "Blame the coaches and quit"], hint: "Perseverance adapts and continues.", why: "Feedback and continued effort show perseverance." },
        { prompt: "Why is breaking a big goal into smaller steps helpful?", correct: "Small steps make progress visible and easier to keep going", wrong: ["It makes the goal less important", "It removes the need for effort"], hint: "Think about motivation.", why: "Visible progress supports perseverance." },
      ]),
    },
  },
  {
    key: "c8-stewardship", subject: "CHARACTER", strand: "Stewardship", gradeLevel: "8",
    name: "Stewardship of Time and Resources", kidName: "Managing time and resources wisely",
    description: "Use time, money and resources wisely and generously",
    orderInStrand: 1, difficultyBand: "medium",
    prerequisites: [ref("CHARACTER", "2", "Taking Care of Belongings")],
    teach: {
      text: "Stewardship means taking good care of what has been entrusted to you, like time, money, belongings and the environment, and using them wisely and generously.",
      vocabulary: [{ term: "Stewardship", definition: "Taking good care of what is entrusted to you" }],
      example: { problem: "You get birthday money. What shows good stewardship?", steps: ["Think about saving and sharing."], answer: "Make a plan to save, spend wisely and share." },
    },
    questions: {
      easy: textQuestions("c8-stewardship", "easy", [
        { prompt: "You receive birthday money. What shows good stewardship?", correct: "Make a plan to save some, spend wisely, and share", wrong: ["Spend it all right away", "Lose track of it"], hint: "Stewardship is wise care.", why: "Planning shows wise care." },
        { prompt: "What is stewardship?", correct: "Taking good care of what is entrusted to you", wrong: ["Owning as much as possible", "Ignoring what you have"], hint: "It is about caring for what you are given.", why: "Stewardship is caring for what is entrusted." },
      ]),
      medium: textQuestions("c8-stewardship", "medium", [
        { prompt: "You have homework, practice and free time after school. What shows good stewardship of time?", correct: "Plan when to do homework and practice before free time", wrong: ["Use all the time for games first", "Skip homework"], hint: "Plan priorities.", why: "Planning uses time wisely." },
        { prompt: "Which action shows stewardship of the environment?", correct: "Recycle and avoid wasting water", wrong: ["Leave lights on all day", "Throw trash on the ground"], hint: "Care for resources.", why: "Recycling and saving water care for resources." },
      ]),
      hard: textQuestions("c8-stewardship", "hard", [
        { prompt: "Your family is saving for a trip, and you want a new game now. What shows wise stewardship?", correct: "Think about priorities and decide whether to save or wait", wrong: ["Buy it without thinking", "Borrow money without a plan"], hint: "Wise choices consider priorities.", why: "Considering priorities is wise stewardship." },
        { prompt: "How can stewardship include generosity?", correct: "Using resources to help others, not only yourself", wrong: ["Keeping everything for yourself", "Giving only to get something back"], hint: "Stewardship cares about others too.", why: "Generosity uses resources to help others." },
      ]),
    },
  },
  {
    key: "f8-work", subject: "CHARACTER", strand: "faith", gradeLevel: "8",
    name: "Working Heartily for the Lord", kidName: "Working heartily for the Lord",
    description: "Learn to work with diligence as service to God, and not grow weary in doing good",
    orderInStrand: 2, difficultyBand: "medium", faithOnly: true,
    prerequisites: [ref("CHARACTER", "7", "Loving Others as Christ Loved")],
    teach: {
      text: "Colossians 3:23 says, \"And whatsoever ye do, do it heartily, as to the Lord, and not unto men.\" Galatians 6:9 says, \"And let us not be weary in well doing.\" God calls us to work with our whole heart and keep doing good.",
      vocabulary: [{ term: "Heartily", definition: "With your whole heart and best effort" }],
      example: { problem: "According to Colossians 3:23, for whom should we do our work?", steps: ["Read the verse."], answer: "As to the Lord." },
    },
    questions: {
      easy: textQuestions("f8-work", "easy", [
        { prompt: "Colossians 3:23 says, 'whatsoever ye do, do it heartily, as to the...'", correct: "Lord", wrong: ["crowd", "teacher"], hint: "The verse says as to the Lord.", why: "The verse says Lord." },
        { prompt: "Galatians 6:9 says, 'let us not be weary in well...'", correct: "doing", wrong: ["resting", "talking"], hint: "The verse says well doing.", why: "The verse says doing." },
      ]),
      medium: textQuestions("f8-work", "medium", [
        { prompt: "What does 'heartily' mean in Colossians 3:23?", correct: "With your whole heart and best effort", wrong: ["Only when you feel like it", "As quickly as possible without care"], hint: "Think of the word heart.", why: "Heartily means with wholehearted effort." },
        { prompt: "You are doing a chore no one will notice. How does Colossians 3:23 apply?", correct: "Do it well, because you are doing it as to the Lord", wrong: ["Do it poorly since no one sees", "Skip it"], hint: "As to the Lord, and not unto men.", why: "The verse calls for wholehearted work for the Lord." },
      ]),
      hard: textQuestions("f8-work", "hard", [
        { prompt: "Galatians 6:9 continues, 'for in due season we shall reap, if we faint not.' What encouragement does this give?", correct: "Keep doing good, because God brings a harvest in His time", wrong: ["Stop working when it is hard", "Good work never matters"], hint: "Reap means harvest.", why: "The verse encourages persistence in doing good." },
        { prompt: "Philippians 4:13 says, 'I can do all things through Christ which strengtheneth me.' How can this verse help with a hard task?", correct: "It reminds you that Christ gives strength to keep going", wrong: ["It means hard tasks disappear", "It means you never need effort"], hint: "Strengtheneth means gives strength.", why: "The verse points to Christ's strength." },
      ]),
    },
  },
];

export const MIDDLE_SCHOOL_SKILLS: MiddleSkill[] = [...mathSkills, ...readingSkills, ...scienceSkills, ...characterSkills];

const BY_NAME = new Map<string, MiddleSkill>();
for (const s of MIDDLE_SCHOOL_SKILLS) BY_NAME.set(s.name, s);

export function middleSchoolSkillByName(name: string | null | undefined): MiddleSkill | undefined {
  return name ? BY_NAME.get(name) : undefined;
}

export function isMiddleSchoolSkillName(name: string | null | undefined): boolean {
  return !!middleSchoolSkillByName(name);
}

export function isFaithOnlySkill(skill: { strand?: string | null; gradeLevel?: string | null }): boolean {
  return skill.strand === "faith" && MIDDLE_GRADES.includes(String(skill.gradeLevel) as MiddleGrade);
}

/** Built-in questions for a grades 6 to 8 skill at a difficulty, rotating by set. */
export function middleSchoolQuestions(skillName: string, difficulty: DifficultyLevel, setIndex = 0): MiddleQuestion[] | null {
  const skill = middleSchoolSkillByName(skillName);
  if (!skill) return null;
  const list = skill.questions[difficulty] ?? skill.questions.medium;
  if (list.length === 0) return null;
  // Rotate so repeat lessons on the same skill do not always start with the same question.
  const shift = ((Math.trunc(setIndex) % list.length) + list.length) % list.length;
  return [...list.slice(shift), ...list.slice(0, shift)];
}

export interface MiddleGoal {
  subject: string;
  grade: string;
  title: string;
  description: string;
  orderInSubject: number;
  /** Skills whose FLUENT or TRANSFER mastery counts toward this goal. */
  skills: SkillRef[];
}

const gradeSkills = (subject: string, grade: string) =>
  MIDDLE_SCHOOL_SKILLS.filter((s) => s.subject === subject && s.gradeLevel === grade && !s.faithOnly).map((s) =>
    ref(s.subject, s.gradeLevel, s.name),
  );

const charGrade2 = ["Serving Others", "Standing for Truth", "Not Giving Up", "Standing Up for Others", "Completing Tasks"].map((n) =>
  ref("CHARACTER", "2", n),
);

export const MIDDLE_YEAR_END_GOALS: MiddleGoal[] = [
  // Grade 4
  { subject: "MATH", grade: "4", title: "Multiply and divide multi-digit numbers", description: "Multiply two-digit by two-digit numbers and divide by one-digit numbers, including remainders", orderInSubject: 1, skills: ["Multiply by One-Digit", "Multiply Two-Digit by Two-Digit", "Divide by One-Digit", "Division with Remainders"].map((n) => ref("MATH", "4", n)) },
  { subject: "MATH", grade: "4", title: "Understand fractions and decimals", description: "Find equivalent fractions, compare fractions, add and subtract fractions with the same denominator, and compare decimals", orderInSubject: 2, skills: ["Equivalent Fractions Advanced", "Compare Fractions", "Add Fractions Same Denominator", "Subtract Fractions Same Denominator", "Multiply Fraction by Whole Number", "Understand Decimals", "Compare Decimals"].map((n) => ref("MATH", "4", n)) },
  { subject: "READING", grade: "4", title: "Find main ideas and themes in grade 4 texts", description: "Summarize main ideas, explain themes, and use Greek and Latin roots to understand new words", orderInSubject: 1, skills: ["Main Idea Summary", "Theme Development", "Greek Roots", "Latin Roots", "Integrate Information"].map((n) => ref("READING", "4", n)) },
  { subject: "CHARACTER", grade: "4", title: "Practice responsibility and perseverance", description: "Finish tasks, take care of belongings, and keep going when work is hard", orderInSubject: 1, skills: charGrade2 },
  // Grade 5
  { subject: "MATH", grade: "5", title: "Add, subtract, multiply and divide fractions and decimals", description: "Compute with fractions that have unlike denominators and with decimals to thousandths", orderInSubject: 1, skills: ["Add Fractions Unlike Denominators", "Subtract Fractions Unlike Denominators", "Multiply Fractions", "Divide Fractions", "Add Decimals", "Subtract Decimals", "Multiply Decimals", "Divide Decimals"].map((n) => ref("MATH", "5", n)) },
  { subject: "MATH", grade: "5", title: "Use volume and coordinate graphs", description: "Find the volume of rectangular prisms and plot points on the coordinate plane", orderInSubject: 2, skills: ["Understand Volume", "Calculate Volume", "Coordinate Graphing", "Analyze Coordinate Graphs"].map((n) => ref("MATH", "5", n)) },
  { subject: "READING", grade: "5", title: "Evaluate arguments and compare texts", description: "Evaluate an author's arguments, compare accounts, and draw on evidence from several sources", orderInSubject: 1, skills: ["Author Purpose", "Evaluate Arguments", "Compare Accounts", "Multiple Sources", "Draw on Evidence"].map((n) => ref("READING", "5", n)) },
  { subject: "CHARACTER", grade: "5", title: "Stand for truth and serve others", description: "Tell the truth, stand up for others, and serve family and community", orderInSubject: 1, skills: charGrade2 },
  // Grades 6 to 8
  ...(["6", "7", "8"] as MiddleGrade[]).flatMap((g): MiddleGoal[] => {
    const titles: Record<MiddleGrade, Record<string, [string, string]>> = {
      "6": {
        MATH: ["Use ratios, rates and expressions", "Understand ratios and unit rates, work with integers, evaluate expressions, and find area and statistics"],
        READING: ["Read and write with evidence", "Find central ideas, use word roots, interpret figurative language, and support claims with evidence"],
        SCIENCE: ["Explore cells, weather and matter", "Understand cells and body systems, weather and the water cycle, and matter, energy and forces"],
        CHARACTER: ["Show integrity and respect", "Do what is right under pressure and treat others with respect"],
      },
      "7": {
        MATH: ["Solve proportions, equations and probability", "Work with proportions and percents, rational numbers, two-step equations, circles and probability"],
        READING: ["Analyze how texts develop ideas", "Analyze developing ideas, use context and roots, evaluate arguments, and write arguments with reasons"],
        SCIENCE: ["Understand ecosystems, Earth and reactions", "Trace energy in ecosystems, explain plate tectonics, and describe atoms and chemical reactions"],
        CHARACTER: ["Take responsibility and show courage", "Own responsibilities and stand up for others with courage"],
      },
      "8": {
        MATH: ["Work with linear equations and the Pythagorean theorem", "Find slope, use exponents and roots, solve linear equations, and apply the Pythagorean theorem"],
        READING: ["Compare accounts and evaluate reasoning", "Compare conflicting accounts, interpret irony, spot weak reasoning, and cite sources in research"],
        SCIENCE: ["Explore heredity, space and motion", "Explain heredity and natural selection, Earth and the solar system, and Newton's laws and waves"],
        CHARACTER: ["Persevere and steward resources", "Keep working toward long-term goals and manage time and resources wisely"],
      },
    };
    return ["MATH", "READING", "SCIENCE", "CHARACTER"].map((subject, i) => ({
      subject,
      grade: g,
      title: titles[g][subject][0],
      description: titles[g][subject][1],
      orderInSubject: i + 1,
      skills: gradeSkills(subject, g),
    }));
  }),
];
