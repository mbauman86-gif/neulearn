/** Names that have a drawing in Pictures.tsx. Kept in a .ts file so unit tests can read them. */
export const PICTURE_NAMES: ReadonlySet<string> = new Set([
  "apple", "duck", "flower", "ball", "fish", "kitten", "puppy", "pup", "fox", "chick", "small", "big",
  "tall", "fast", "hat", "sun", "bed", "cup", "bus", "van", "map", "mop", "heart", "hug", "tree",
  "water", "seed", "rock", "smile", "think", "yes", "no", "numbers", "adding", "shapes", "measure",
  "letters", "rhyme", "book", "friends", "look", "lantern",
]);

export function hasPicture(word: string): boolean {
  return PICTURE_NAMES.has(word.trim().toLowerCase());
}
