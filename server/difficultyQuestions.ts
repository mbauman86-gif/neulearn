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
 * Everything stays tappable (choice), so pre-readers never face a keyboard, and
 * every option is narrated by AssessmentQuestion.
 *
 * Deterministic (no randomness): the same skill at the same difficulty always
 * yields the same items, which keeps the evidence, the diff test, and the honesty
 * guard reproducible.
 */
import type { DifficultyLevel, LessonTemplate } from "@shared/schema";

export interface DifficultyCheckQuestion {
  questionId: string;
  prompt: string;
  type: "number" | "text" | "choice" | "yes_no";
  options?: string[];
  correctAnswer: string | number;
  hint?: string;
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

function mathCheckForDifficulty(difficulty: DifficultyLevel): DifficultyCheck {
  switch (difficulty) {
    case "easy":
      // Numbers 0-5, distractors far from the answer.
      return {
        questions: [
          { questionId: "m-easy-1", prompt: "What is 2 + 1?", type: "choice", options: ["3", "7", "9"], correctAnswer: "3", hint: "Hold up 2 fingers, then 1 more, and count them all." },
          { questionId: "m-easy-2", prompt: "What is 3 + 2?", type: "choice", options: ["5", "8", "10"], correctAnswer: "5", hint: "Start at 3 and count up 2 more: 4, 5." },
        ],
      };
    case "hard":
      // Numbers up to 20, near-miss distractors (answer +/- 1).
      return {
        questions: [
          { questionId: "m-hard-1", prompt: "What is 12 + 7?", type: "choice", options: ["19", "18", "20"], correctAnswer: "19", hint: "12 and 8 would be 20, so 12 and 7 is one less." },
          { questionId: "m-hard-2", prompt: "What is 8 + 9?", type: "choice", options: ["17", "16", "18"], correctAnswer: "17", hint: "8 + 8 is 16, and one more makes 17." },
        ],
      };
    case "medium":
    default:
      // Numbers 0-10, moderately spaced distractors.
      return {
        questions: [
          { questionId: "m-med-1", prompt: "What is 6 + 3?", type: "choice", options: ["9", "7", "10"], correctAnswer: "9", hint: "Start at 6 and count up 3: 7, 8, 9." },
          { questionId: "m-med-2", prompt: "What is 4 + 5?", type: "choice", options: ["9", "8", "11"], correctAnswer: "9", hint: "4 and 5 is the same as 5 and 4. Count up from 5: 6, 7, 8, 9." },
        ],
      };
  }
}

function readingCheckForDifficulty(difficulty: DifficultyLevel): DifficultyCheck {
  switch (difficulty) {
    case "easy":
      // Single letters and sounds.
      return {
        questions: [
          { questionId: "r-easy-1", prompt: "Which letter makes the sss sound?", type: "choice", options: ["S", "B", "M"], correctAnswer: "S", hint: "Say 'snake'. The first sound is what S says." },
          { questionId: "r-easy-2", prompt: "Which letter makes the mmm sound?", type: "choice", options: ["M", "T", "P"], correctAnswer: "M", hint: "Say 'mmmoon'. The first sound is what M says." },
        ],
      };
    case "hard":
      // Longer words, meaning and opposites.
      return {
        questions: [
          { questionId: "r-hard-1", prompt: "Which word means a baby dog?", type: "choice", options: ["puppy", "kitten", "bunny"], correctAnswer: "puppy", hint: "A baby cat is a kitten. A baby dog is a..." },
          { questionId: "r-hard-2", prompt: "Which word is the opposite of 'big'?", type: "choice", options: ["small", "tall", "fast"], correctAnswer: "small", hint: "Think of something tiny. The opposite of big is..." },
        ],
      };
    case "medium":
    default:
      // CVC blending and rhymes.
      return {
        questions: [
          { questionId: "r-med-1", prompt: "Which word rhymes with 'cat'?", type: "choice", options: ["hat", "dog", "sun"], correctAnswer: "hat", hint: "Cat and hat both end with the -at sound." },
          { questionId: "r-med-2", prompt: "Which word rhymes with 'pig'?", type: "choice", options: ["dig", "cup", "bed"], correctAnswer: "dig", hint: "Pig and dig both end with the -ig sound." },
        ],
      };
  }
}

function characterCheckForDifficulty(difficulty: DifficultyLevel): DifficultyCheck {
  // Vary the number of options: a bigger field is a bigger choice to reason through.
  const base = "Your friend drops their crayons. What is the kind thing to do?";
  switch (difficulty) {
    case "easy":
      return {
        questions: [
          { questionId: "c-easy-1", prompt: base, type: "choice", options: ["Help pick them up", "Walk away"], correctAnswer: "Help pick them up", hint: "What would you want a friend to do for you?" },
          { questionId: "c-easy-2", prompt: "Someone is sitting alone. What is kind?", type: "choice", options: ["Ask them to play", "Ignore them"], correctAnswer: "Ask them to play", hint: "How would it feel to be included?" },
        ],
      };
    case "hard":
      return {
        questions: [
          { questionId: "c-hard-1", prompt: base, type: "choice", options: ["Help pick them up", "Walk away", "Laugh at them", "Take a crayon"], correctAnswer: "Help pick them up", hint: "Only one choice helps your friend feel cared for." },
          { questionId: "c-hard-2", prompt: "Someone is sitting alone. What is kind?", type: "choice", options: ["Ask them to play", "Ignore them", "Point and whisper", "Walk the other way"], correctAnswer: "Ask them to play", hint: "Pick the choice that includes them." },
        ],
      };
    case "medium":
    default:
      return {
        questions: [
          { questionId: "c-med-1", prompt: base, type: "choice", options: ["Help pick them up", "Walk away", "Laugh at them"], correctAnswer: "Help pick them up", hint: "Which choice makes your friend feel better?" },
          { questionId: "c-med-2", prompt: "Someone is sitting alone. What is kind?", type: "choice", options: ["Ask them to play", "Ignore them", "Point and whisper"], correctAnswer: "Ask them to play", hint: "Which choice includes them?" },
        ],
      };
  }
}

// Deterministic, tappable check questions that genuinely differ by difficulty for a
// given subject. The same generator the lesson fallback uses, so the honesty guard
// and the evidence script see exactly what the child would get.
export function fallbackCheckForDifficulty(
  subject: string,
  _skillName: string,
  difficulty: DifficultyLevel,
): DifficultyCheck {
  if (subject === "MATH") return mathCheckForDifficulty(difficulty);
  if (subject === "READING") return readingCheckForDifficulty(difficulty);
  return characterCheckForDifficulty(difficulty);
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
