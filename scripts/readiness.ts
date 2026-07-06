/**
 * Readiness gate — BUILD-PLAN.md Slice 0, "matching the other brain instances":
 * real DB round-trip, real OpenAI ping, real auth flow (parent signup ->
 * child login -> fetch one lesson). Red build if any leg fails.
 *
 * This checks the environment it's actually run in — it does NOT spin up
 * the local embedded-postgres test harness (that's what `npm test` is for).
 * Run this against a real DATABASE_URL/OPENAI_API_KEY (staging or prod-like)
 * before calling a deploy target ready. Per verify-first: a leg with no
 * credentials to check is reported as a FAIL, never silently skipped as if
 * it passed — an unset env var is not evidence of readiness.
 */
import OpenAI from "openai";
import request from "supertest";
import { sql } from "drizzle-orm";

type LegResult = {
  name: string;
  status: "pass" | "fail";
  detail: string;
  ms?: number;
};

const results: LegResult[] = [];

function record(name: string, status: "pass" | "fail", detail: string, ms?: number) {
  results.push({ name, status, detail, ms });
  const icon = status === "pass" ? "[PASS]" : "[FAIL]";
  const timing = ms !== undefined ? ` (${ms}ms)` : "";
  console.log(`${icon} ${name}${timing} — ${detail}`);
}

async function checkDatabase(): Promise<boolean> {
  if (!process.env.DATABASE_URL) {
    record("db-round-trip", "fail", "DATABASE_URL is not set — cannot verify a real DB connection exists");
    return false;
  }
  const start = Date.now();
  try {
    const { db } = await import("../server/db");
    const result = await db.execute(sql`select 1 as one`);
    const ms = Date.now() - start;
    if (result.rows[0]?.one !== 1) {
      record("db-round-trip", "fail", "query returned an unexpected result", ms);
      return false;
    }
    record("db-round-trip", "pass", "select 1 round-tripped through the configured DATABASE_URL", ms);
    return true;
  } catch (err: any) {
    record("db-round-trip", "fail", err?.message ?? String(err), Date.now() - start);
    return false;
  }
}

async function checkOpenAI(): Promise<boolean> {
  if (!process.env.OPENAI_API_KEY) {
    record("openai-ping", "fail", "OPENAI_API_KEY is not set — cannot verify OpenAI access");
    return false;
  }
  const start = Date.now();
  try {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    // models.list() is a real authenticated call with no generation cost —
    // a "ping" that actually proves the key works, not a stub.
    const models = await client.models.list();
    const ms = Date.now() - start;
    if (!models.data || models.data.length === 0) {
      record("openai-ping", "fail", "OpenAI responded but returned no models", ms);
      return false;
    }
    record("openai-ping", "pass", `OpenAI key is live (${models.data.length} models visible)`, ms);
    return true;
  } catch (err: any) {
    record("openai-ping", "fail", err?.message ?? String(err), Date.now() - start);
    return false;
  }
}

async function checkAuthFlow(): Promise<boolean> {
  const start = Date.now();
  try {
    const { app } = await import("../server/app");
    const { registerRoutes } = await import("../server/routes");
    await registerRoutes(app);

    const agent = request.agent(app);
    const email = `readiness-${Date.now()}@example.com`;

    const signup = await agent.post("/api/auth/signup").send({ email, password: "readiness-check-pw" });
    if (signup.status !== 200) {
      record("auth-flow", "fail", `signup returned ${signup.status}: ${JSON.stringify(signup.body)}`, Date.now() - start);
      return false;
    }

    const username = `readiness-kid-${Date.now()}`;
    const createChild = await agent.post("/api/children").send({
      name: "Readiness Check",
      grade: "K",
      username,
      pin: "1234",
      faithMode: "FAITH_FORWARD",
      learningStyle: "BALANCED",
    });
    if (createChild.status !== 200) {
      record("auth-flow", "fail", `child creation returned ${createChild.status}`, Date.now() - start);
      return false;
    }

    const childLogin = await request(app).post("/api/auth/child/login").send({ username, pin: "1234" });
    if (childLogin.status !== 200) {
      record("auth-flow", "fail", `child login returned ${childLogin.status}`, Date.now() - start);
      return false;
    }

    const childAgent = request.agent(app);
    // Re-authenticate as the child on a fresh agent so the cookie jar reflects
    // the child session, not the parent's — mirrors how a real client would behave.
    const relogin = await childAgent.post("/api/auth/child/login").send({ username, pin: "1234" });
    const childId = createChild.body.id;
    const lessons = await childAgent.get(`/api/adaptive/lessons/today/${childId}`);
    if (relogin.status !== 200 || lessons.status !== 200) {
      record("auth-flow", "fail", `lesson fetch returned ${lessons.status}`, Date.now() - start);
      return false;
    }

    record(
      "auth-flow",
      "pass",
      "parent signup -> child creation -> child login -> lesson fetch all round-tripped",
      Date.now() - start,
    );
    return true;
  } catch (err: any) {
    record("auth-flow", "fail", err?.message ?? String(err), Date.now() - start);
    return false;
  }
}

async function main() {
  console.log("Neulearn readiness gate\n");

  const dbOk = await checkDatabase();
  const openaiOk = await checkOpenAI();
  // The app's module graph constructs its OpenAI client(s) at import time and
  // throws immediately if OPENAI_API_KEY is entirely unset (not just invalid) —
  // registerRoutes can't even be imported without it. Auth flow needs both a
  // real DB and a resolvable OpenAI key just to boot, so don't attempt it
  // against either broken prerequisite and report a confusing secondary crash.
  const authOk =
    dbOk && openaiOk
      ? await checkAuthFlow()
      : (record(
          "auth-flow",
          "fail",
          `skipped: prerequisite(s) failed (${[!dbOk && "db", !openaiOk && "openai"].filter(Boolean).join(", ")})`,
        ),
        false);

  console.log("\n" + "-".repeat(60));
  const allPass = dbOk && openaiOk && authOk;
  console.log(allPass ? "READY" : "NOT READY");
  console.log("-".repeat(60));

  process.exit(allPass ? 0 : 1);
}

main();
