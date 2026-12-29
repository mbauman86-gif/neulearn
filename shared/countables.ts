/**
 * Objects a child can touch and count for a small sum, for example 2 apples and
 * 1 apple for "What is 2 + 1?". New questions carry this from the server; older
 * lessons have it read from the prompt.
 */
export type Countables = {
  object: string;
  /** One entry per group, in the order the sum is said. */
  groups: number[];
};

export const COUNTABLE_OBJECTS = ["apple", "star", "duck", "flower", "ball", "fish"] as const;
export const MAX_COUNTABLES = 20;

/** Read "What is 2 + 1?". Returns undefined when there is nothing sensible to count. */
export function countablesFromPrompt(prompt: string): Countables | undefined {
  const match = prompt.match(/^\s*(?:what is|how much is)?\s*(\d{1,2})\s*(?:\+|plus)\s*(\d{1,2})\s*(?:=\s*)?\??\s*$/i);
  if (!match) return undefined;
  const groups = [Number(match[1]), Number(match[2])];
  const total = groups[0] + groups[1];
  if (total < 1 || total > MAX_COUNTABLES) return undefined;
  return { object: COUNTABLE_OBJECTS[total % COUNTABLE_OBJECTS.length], groups };
}

/** The question with countables filled in when it is a small sum that lacks them. */
export function withCountables<T extends { prompt: string; countables?: Countables }>(question: T): T {
  if (question.countables) return question;
  const countables = countablesFromPrompt(question.prompt);
  return countables ? { ...question, countables } : question;
}
