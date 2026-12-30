/** English plurals and articles shared by written and spoken lesson prompts. */
const IRREGULAR = new Map<string, string>(Object.entries({
  fish: "fish", sheep: "sheep", deer: "deer", moose: "moose", series: "series",
  goldfish: "goldfish", starfish: "starfish", swordfish: "swordfish",
  mouse: "mice", goose: "geese", child: "children", person: "people",
  man: "men", woman: "women", tooth: "teeth", foot: "feet", ox: "oxen",
  louse: "lice", leaf: "leaves", wolf: "wolves", half: "halves", calf: "calves",
  knife: "knives", wife: "wives", life: "lives", loaf: "loaves", shelf: "shelves",
  elf: "elves", potato: "potatoes", tomato: "tomatoes", hero: "heroes",
  echo: "echoes", cactus: "cacti",
}));

/** The form of a singular noun to use with a count. */
export function nounForCount(word: string, n: number): string {
  if (n === 1 || !word) return word;
  const space = word.lastIndexOf(" ");
  if (space >= 0) return word.slice(0, space + 1) + nounForCount(word.slice(space + 1), n);
  const lower = word.toLowerCase();
  const irregular = IRREGULAR.get(lower);
  if (irregular !== undefined) {
    if (word === word.toUpperCase() && word.length > 1) return irregular.toUpperCase();
    if (word[0] !== lower[0]) return irregular[0].toUpperCase() + irregular.slice(1);
    return irregular;
  }
  if (/(s|x|z|ch|sh)$/.test(lower)) return word + "es";
  if (/[^aeiou]y$/.test(lower)) return word.slice(0, -1) + "ies";
  return word + "s";
}

export function countNoun(n: number, word: string): string {
  return n + " " + nounForCount(word, n);
}

/** "a" or "an", chosen by the sound of the next word. */
export function articleFor(word: string): "a" | "an" {
  const w = word.trim().replace(/^["'“‘]+/, "");
  if (/^[A-Z]$/.test(w)) return /[AEFHILMNORSX]/.test(w) ? "an" : "a";
  const lower = w.toLowerCase();
  if (/^(hour|honest|honor|honour|heir)/.test(lower)) return "an";
  if (/^(one\b|once\b|eu|uni(t|ts|corn|corns|form|forms|on|ons|verse|versity|que|cycle|cycles)\b|use|used|useful|user|users|usual|ufo)/.test(lower)) return "a";
  if (/^(8|11|18)($|[.,\s])/.test(lower) || /^8\d/.test(lower)) return "an";
  return /^[aeiou]/.test(lower) ? "an" : "a";
}

export function withArticle(word: string): string {
  return articleFor(word) + " " + word;
}
