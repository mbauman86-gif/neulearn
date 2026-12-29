import OpenAI from "openai";
import { storage } from "./storage";
import {
  DEFAULT_QUIET_HILL_ACTIVITY, QUIET_HILL_TRANSLATION, QUIET_HILL_VERSES, isFaithMode, quietHillVerseFor, type QuietHillDay, type QuietHillVerse,
} from "@shared/quietHill";
import type { Devotional, Child, ChildSettings } from "@shared/schema";

const openai = new OpenAI({
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
});

interface DevotionalContent {
  scriptureReference: string;
  scriptureText: string;
  title: string;
  explanation: string;
  reflection: string;
  prayerPrompt: string;
  deeperContext: string;
}

function getGradeDescription(grade: string): string {
  switch (grade) {
    case "K":
      return "Kindergarten (ages 5-6) - Use very simple words, short sentences, and concrete examples. Relate to everyday experiences like playing, family, and friends.";
    case "1":
      return "1st Grade (ages 6-7) - Use simple vocabulary and short sentences. Include relatable examples and simple analogies.";
    case "2":
      return "2nd Grade (ages 7-8) - Use age-appropriate vocabulary with slightly more detail. Can understand basic abstract concepts when explained simply.";
    default:
      return "Early elementary (ages 5-8) - Use simple, clear language appropriate for young children.";
  }
}

function getFaithModeDescription(faithMode: string): string {
  switch (faithMode) {
    case "FULL_DISCIPLESHIP":
      return "Include rich theological content, deeper scripture exploration, and explicit connections to Christian doctrine. Focus on discipleship and knowing God deeply.";
    case "FAITH_FORWARD":
      return "Balance scripture teaching with practical application. Include the gospel message but keep theological concepts accessible and connected to daily life.";
    case "VALUES_ONLY":
      return "Focus on character virtues and moral lessons. Reference scripture as wisdom literature without deep theological explanation. Emphasize kindness, honesty, and good character.";
    default:
      return "Balance scripture teaching with practical application.";
  }
}

function getGradeLabel(grade: string): string {
  switch (grade) {
    case "K":
      return "Kindergartener";
    case "1":
      return "1st grader";
    case "2":
      return "2nd grader";
    default:
      return "young child";
  }
}

// Built-in, no-spend devotional used whenever OpenAI is unavailable, the key is
// invalid/missing, or generation/parse fails. Age-appropriate, non-denominational,
// Jesus-centered. VALUES_ONLY stays virtue-first with gentle scripture and NO prayer
// prompt, matching the faith-mode policy used elsewhere in the product. P0-2.
export function getFallbackDevotional(
  child: Child & { settings: ChildSettings | null }
): DevotionalContent {
  const faithMode = child.settings?.faithMode || "FAITH_FORWARD";
  const name = child.name || "friend";

  if (faithMode === "VALUES_ONLY") {
    return {
      scriptureReference: "Proverbs 3:3",
      scriptureText: "Never let loving devotion or faithfulness leave you.",
      title: "Kindness Makes the World Brighter",
      explanation: `Being kind means caring about how other people feel, ${name}. When you share, help, and use gentle words, you make someone's day better. Little acts of kindness are like tiny lights that add up to something big.`,
      reflection: "Think about one kind thing you can do for someone in your family today.",
      prayerPrompt: "",
      deeperContext: "Try this today: do one quiet kind thing for someone without being asked, just because you care.",
    };
  }

  if (faithMode === "FULL_DISCIPLESHIP") {
    return {
      scriptureReference: "Psalm 139:14",
      scriptureText: "I praise You, for I am fearfully and wonderfully made.",
      title: "God Made You on Purpose",
      explanation: `${name}, the Bible tells us that God made you with great care and love. You are not an accident. Every part of who you are was planned by a God who knows you and delights in you.`,
      reflection: "Think about one thing that makes you special. Did you know God gave you that on purpose?",
      prayerPrompt: "Dear God, thank You for making me just the way I am. Help me see myself the way You see me. Amen.",
      deeperContext: "When we know we are loved by God, we can love others more freely too. Being 'wonderfully made' is true for every person you meet.",
    };
  }

  // FAITH_FORWARD (default)
  return {
    scriptureReference: "Zephaniah 3:17",
    scriptureText: "The LORD your God is among you; He is mighty to save. He will rejoice over you with gladness.",
    title: "You Are Loved",
    explanation: `${name}, no matter what happens today, God is right there with you. He is not far away, and He is glad you are His. When you feel happy or sad, He is close.`,
    reflection: "Think about a time you felt safe and loved. God's love is even bigger than that.",
    prayerPrompt: "Dear God, thank You for being with me today. Help me remember Your love. Amen.",
    deeperContext: "Remember this verse today: God delights in you. You can carry that truth with you wherever you go.",
  };
}

export async function generateDevotional(
  child: Child & { settings: ChildSettings | null }
): Promise<DevotionalContent> {
  const grade = child.grade;
  const faithMode = child.settings?.faithMode || "FAITH_FORWARD";
  const gradeDesc = getGradeDescription(grade);
  const faithDesc = getFaithModeDescription(faithMode);

  const systemPrompt = `You are a loving Christian children's devotional writer, creating daily scripture devotionals for homeschool families. Your devotionals are warm, engaging, and age-appropriate.

Write for: ${gradeDesc}

Faith approach: ${faithDesc}

Your devotional should feel like a gentle conversation with a child, not a lecture. Use "you" to speak directly to the child. Include wonder and delight in God's Word.`;

  const gradeLabel = getGradeLabel(grade);
  const userPrompt = `Create a daily devotional for ${child.name}, a ${gradeLabel}.

Generate a JSON object with these fields:
- scriptureReference: Choose one verse from the public-domain verse list below.
- scriptureText: Copy that verse word for word from the list. Scripture must use only public-domain translation wording, the Berean Standard Bible (BSB) as given in the list, or the King James Version (KJV). Never use NIrV, ICB, NIV, ESV, NLT or any paraphrase.
- title: A short, engaging title for today's devotional (5-8 words max)
- explanation: ${grade === "K" ? "2-3" : "3-4"} sentences explaining what the verse means in simple, relatable terms. Use examples from a child's daily life.
- reflection: A thought-provoking but simple question or statement for the child to think about. Start with "Think about..." or ask a gentle question.
- prayerPrompt: A simple, short prayer prompt the child can use (1-2 sentences starting with "Dear God..." or "Lord Jesus...")
- deeperContext: ${faithMode === "FULL_DISCIPLESHIP" ? "2-3 sentences providing deeper theological context or connection to the gospel for children ready for more." : "1-2 sentences with an optional activity or way to remember this verse today."}

Make the content fresh and specific - avoid generic platitudes. Choose a verse that would resonate with young children's experiences.

Public-domain verse list (Berean Standard Bible):
${verseListForPrompt()}

Respond with valid JSON only.`;

  const completion = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    response_format: { type: "json_object" },
    temperature: 0.9,
  });

  const content = completion.choices[0]?.message?.content;
  if (!content) {
    throw new Error("No response from AI");
  }

  try {
    const parsed = JSON.parse(content) as DevotionalContent;
    return parsed;
  } catch (error) {
    console.error("Failed to parse devotional response:", content);
    throw new Error("Invalid devotional format from AI");
  }
}

function verseListForPrompt(): string {
  return QUIET_HILL_VERSES.map((v) => `- ${v.scriptureReference}: "${v.scriptureText}"`).join("\n");
}

const normalizeVerse = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

const normalizeRef = (ref: string) => (ref ?? "").replace(/\s+/g, " ").trim().toLowerCase();

/** The Quiet Hill verse with this reference, if the reference is in the public-domain set. */
export function publicDomainVerseFor(reference: string) {
  const ref = normalizeRef(reference);
  return QUIET_HILL_VERSES.find((v) => v.scriptureReference.toLowerCase() === ref);
}

/**
 * Keep only public-domain scripture in an AI-written devotional. A verse whose reference
 * is in the Quiet Hill set is stored with that set's exact BSB wording. Otherwise the
 * devotional is kept only if its wording matches a verse in the set exactly; if not, the
 * built-in public-domain verse for the day is used, so unverified translation wording
 * never reaches a child.
 */
/** Every field of a devotional built around one Quiet Hill verse, so none of them disagree. */
function quietHillDevotional(day: QuietHillVerse, faithMode: string): DevotionalContent {
  return {
    scriptureReference: day.scriptureReference,
    scriptureText: day.scriptureText,
    title: day.title,
    explanation: day.explanation,
    reflection: day.reflection,
    prayerPrompt: faithMode === "VALUES_ONLY" ? "" : day.prayerPrompt,
    deeperContext: `Remember ${day.scriptureReference} today: "${day.scriptureText}"`,
  };
}

function verseByText(text: string | null | undefined): QuietHillVerse | undefined {
  const t = normalizeVerse(text ?? "");
  return QUIET_HILL_VERSES.find((v) => normalizeVerse(v.scriptureText) === t);
}

export function withPublicDomainScripture(
  content: DevotionalContent,
  child: Child & { settings: ChildSettings | null },
  dateKey: string,
): DevotionalContent {
  const byRef = publicDomainVerseFor(content.scriptureReference);
  if (byRef) return { ...content, scriptureReference: byRef.scriptureReference, scriptureText: byRef.scriptureText };
  const byText = verseByText(content.scriptureText);
  if (byText) return { ...content, scriptureReference: byText.scriptureReference, scriptureText: byText.scriptureText };
  return quietHillDevotional(quietHillVerseFor(dateKey), child.settings?.faithMode || "FAITH_FORWARD");
}

/**
 * A stored devotional as it may be shown. Built-in fallbacks are left alone. A verse whose
 * reference is in the public-domain set is shown with that set's exact BSB wording, which
 * also fixes rows written before the AI prompt was limited to public-domain wording.
 */
export function publicDomainStoredScripture<T extends { scriptureReference: string; scriptureText: string; date: string; faithMode?: string | null; deeperContext?: string | null }>(row: T, currentFaithMode?: string | null): T {
  if (BUILT_IN_FALLBACK_TEXT.has(row.scriptureText)) return row;
  const known = publicDomainVerseFor(row.scriptureReference) ?? verseByText(row.scriptureText);
  if (known) {
    // Rows saved by the earlier fallback carried another verse's deeper context.
    const strayContext = row.deeperContext && FALLBACK_CONTEXT.has(row.deeperContext)
      ? { deeperContext: quietHillDevotional(known, "FAITH_FORWARD").deeperContext }
      : {};
    if (known.scriptureText === row.scriptureText && known.scriptureReference === row.scriptureReference && !("deeperContext" in strayContext)) return row;
    return { ...row, scriptureReference: known.scriptureReference, scriptureText: known.scriptureText, ...strayContext };
  }
  // Unverified wording: show that day's whole public-domain devotional instead, so the
  // title, explanation, reflection and prayer all belong to the verse being shown.
  const faithMode = row.faithMode === "VALUES_ONLY" || currentFaithMode === "VALUES_ONLY" ? "VALUES_ONLY" : "FAITH_FORWARD";
  return { ...row, ...quietHillDevotional(quietHillVerseFor(row.date), faithMode) };
}

function getWeekStartDate(date: Date): string {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Monday as week start
  d.setDate(diff);
  return d.toISOString().split("T")[0];
}

export async function ensureDevotionalForToday(
  childId: string
): Promise<Devotional> {
  const child = await storage.getChildById(childId);
  if (!child) {
    throw new Error("Child not found");
  }

  const cadence = child.settings?.devotionalCadence || "daily";
  const now = new Date();
  
  // For weekly cadence, use the Monday of the current week as the date key
  const dateKey = cadence === "weekly" 
    ? getWeekStartDate(now)
    : now.toISOString().split("T")[0];

  const existing = await storage.getDevotionalByChildAndDate(childId, dateKey);
  if (existing) {
    return publicDomainStoredScripture(existing, child.settings?.faithMode);
  }

  let content: DevotionalContent;
  try {
    content = withPublicDomainScripture(await generateDevotional(child), child, dateKey);
  } catch (error) {
    // No 401/500 dead-end: when OpenAI is unavailable or the key is bad, serve a
    // built-in scripture devotional and still persist it like a normal day. P0-2.
    console.warn(
      `[devotionalService] AI devotional generation failed (${error instanceof Error ? error.message : String(error)}). Falling back to built-in scripture devotional.`,
    );
    content = getFallbackDevotional(child);
  }

  const devotional = await storage.createDevotional({
    childId,
    date: dateKey,
    grade: child.grade,
    faithMode: child.settings?.faithMode || "FAITH_FORWARD",
    scriptureReference: content.scriptureReference,
    scriptureText: content.scriptureText,
    title: content.title,
    explanation: content.explanation,
    reflection: content.reflection,
    prayerPrompt: content.prayerPrompt,
    deeperContext: content.deeperContext,
  });

  return devotional;
}

// Wording of the earlier built-in fallbacks, which did not come from a public-domain
// translation. Quiet Hill swaps those rows for a verse from its own set.
const BUILT_IN_FALLBACK_TEXT = new Set([
  "Never let loving devotion or faithfulness leave you.",
  "I praise You, for I am fearfully and wonderfully made.",
  "The LORD your God is among you; He is mighty to save. He will rejoice over you with gladness.",
]);

const FALLBACK_CONTEXT = new Set([
  "Try this today: do one quiet kind thing for someone without being asked, just because you care.",
  "When we know we are loved by God, we can love others more freely too. Being 'wonderfully made' is true for every person you meet.",
  "Remember this verse today: God delights in you. You can carry that truth with you wherever you go.",
]);

const OLD_FALLBACK_TEXT = new Set([
  "I praise you because I am fearfully and wonderfully made.",
  "The Lord your God is with you; he will take great delight in you.",
]);

/**
 * What Quiet Hill says today. A devotional already written for today is used. Otherwise a
 * built-in public-domain verse. This never calls the AI. Null when faith is off.
 */
export async function quietHillForToday(childId: string): Promise<QuietHillDay | null> {
  const settings = await storage.getChildSettings(childId);
  const faithMode = settings?.faithMode ?? "FAITH_FORWARD";
  if (!isFaithMode(faithMode)) return null;
  const now = new Date();
  const dateKey = settings?.devotionalCadence === "weekly" ? getWeekStartDate(now) : now.toISOString().split("T")[0];
  const written = await storage.getDevotionalByChildAndDate(childId, dateKey);
  if (written && isFaithMode(written.faithMode) && !OLD_FALLBACK_TEXT.has(written.scriptureText)) {
    const shown = publicDomainStoredScripture(written, faithMode);
    const known = publicDomainVerseFor(shown.scriptureReference);
    return {
      key: shown.id,
      source: "devotional",
      translation: null,
      scriptureReference: shown.scriptureReference,
      scriptureText: shown.scriptureText,
      title: shown.title,
      explanation: shown.explanation,
      reflection: shown.reflection,
      prayerPrompt: shown.prayerPrompt ?? "",
      activity: known?.activity ?? DEFAULT_QUIET_HILL_ACTIVITY,
    };
  }
  return { ...quietHillVerseFor(dateKey), key: `built-in-${dateKey}`, source: "built-in", translation: QUIET_HILL_TRANSLATION };
}
