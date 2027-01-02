import { eq } from "drizzle-orm";
import { db } from "./db";
import { storage } from "./storage";
import { lessonInstances, type LessonInstance } from "@shared/schema";
import { handsOnQuestionsFor, newHandsOnQuestionsFor, isHandsOn } from "@shared/handsOn";
import { questionOptions } from "@shared/answerMatch";
import { isMiddleSchoolSkillName } from "@shared/middleSchoolCurriculum";

// Round 6: hands-on questions are added to a lesson the first time it is opened, and saved
// on the lesson, so the answer route and the parent evidence see the same questions.

/** Words the island has a drawing for, so picture tiles can really show a picture. */
const PICTURE_WORDS = new Set([
  "apple", "duck", "flower", "ball", "fish", "kitten", "puppy", "pup", "fox", "chick", "small", "big", "tall", "fast",
  "hat", "sun", "bed", "cup", "bus", "van", "map", "mop", "heart", "hug", "tree", "water", "seed", "rock", "smile",
  "think", "yes", "no", "numbers", "adding", "shapes", "measure", "letters", "rhyme", "book", "friends", "look",
  "lantern", "cat", "dog", "bunny", "pig", "star",
]);
export const hasPictureWord = (word: string) => PICTURE_WORDS.has(String(word).trim().toLowerCase());

/** How many hands-on questions a lesson gets for this child. */
export async function handsOnCountFor(childId: string): Promise<number> {
  const [state, settings] = await Promise.all([
    storage.getChildAdaptationState(childId),
    storage.getChildSettings(childId),
  ]);
  const tapLean = state?.preferredModality === "tap";
  const handsOnStyle = (settings?.learningStyle ?? "HANDS_ON_MONTESSORI") === "HANDS_ON_MONTESSORI";
  return tapLean || handsOnStyle ? 2 : 1;
}

type Q = NonNullable<LessonInstance["assessment"]>["questions"][number];

export async function withHandsOn(lesson: LessonInstance): Promise<LessonInstance> {
  const questions = (lesson.assessment?.questions ?? []) as Array<Q & { activity?: unknown }>;
  if (questions.length === 0 || questions.some(isHandsOn)) return lesson;
  if (lesson.kind === "MASTERY_CHECK") return lesson;
  // Grades 6 to 8 skills (NL-11): no basket, sorting or matching add-ons, which are
  // built for early learners and would put "put 3 fish in the basket" in a 12 year old's lesson.
  if (isMiddleSchoolSkillName(lesson.targetSkillName)) return lesson;
  // Only lessons nobody has answered yet, so a lesson in progress keeps its questions.
  if (lesson.status === "COMPLETED" || lesson.status === "SKIPPED") return lesson;
  const attempts = await storage.getAttemptsForLesson(lesson.id);
  if (attempts.length > 0) return lesson;

  const count = await handsOnCountFor(lesson.childId);
  const setIndex = lesson.createdAt ? Math.floor(lesson.createdAt.getTime() / 86_400_000) + lesson.id.charCodeAt(0) : 0;
  // NL-17: alternate lessons bring in a new activity type (tens and ones, sound match,
  // pattern finisher), so hands-on play varies from lesson to lesson.
  const fresh = setIndex % 2 === 1 ? (newHandsOnQuestionsFor(lesson.subject, Math.floor(setIndex / 2), 1) as unknown as Q[]) : [];
  const classic = handsOnQuestionsFor(lesson.subject, setIndex, Math.max(0, count - fresh.length)) as unknown as Q[];
  const extra = [...fresh, ...classic];
  if (extra.length === 0) return lesson;
  const assessment = { ...(lesson.assessment ?? { questions: [] }), questions: [...questions, ...extra] };
  await db.update(lessonInstances).set({ assessment }).where(eq(lessonInstances.id, lesson.id));
  return { ...lesson, assessment };
}

/** How a non-hands-on question is shown to this child right now. */
export async function shownAsFor(childId: string, question: { options?: string[] | null; type?: string }): Promise<"picture" | "tiles"> {
  const state = await storage.getChildAdaptationState(childId);
  if (state?.preferredModality !== "picture") return "tiles";
  const options = questionOptions(question);
  return options.some(hasPictureWord) ? "picture" : "tiles";
}
