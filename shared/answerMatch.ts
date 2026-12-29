/**
 * Exact matching for tap-to-answer questions. Every tile a child can tap is one of the
 * options, so there is no spelling to forgive: "cat" is never close enough to "hat".
 * Pure module, shared by the lesson attempt route and the beat-your-best challenge.
 */

const clean = (value: string | number) => String(value).trim();
const fold = (value: string | number) => clean(value).toLowerCase();

/** The tiles a question shows. "yes_no" questions may leave the options implied. */
export function questionOptions(question: { type?: string; options?: string[] | null }): string[] {
  if (question.options && question.options.length > 0) return question.options.map(String);
  if (question.type === "yes_no") return ["Yes", "No"];
  return [];
}

/** False for a typed question with no options. Those never show on the kid path. */
export function isTappable(question: { type?: string; options?: string[] | null }): boolean {
  return question.type !== "text" || questionOptions(question).length > 0;
}

// Which option an answer refers to: the exact text first, then ignoring case when that
// points at exactly one option ("B" and "b" can both be options).
function optionIndex(answer: string | number, options: string[]): number {
  const exact = options.findIndex((o) => clean(o) === clean(answer));
  if (exact >= 0) return exact;
  const loose = options.map((o, i) => (fold(o) === fold(answer) ? i : -1)).filter((i) => i >= 0);
  return loose.length === 1 ? loose[0] : -1;
}

export function optionAnswerMatches(
  childAnswer: string | number,
  correctAnswer: string | number,
  options: string[],
): boolean {
  const correct = optionIndex(correctAnswer, options);
  // The stored answer is not one of the tiles (bad question data): compare the text.
  if (correct < 0) return fold(childAnswer) === fold(correctAnswer);
  return optionIndex(childAnswer, options) === correct;
}
