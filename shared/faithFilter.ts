/** Values Only: character and values, with no faith content shown or spoken. */
import { MIDDLE_SCHOOL_SKILLS } from "./middleSchoolCurriculum";

export const FAITH_OPTIONS = [
  {
    value: "FULL_DISCIPLESHIP",
    label: "Full Discipleship",
    description: "Faith is a central part of lessons. Your child sees and hears Bible verses, connections to Jesus, and optional prayers, and can visit Quiet Hill on the island.",
  },
  {
    value: "FAITH_FORWARD",
    label: "Faith Forward",
    description: "Most lessons focus on the subject, with some Bible verses and faith connections. Your child can open the Bible button in lessons and visit Quiet Hill on the island.",
  },
  {
    value: "VALUES_ONLY",
    label: "Values Only",
    description: "Your child practices values like kindness, honesty, and sharing. No Bible verses, prayers, Bible buttons, faith lessons, or Quiet Hill are shown or read aloud, including in older lessons.",
  },
] as const;

const faithSkills = MIDDLE_SCHOOL_SKILLS.filter((s) => s.faithOnly);
const faithNames = faithSkills.flatMap((s) => [s.name, s.kidName]).map((s) => s.toLowerCase());

const FAITH_WORDS = /\b(?:God(?:'s|’s)?|GOD|Jesus(?:'s|’s)?|Christ|Christian|Christians|Christianity|Bible|Bibles|Biblical|biblical|Scriptures?|scriptures?|Proverbs|Psalms?|Holy Spirit|Gospel|gospel|Lord|LORD|Amen|amen|pray|prays|prayed|praying|prayers?|worship|Faith Lens)\b|\b(?:Genesis|Exodus|Matthew|Mark|Luke|John|Acts|Romans|Corinthians|Galatians|Ephesians|Philippians|Colossians|Micah|Hebrews|James)\s+\d+:\d+/;

export function hasFaithText(text: unknown): boolean {
  return typeof text === "string" && text.length < 20000 && FAITH_WORDS.test(text);
}

export function removeFaithSentences(text: string): string {
  if (!hasFaithText(text)) return text;
  return text
    .split(/(?<=[.!?]["'”’]?)\s+/)
    .filter((sentence) => !hasFaithText(sentence))
    .join(" ")
    .trim();
}

const NULL_FIELDS = new Set([
  "faithIntegration",
  "faithIntegrationOptional",
  "faithLens",
  "scripture",
  "scriptureReference",
  "scriptureText",
  "optionalPrayer",
  "prayer",
  "prayerPrompt",
  "devotional",
  "quietHill",
]);

const KEEP_FIELDS = new Set([
  "id", "childId", "parentId", "faithMode", "name_placeholder", "email", "username",
  "questionId", "skillId", "lessonInstanceId", "audio", "audioBase64", "audioUrl",
]);

export function isFaithEntry(value: any): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  if (value.type === "DEVOTIONAL" || value.section === "devotional" || value.subject === "DEVOTIONAL") return true;
  if (value.faithOnly === true || value.strand === "faith") return true;
  for (const key of ["targetSkillName", "skillName", "name"]) {
    const v = value[key];
    if (typeof v === "string" && !v.includes("@") && faithNames.includes(v.toLowerCase())) {
      // A child could theoretically share a name; child records have a parentId and username.
      if (key === "name" && value.username) continue;
      return true;
    }
  }
  if (typeof value.description === "string" && faithNames.some((n) => value.description.toLowerCase() === n || value.description.toLowerCase() === "stretch challenge: " + n)) return true;
  return false;
}

function isPlain(value: any): boolean {
  const p = Object.getPrototypeOf(value);
  return p === Object.prototype || p === null;
}

export interface FaithContext {
  /** Whether the starting context hides faith content. */
  hide: boolean;
  /** When a parent is viewing several children, each record follows its own child. */
  children?: Map<string, boolean>;
}

/** Return a copy without faith content. Stored data is never changed. */
export function filterFaithContent<T>(value: T, ctx: FaithContext): T {
  const seen = new WeakSet<object>();

  function walk(v: any, hide: boolean, key = ""): any {
    if (v == null) return v;
    if (typeof v === "string") {
      if (!hide || KEEP_FIELDS.has(key)) return v;
      if (key === "name") return v;
      return removeFaithSentences(v);
    }
    if (typeof v !== "object") return v;
    if (!Array.isArray(v) && !isPlain(v)) return v;
    if (seen.has(v)) return v;
    seen.add(v);
    try {
      if (Array.isArray(v)) {
        const out: any[] = [];
        for (const item of v) {
          let itemHide = hide;
          if (ctx.children && item && typeof item === "object") {
            const owner = typeof item.childId === "string" ? item.childId : undefined;
            if (owner && ctx.children.has(owner)) itemHide = ctx.children.get(owner)!;
          }
          if (itemHide && isFaithEntry(item)) continue;
          if (itemHide && key === "questions" && item && typeof item === "object") {
            if (hasFaithText(JSON.stringify(item))) continue;
          }
          if (itemHide && typeof item === "string" && hasFaithText(item)) {
            const cleaned = removeFaithSentences(item);
            if (cleaned) out.push(cleaned);
            continue;
          }
          out.push(walk(item, hide, key));
        }
        return out;
      }

      let h = hide;
      if (ctx.children) {
        if (typeof v.childId === "string" && ctx.children.has(v.childId)) h = ctx.children.get(v.childId)!;
        else if (typeof v.id === "string" && ctx.children.has(v.id)) h = ctx.children.get(v.id)!;
      }
      if (!h && !ctx.children) return v;

      const out: Record<string, any> = {};
      for (const [k, item] of Object.entries(v)) {
        if (h && NULL_FIELDS.has(k)) {
          out[k] = k === "faithIntegration" ? {} : null;
          continue;
        }
        if (h && k === "reflectionPrompt" && ("scriptureReference" in v || "faithIntegration" in v)) {
          out[k] = null;
          continue;
        }
        if (h && k === "tieIn" && ("scripture" in v || "optionalPrayer" in v)) {
          out[k] = null;
          continue;
        }
        if (h && k === "faith" && item && typeof item === "object" && !Array.isArray(item)) {
          out[k] = { ...item };
          for (const f of Object.keys(out[k])) {
            if (typeof out[k][f] === "boolean") out[k][f] = false;
          }
          continue;
        }
        out[k] = walk(item, h, k);
      }
      if (h && "targetSkillName" in v && "childId" in v) {
        out.faithAllowed = false;
        const safe = "Today you will practice this skill and try some questions.";
        for (const k of ["title", "goal", "objective"]) {
          if (typeof out[k] === "string" && !out[k].trim() && typeof v[k] === "string" && v[k].trim()) out[k] = safe;
        }
        if (isFaithEntry(v)) {
          out.title = "This lesson is turned off";
          out.targetSkillName = "Character";
          out.goal = "Go back to the island and choose another lesson.";
          out.objective = out.goal;
          out.teachPhase = { conceptExplanation: out.goal };
          out.steps = [];
          out.assessment = { questions: [] };
          if ("practicePhase" in out) out.practicePhase = null;
          if ("progressState" in out) out.progressState = null;
        } else if (out.teachPhase && v.teachPhase && typeof out.teachPhase === "object") {
          if (!out.teachPhase.conceptExplanation) out.teachPhase.conceptExplanation = safe;
        }
      }
      return out;
    } finally {
      seen.delete(v);
    }
  }
  return walk(value, ctx.hide);
}
