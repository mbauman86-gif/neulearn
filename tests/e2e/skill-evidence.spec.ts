import fs from "node:fs/promises";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { loginParent, openDb, seedFamily, type Db } from "./helpers";

// Parent mastery evidence (mastery-evidence/acceptance.md).
const SHOTS = process.env.MASTERY_SHOTS_DIR;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await fs.mkdir(SHOTS, { recursive: true });
  const view = page.getByTestId("skill-evidence-page");
  const size = page.viewportSize()!;
  const height = await view.evaluate((el) => el.scrollHeight);
  await page.setViewportSize({ width: size.width, height: height + 120 });
  await view.screenshot({ path: path.join(SHOTS, name) });
  await page.setViewportSize(size);
}

const utc = (d: Date) => d.toISOString().replace("Z", "");
function daysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(10, 0, 0, 0);
  return d;
}

const QUESTIONS = [
  { questionId: "q1", prompt: "What is 2 + 1?", type: "choice", options: ["3", "7", "9"], correctAnswer: "3" },
  { questionId: "q2", prompt: "What is 3 + 2?", type: "choice", options: ["5", "8", "10"], correctAnswer: "5" },
  { questionId: "q3", prompt: "What is 1 + 1?", type: "choice", options: ["2", "4", "6"], correctAnswer: "2" },
];

async function lesson(db: Db, childId: string, skill: string, ago: number, right: number) {
  const when = daysAgo(ago);
  const { rows } = await db.query(
    `insert into lesson_instances (child_id, difficulty_used, mode_used, subject, title, objective, target_skill_name, steps, assessment, status, date, created_at, completed_at)
     values ($1, 'easy', 'hands_on', 'MATH', $2, $2, $2, '[]'::json, $3::json, 'COMPLETED', $4, $5, $5) returning id`,
    [childId, skill, JSON.stringify({ questions: QUESTIONS }), when.toISOString().slice(0, 10), utc(when)],
  );
  let t = 0;
  const add = (q: (typeof QUESTIONS)[number], answer: string, n: number) =>
    db.query(
      `insert into lesson_attempts (lesson_instance_id, child_id, question_id, child_answer, correct_answer, is_correct, attempt_number, timestamp)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [rows[0].id, childId, q.questionId, answer, q.correctAnswer, answer === q.correctAnswer, n, utc(new Date(when.getTime() + ++t * 5000))],
    );
  const tries: number[] = [];
  for (const [i, q] of QUESTIONS.entries()) {
    if (i < right) { await add(q, q.correctAnswer, 1); tries.push(1); }
    else { await add(q, q.options[1], 1); await add(q, q.correctAnswer, 2); tries.push(2); }
  }
  for (const [i, q] of QUESTIONS.entries()) await add(q, q.correctAnswer, tries[i] + 1);
}

async function progress(db: Db, childId: string, skillId: string, level: string, results: number, right: number, days: number, variety: number) {
  const p = level === "DEVELOPING" ? null : utc(daysAgo(level === "FLUENT" ? 6 : 1));
  const f = level === "FLUENT" ? utc(daysAgo(1)) : null;
  await db.query(
    `insert into child_skill_progress (child_id, skill_id, mastery_level, evidence_count, attempt_count, success_count, practice_days_count, context_variety_count, first_proficient_at, first_fluent_at, last_practice_date, last_practice_timestamp)
     values ($1, $2, $3, $4, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [childId, skillId, level, results, right, days, variety, p, f, daysAgo(1).toISOString().slice(0, 10), utc(daysAgo(1))],
  );
}

test("Ashlee opens a skill and sees real evidence and the rule behind the verdict", async ({ page }) => {
  const db = await openDb();
  try {
    const { parent, child } = await seedFamily(db);
    const { rows: skills } = await db.query("select id, name from skills where subject = 'MATH' and grade_level = 'K' order by strand, order_in_strand limit 4");
    const [learning, practicing, mastered, untouched] = skills;

    await lesson(db, child.id, learning.name, 3, 1);
    await lesson(db, child.id, learning.name, 2, 2);
    await lesson(db, child.id, learning.name, 1, 2);
    await progress(db, child.id, learning.id, "DEVELOPING", 25, 18, 3, 2);
    await lesson(db, child.id, practicing.name, 2, 3);
    await lesson(db, child.id, practicing.name, 1, 3);
    await progress(db, child.id, practicing.id, "PROFICIENT", 14, 14, 2, 3);
    for (const d of [8, 6, 3, 1]) await lesson(db, child.id, mastered.name, d, 3);
    await progress(db, child.id, mastered.id, "FLUENT", 28, 28, 4, 4);

    await page.setViewportSize({ width: 1280, height: 900 });
    await loginParent(page, parent);
    await page.goto("/parent/dashboard");
    const card = page.getByTestId(`skill-evidence-card-${child.id}`);
    await expect(card.getByTestId(`skill-row-${learning.id}`)).toContainText("Learning");
    await expect(card.getByTestId(`skill-row-${practicing.id}`)).toContainText("Practicing");
    await expect(card.getByTestId(`skill-row-${mastered.id}`)).toContainText("Mastered");
    if (SHOTS) {
      await fs.mkdir(SHOTS, { recursive: true });
      await page.getByTestId("skill-evidence-section").screenshot({ path: path.join(SHOTS, "01-dashboard-skills.png") });
    }

    await card.getByTestId(`skill-row-${learning.id}`).click();
    const view = page.getByTestId("skill-evidence-page");
    await expect(view.getByTestId("skill-verdict")).toHaveText("Learning");
    await expect(view.getByTestId("evidence-sentence")).toHaveText("Elijah is still learning this skill. Elijah got 5 of 9 questions right on the first try. Finished lessons: 3. Practice days: 3.");
    await expect(view.getByTestId("evidence-rule")).toContainText("What it takes to reach Practicing");
    await expect(view.getByTestId("evidence-rule")).toContainText("5 of 12 (42%)");
    await expect(view.getByTestId("evidence-day")).toHaveCount(3);
    await expect(view.getByTestId("evidence-day").first()).toContainText("1 of 3");
    await expect(view.getByTestId("evidence-totals")).toContainText("5 of 9 first answers by Elijah were right");
    await expect(view.getByTestId("evidence-breakdown")).toContainText("First answers by Elijah");
    await expect(view.getByTestId("evidence-breakdown")).toContainText("5 of 9 right");
    await expect(view.getByTestId("evidence-breakdown")).toContainText("5 of 12 right");
    await expect(view.getByTestId("evidence-rule")).toContainText("To reach this level, at least 80%");
    await expect(view.getByTestId("evidence-rule")).toContainText("at least 70%");
    const first = view.getByTestId("evidence-lesson").first();
    await expect(first).toContainText("What is 1 + 1?");
    await expect(first).toContainText('Elijah answered "4". Got it on try 2.');
    await expect(first).toContainText("Asked again:");
    await shot(page, "02-learning-skill.png");

    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await shot(page, "03-learning-skill-phone.png");
    await page.setViewportSize({ width: 1280, height: 900 });

    await page.goto(`/parent/child/${child.id}/skills/${mastered.id}`);
    await expect(view.getByTestId("skill-verdict")).toHaveText("Mastered");
    await expect(view.getByTestId("evidence-rule")).toContainText("The rule for Mastered");
    await shot(page, "04-mastered-skill.png");

    await page.goto(`/parent/child/${child.id}/skills/${practicing.id}`);
    await expect(view.getByTestId("skill-verdict")).toHaveText("Practicing");
    await shot(page, "05-practicing-skill.png");

    await page.goto("/parent/dashboard");
    await card.getByTestId(`skill-show-all-${child.id}`).click();
    await card.getByTestId(`skill-row-${untouched.id}`).click();
    await expect(view.getByTestId("evidence-sentence")).toContainText("has not started this skill yet");
    await expect(view.getByTestId("evidence-no-history")).toBeVisible();
    await shot(page, "06-not-started-skill.png");
  } finally {
    await db.end();
  }
});

test("a new child shows an honest empty state", async ({ page }) => {
  const db = await openDb();
  try {
    const { parent, child } = await seedFamily(db);
    await loginParent(page, parent);
    await page.goto("/parent/dashboard");
    const card = page.getByTestId(`skill-evidence-card-${child.id}`);
    await expect(card.getByTestId("skill-evidence-empty")).toContainText("Elijah has not worked on any skills yet");
    if (SHOTS) {
      await fs.mkdir(SHOTS, { recursive: true });
      await card.screenshot({ path: path.join(SHOTS, "07-new-child-empty.png") });
    }
  } finally {
    await db.end();
  }
});
