import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { randomUUID, createHash } from "node:crypto";
import net from "node:net";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import EmbeddedPostgres from "embedded-postgres";
import bcrypt from "bcrypt";
import {
  celebrateEffort,
  COMMON_CHILD_LINES,
  homecomingLine,
  TAP_YOUR_PICTURE,
  tapYourNumbersPrompt,
  todayGreeting,
  treasureLine,
} from "../../client/src/lib/childCopy";

const SERVER_PORT = 5000;
const PID_FILE = path.join(os.tmpdir(), "neulearn-e2e-server.pid");

async function waitForPort(port: number, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const up = await new Promise<boolean>((resolve) => {
      const socket = net.connect({ port, host: "127.0.0.1" });
      socket.once("connect", () => {
        socket.destroy();
        resolve(true);
      });
      socket.once("error", () => resolve(false));
    });
    if (up) return;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`dev server did not start listening on port ${port} within ${timeoutMs}ms`);
}

/**
 * Playwright global setup for the Elijah check (BUILD-PLAN.md Slice 1).
 *
 * Mirrors tests/setup/globalSetup.ts (real embedded-postgres, not a mock) but for
 * the e2e run: it starts the DB, then seeds it DIRECTLY via storage/db (no HTTP,
 * no OpenAI) with one parent, one child (Elijah, PIN known to the spec), one MATH
 * skill, one pre-built lesson_instance with zero-typing "number" type assessment
 * questions, and a daily_queue item already pointing at that lesson so the child
 * path never calls POST /api/adaptive/lessons/generate (which would need a live
 * OpenAI key).
 *
 * The audio-cache table is pre-warmed for every string the app will narrate
 * during this exact path, keyed by the same content hash the server computes
 * (sha256 of voice|speed|text) -- so /api/audio-cache resolves as a real cache
 * hit instead of attempting a live OpenAI TTS call. Narration is genuinely
 * exercised end to end; only the first-time synthesis is stubbed, exactly like
 * production behaves for every replay after the first.
 *
 * Playwright runs this BEFORE spawning the webServer (`npm run dev`), and the
 * env vars set here are inherited by that child process -- same mechanism
 * tests/setup/globalSetup.ts relies on for vitest.
 */

const FIXTURE_PATH = path.join(os.tmpdir(), "neulearn-e2e-fixture.json");
const AUDIO_VOICE = "nova";
const AUDIO_SPEED = "0.9";

function audioContentHash(text: string): string {
  return createHash("sha256").update(`${AUDIO_VOICE}|${AUDIO_SPEED}|${text.trim()}`).digest("hex");
}

async function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const address = srv.address();
      if (address && typeof address === "object") {
        const port = address.port;
        srv.close(() => resolve(port));
      } else {
        srv.close();
        reject(new Error("could not determine free port"));
      }
    });
  });
}

export default async function setup() {
  const dataDir = path.join(os.tmpdir(), `neulearn-e2e-pg-${randomUUID()}`);
  const port = await findFreePort();
  const databaseUrl = `postgres://neulearn_e2e:neulearn_e2e@127.0.0.1:${port}/neulearn_e2e`;

  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: "neulearn_e2e",
    password: "neulearn_e2e",
    port,
    persistent: false,
  });

  await pg.initialise();
  await pg.start();
  await pg.createDatabase("neulearn_e2e");

  process.env.DATABASE_URL = databaseUrl;
  process.env.DB_DRIVER = "node-postgres";
  process.env.NODE_ENV = "development";
  process.env.SESSION_SECRET = "e2e-session-secret";
  process.env.OPENAI_API_KEY = "e2e-not-a-real-key";
  process.env.AI_INTEGRATIONS_OPENAI_API_KEY = "e2e-not-a-real-key";
  process.env.AI_INTEGRATIONS_OPENAI_BASE_URL = "";
  process.env.COMMUNITY_ENABLED = "false";
  process.env.AI_TUTOR_FREETEXT = "false";

  const repoRoot = path.resolve(import.meta.dirname, "../..");
  const drizzleKitBin = path.join(repoRoot, "node_modules", "drizzle-kit", "bin.cjs");
  execFileSync(
    process.execPath,
    [drizzleKitBin, "push", "--force"],
    { stdio: "inherit", cwd: repoRoot, env: { ...process.env, DATABASE_URL: databaseUrl } },
  );

  // Dynamic imports -- server/db.ts reads DATABASE_URL/DB_DRIVER at module load, so these
  // must not be imported until the env vars above are set (static imports would hoist).
  const { storage } = await import("../../server/storage");
  const { seedSkills } = await import("../../server/seedSkills");

  await seedSkills();

  const allSkills = await storage.getAllSkills();
  const mathSkill = allSkills.find((s) => s.name === "Add and Subtract within 5");
  if (!mathSkill) {
    throw new Error(
      "e2e fixture: expected seedSkills() to have created 'Add and Subtract within 5' -- check server/seedSkills.ts K2_SKILLS hasn't been renamed.",
    );
  }

  const parentPasswordHash = await bcrypt.hash("e2e-parent-password", 10);
  const parent = await storage.createUser("elijah-e2e-parent@example.com", parentPasswordHash);

  const childName = "Elijah";
  const childPin = "1234";
  const childPinHash = await bcrypt.hash(childPin, 10);
  const child = await storage.createChild({
    parentId: parent.id,
    name: childName,
    grade: "K",
    username: "elijah-e2e",
    pinHash: childPinHash,
    faithMode: "FAITH_FORWARD",
    learningStyle: "BALANCED",
  });

  const today = new Date().toISOString().split("T")[0];

  // FRESH daily queue (P0-1 / Elijah step 4): the core item points at a skill but has
  // NO pre-linked lessonInstanceId. Tapping it in the browser must hit
  // POST /api/daily-queue/:queueId/items/:itemId/start-lesson, which builds a real
  // lesson via the deterministic template fallback (no live OpenAI call) and links it.
  // Nothing is seeded here that lets the child path skip that create-on-tap step.
  const queueItemId = randomUUID();
  await storage.createDailyQueue({
    childId: child.id,
    date: today,
    items: [
      {
        id: queueItemId,
        type: "CORE_LEARNING",
        skillId: mathSkill.id,
        skillName: mathSkill.name,
        subject: "MATH",
        description: mathSkill.description,
        estimatedMinutes: 5,
        status: "PENDING",
        order: 0,
      },
    ],
    totalItems: 1,
  });

  // The fallback lesson is deterministic for a given skill (fake OpenAI key => the AI
  // path fails fast and falls back; no lesson template is seeded, so the built-in
  // deterministic check is used). We build ONE reference copy here only to learn the
  // exact strings the child path will narrate -- goal, worked example, and each
  // assessment prompt -- then pre-warm their audio-cache entries. The browser creates
  // its OWN identical-content lesson on tap; this reference copy is never linked to the
  // queue, so Elijah still starts from a genuinely fresh item.
  const { adaptiveEngine } = await import("../../server/adaptiveEngine");
  const referenceLesson = await adaptiveEngine.buildLessonInstance(child.id, "MATH", mathSkill.id);

  const lessonGoal = referenceLesson.goal ?? referenceLesson.objective;
  const questions = (referenceLesson.assessment?.questions ?? []).map((q) => ({
    prompt: q.prompt,
    hint: q.hint ?? "",
    type: q.type,
    options: q.options ? [...q.options] : null,
    correctAnswer: String(q.correctAnswer),
  }));
  if (questions.length === 0) {
    throw new Error("e2e fixture: fallback lesson produced no assessment questions to drive");
  }

  // What Ari says on the Show step (LessonPlayerCub), one line at a time.
  const teach = referenceLesson.teachPhase;
  const showLines = [
    // By itself Ari says the first two sentences of the explanation.
    teach?.conceptExplanation?.match(/^(?:[^.!?]+[.!?]+\s*){1,2}/)?.[0].trim(),
    teach?.workedExample?.problem,
    ...(teach?.workedExample?.steps ?? []).map((s) => s.instruction),
    teach?.workedExample?.answer,
  ].filter((line): line is string => !!line);

  // Pre-warm every string the Elijah path will narrate, so /api/audio-cache resolves
  // as a cache hit and never attempts a live OpenAI call. See file header.
  const greeting = todayGreeting(new Date().getHours(), childName);
  // narratedStrings[0..1] = login, [2] = home greeting, [3] = lesson goal,
  // [4] = first question prompt. The elijah spec asserts narration fired on each screen
  // using exactly these indices -- keep this order stable.
  const narratedStrings = [
    TAP_YOUR_PICTURE,
    tapYourNumbersPrompt(childName),
    greeting,
    lessonGoal,
    questions[0].prompt,
  ];

  // Everything the child path POSTs to /api/audio-cache across login, home, and the full
  // lesson flow -- deduped. Pre-warming all of it keeps the run a pure cache-hit path
  // (P0-3 hard rule: no OpenAI spend).
  const prewarmStrings = Array.from(
    new Set([
      ...narratedStrings,
      ...COMMON_CHILD_LINES,
      ...showLines,
      ...questions.flatMap((q) => [q.prompt, q.hint].filter(Boolean)),
      celebrateEffort("adding"),
      treasureLine("Kite", false),
      homecomingLine("Number Hills", false),
      homecomingLine("Number Hills", true),
    ]),
  );
  const silentMp3Base64 =
    "SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4LjI5LjEwMAAAAAAAAAAAAAAA//uQZAAAAAAAAAAAAAAAAAAAAAAA";
  for (const text of prewarmStrings) {
    await storage.createAudioCache({
      contentHash: audioContentHash(text),
      text,
      voice: AUDIO_VOICE,
      speed: AUDIO_SPEED,
      audioUrl: `data:audio/mpeg;base64,${silentMp3Base64}`,
      audioBytes: 64,
      durationMs: 500,
      wordTimestamps: [],
    });
  }

  await fs.writeFile(
    FIXTURE_PATH,
    JSON.stringify({
      childId: child.id,
      username: "elijah-e2e",
      pin: childPin,
      name: childName,
      skillId: mathSkill.id,
      databaseUrl,
      queueItemId,
      narratedStrings,
      questions,
    }),
    "utf-8",
  );

  // Spawn the dev server AFTER seeding, inheriting this process's env (which now
  // has the seeded DATABASE_URL/DB_DRIVER/etc) -- see playwright.config.ts for why
  // this isn't done via Playwright's `webServer` option. `npx tsx` directly, not
  // `npm run dev`: that script's `NODE_ENV=development tsx ...` inline-env shell
  // syntax only works on POSIX shells, and this spawn has no shell involved.
  // Invoke node directly on tsx's CLI entry (not `npx`/`npx.cmd`) -- spawning .cmd
  // shims without `shell: true` fails EINVAL on Windows, and the whole point here
  // is avoiding a shell (see the NODE_ENV=development inline-env comment above).
  const tsxCli = path.join(repoRoot, "node_modules", "tsx", "dist", "cli.mjs");
  const serverProcess: ChildProcess = spawn(
    process.execPath,
    [tsxCli, "server/index-dev.ts"],
    {
      cwd: repoRoot,
      env: { ...process.env, NODE_ENV: "development", PORT: String(SERVER_PORT) },
      stdio: "pipe",
    },
  );
  let serverOutput = "";
  serverProcess.stdout?.on("data", (d) => (serverOutput += d.toString()));
  serverProcess.stderr?.on("data", (d) => (serverOutput += d.toString()));

  try {
    await waitForPort(SERVER_PORT, 30_000);
  } catch (err) {
    console.error("[e2eGlobalSetup] dev server failed to start. Output so far:\n" + serverOutput);
    throw err;
  }
  await fs.writeFile(PID_FILE, String(serverProcess.pid), "utf-8");

  console.log(`[e2eGlobalSetup] done. DATABASE_URL=${databaseUrl}, dev server pid=${serverProcess.pid}`);

  return async function teardown() {
    serverProcess.kill();
    // Close THIS process's own DB pool (opened when we imported storage/adaptiveEngine
    // to seed directly) before stopping embedded Postgres. Otherwise its idle
    // connections get "terminating connection due to administrator command" when the
    // DB is pulled out from under them, and pg emits that as an unhandled 'error'
    // event that crashes the teardown process.
    try {
      const { pool } = await import("../../server/db");
      await pool.end();
    } catch {
      // best-effort: a failed pool close must not block DB/file teardown below.
    }
    await pg.stop();
    await fs.rm(dataDir, { recursive: true, force: true });
    await fs.rm(FIXTURE_PATH, { force: true });
    await fs.rm(PID_FILE, { force: true });
  };
}

export { FIXTURE_PATH };
