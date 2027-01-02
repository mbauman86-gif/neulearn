/**
 * difficultyQuestions: deterministic, tappable assessment questions that genuinely
 * differ by difficulty for the same skill (visible adapting / difficultyNudge,
 * v1-plan.md).
 *
 * Kept in its own module (no storage / db imports) so it can be called from pure
 * contexts: the lesson fallback (adaptiveEngine), the honesty guard
 * (adaptationEngine.isChangeObservable), the difficulty-evidence script, and tests,
 * without pulling in a database connection.
 *
 * difficultyUsed must actually change the questions, not just a label:
 *   - MATH: number range grows (0-5 -> 0-10 -> 0-20) and distractors get closer
 *     (far-off wrong answers at easy, +/-1 near misses at hard).
 *   - READING: word complexity tiers up (single letter sound -> CVC rhyme ->
 *     opposite / meaning of a longer word).
 *   - CHARACTER: the number of options grows (2 -> 3 -> 4) so the choice is a
 *     bigger lift at higher difficulty.
 *   - SCIENCE: more options, moving from naming things to why things happen.
 * Everything stays tappable (choice), so pre-readers never face a keyboard, and
 * every option is narrated by AssessmentQuestion.
 *
 * Deterministic (no randomness): the same subject, difficulty and set always
 * yields the same items, which keeps the evidence, the diff test, and the honesty
 * guard reproducible.
 */
import type { DifficultyLevel, LessonTemplate } from "@shared/schema";
import type { Countables } from "@shared/countables";

export interface DifficultyCheckQuestion {
  questionId: string;
  prompt: string;
  type: "number" | "text" | "choice" | "yes_no";
  options?: string[];
  correctAnswer: string | number;
  hint?: string;
  countables?: Countables;
}

export interface DifficultyCheck {
  questions: DifficultyCheckQuestion[];
}

type BankQuestion = NonNullable<LessonTemplate["assessmentBank"]>["formative"][number];

// Shift a difficulty level one step by the adaptation nudge (-1 easier, +1 harder),
// clamped to the easy..hard range. Shared so the lesson builder and the honesty
// guard agree on exactly what a nudge resolves to.
export function applyDifficultyNudge(difficulty: DifficultyLevel, nudge: number): DifficultyLevel {
  const scale: DifficultyLevel[] = ["easy", "medium", "hard"];
  let idx = scale.indexOf(difficulty);
  if (idx < 0) idx = 1;
  idx = Math.max(0, Math.min(scale.length - 1, idx + (nudge || 0)));
  return scale[idx];
}

// Fresh sets so a child who keeps going does not meet the same two questions again.
// Set 0 is the original set. A child's finished lessons in the subject pick the set.
export const FALLBACK_SETS = 4;

function choice(
  questionId: string,
  prompt: string,
  options: string[],
  correctAnswer: string,
  hint: string,
): DifficultyCheckQuestion {
  return { questionId, prompt, type: "choice", options, correctAnswer, hint };
}

// "What is a + b?" with its objects to count.
function sum(
  questionId: string,
  a: number,
  b: number,
  options: string[],
  hint: string,
  object: string,
): DifficultyCheckQuestion {
  return {
    ...choice(questionId, `What is ${a} + ${b}?`, options, String(a + b), hint),
    countables: { object, groups: [a, b] },
  };
}

type QuestionSets = Record<DifficultyLevel, DifficultyCheckQuestion[][]>;

const MATH_SETS: QuestionSets = {
  // Numbers 0-5, distractors far from the answer.
  easy: [
    [
      sum("m-easy-1", 2, 1, ["3", "7", "9"], "Hold up 2 fingers, then 1 more, and count them all.", "apple"),
      sum("m-easy-2", 3, 2, ["5", "8", "10"], "Start at 3 and count up 2 more: 4, 5.", "star"),
    ],
    [
      sum("m-easy-3", 1, 1, ["6", "2", "9"], "Hold up 1 finger, then 1 more. Count them: 1, 2.", "duck"),
      sum("m-easy-4", 2, 2, ["8", "10", "4"], "Start at 2 and count up 2 more: 3, 4.", "ball"),
    ],
    [
      sum("m-easy-5", 1, 3, ["9", "4", "7"], "Start at 3 and count up 1 more: 4.", "flower"),
      sum("m-easy-6", 1, 2, ["8", "6", "3"], "Start at 2 and count up 1 more: 3.", "fish"),
    ],
    [
      sum("m-easy-7", 4, 1, ["9", "2", "5"], "Start at 4 and count up 1 more: 5.", "apple"),
      sum("m-easy-8", 3, 1, ["4", "8", "10"], "Start at 3 and count up 1 more: 4.", "duck"),
    ],
  ],
  // Numbers 0-10, moderately spaced distractors.
  medium: [
    [
      sum("m-med-1", 6, 3, ["9", "7", "10"], "Start at 6 and count up 3: 7, 8, 9.", "apple"),
      sum("m-med-2", 4, 5, ["9", "8", "11"], "4 and 5 is the same as 5 and 4. Count up from 5: 6, 7, 8, 9.", "star"),
    ],
    [
      sum("m-med-3", 5, 2, ["5", "7", "9"], "Start at 5 and count up 2: 6, 7.", "duck"),
      sum("m-med-4", 4, 4, ["6", "10", "8"], "Start at 4 and count up 4: 5, 6, 7, 8.", "ball"),
    ],
    [
      sum("m-med-5", 7, 3, ["8", "10", "12"], "Start at 7 and count up 3: 8, 9, 10.", "flower"),
      sum("m-med-6", 2, 4, ["6", "8", "4"], "Start at 4 and count up 2: 5, 6.", "fish"),
    ],
    [
      sum("m-med-7", 5, 5, ["8", "7", "10"], "Hold up 5 fingers on each hand and count them all.", "apple"),
      sum("m-med-8", 6, 2, ["10", "8", "6"], "Start at 6 and count up 2: 7, 8.", "duck"),
    ],
  ],
  // Numbers up to 20, near-miss distractors (answer +/- 1).
  hard: [
    [
      sum("m-hard-1", 12, 7, ["19", "18", "20"], "12 and 8 would be 20, so 12 and 7 is one less.", "apple"),
      sum("m-hard-2", 8, 9, ["17", "16", "18"], "8 + 8 is 16, and one more makes 17.", "star"),
    ],
    [
      sum("m-hard-3", 9, 6, ["14", "15", "16"], "10 and 6 is 16, so 9 and 6 is one less.", "duck"),
      sum("m-hard-4", 11, 5, ["15", "17", "16"], "10 and 5 is 15, and one more makes 16.", "ball"),
    ],
    [
      sum("m-hard-5", 7, 7, ["13", "14", "15"], "7 and 3 makes 10, then 4 more makes 14.", "flower"),
      sum("m-hard-6", 13, 5, ["18", "17", "19"], "Start at 13 and count up 5: 14, 15, 16, 17, 18.", "fish"),
    ],
    [
      sum("m-hard-7", 8, 5, ["12", "14", "13"], "8 and 2 makes 10, then 3 more makes 13.", "apple"),
      sum("m-hard-8", 9, 9, ["17", "18", "19"], "10 and 9 is 19, so 9 and 9 is one less.", "duck"),
    ],
  ],
};

const READING_SETS: QuestionSets = {
  // Single letters and sounds.
  easy: [
    [
      choice("r-easy-1", "Which letter makes the sss sound?", ["S", "B", "M"], "S", "Say 'snake'. The first sound is what S says."),
      choice("r-easy-2", "Which letter makes the mmm sound?", ["M", "T", "P"], "M", "Say 'mmmoon'. The first sound is what M says."),
    ],
    [
      choice("r-easy-3", "Which letter does 'ball' start with?", ["S", "B", "F"], "B", "Say 'ball' slowly. Your lips pop for the first sound. That is B."),
      choice("r-easy-4", "Which letter does 'top' start with?", ["M", "L", "T"], "T", "Say 'top' slowly. Your tongue taps for the first sound. That is T."),
    ],
    [
      choice("r-easy-5", "Which letter makes the fff sound?", ["D", "F", "N"], "F", "Say 'fish'. The first sound is what F says."),
      choice("r-easy-6", "Which letter does 'dog' start with?", ["D", "S", "R"], "D", "Say 'dog' slowly. The first sound is what D says."),
    ],
    [
      choice("r-easy-7", "Which letter makes the zzz sound?", ["P", "H", "Z"], "Z", "Say 'zoo'. The first sound is what Z says."),
      choice("r-easy-8", "Which letter does 'pig' start with?", ["G", "P", "S"], "P", "Say 'pig' slowly. Your lips pop for the first sound. That is P."),
    ],
  ],
  // CVC blending and rhymes.
  medium: [
    [
      choice("r-med-1", "Which word rhymes with 'cat'?", ["hat", "dog", "sun"], "hat", "Cat and hat both end with the -at sound."),
      choice("r-med-2", "Which word rhymes with 'pig'?", ["dig", "cup", "bed"], "dig", "Pig and dig both end with the -ig sound."),
    ],
    [
      choice("r-med-3", "Which word rhymes with 'sun'?", ["map", "run", "leg"], "run", "Sun and run both end with the -un sound."),
      choice("r-med-4", "Which word rhymes with 'hop'?", ["bed", "fish", "mop"], "mop", "Hop and mop both end with the -op sound."),
    ],
    [
      choice("r-med-5", "Which word rhymes with 'red'?", ["cup", "bed", "pig"], "bed", "Red and bed both end with the -ed sound."),
      choice("r-med-6", "Which word rhymes with 'bug'?", ["hug", "cat", "ten"], "hug", "Bug and hug both end with the -ug sound."),
    ],
    [
      choice("r-med-7", "Put the sounds together: c, u, p. What word is it?", ["cat", "pup", "cup"], "cup", "Say each sound, then slide them together: c, u, p."),
      choice("r-med-8", "Which word rhymes with 'fan'?", ["fox", "van", "bus"], "van", "Fan and van both end with the -an sound."),
    ],
  ],
  // Longer words, meaning and opposites.
  hard: [
    [
      choice("r-hard-1", "Which word means a baby dog?", ["puppy", "kitten", "bunny"], "puppy", "A baby cat is a kitten. A baby dog is a..."),
      choice("r-hard-2", "Which word is the opposite of 'big'?", ["small", "tall", "fast"], "small", "Think of something tiny. The opposite of big is..."),
    ],
    [
      choice("r-hard-3", "Which word is the opposite of 'hot'?", ["warm", "cold", "sunny"], "cold", "Think of snow and ice. How do they feel?"),
      choice("r-hard-4", "Which word means a baby cat?", ["puppy", "chick", "kitten"], "kitten", "A baby dog is a puppy. A baby cat is a..."),
    ],
    [
      choice("r-hard-5", "Which word means very happy?", ["sleepy", "joyful", "hungry"], "joyful", "Which word has joy hiding inside it?"),
      choice("r-hard-6", "Which word is the opposite of 'empty'?", ["full", "open", "round"], "full", "Think of a cup filled to the top."),
    ],
    [
      choice("r-hard-7", "Which two words make 'sunflower'?", ["sun and rain", "seed and flower", "sun and flower"], "sun and flower", "Say it slowly and listen for two words: sun, flower."),
      choice("r-hard-8", "Which word is the opposite of 'quiet'?", ["soft", "loud", "slow"], "loud", "Think of a big drum. How does it sound?"),
    ],
  ],
};

// Grade 5 and up (Round 8, review 2 B): harder built-in questions, so an older child
// whose settings are still at the defaults never gets "What is 2 + 2?" or letter sounds.
// Math goes past 20 (two-digit sums and differences, multiplication, division).
// Reading uses grade 4 and 5 vocabulary, roots and figurative language.
function plain(
  questionId: string,
  prompt: string,
  options: string[],
  correctAnswer: string,
  hint: string,
): DifficultyCheckQuestion {
  return choice(questionId, prompt, options, correctAnswer, hint);
}

const OLDER_MATH_SETS: DifficultyCheckQuestion[][] = [
  [
    plain("m-older-1", "What is 46 + 37?", ["83", "73", "84"], "83", "Add the tens: 40 and 30 is 70. Add the ones: 6 and 7 is 13. 70 and 13 is 83."),
    plain("m-older-2", "What is 7 x 8?", ["54", "56", "48"], "56", "7 groups of 8. 5 groups of 8 is 40, and 2 more groups of 8 is 16. 40 and 16 is 56."),
  ],
  [
    plain("m-older-3", "What is 92 - 45?", ["57", "47", "53"], "47", "92 minus 40 is 52, and 52 minus 5 is 47."),
    plain("m-older-4", "What is 63 / 9?", ["6", "8", "7"], "7", "How many 9s fit in 63? 9, 18, 27, 36, 45, 54, 63. That is 7."),
  ],
  [
    plain("m-older-5", "What is 128 + 256?", ["374", "384", "484"], "384", "100 and 200 is 300. 28 and 56 is 84. 300 and 84 is 384."),
    plain("m-older-6", "What is 12 x 6?", ["66", "72", "78"], "72", "10 groups of 6 is 60, and 2 more groups of 6 is 12. 60 and 12 is 72."),
  ],
  [
    plain("m-older-7", "What is 305 - 178?", ["137", "127", "133"], "127", "305 minus 180 is 125, and you took away 2 too many, so add 2 back: 127."),
    plain("m-older-8", "What is 3/4 of 24?", ["16", "18", "12"], "18", "One fourth of 24 is 6, so three fourths is 3 groups of 6: 18."),
  ],
];

const OLDER_READING_SETS: DifficultyCheckQuestion[][] = [
  [
    choice("r-older-1", "Which word means almost the same as 'ancient'?", ["modern", "very old", "broken"], "very old", "Ancient ruins have stood for thousands of years."),
    choice("r-older-2", "The prefix 'mis-' in 'misunderstand' means...", ["again", "wrongly", "before"], "wrongly", "To misunderstand is to understand wrongly."),
  ],
  [
    choice("r-older-3", "In 'The wind whispered through the trees,' the wind is described as if it...", ["could talk", "was cold", "stopped"], "could talk", "Whispering is something people do, so this gives the wind a human action."),
    choice("r-older-4", "Which word means the opposite of 'generous'?", ["selfish", "kind", "cheerful"], "selfish", "A generous person shares. The opposite keeps everything for themselves."),
  ],
  [
    choice("r-older-5", "The Greek root 'graph' in 'autograph' and 'telegraph' means...", ["sound", "write", "far"], "write", "An autograph is a name someone writes."),
    choice("r-older-6", "Which word is a synonym for 'enormous'?", ["tiny", "huge", "narrow"], "huge", "An enormous elephant is very, very big."),
  ],
  [
    choice("r-older-7", "'She was so hungry she could eat a horse' is an example of...", ["a fact", "an exaggeration", "a question"], "an exaggeration", "Nobody can really eat a horse. It stretches the truth to make a point."),
    choice("r-older-8", "Which word means 'to look at something carefully'?", ["glance", "examine", "ignore"], "examine", "A scientist examines each detail closely."),
  ],
];

// A kind choice with its other choices from gentle to silly. Difficulty varies the number
// of options (2, 3, 4): a bigger field is a bigger choice to reason through.
type Scenario = {
  prompt: string;
  kind: string;
  others: [string, string, string];
  hints: Record<DifficultyLevel, string>;
};

const CHARACTER_SCENARIOS: Array<[Scenario, Scenario]> = [
  [
    {
      prompt: "Your friend drops their crayons. What is the kind thing to do?",
      kind: "Help pick them up",
      others: ["Walk away", "Laugh at them", "Take a crayon"],
      hints: {
        easy: "What would you want a friend to do for you?",
        medium: "Which choice makes your friend feel better?",
        hard: "Only one choice helps your friend feel cared for.",
      },
    },
    {
      prompt: "Someone is sitting alone. What is kind?",
      kind: "Ask them to play",
      others: ["Ignore them", "Point and whisper", "Walk the other way"],
      hints: {
        easy: "How would it feel to be included?",
        medium: "Which choice includes them?",
        hard: "Pick the choice that includes them.",
      },
    },
  ],
  [
    {
      prompt: "You and a friend both want the same toy. What is fair?",
      kind: "Take turns",
      others: ["Grab it", "Hide the toy", "Yell at them"],
      hints: {
        easy: "How can both of you get to play?",
        medium: "Which choice lets both of you play?",
        hard: "Only one choice is fair to both of you.",
      },
    },
    {
      prompt: "Your friend feels sad. What is kind?",
      kind: "Sit with them",
      others: ["Run away", "Laugh", "Tell them to stop"],
      hints: {
        easy: "What helps you when you feel sad?",
        medium: "Which choice shows you care?",
        hard: "Pick the choice that shows your friend you care.",
      },
    },
  ],
  [
    {
      prompt: "You spill some water by accident. What is a good thing to do?",
      kind: "Tell someone and help clean up",
      others: ["Hide it", "Blame a friend", "Leave it there"],
      hints: {
        easy: "Telling the truth helps everyone.",
        medium: "Which choice is honest and helpful?",
        hard: "Pick the choice that is honest and fixes the spill.",
      },
    },
    {
      prompt: "Grandma gives you a snack. What can you say?",
      kind: "Thank you",
      others: ["Nothing", "I want more", "Yuck"],
      hints: {
        easy: "Which words show you are glad?",
        medium: "Which words make Grandma smile?",
        hard: "Pick the words that show you are thankful.",
      },
    },
  ],
  [
    {
      prompt: "Your block tower falls down. What can you do?",
      kind: "Take a breath and try again",
      others: ["Throw the blocks", "Give up", "Blame your brother"],
      hints: {
        easy: "Everyone needs more than one try sometimes.",
        medium: "Which choice helps you keep going?",
        hard: "Pick the choice that keeps you calm and keeps you going.",
      },
    },
    {
      prompt: "It is time to clean up the toys. What is helpful?",
      kind: "Put the toys away",
      others: ["Hide under the table", "Make a bigger mess", "Let others do it all"],
      hints: {
        easy: "Where do the toys live?",
        medium: "Which choice helps your family?",
        hard: "Pick the choice that shares the work.",
      },
    },
  ],
];

// Where the kind choice sits. The first set keeps it first, as it always was.
const KIND_POSITIONS: Record<DifficultyLevel, number[]> = {
  easy: [0, 0, 1, 0, 0, 1, 1, 0],
  medium: [0, 0, 1, 2, 2, 0, 1, 2],
  hard: [0, 0, 2, 1, 3, 2, 1, 3],
};

function characterSet(difficulty: DifficultyLevel, set: number): DifficultyCheckQuestion[] {
  const prefix = { easy: "c-easy", medium: "c-med", hard: "c-hard" }[difficulty];
  const otherCount = { easy: 1, medium: 2, hard: 3 }[difficulty];
  return CHARACTER_SCENARIOS[set].map((scenario, i) => {
    const n = set * 2 + i;
    const options: string[] = scenario.others.slice(0, otherCount);
    options.splice(KIND_POSITIONS[difficulty][n], 0, scenario.kind);
    return choice(`${prefix}-${n + 1}`, scenario.prompt, options, scenario.kind, scenario.hints[difficulty]);
  });
}

const SCIENCE_SETS: QuestionSets = {
  // Things a child sees every day.
  easy: [
    [
      choice("s-easy-1", "Which one is an animal?", ["Dog", "Rock"], "Dog", "Animals can move, eat and grow."),
      choice("s-easy-2", "What falls from the clouds when it rains?", ["Sand", "Water"], "Water", "It makes puddles you can splash in."),
    ],
    [
      choice("s-easy-3", "Which one can fly?", ["Fish", "Bird"], "Bird", "Which one has wings?"),
      choice("s-easy-4", "What do you see in the sky in the daytime?", ["Sun", "Boat"], "Sun", "It is bright and warm."),
    ],
    [
      choice("s-easy-5", "Which one lives in water?", ["Fish", "Cat"], "Fish", "Which one swims all day?"),
      choice("s-easy-6", "Which one feels cold?", ["Soup", "Ice"], "Ice", "It is frozen water."),
    ],
    [
      choice("s-easy-7", "What do you use to smell a flower?", ["Ears", "Nose"], "Nose", "Take a big sniff. What did you use?"),
      choice("s-easy-8", "Which one grows from a seed?", ["Flower", "Spoon"], "Flower", "Plants start as tiny seeds."),
    ],
  ],
  // What living things need and how things move.
  medium: [
    [
      choice("s-med-1", "What does a plant need to grow?", ["Water", "Toys", "Shoes"], "Water", "Think about what you pour on a garden."),
      choice("s-med-2", "What makes a wagon come closer to you?", ["A push", "A pull", "A nap"], "A pull", "You hold the handle and bring it toward you."),
    ],
    [
      choice("s-med-3", "What happens to ice in the warm sun?", ["It grows", "It sings", "It melts"], "It melts", "Think about an ice cube on a hot day."),
      choice("s-med-4", "Which animal hatches from an egg?", ["Dog", "Chick", "Cow"], "Chick", "It says peep, peep."),
    ],
    [
      choice("s-med-5", "Which part of a plant is under the ground?", ["Roots", "Petals", "Leaves"], "Roots", "This part drinks water from the soil."),
      choice("s-med-6", "What do you wear on a snowy day?", ["Swimsuit", "Sandals", "Warm coat"], "Warm coat", "Snow is cold. What keeps you warm?"),
    ],
    [
      choice("s-med-7", "When can you see many stars?", ["At lunch", "At night", "In the morning"], "At night", "The sky has to be dark."),
      choice("s-med-8", "Which one rolls down a hill?", ["Ball", "Box", "Book"], "Ball", "Which one is round?"),
    ],
  ],
  // Why things happen.
  hard: [
    [
      choice("s-hard-1", "Why do you see your shadow outside?", ["Your body blocks the light", "The ground is wet", "The wind blows", "The grass is green"], "Your body blocks the light", "Light cannot shine through you."),
      choice("s-hard-2", "What does a caterpillar turn into?", ["Bird", "Butterfly", "Frog", "Fish"], "Butterfly", "It grows bright wings."),
    ],
    [
      choice("s-hard-3", "What do plants get from the sun?", ["Sound", "Soil", "Light", "Seeds"], "Light", "It is what makes the day bright."),
      choice("s-hard-4", "What makes a drum sound?", ["It sleeps", "It melts", "It grows", "It shakes very fast"], "It shakes very fast", "Tap a drum and feel the top. It wiggles."),
    ],
    [
      choice("s-hard-5", "What does a tadpole turn into?", ["Frog", "Duck", "Fish", "Turtle"], "Frog", "It lives by the pond and hops."),
      choice("s-hard-6", "Which one can a magnet pull?", ["Paper cup", "Steel paper clip", "Leaf", "Sock"], "Steel paper clip", "Magnets pull some metals."),
    ],
    [
      choice("s-hard-7", "How do seeds with fluff travel?", ["They swim", "They walk", "The wind blows them", "They dig"], "The wind blows them", "Think about blowing on a dandelion."),
      choice("s-hard-8", "What happens to water when it gets very cold?", ["It turns to ice", "It turns to sand", "It gets louder", "It turns green"], "It turns to ice", "Think about an ice tray in the freezer."),
    ],
  ],
};

// Deterministic, tappable check questions that genuinely differ by difficulty for a
// given subject. The same generator the lesson fallback uses, so the honesty guard
// and the evidence script see exactly what the child would get.
export function fallbackCheckForDifficulty(
  subject: string,
  _skillName: string,
  difficulty: DifficultyLevel,
  setIndex = 0,
  olderKid = false,
): DifficultyCheck {
  const set = ((Math.trunc(setIndex) % FALLBACK_SETS) + FALLBACK_SETS) % FALLBACK_SETS;
  // Older kids at hard get the harder built-in sets (grade 5 and up).
  if (olderKid && difficulty === "hard" && subject === "MATH") return { questions: OLDER_MATH_SETS[set] };
  if (olderKid && difficulty === "hard" && subject === "READING") return { questions: OLDER_READING_SETS[set] };
  if (subject === "MATH") return { questions: MATH_SETS[difficulty][set] };
  if (subject === "READING") return { questions: READING_SETS[difficulty][set] };
  if (subject === "SCIENCE") return { questions: SCIENCE_SETS[difficulty][set] };
  return { questions: characterSet(difficulty, set) };
}

// When a template has a hand-vetted assessment bank, pick the bank tier that matches
// the difficulty instead of ignoring difficulty entirely: easy pulls from the
// formative tier, medium from checkpoint, hard from challenge, each falling back
// through the tiers it has when its first choice is empty. Returns null when the
// template has no usable bank so the caller can use the generated questions.
export function pickBankTierForDifficulty(
  bank: NonNullable<LessonTemplate["assessmentBank"]> | undefined | null,
  difficulty: DifficultyLevel,
): BankQuestion[] | null {
  if (!bank) return null;
  const clean = (arr: BankQuestion[] | undefined): BankQuestion[] =>
    (arr ?? []).filter((q): q is NonNullable<typeof q> => !!q);
  const formative = clean(bank.formative);
  const checkpoint = clean(bank.checkpoint);
  const challenge = clean(bank.challenge);
  const order =
    difficulty === "easy"
      ? [formative, checkpoint, challenge]
      : difficulty === "hard"
        ? [challenge, checkpoint, formative]
        : [checkpoint, formative, challenge];
  for (const tier of order) {
    if (tier.length > 0) return tier;
  }
  return null;
}
