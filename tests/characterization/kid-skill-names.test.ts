import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { kidSkillName, KID_SKILL_NAMES } from "@shared/kidSkillNames";

/**
 * POL-c characterization: every seeded skill name must have a kid-facing name that a
 * 5 year old can read and hear — non-empty, no underscores, and none of the internal
 * jargon tokens. We read the skill names straight out of the three seed files (the
 * source of truth for what lands in the skills table) so this test fails the moment a
 * new skill is seeded without a kid name.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const SERVER_DIR = path.resolve(here, "../../server");

// Skill-definition objects across all three seed files carry `orderInStrand`; strand
// and year-end-goal objects do not, so this cleanly selects skill names only.
function skillNamesByOrderInStrand(file: string): string[] {
  const text = fs.readFileSync(path.join(SERVER_DIR, file), "utf8");
  const names: string[] = [];
  for (const line of text.split("\n")) {
    if (!line.includes("orderInStrand")) continue;
    const m = line.match(/name:\s*"([^"]+)"/);
    if (m) names.push(m[1]);
  }
  return names;
}

// seedSkillsV2 writes each skill across several lines (name on its own line), and the
// only quoted `name:` fields in that file are skill names, so match them directly.
function skillNamesAll(file: string): string[] {
  const text = fs.readFileSync(path.join(SERVER_DIR, file), "utf8");
  return [...text.matchAll(/name:\s*"([^"]+)"/g)].map((m) => m[1]);
}

const SEEDED_SKILL_NAMES = Array.from(
  new Set([
    ...skillNamesByOrderInStrand("seedSkills.ts"),
    ...skillNamesAll("seedSkillsV2.ts"),
    ...skillNamesByOrderInStrand("seedCurriculum.ts"),
  ]),
);

const JARGON = [
  "Emergent",
  "Cardinality",
  "Phoneme",
  "Phonological",
  "Prosody",
  "Correspondence",
  "Comprehension Strategies",
  "Multisyllabic",
  "Affixes",
];

describe("kid-facing skill names (POL-c)", () => {
  it("pulls a full set of seeded skill names from the three seed files", () => {
    // Guards the extraction itself: if the regex ever stops matching, the rest of the
    // suite would pass vacuously. There are ~300 seeded skills.
    expect(SEEDED_SKILL_NAMES.length).toBeGreaterThan(250);
  });

  it("maps every seeded skill name to a non-empty kid name with no underscores and no jargon", () => {
    for (const name of SEEDED_SKILL_NAMES) {
      const kid = kidSkillName(name);
      expect(kid, `missing/empty kid name for "${name}"`).toBeTruthy();
      expect(kid.trim().length, `empty kid name for "${name}"`).toBeGreaterThan(0);
      expect(kid.includes("_"), `kid name for "${name}" has an underscore: "${kid}"`).toBe(false);
      for (const word of JARGON) {
        expect(
          kid.toLowerCase().includes(word.toLowerCase()),
          `kid name for "${name}" leaks jargon "${word}": "${kid}"`,
        ).toBe(false);
      }
    }
  });

  it("has an explicit map entry for every seeded skill name", () => {
    const missing = SEEDED_SKILL_NAMES.filter((n) => !(n in KID_SKILL_NAMES));
    expect(missing, `unmapped seeded skill names: ${missing.join(", ")}`).toEqual([]);
  });

  it("falls back safely for unknown skills and preserves a devotional title", () => {
    // Underscores stripped, never raw/empty.
    expect(kidSkillName("some_unknown_skill")).toBe("some unknown skill");
    expect(kidSkillName(undefined, undefined, "")).toBeTruthy();
    // Known explicit entries, including the underscore v2 ids.
    expect(kidSkillName("digraph_sh")).toBe("The sh sound");
    expect(kidSkillName("Read Emergent Texts")).toBe("Read a little book");
    // Devotional path: no skill name, keep the provided title.
    expect(kidSkillName(undefined, undefined, "Morning Devotional")).toBe("Morning Devotional");
  });
});
