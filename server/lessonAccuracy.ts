/**
 * Honest lesson accuracy, 0 to 100: questions answered right on the first try, out of
 * every question the child could tap. Retries neither raise nor further lower it, and a
 * question nobody answered counts as not right, so skipping cannot raise it either.
 *
 * Attempts must be in the order they were made, oldest first.
 */
export function lessonAccuracy(
  attempts: Array<{ questionId: string; isCorrect: boolean }>,
  questionIds: string[],
): number {
  if (questionIds.length === 0) return 0;
  const firstTry = new Map<string, boolean>();
  for (const { questionId, isCorrect } of attempts) {
    if (!firstTry.has(questionId)) firstTry.set(questionId, isCorrect);
  }
  const right = questionIds.filter((id) => firstTry.get(id) === true).length;
  return (right / questionIds.length) * 100;
}
