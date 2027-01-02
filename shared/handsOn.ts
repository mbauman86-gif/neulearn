import { COUNTABLE_OBJECTS } from "./countables";
import { nounForCount as pluralWord, withArticle } from "./grammar";

/**
 * Hands-on lesson questions: drag apples into a basket, sort pictures into groups, and
 * drag the picture that matches a spoken word. Stored inside a lesson's assessment as a
 * normal question with an "activity" field, so scoring, retries and parent evidence use
 * the same records as every other question.
 *
 * The child's answer is a short code, and the server decides right or wrong from the
 * activity stored on the lesson, never from what the browser says.
 *   basket: the number of items put in, for example "3"
 *   sort:   "itemId:groupId,itemId:groupId" (items left unsorted are missing)
 *   match:  the id of the picture put in the listening basket
 */

export type HandsOnKind = "basket" | "sort" | "match" | "tens" | "sound" | "pattern";

export interface HandsOnItem {
  id: string;
  /** Picture name from the island picture set, or a drawn shape or color. */
  picture: string;
  /** Spoken name, for example "apple" or "red circle". */
  label: string;
  /** Sort only: the group this item belongs in. */
  group?: string;
  /** Drawn items: a color token and a shape. */
  color?: string;
  shape?: "circle" | "square" | "triangle" | "star";
}

export interface HandsOnGroup {
  id: string;
  /** What the basket shows: a color patch, a shape, or a big letter. */
  show: { kind: "color"; color: string } | { kind: "shape"; shape: string } | { kind: "letter"; letter: string } | { kind: "picture"; picture: string };
  /** Spoken when the basket's speaker is tapped, for example "Things that start with sss". */
  label: string;
}

export type HandsOnActivity =
  | { kind: "basket"; object: string; target: number; available: number; parts?: number[] }
  | { kind: "sort"; items: HandsOnItem[]; groups: HandsOnGroup[] }
  | { kind: "match"; word: string; items: HandsOnItem[]; answerId: string }
  // NL-17: build a number with tens sticks and ones cubes. Answer code "tens,ones".
  | { kind: "tens"; target: number; tensAvailable: number; onesAvailable: number }
  // NL-17: tap or drag the picture that starts with the spoken sound.
  | { kind: "sound"; letter: string; sound: string; items: HandsOnItem[]; answerId: string }
  // NL-17: a repeating picture pattern with one missing; pick the picture that comes next.
  | { kind: "pattern"; sequence: string[]; items: HandsOnItem[]; answerId: string };

export interface HandsOnQuestionLike {
  questionId: string;
  prompt: string;
  correctAnswer: string | number;
  activity?: HandsOnActivity;
}

export const isHandsOn = (q: { activity?: unknown }): boolean => !!q.activity;

/** The answer code that is right for this activity. */
export function handsOnCorrectAnswer(a: HandsOnActivity): string {
  if (a.kind === "basket") return String(a.target);
  if (a.kind === "tens") return `${Math.floor(a.target / 10)},${a.target % 10}`;
  if (a.kind === "sound" || a.kind === "pattern") return a.answerId;
  if (a.kind === "match") return a.answerId;
  return a.items
    .map((it) => `${it.id}:${it.group ?? ""}`)
    .sort()
    .join(",");
}

function parseSort(code: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const part of code.split(",")) {
    const [item, group] = part.split(":");
    if (item && group) map.set(item.trim(), group.trim());
  }
  return map;
}

export function handsOnAnswerMatches(a: HandsOnActivity, childAnswer: string): boolean {
  const given = String(childAnswer ?? "").trim();
  if (a.kind === "tens") {
    // Any grouping with the right total is right, for example 14 as 1 ten and 4 ones.
    const m = given.match(/^(\d{1,2}),(\d{1,2})$/);
    if (!m) return false;
    return Number(m[1]) * 10 + Number(m[2]) === a.target;
  }
  if (a.kind === "sound" || a.kind === "pattern") return given === a.answerId;
  if (a.kind === "basket") {
    const n = Number(given);
    return Number.isInteger(n) && n === a.target;
  }
  if (a.kind === "match") return given === a.answerId;
  const placed = parseSort(given);
  return a.items.every((it) => placed.get(it.id) === it.group) && placed.size === a.items.length;
}

/** A parent's plain description of a hands-on answer code. */
export function describeHandsOnAnswer(a: HandsOnActivity, code: string): string {
  const given = String(code ?? "").trim();
  if (a.kind === "tens") {
    const m = given.match(/^(\d{1,2}),(\d{1,2})$/);
    if (!m) return given || "nothing";
    const t = Number(m[1]);
    const o = Number(m[2]);
    return `${t} ${t === 1 ? "ten" : "tens"} and ${o} ${o === 1 ? "one" : "ones"} (${t * 10 + o})`;
  }
  if (a.kind === "sound" || a.kind === "pattern") {
    const item = a.items.find((it) => it.id === given);
    return item ? `the ${item.label} picture` : given;
  }
  if (a.kind === "basket") {
    const n = Number(given);
    if (!Number.isInteger(n)) return given;
    return `${n} ${pluralWord(a.object, n)} in the basket`;
  }
  if (a.kind === "match") {
    const item = a.items.find((it) => it.id === given);
    return item ? `the ${item.label} picture` : given;
  }
  const placed = parseSort(given);
  if (placed.size === 0) return given;
  return a.items
    .map((it) => {
      const g = a.groups.find((x) => x.id === placed.get(it.id));
      return `${it.label} in ${g ? g.label : "no basket"}`;
    })
    .join(", ");
}

export const HANDS_ON_BASKET_OBJECTS: readonly string[] = COUNTABLE_OBJECTS;
const OBJECTS = HANDS_ON_BASKET_OBJECTS;

export function basketQuestion(id: string, target: number, object: string, parts?: number[]): HandsOnQuestionLike & { type: "choice"; hint: string; activity: HandsOnActivity } {
  const prompt = parts
    ? `Put ${parts[0]} ${pluralWord(object, parts[0])} in the basket, then ${parts[1]} more.`
    : `Put ${target} ${pluralWord(object, target)} in the basket.`;
  const activity: HandsOnActivity = { kind: "basket", object, target, available: Math.min(10, Math.max(target + 3, 5)), ...(parts ? { parts } : {}) };
  return {
    questionId: id,
    prompt,
    type: "choice",
    correctAnswer: String(target),
    hint: parts
      ? `Count as you drop them in: ${parts[0]}, then ${parts[1]} more.`
      : `Count out loud as you drop each ${object} in the basket.`,
    activity,
  };
}

type Q = HandsOnQuestionLike & { type: "choice"; hint: string; activity: HandsOnActivity };

const SORTS: Q[] = [
  {
    questionId: "hands-sort-color",
    prompt: "Put the red ones in the red basket and the blue ones in the blue basket.",
    type: "choice",
    correctAnswer: "",
    hint: "Look at the color of each one, then find the basket with the same color.",
    activity: {
      kind: "sort",
      items: [
        { id: "a", picture: "shape", label: "red circle", color: "red", shape: "circle", group: "red" },
        { id: "b", picture: "shape", label: "blue square", color: "blue", shape: "square", group: "blue" },
        { id: "c", picture: "shape", label: "red star", color: "red", shape: "star", group: "red" },
        { id: "d", picture: "shape", label: "blue circle", color: "blue", shape: "circle", group: "blue" },
      ],
      groups: [
        { id: "red", show: { kind: "color", color: "red" }, label: "the red basket" },
        { id: "blue", show: { kind: "color", color: "blue" }, label: "the blue basket" },
      ],
    },
  },
  {
    questionId: "hands-sort-shape",
    prompt: "Put the circles in the circle basket and the squares in the square basket.",
    type: "choice",
    correctAnswer: "",
    hint: "A circle is round. A square has four sides.",
    activity: {
      kind: "sort",
      items: [
        { id: "a", picture: "shape", label: "yellow circle", color: "yellow", shape: "circle", group: "circle" },
        { id: "b", picture: "shape", label: "green square", color: "green", shape: "square", group: "square" },
        { id: "c", picture: "shape", label: "purple circle", color: "purple", shape: "circle", group: "circle" },
        { id: "d", picture: "shape", label: "orange square", color: "orange", shape: "square", group: "square" },
      ],
      groups: [
        { id: "circle", show: { kind: "shape", shape: "circle" }, label: "the circle basket" },
        { id: "square", show: { kind: "shape", shape: "square" }, label: "the square basket" },
      ],
    },
  },
  {
    questionId: "hands-sort-color-2",
    prompt: "Put the green ones in the green basket and the yellow ones in the yellow basket.",
    type: "choice",
    correctAnswer: "",
    hint: "Look at the color of each one, then find the basket with the same color.",
    activity: {
      kind: "sort",
      items: [
        { id: "a", picture: "shape", label: "green triangle", color: "green", shape: "triangle", group: "green" },
        { id: "b", picture: "shape", label: "yellow circle", color: "yellow", shape: "circle", group: "yellow" },
        { id: "c", picture: "shape", label: "green square", color: "green", shape: "square", group: "green" },
        { id: "d", picture: "shape", label: "yellow star", color: "yellow", shape: "star", group: "yellow" },
      ],
      groups: [
        { id: "green", show: { kind: "color", color: "green" }, label: "the green basket" },
        { id: "yellow", show: { kind: "color", color: "yellow" }, label: "the yellow basket" },
      ],
    },
  },
];

const SOUND_SORTS: Q[] = [
  {
    questionId: "hands-sort-sound",
    prompt: "Put the pictures that start with sss in the S basket, and the ones that start with mmm in the M basket.",
    type: "choice",
    correctAnswer: "",
    hint: "Say the picture's name slowly. Listen to the very first sound.",
    activity: {
      kind: "sort",
      items: [
        { id: "a", picture: "sun", label: "sun", group: "s" },
        { id: "b", picture: "map", label: "map", group: "m" },
        { id: "c", picture: "star", label: "star", group: "s" },
        { id: "d", picture: "mop", label: "mop", group: "m" },
      ],
      groups: [
        { id: "s", show: { kind: "letter", letter: "S" }, label: "the S basket, for sss" },
        { id: "m", show: { kind: "letter", letter: "M" }, label: "the M basket, for mmm" },
      ],
    },
  },
  {
    questionId: "hands-sort-sound-2",
    prompt: "Put the pictures that start with buh in the B basket, and the ones that start with fff in the F basket.",
    type: "choice",
    correctAnswer: "",
    hint: "Say the picture's name slowly. Listen to the very first sound.",
    activity: {
      kind: "sort",
      items: [
        { id: "a", picture: "ball", label: "ball", group: "b" },
        { id: "b", picture: "fish", label: "fish", group: "f" },
        { id: "c", picture: "bus", label: "bus", group: "b" },
        { id: "d", picture: "flower", label: "flower", group: "f" },
      ],
      groups: [
        { id: "b", show: { kind: "letter", letter: "B" }, label: "the B basket, for buh" },
        { id: "f", show: { kind: "letter", letter: "F" }, label: "the F basket, for fff" },
      ],
    },
  },
];

function match(id: string, word: string, pictures: string[]): Q {
  const items = pictures.map((p, i) => ({ id: `p${i + 1}`, picture: p, label: p }));
  const answerId = items.find((it) => it.picture === word)!.id;
  return {
    questionId: id,
    prompt: `Listen: ${word}. Drag the ${word} picture into the listening basket.`,
    type: "choice",
    correctAnswer: answerId,
    hint: `Listen again: ${word}. Which picture is ${withArticle(word)}?`,
    activity: { kind: "match", word, items, answerId },
  };
}

const MATCHES: Q[] = [
  match("hands-match-1", "cat", ["dog", "cat", "sun"]),
  match("hands-match-2", "fish", ["fish", "hat", "ball"]),
  match("hands-match-3", "duck", ["cup", "tree", "duck"]),
  match("hands-match-4", "apple", ["apple", "star", "bed"]),
];

const withAnswer = (q: Q): Q => ({ ...q, correctAnswer: handsOnCorrectAnswer(q.activity) });

/**
 * Hands-on questions for a lesson. Picks by subject and rotates by set so repeat lessons
 * are not the same. Returns up to "count" questions with ids unique within the lesson.
 */
export function handsOnQuestionsFor(subject: string, setIndex: number, count: number): Q[] {
  const n = Math.max(0, Math.trunc(setIndex) || 0);
  let pool: Q[];
  if (subject === "MATH") {
    const targets = [3, 4, 2, 5, 6];
    const t1 = targets[n % targets.length];
    const a = 1 + (n % 3);
    const b = 1 + ((n + 1) % 3);
    pool = [
      basketQuestion("hands-basket-count", t1, OBJECTS[n % OBJECTS.length]),
      basketQuestion("hands-basket-add", a + b, OBJECTS[(n + 2) % OBJECTS.length], [a, b]),
      SORTS[n % SORTS.length],
    ];
  } else if (subject === "READING") {
    pool = [MATCHES[n % MATCHES.length], SOUND_SORTS[n % SOUND_SORTS.length], MATCHES[(n + 1) % MATCHES.length]];
  } else {
    pool = [SORTS[(n + 1) % SORTS.length], SORTS[(n + 2) % SORTS.length]];
  }
  return pool.slice(0, Math.max(0, count)).map((q, i) => ({ ...withAnswer(q), questionId: `${q.questionId}-${i + 1}` }));
}


// ---------------------------------------------------------------- NL-17 new activity types

type HQ = HandsOnQuestionLike & { type: "choice"; hint: string; activity: HandsOnActivity };

export function tensPrompt(target: number): string {
  return `Make ${target}. Drag tens sticks and ones cubes onto the mats.`;
}

function tensQuestion(id: string, target: number): HQ {
  const activity: HandsOnActivity = {
    kind: "tens",
    target,
    tensAvailable: Math.min(4, Math.floor(target / 10) + 1),
    onesAvailable: 9,
  };
  return {
    questionId: id,
    prompt: tensPrompt(target),
    type: "choice",
    correctAnswer: handsOnCorrectAnswer(activity),
    hint: `A tens stick is 10. Count the tens first, then the ones, to make ${target}.`,
    activity,
  };
}

const TENS_TARGETS = [12, 23, 14, 31, 25, 16, 32, 21, 13, 24, 35, 11];

const SOUND_SETS: Array<{ letter: string; sound: string; answer: string; others: string[] }> = [
  { letter: "S", sound: "sss", answer: "sun", others: ["ball", "map"] },
  { letter: "B", sound: "buh", answer: "ball", others: ["fish", "hat"] },
  { letter: "M", sound: "mmm", answer: "map", others: ["sun", "duck"] },
  { letter: "F", sound: "fff", answer: "fish", others: ["cat", "bed"] },
  { letter: "D", sound: "duh", answer: "duck", others: ["star", "cup"] },
  { letter: "H", sound: "huh", answer: "hat", others: ["mop", "bus"] },
  { letter: "C", sound: "kuh", answer: "cup", others: ["dog", "tree"] },
  { letter: "T", sound: "tuh", answer: "tree", others: ["pig", "ball"] },
  { letter: "P", sound: "puh", answer: "pig", others: ["sun", "flower"] },
  { letter: "S", sound: "sss", answer: "star", others: ["bed", "apple"] },
  { letter: "F", sound: "fff", answer: "flower", others: ["map", "cat"] },
  { letter: "B", sound: "buh", answer: "bus", others: ["hat", "duck"] },
];

export function soundPrompt(letter: string, sound: string): string {
  return `Listen: ${sound}. Tap the picture that starts with ${sound}, the sound of ${letter}.`;
}

function soundQuestion(id: string, n: number): HQ {
  const set = SOUND_SETS[n % SOUND_SETS.length];
  const pics = [set.answer, ...set.others];
  const shift = n % pics.length;
  const ordered = [...pics.slice(shift), ...pics.slice(0, shift)];
  const items = ordered.map((p, i) => ({ id: `s${i + 1}`, picture: p, label: p }));
  const answerId = items.find((it) => it.picture === set.answer)!.id;
  return {
    questionId: id,
    prompt: soundPrompt(set.letter, set.sound),
    type: "choice",
    correctAnswer: answerId,
    hint: `Say each picture's name slowly. Which one starts with ${set.sound}?`,
    activity: { kind: "sound", letter: set.letter, sound: set.sound, items, answerId },
  };
}

const PATTERNS: Array<{ sequence: string[]; choices: string[]; answer: string }> = [
  { sequence: ["apple", "star", "apple", "star", "apple"], choices: ["star", "apple", "duck"], answer: "star" },
  { sequence: ["sun", "sun", "bed"], choices: ["sun", "bed", "star"], answer: "sun" },
  { sequence: ["fish", "duck", "fish", "duck"], choices: ["duck", "fish", "ball"], answer: "fish" },
  { sequence: ["heart", "flower", "heart", "flower", "heart"], choices: ["heart", "flower", "star"], answer: "flower" },
  { sequence: ["ball", "ball", "cat", "ball", "ball"], choices: ["ball", "cat", "sun"], answer: "cat" },
  { sequence: ["tree", "rock", "tree", "rock"], choices: ["rock", "tree", "seed"], answer: "tree" },
  { sequence: ["bus", "bus", "hat", "bus", "bus"], choices: ["hat", "bus", "cup"], answer: "hat" },
  { sequence: ["dog", "cat", "dog", "cat", "dog"], choices: ["dog", "cat", "pig"], answer: "cat" },
  { sequence: ["star", "star", "heart"], choices: ["heart", "star", "sun"], answer: "star" },
];

export const PATTERN_PROMPT = "Look at the pattern. What comes next? Drag it into the empty spot.";

function patternQuestion(id: string, n: number): HQ {
  const p = PATTERNS[n % PATTERNS.length];
  const shift = n % p.choices.length;
  const ordered = [...p.choices.slice(shift), ...p.choices.slice(0, shift)];
  const items = ordered.map((c, i) => ({ id: `c${i + 1}`, picture: c, label: c }));
  const answerId = items.find((it) => it.picture === p.answer)!.id;
  const said = p.sequence.join(", ");
  return {
    questionId: id,
    prompt: PATTERN_PROMPT,
    type: "choice",
    correctAnswer: answerId,
    hint: `The pattern goes ${said}. What comes next to keep it going?`,
    activity: { kind: "pattern", sequence: p.sequence, items, answerId },
  };
}

/**
 * NL-17: new hands-on types mixed into lessons, rotating by set so repeats stay fresh.
 * Math: build-a-number with tens and ones, and a pattern finisher.
 * Reading: sound match (tap the picture that starts with the sound), and a pattern finisher.
 * Other subjects: a pattern finisher.
 */
export function newHandsOnQuestionsFor(subject: string, setIndex: number, count: number): HQ[] {
  const n = Math.max(0, Math.trunc(setIndex) || 0);
  let pool: HQ[];
  if (subject === "MATH") pool = [tensQuestion("hands-tens", TENS_TARGETS[n % TENS_TARGETS.length]), patternQuestion("hands-pattern", n)];
  else if (subject === "READING") pool = [soundQuestion("hands-sound", n), patternQuestion("hands-pattern", n + 1)];
  else pool = [patternQuestion("hands-pattern", n + 2)];
  return pool.slice(0, Math.max(0, count)).map((q, i) => ({ ...q, questionId: `${q.questionId}-${i + 1}` }));
}

export const MATCH_DISPLAY_PROMPT = "Listen and find it";

/** The spoken prompt for a hands-on activity, including lessons saved before the grammar fix. */
export function handsOnSpokenPrompt(a: HandsOnActivity, fallback: string): string {
  if (a.kind === "basket") return basketQuestion("", a.target, a.object, a.parts).prompt;
  if (a.kind === "match") return `Listen: ${a.word}. Drag the ${a.word} picture into the listening basket.`;
  if (a.kind === "tens") return tensPrompt(a.target);
  if (a.kind === "sound") return soundPrompt(a.letter, a.sound);
  if (a.kind === "pattern") return PATTERN_PROMPT;
  return fallback;
}

export function handsOnDisplayPrompt(a: HandsOnActivity, fallback: string): string {
  if (a.kind === "match") return MATCH_DISPLAY_PROMPT;
  if (a.kind === "sound") return `Listen: ${a.sound}`;
  return handsOnSpokenPrompt(a, fallback);
}

export function handsOnHint(a: HandsOnActivity, fallback?: string): string | undefined {
  if (a.kind === "match") return `Listen again: ${a.word}. Which picture is ${withArticle(a.word)}?`;
  if (a.kind === "sound") return `Listen again: ${a.sound}. Which picture starts with ${a.sound}?`;
  return fallback;
}

/** Repair saved hands-on wording when a lesson is read, without changing answers or progress. */
export function withHandsOnWording<T extends { prompt: string; hint?: string; activity?: HandsOnActivity }>(q: T): T {
  const a = q.activity;
  if (!a) return q;
  const prompt = handsOnSpokenPrompt(a, q.prompt);
  const hint = handsOnHint(a, q.hint);
  return { ...q, prompt, ...(q.hint !== undefined && hint !== undefined ? { hint } : {}) };
}

/** Every distinct item name used by the built-in hands-on activities. */
export function handsOnItemNames(): string[] {
  const names = new Set<string>(HANDS_ON_BASKET_OBJECTS);
  for (const q of [...SORTS, ...SOUND_SORTS, ...MATCHES]) {
    if (q.activity.kind !== "basket" && q.activity.kind !== "tens") for (const it of q.activity.items) names.add(it.label);
  }
  return Array.from(names);
}
