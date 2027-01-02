import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { expect, request, type APIRequestContext, type Page } from "@playwright/test";
import bcrypt from "bcrypt";
import pg from "pg";

/**
 * Seeding for e2e specs, straight into the embedded Postgres the dev server uses
 * (tests/setup/e2eGlobalSetup.ts). Every spec makes its own family, so specs can run in
 * any order and at the same time.
 */

const FIXTURE_PATH = path.join(os.tmpdir(), "neulearn-e2e-fixture.json");
const PIN = "1234";
const PASSWORD = "e2e-parent-password";
const pinHash = bcrypt.hash(PIN, 4);
const passwordHash = bcrypt.hash(PASSWORD, 4);

export type Db = pg.Client;
export interface Child { id: string; name: string; username: string; pin: string }
export interface Parent { id: string; email: string; password: string }

export async function openDb(): Promise<Db> {
  const { databaseUrl } = JSON.parse(await fs.readFile(FIXTURE_PATH, "utf-8"));
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  return db;
}

const at = (daysAgo: number, minutes = 0) => new Date(Date.now() - daysAgo * 86_400_000 + minutes * 60_000);
export const dayOf = (daysAgo = 0) => at(daysAgo).toISOString().slice(0, 10);

export async function seedFamily(
  db: Db,
  options: { name?: string; faithMode?: string; subjects?: string[]; grade?: string; readingStage?: string } = {},
): Promise<{ parent: Parent; child: Child }> {
  const {
    name = "Elijah", faithMode = "VALUES_ONLY", subjects = ["READING", "MATH", "CHARACTER"], grade = "K", readingStage,
  } = options;
  const tag = randomUUID().slice(0, 8);
  const email = `play-${tag}@example.com`;
  const parent = (await db.query("insert into users (email, password_hash, role) values ($1, $2, 'PARENT') returning id", [email, await passwordHash])).rows[0];
  const username = `play-${tag}`;
  const child = (
    await db.query("insert into children (parent_id, name, grade, username, pin_hash) values ($1, $2, $3, $4, $5) returning id", [
      parent.id, name, grade, username, await pinHash,
    ])
  ).rows[0];
  await db.query(
    `insert into child_settings (child_id, faith_mode, subjects_enabled${readingStage ? ", reading_stage" : ""})
     values ($1, $2, $3::json${readingStage ? ", $4" : ""})`,
    readingStage ? [child.id, faithMode, JSON.stringify(subjects), readingStage] : [child.id, faithMode, JSON.stringify(subjects)],
  );
  return { parent: { id: parent.id, email, password: PASSWORD }, child: { id: child.id, name, username, pin: PIN } };
}

export const RHYME_QUESTIONS = [
  { questionId: "q1", prompt: "Which word rhymes with 'cat'?", type: "choice", options: ["hat", "dog", "sun"], correctAnswer: "hat", hint: "Cat and hat both end with the same sound." },
  { questionId: "q2", prompt: "Which word rhymes with 'pig'?", type: "choice", options: ["dig", "cup", "bed"], correctAnswer: "dig", hint: "Pig and dig both end with the same sound." },
];

/** Lessons with their first tries. `right` is how many of the two questions were right. */
export async function seedLesson(
  db: Db,
  childId: string,
  options: { subject?: string; skill?: string; daysAgo?: number; minutes?: number; right?: 0 | 1 | 2; status?: string; questions?: object[] } = {},
): Promise<string> {
  const { subject = "MATH", skill = "Count to 10", daysAgo = 0, minutes = -60, right = 2, status = "COMPLETED", questions = RHYME_QUESTIONS } = options;
  const when = at(daysAgo, minutes);
  const { rows } = await db.query(
    `insert into lesson_instances
       (child_id, difficulty_used, mode_used, subject, title, objective, target_skill_name, steps, assessment, status, date, created_at, completed_at)
     values ($1, 'easy', 'hands_on', $2, $3, $3, $3, '[]'::json, $4::json, $5, $6, $7, $8) returning id`,
    [childId, subject, skill, JSON.stringify({ questions }), status, when.toISOString().slice(0, 10), when, status === "COMPLETED" ? when : null],
  );
  if (status !== "COMPLETED") return rows[0].id;
  for (const [i, question] of RHYME_QUESTIONS.entries()) {
    await db.query(
      `insert into lesson_attempts (lesson_instance_id, child_id, question_id, child_answer, correct_answer, is_correct, attempt_number, timestamp)
       values ($1, $2, $3, 'x', 'y', $4, 1, $5)`,
      [rows[0].id, childId, question.questionId, i < right, when],
    );
  }
  return rows[0].id;
}

export async function seedLessons(db: Db, childId: string, subject: string, count: number, options: { skill?: string; fromDaysAgo?: number } = {}) {
  for (let i = 0; i < count; i++) {
    await seedLesson(db, childId, { subject, skill: options.skill, daysAgo: (options.fromDaysAgo ?? 1) + (i % 6), minutes: -60 - i });
  }
}

/** Practiced skills, most grown first. */
export async function seedProgress(db: Db, childId: string, subject: string, levels: string[]) {
  const { rows } = await db.query("select id from skills where subject = $1 and grade_level = 'K' order by name limit $2", [subject, levels.length]);
  for (const [i, level] of levels.entries()) {
    await db.query(
      `insert into child_skill_progress (child_id, skill_id, mastery_level, evidence_count, success_count, attempt_count, last_practice_date)
       values ($1, $2, $3, 6, 6, 6, $4)`,
      [childId, rows[i].id, level, dayOf(2)],
    );
  }
}

export async function seedSignals(db: Db, childId: string, signalType: string, count: number, data: object = {}) {
  for (let i = 0; i < count; i++) {
    await db.query("insert into learning_signals (child_id, signal_type, channel, data, created_at) values ($1, $2, 'disposition', $3::json, $4)", [
      childId, signalType, JSON.stringify(data), at(i + 1),
    ]);
  }
}

export async function seedState(db: Db, childId: string, state: Record<string, unknown>) {
  const columns = Object.keys(state);
  await db.query(
    `insert into child_adaptation_state (child_id, ${columns.join(", ")}) values ($1, ${columns.map((_, i) => `$${i + 2}`).join(", ")})`,
    [childId, ...columns.map((c) => state[c])],
  );
}

/** Answer narration at once with "no voice", so lines pace themselves and nothing leaves
 * this machine. The elijah spec covers the real narration path. */
export async function useDeviceVoice(page: Page) {
  await page.route("**/api/audio-cache", (route) => route.fulfill({ status: 503, body: "{}" }));
}

export async function loginChild(page: Page, child: Child) {
  await useDeviceVoice(page);
  const res = await page.request.post("/api/auth/child/login", { data: { username: child.username, pin: child.pin } });
  expect(res.status()).toBe(200);
}

export async function openIsland(page: Page, child: Child) {
  await loginChild(page, child);
  await page.goto("/v2/child/today");
  await expect(page.getByTestId("v2-today-cub")).toBeVisible();
}

export async function loginParent(page: Page, parent: Parent) {
  const res = await page.request.post("/api/auth/login", { data: { email: parent.email, password: parent.password } });
  expect(res.status()).toBe(200);
}

/** A parent preview must leave the lesson unscored. The child then finishes it in a separate session. */
export async function completeLessonAsChild(parentRequest: APIRequestContext, childId: string, lessonInstanceId: string) {
  const preview = await parentRequest.post(`/api/adaptive/lessons/${lessonInstanceId}/complete`, { data: {} });
  expect(preview.status()).toBe(200);
  expect(await preview.json()).toMatchObject({ parentPreview: true });

  const childrenRes = await parentRequest.get("/api/children");
  expect(childrenRes.status()).toBe(200);
  const child = (await childrenRes.json()).find((c: any) => c.id === childId);
  expect(child).toBeTruthy();
  const childRequest = await request.newContext({ baseURL: "http://localhost:5000" });
  try {
    const login = await childRequest.post("/api/auth/child/login", { data: { username: child.username, pin: PIN } });
    expect(login.status()).toBe(200);
    const queueRes = await childRequest.get(`/api/daily-queue/${childId}`);
    expect(queueRes.status()).toBe(200);
    const complete = await childRequest.post(`/api/adaptive/lessons/${lessonInstanceId}/complete`, { data: {} });
    expect(complete.status()).toBe(200);
    expect((await complete.json()).parentPreview).toBeFalsy();
  } finally {
    await childRequest.dispose();
  }
}
